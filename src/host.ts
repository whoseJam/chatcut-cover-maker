import type { Context } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { PluginHostContext } from "@chatcut/plugin";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  buildModel,
  cleanFrameModel,
  initialEdit,
  layouts,
  type Draft,
  type Photo,
  type Setup,
  type Base,
} from "./model";
import { template } from "./template";

export const inject = ["project", "export", "assets", "capture", "typert"];
type Services = Required<
  Pick<PluginHostContext, "project" | "projectPath" | "capture" | "assets" | "export">
>;
const writes = new Set<string>();
const hash = (source: string | Uint8Array) => createHash("sha256").update(source).digest("hex");
const controls = z.object({
  ratio: z.enum(["16:9", "9:16", "1:1"]),
  layout: z.enum(layouts),
  background: z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }).nullable(),
  edit: z.object({
    attributeOverrides: z
      .object({
        sourceVersion: z.string(),
        targets: z.record(z.string(), z.object({ text: z.string().optional() }).passthrough()),
      })
      .nullable(),
    transform: z
      .object({
        enabled: z.boolean(),
        left: z.number(),
        top: z.number(),
        width: z.number(),
        height: z.number(),
        rotation: z.number(),
      })
      .passthrough(),
    propertyOverrides: z.object({
      title: z.string(),
      subtitle: z.string(),
      tag: z.string(),
      accent: z.string().regex(/^#[0-9a-f]{6}$/i),
    }),
  }),
});
export class CoverMaker extends TypertRemoteService {
  private readonly host: Services;
  private readonly root: string;
  private readonly source: string;
  private readonly file: string;

  constructor(ctx: Context) {
    super(ctx, "coverMaker");
    this.host = ctx as PluginHostContext & Services;
    this.root = join(this.host.projectPath, "workspace", "whosejam.cover-maker");
    this.source = join(this.root, "Cover-" + hash(template).slice(0, 16) + ".tsx");
    this.file = join(this.root, "draft.json");
  }
  private async settings() {
    const { project } = await this.host.project.read();
    const { schemaVersion, projectId, cacheDirectory } = project;
    return { base: { schemaVersion, projectId, cacheDirectory }, project };
  }
  private async photo(id: string, base: Base): Promise<Photo> {
    const filename = id + ".png",
      path = join(this.root, filename);
    const data = await readFile(path);
    if (hash(data) !== id) throw Error("封面底图已损坏");
    return {
      id,
      projectId: base.projectId,
      name: "封面底图",
      type: "image",
      hidden: false,
      folderId: null,
      sortOrder: 1,
      width: data.readUInt32BE(16),
      height: data.readUInt32BE(20),
      path,
      filename,
      mimeType: "image/png",
    };
  }
  private async decode(raw: string, base: Base) {
    const data = controls.parse(JSON.parse(raw));
    const background = data.background ? await this.photo(data.background.id, base) : null;
    const draft: Draft = { ...data, background, edit: data.edit as Draft["edit"] };
    return { draft, data };
  }
  private async read() {
    try {
      return await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw error;
    }
  }
  @Remote async open(): Promise<string> {
    const { base, project } = await this.settings();
    await mkdir(this.root, { recursive: true });
    // Restore our own executable template if the project was moved or edited.
    const tmp = this.source + "." + randomUUID();
    try {
      await writeFile(tmp, template);
      await rename(tmp, this.source);
    } finally {
      await rm(tmp, { force: true });
    }
    const raw = await this.read();
    const timeline = project.timelines[project.state.timelineId];
    const ratio =
      timeline && timeline.compositionHeight === timeline.compositionWidth
        ? "1:1"
        : timeline?.compositionHeight > timeline?.compositionWidth
          ? "9:16"
          : "16:9";
    const draft: Draft = raw
      ? (await this.decode(raw, base)).draft
      : {
          background: null,
          ratio,
          layout: "大字",
          edit: initialEdit(ratio, {
            tag: "VIDEO  /  01",
            title: Array.from(project.name).slice(0, 10).join("") || "主标题",
            subtitle: "",
          }),
        };
    return JSON.stringify({
      base,
      source: this.source,
      revision: raw ? hash(raw) : "",
      draft,
    } satisfies Setup);
  }
  @Remote async frame(frame: number, preview: boolean, clean: boolean): Promise<string> {
    const { base, project } = await this.settings();
    const [image] = await this.host.capture.readFrames({
      model: clean ? cleanFrameModel(project) : project,
      frames: [frame],
    });
    if (!image) throw Error("没有读到画面，请调整播放头后重试");
    if (preview) return "data:image/png;base64," + Buffer.from(image.data).toString("base64");
    const id = hash(image.data);
    await writeFile(join(this.root, id + ".png"), image.data);
    return JSON.stringify(await this.photo(id, base));
  }
  @Remote async save(raw: string, revision: string): Promise<string> {
    if (writes.has(this.file)) throw Error("正在保存，请稍后再试");
    writes.add(this.file);
    const tmp = this.file + "." + randomUUID();
    try {
      const { base } = await this.settings();
      const { data } = await this.decode(raw, base);
      const next = JSON.stringify(data);
      await writeFile(tmp, next);
      const prior = await this.read();
      if ((prior ? hash(prior) : "") !== revision)
        throw Error("草稿已在其他窗口更新，请重新打开面板");
      await rename(tmp, this.file);
      return hash(next);
    } finally {
      writes.delete(this.file);
      await rm(tmp, { force: true });
    }
  }
  @Remote async render(raw: string, addToLibrary: boolean): Promise<string> {
    const { base } = await this.settings();
    const { data, draft } = await this.decode(raw, base);
    const model = buildModel(base, this.source, draft);
    const outputPath = join(
      this.root,
      "cover-" + hash(JSON.stringify(data) + template).slice(0, 20) + ".png",
    );
    const task = await this.host.export.image({ model, frame: 0, outputPath });
    const result = await task.wait();
    if (
      result.status !== "completed" ||
      !result.outputPath ||
      !(await stat(result.outputPath)).size
    )
      throw Error(result.error || "封面渲染失败");
    if (addToLibrary)
      await this.host.assets.import({
        source: { type: "file", path: result.outputPath },
        type: "image",
        name: "视频封面",
      });
    return result.outputPath;
  }
}
export function apply(ctx: Context) {
  ctx.plugin(CoverMaker);
}
