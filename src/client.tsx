import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import React, { useEffect, useMemo, useReducer, useState } from "react";
import { WorkspacePage } from "@chatcut/ui/workspace-page";
import { Inspector, type Picked } from "./inspector";
import { styles, dim, row } from "./style";
import { Button } from "@chatcut/ui/button";
import { buildModel, readEdit, sizes, type Draft, type Setup, type Photo } from "./model";
import { candidates, thumbnail } from "./frames";
import { history } from "./history";

export const inject = ["slots", "remote", "playback", "history", "fileActions"];
type Services = Required<
  Pick<PluginClientContext, "remote" | "playback" | "history" | "fileActions">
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
  const [picked, pick] = useState<Picked>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState({
    raw: JSON.stringify(setup.draft),
    revision: setup.revision,
  });
  const [clean, setClean] = useState(false);
  const [samples, setSamples] = useState<Awaited<ReturnType<typeof thumbnail>>[]>([]);
  const draft = state.current;
  const { ratio } = draft;
  const model = useMemo(() => buildModel(setup.base, setup.source, draft), [setup, draft]);
  const [w, h] = sizes[ratio];

  const raw = JSON.stringify(draft);
  const dirty = raw !== saved.raw;
  const undo = () => {
    dispatch({ type: "undo" });
    setMessage("");
    pick(null);
  };
  const redo = () => {
    dispatch({ type: "redo" });
    setMessage("");
    pick(null);
  };
  services.history.useHandlers({
    canUndo: !!state.past.length && !busy,
    canRedo: !!state.future.length && !busy,
    undo,
    redo,
  });
  const end = () => dispatch({ type: "end" });
  function change(patch: Partial<Draft>, group?: string) {
    dispatch({ type: "edit", value: { ...draft, ...patch }, group });
    setMessage("");
  }
  async function run(label: string, work: () => Promise<string>) {
    if (busy) return;
    end();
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
  async function useFrame(frame: number) {
    const background: Photo = JSON.parse(await unwrap(coverMaker.frame(frame, false, clean)));
    change({ background });
    pick(null);
    return "已取第 " + (frame + 1) + " 帧";
  }
  function suggest() {
    void run("筛选画面…", async () => {
      const shots = [] as Awaited<ReturnType<typeof thumbnail>>[];
      const timeline = editor.getSnapshot();
      for (const frame of candidates(timeline.durationFrames)) {
        const url = await unwrap(coverMaker.frame(frame, true, clean));
        shots.push(await thumbnail(frame, url));
      }
      if (!shots.length) throw Error("请先在时间线上添加视频或图片");
      const best = shots.reduce((a, b) => (a.score >= b.score ? a : b));
      setSamples(shots);
      await useFrame(best.frame);
      return "按清晰度和曝光推荐，点击缩略图可替换";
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
  return (
    <WorkspacePage
      title="封面制作"
      footer={
        <div style={row}>
          <Button disabled={!!busy} variant="outline" onClick={() => publish(true)}>
            加入素材库
          </Button>
          <Button disabled={!!busy} title="保存至下载文件夹" onClick={() => publish(false)}>
            导出 PNG
          </Button>
        </div>
      }
      actions={
        <Button
          size="sm"
          disabled={!dirty || !!busy}
          variant="ghost"
          onClick={() =>
            run("保存中…", async () => {
              const revision = await unwrap(coverMaker.save(raw, saved.revision));
              setSaved({ raw, revision });
              return "草稿已保存";
            })
          }
        >
          {dirty ? "保存草稿" : !saved.revision ? "新草稿" : "已保存"}
        </Button>
      }
    >
      <div style={{ containerType: "size", flex: 1, minHeight: 310, fontSize: 12 }}>
        <style>{styles}</style>
        <div className="cm-grid">
          <div className="cm-stack">
            <div style={row}>
              <Button
                size="sm"
                variant="outline"
                disabled={!!busy}
                onClick={() => run("正在取帧…", () => useFrame(editor.getSnapshot().frame))}
              >
                取当前帧
              </Button>
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={suggest}>
                推荐画面
              </Button>
              <label
                style={{ ...row, ...dim, cursor: "pointer" }}
                title="取帧时隐藏字幕和单独的文字、MG 轨道，保留混合轨道"
              >
                <input
                  type="checkbox"
                  checked={clean}
                  disabled={!!busy}
                  onChange={(e) => {
                    setClean(e.target.checked);
                    setSamples([]);
                    setMessage("下次取帧时生效");
                  }}
                />
                净画面
              </label>
              <span style={{ ...dim, marginLeft: "auto" }}>
                {w} × {h}
              </span>
            </div>
            {samples.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 4 }}>
                {samples.map((s) => (
                  <button
                    key={s.frame}
                    title={"第 " + (s.frame + 1) + " 帧"}
                    disabled={!!busy}
                    onClick={() => run("替换画面…", () => useFrame(s.frame))}
                    style={{ padding: 0, cursor: "pointer", borderRadius: 4, overflow: "hidden" }}
                  >
                    <img
                      src={s.src}
                      style={{ display: "block", width: "100%", objectFit: "cover", height: 46 }}
                    />
                  </button>
                ))}
              </div>
            )}
            <div
              style={{
                background: "var(--surface-base)",
                borderRadius: 6,
                overflow: "hidden",
                border: "1px solid var(--divider)",
              }}
            >
              <div
                style={{
                  aspectRatio: w / h,
                  width: "100%",
                  maxWidth:
                    "calc(clamp(210px, 100cqh - " +
                    (samples.length ? 152 : 94) +
                    "px, 640px) * " +
                    w / h +
                    ")",
                  position: "relative",
                  margin: "auto",
                  touchAction: "none",
                  pointerEvents: busy ? "none" : "auto",
                }}
              >
                <Player
                  model={model}
                  editable
                  onSelectionChange={pick}
                  onChange={(next) => change({ edit: readEdit(next) })}
                />
              </div>
            </div>
            <div style={row}>
              <span style={dim}>双击改字 · 拖动调整位置</span>
              <span style={{ flex: 1 }} />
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
            </div>
          </div>
          <div className="cm-stack">
            <Inspector
              draft={draft}
              picked={picked}
              pick={pick}
              busy={!!busy}
              change={change}
              end={end}
            />
            <div role="status" style={{ ...dim, overflowWrap: "anywhere" }}>
              {busy || message || (dirty ? "有未保存的更改" : "")}
            </div>
          </div>
        </div>
      </div>
    </WorkspacePage>
  );
}
export function apply(ctx: PluginClientContext) {
  const { slots, playback, history, fileActions, remote } = ctx;
  if (!slots || !history || !playback || !fileActions) return;
  const services = { playback, history, fileActions, remote };
  ctx.effect(() =>
    slots.register({ id: "studio", label: "封面制作", name: "workspace.panels" }, () => (
      <Panel services={services} />
    )),
  );
}
