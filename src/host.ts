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
  layouts,
  type Draft,
  type Photo,
  type Setup,
  type Base,
} from "./model";
import { maxEncodedLength } from "./references";
import { template } from "./legacy";
import { typography, parseReply } from "./design";

export const inject = ["project", "export", "assets", "capture", "typert"];
type Services = Required<
  Pick<PluginHostContext, "project" | "projectPath" | "capture" | "assets" | "export">
>;
const writes = new Set<string>();
const hash = (source: string | Uint8Array) => createHash("sha256").update(source).digest("hex");
const legacyControls = z.object({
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
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const percent = z.number().min(0).max(100);
const layers = z
  .array(
    z
      .object({
        text: z.string().trim().min(1).max(80),
        x: percent,
        y: percent,
        width: percent.min(5),
        size: z.number().min(2).max(40),
        color,
        weight: z.number().min(300).max(900).multipleOf(100),
        font: z.enum(["sans", "serif", "mono"]),
        align: z.enum(["left", "center", "right"]),
        behind: z.boolean(),
        angle: z.number().min(-30).max(30),
        tracking: z.number().min(-0.1).max(0.5),
        shadow: z.boolean(),
        fill: z.union([color, z.literal("transparent")]),
      })
      .refine((l) => l.x + l.width <= 100.01 && l.y < 100),
  )
  .max(6);
const controls = z.union([
  legacyControls.pick({ ratio: true, background: true }).extend({
    design: z.object({
      layers,
      depth: z.boolean(),
      edits: z
        .array(
          legacyControls.shape.edit
            .extend({ propertyOverrides: z.object({ title: z.string() }) })
            .nullable(),
        )
        .max(6),
    }),
  }),
  legacyControls,
]);

export class CoverMaker extends TypertRemoteService {
  private readonly host: Services;
  private readonly root: string;
  private readonly source: string;
  private readonly legacy: string;
  private readonly file: string;

  constructor(ctx: Context) {
    super(ctx, "coverMaker");
    this.host = ctx as PluginHostContext & Services;
    this.root = join(this.host.projectPath, "workspace", "whosejam.cover-maker");
    this.source = join(this.root, "Layers-" + hash(typography).slice(0, 16) + ".tsx");
    this.legacy = join(this.root, "Cover-" + hash(template).slice(0, 16) + ".tsx");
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
      contentSha256: id,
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
    const draft = { ...data, background } as Draft;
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
    const raw = await this.read();
    const restored = raw ? (await this.decode(raw, base)).draft : null;
    // Keep legacy source available only when restoring an existing 1.x draft.
    for (const [path, code] of [
      [this.source, typography],
      ...(restored && !restored.design ? [[this.legacy, template]] : []),
    ]) {
      const tmp = path + "." + randomUUID();
      try {
        await writeFile(tmp, code);
        await rename(tmp, path);
      } finally {
        await rm(tmp, { force: true });
      }
    }
    const timeline = project.timelines[project.state.timelineId];
    const ratio =
      timeline && timeline.compositionHeight === timeline.compositionWidth
        ? "1:1"
        : timeline?.compositionHeight > timeline?.compositionWidth
          ? "9:16"
          : "16:9";
    const draft: Draft = restored ?? {
      background: null,
      ratio,
      design: { layers: [], edits: [], depth: false },
    };
    return JSON.stringify({
      base,
      source: this.source,
      legacy: this.legacy,
      projectName: project.name,
      revision: raw ? hash(raw) : "",
      draft,
    } satisfies Setup);
  }
  @Remote async reference(encoded: string): Promise<string> {
    const prefix = "data:image/jpeg;base64,";
    if (encoded.length > maxEncodedLength || !encoded.startsWith(prefix))
      throw Error("参考图格式或大小有误");
    const bytes = Buffer.from(encoded.slice(prefix.length), "base64");
    if (
      bytes.length < 4 ||
      bytes.readUInt16BE(0) !== 0xffd8 ||
      bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
    )
      throw Error("参考图数据不完整");
    const path = join(this.root, "reference-" + hash(bytes) + ".jpg");
    await writeFile(path, bytes);
    return path;
  }
  @Remote async design(reply: string): Promise<string> {
    const result = z
      .object({
        ratio: legacyControls.shape.ratio,
        choice: z.number().int().min(1).max(5).default(1),
        layers: layers.min(1),
      })
      .safeParse(parseReply(reply));
    if (!result.success)
      throw Error(
        "排版不符合画布要求：" +
          result.error.issues[0].path.join(".") +
          " " +
          result.error.issues[0].message,
      );
    return JSON.stringify({
      ratio: result.data.ratio,
      choice: result.data.choice,
      layers: result.data.layers,
      edits: [],
      depth: result.data.layers.some((l) => l.behind),
    });
  }
  @Remote async frame(frame: number): Promise<string> {
    const { base, project } = await this.settings();
    const [image] = await this.host.capture.readFrames({
      model: cleanFrameModel(project),
      frames: [frame],
    });
    if (!image) throw Error("没有读到画面，请调整播放头后重试");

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
    const model = buildModel(base, draft.design ? this.source : this.legacy, draft);
    const outputPath = join(
      this.root,
      "cover-" +
        hash(JSON.stringify(data) + (draft.design ? typography : template)).slice(0, 20) +
        ".png",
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
