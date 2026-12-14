import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import React, { useEffect, useMemo, useReducer, useState, useRef } from "react";
import { WorkspacePage } from "@chatcut/ui/workspace-page";
import { brief, type Design } from "./design";
import { designWithAgent } from "./agent";
import { Checkbox } from "@chatcut/ui/checkbox";
import { Input } from "@chatcut/ui/input";
import { styles, dim, row } from "./style";
import { Button } from "@chatcut/ui/button";
import {
  buildModel,
  togglePortrait,
  readDesign,
  readEdit,
  sizes,
  type Draft,
  type Setup,
  type Photo,
} from "./model";

import { candidates } from "./frames";
import { history } from "./history";

export const inject = ["sessions", "slots", "remote", "playback", "history", "fileActions"];
type Services = Required<
  Pick<PluginClientContext, "sessions" | "remote" | "playback" | "history" | "fileActions">
>;
function errorText(e: unknown) {
  return e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String(e.message)
      : String(e);
}
async function unwrap<T>(task: Promise<{ ok: true; value: T } | { ok: false; error: unknown }>) {
  const result = await task;
  if (!result.ok) throw result.error;
  return result.value;
}
function Panel({ services }: { services: Services }) {
  const [setup, setSetup] = useState<Setup>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    unwrap(services.remote.coverMaker.open())
      .then((raw) => {
        if (live) setSetup(JSON.parse(raw));
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [services]);
  return setup ? (
    <Editor services={services} setup={setup} />
  ) : (
    <WorkspacePage title="封面制作">{error || "正在打开草稿…"}</WorkspacePage>
  );
}
function Editor({ services, setup }: { services: Services; setup: Setup }) {
  const {
    playback: { Player, editor },
    remote: { coverMaker },
    fileActions,
  } = services;
  const [state, dispatch] = useReducer(history<Draft>, {
    current: setup.draft,
    past: [],
    future: [],
  });
  const [direction, setDirection] = useState("");
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState({
    raw: JSON.stringify(setup.draft),
    revision: setup.revision,
  });

  const draft = state.current;
  const { ratio } = draft;
  const model = useMemo(
    () => buildModel(setup.base, draft.design ? setup.source : setup.legacy, draft),
    [setup, draft],
  );
  const [w, h] = sizes[ratio];

  const raw = JSON.stringify(draft);
  const dirty = raw !== saved.raw;
  const undo = () => {
    dispatch({ type: "undo" });
    setMessage("");
  };
  const redo = () => {
    dispatch({ type: "redo" });
    setMessage("");
  };
  services.history.useHandlers({
    canUndo: !!state.past.length && !busy,
    canRedo: !!state.future.length && !busy,
    undo,
    redo,
  });

  function change(patch: Partial<Draft>) {
    dispatch({ type: "edit", value: { ...draft, ...patch } });
    setMessage("");
  }
  async function run(label: string, work: () => Promise<string>) {
    if (busy) return;

    setBusy(label);
    setMessage("");
    try {
      setMessage(await work());
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy("");
    }
  }
  function takeFrame() {
    void run("正在取帧…", async () => {
      const { frame, durationFrames } = editor.getSnapshot();
      if (!durationFrames) throw Error("请先在时间线上添加视频或图片");
      const background: Photo = JSON.parse(
        await unwrap(coverMaker.frame(Math.min(frame, durationFrames - 1))),
      );
      if (background.id === draft.background?.id) return "当前画面已是这一帧，请移动播放头后重试";
      change({ background });
      return "已取第 " + (frame + 1) + " 帧";
    });
  }
  function createDesign() {
    void run("AI 正在看图和排版…", async () => {
      const controller = new AbortController();
      job.current = controller;
      try {
        const photos: Photo[] = draft.background ? [draft.background] : [];
        if (!photos.length) {
          const frames = candidates(editor.getSnapshot().durationFrames);
          if (!frames.length) throw Error("请先在时间线上添加视频或图片");
          for (const frame of frames) {
            controller.signal.throwIfAborted();
            setBusy("正在取帧 " + (photos.length + 1) + " / " + frames.length);
            photos.push(JSON.parse(await unwrap(coverMaker.frame(frame))));
          }
          controller.signal.throwIfAborted();
          setBusy("AI 正在选帧和排版…");
        }
        const reply = await designWithAgent(
          services.sessions,
          brief(photos, ratio, setup.projectName, direction),
          controller.signal,
        );
        controller.signal.throwIfAborted();
        const { choice, ...design }: Design & { choice: number } = JSON.parse(
          await unwrap(coverMaker.design(reply)),
        );
        controller.signal.throwIfAborted();
        const background = photos[choice - 1];
        if (!background) throw Error("AI 选择的画面不存在，请重新设计");
        change({ design, background, edit: undefined, layout: undefined });
        return "已生成 " + design.layers.length + " 个文字图层，可直接双击编辑";
      } finally {
        job.current = null;
      }
    });
  }
  function publish(library: boolean) {
    void run("正在渲染…", async () => {
      const path = await unwrap(coverMaker.render(raw, library));
      if (library) return "已加入素材库";
      const result = await fileActions.save(
        { path, name: "ChatCut-Cover.png", mediaType: "image/png" },
        "download",
      );
      return result.status === "cancelled"
        ? "已取消导出"
        : result.status === "saved"
          ? "已保存至 " + result.path
          : "已请求保存";
    });
  }
  const photo = draft.background;
  const design = draft.design;
  const hasWords = design ? design.layers.length > 0 : true;
  return (
    <WorkspacePage
      title="封面制作"
      actions={
        dirty ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={() =>
              run("保存中…", async () => {
                const revision = await unwrap(coverMaker.save(raw, saved.revision));
                setSaved({ raw, revision });
                return "草稿已保存";
              })
            }
          >
            保存草稿
          </Button>
        ) : null
      }
      footer={
        photo ? (
          <div style={{ ...row, justifyContent: "flex-end" }}>
            <Button variant="outline" disabled={!!busy} onClick={() => publish(true)}>
              加入素材库
            </Button>
            <Button disabled={!!busy} onClick={() => publish(false)}>
              导出 PNG
            </Button>
          </div>
        ) : null
      }
    >
      <div className="cm-studio">
        <style>{styles}</style>
        {photo ? (
          <>
            <div style={row}>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={takeFrame}>
                换成当前帧
              </Button>
              <span style={dim}>
                {w} × {h}
              </span>
              <span style={{ flex: 1 }} />
              {(state.past.length > 0 || state.future.length > 0) && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={undo}
                    disabled={!state.past.length || !!busy}
                  >
                    撤销
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={redo}
                    disabled={!state.future.length || !!busy}
                  >
                    重做
                  </Button>
                </>
              )}
            </div>
            <div className="cm-stage">
              <div
                style={{
                  position: "relative",
                  aspectRatio: w / h,
                  width: "100%",
                  maxWidth: "calc(100cqh * " + w / h + ")",
                  touchAction: "none",
                  pointerEvents: busy ? "none" : "auto",
                }}
              >
                <Player
                  model={model}
                  editable
                  onChange={(next) =>
                    change(design ? { design: readDesign(next, design) } : { edit: readEdit(next) })
                  }
                />
              </div>
            </div>
            <div style={{ ...row, ...dim }}>
              {hasWords ? "双击改字 · 拖动排版" : "写下想法，或直接让 AI 根据画面设计"}
              <span style={{ flex: 1 }} />
              {design && hasWords && (
                <label style={{ ...row, cursor: "pointer" }}>
                  <Checkbox
                    checked={design.depth}
                    disabled={!!busy}
                    onCheckedChange={(checked) => {
                      change({ design: togglePortrait(design, checked === true) });
                      setMessage(
                        checked ? "拖动标题与人物轮廓重叠，即可看到遮挡" : "标题已移到人物前方",
                      );
                    }}
                  />
                  标题置于人像后
                </label>
              )}
            </div>
          </>
        ) : (
          <div className="cm-empty">
            <span style={dim}>让 AI 从时间线选帧，或指定播放头画面</span>
            <Button disabled={!!busy} variant="outline" onClick={takeFrame}>
              取当前帧
            </Button>
          </div>
        )}
        <div style={{ ...row, flexWrap: "nowrap" }}>
          <Input
            aria-label="设计要求"
            placeholder="例如：只写「破局」，让人物挡住部分笔画"
            value={direction}
            maxLength={600}
            disabled={!!busy}
            onChange={(e) => setDirection(e.target.value)}
          />
          {busy && job.current ? (
            <Button variant="outline" onClick={() => job.current?.abort()}>
              停止
            </Button>
          ) : (
            <Button
              disabled={!!busy}
              title="新建项目 AI 会话，读取所选画面并重新排版"
              onClick={createDesign}
            >
              {!photo ? "AI 选帧并设计" : hasWords ? "AI 重新设计" : "AI 设计"}
            </Button>
          )}
        </div>
        <div role="status" style={{ ...dim, overflowWrap: "anywhere" }}>
          {busy ||
            message ||
            (dirty
              ? "有未保存的更改"
              : hasWords && photo
                ? ""
                : "AI 设计会新建项目会话并读取候选画面")}
        </div>
      </div>
    </WorkspacePage>
  );
}
export function apply(ctx: PluginClientContext) {
  const { sessions, slots, playback, history, fileActions, remote } = ctx;
  if (!sessions || !slots || !history || !playback || !fileActions) return;
  const services = { sessions, playback, history, fileActions, remote };
  ctx.effect(() =>
    slots.register({ id: "studio", label: "封面制作", name: "workspace.panels" }, () => (
      <Panel services={services} />
    )),
  );
}
