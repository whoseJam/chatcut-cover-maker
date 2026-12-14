import "@chatcut/plugin/remote";
import type { PluginClientContext } from "@chatcut/plugin";
import React, { useEffect, useMemo, useReducer, useState, useRef } from "react";
import { prepareReference, referenceLimit, referenceTypes } from "./references";
import { Inspector } from "./inspector";
import { withStyle, type Selection } from "./element-style";
import { Icon } from "./icon";
import { brief, type Design } from "./design";
import { designWithAgent } from "./agent";
import { Checkbox } from "@chatcut/ui/checkbox";
import { Input } from "@chatcut/ui/input";
import { styles } from "./style";
import { Button } from "@chatcut/ui/button";
import {
  buildModel,
  coverText,
  reframe,
  type Ratio,
  togglePortrait,
  readDesign,
  readEdit,
  sizes,
  type Draft,
  type Model,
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
    <div role="status" style={{ padding: 12 }}>
      {error || "正在打开草稿…"}
    </div>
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
  const [selection, setSelection] = useState<Selection | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  // Docking the inspector changes canvas coordinates. Finish the pointer gesture first.
  const pressing = useRef(false);
  const pending = useRef<Selection | null | undefined>(undefined);
  function release() {
    pressing.current = false;
    if (pending.current !== undefined) {
      setSelection(pending.current);
      if (pending.current) setCollapsed(false);
    }
    pending.current = undefined;
  }
  const [direction, setDirection] = useState("");
  const [references, setReferences] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!message || failed) return;
    const timer = setTimeout(() => setMessage(""), 3200);
    return () => clearTimeout(timer);
  }, [message, failed]);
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
  const timeline = model.timelines[model.state.timelineId];
  const selected = selection && timeline.items[selection.itemId];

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

  function updateModel(next: Model, group?: string) {
    change(
      draft.design ? { design: readDesign(next, draft.design) } : { edit: readEdit(next) },
      group,
    );
  }
  function change(patch: Partial<Draft>, group?: string) {
    dispatch({ type: "edit", value: { ...draft, ...patch }, group });
    setMessage("");
  }
  async function run(label: string, work: () => Promise<string>) {
    if (busy) return;

    setBusy(label);
    setFailed(false);
    setMessage("");
    try {
      setMessage(await work());
    } catch (e) {
      setFailed(true);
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
  async function attach(files: File[]) {
    if (busy || preparing || !files.length) return;
    setPreparing(true);
    try {
      if (references.length + files.length > referenceLimit) throw Error("最多可添加 3 张参考图");
      const images = await Promise.all(files.map(prepareReference));
      setReferences((previous) => [...new Set([...previous, ...images])]);
      setMessage("");
      setFailed(false);
    } catch (e) {
      setFailed(true);
      setMessage(errorText(e));
    } finally {
      setPreparing(false);
    }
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
        const styleReferences: string[] = [];
        for (const image of references) {
          controller.signal.throwIfAborted();
          styleReferences.push(await unwrap(coverMaker.reference(image)));
        }
        controller.signal.throwIfAborted();
        const reply = await designWithAgent(
          services.sessions,
          brief(photos, ratio, setup.projectName, direction, styleReferences, coverText(draft)),
          controller.signal,
        );
        controller.signal.throwIfAborted();
        const {
          choice,
          ratio: nextRatio,
          ...design
        }: Design & { choice: number; ratio: Ratio } = JSON.parse(
          await unwrap(coverMaker.design(reply)),
        );
        controller.signal.throwIfAborted();
        const background = photos[choice - 1];
        if (!background) throw Error("AI 选择的画面不存在，请重新设计");
        setSelection(null);
        change({ ratio: nextRatio, design, background, edit: undefined, layout: undefined });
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
  function save() {
    void run("正在保存…", async () => {
      const revision = await unwrap(coverMaker.save(raw, saved.revision));
      setSaved({ raw, revision });
      return "草稿已保存";
    });
  }
  const saveLabel = dirty ? "保存草稿" : saved.revision ? "草稿已保存" : "暂无更改";
  const action = !photo ? "AI 选帧并设计" : hasWords ? "AI 重新设计" : "AI 设计";
  return (
    <section className="cm-studio" aria-label="封面制作" aria-busy={!!busy}>
      <style>{styles}</style>
      {photo && (
        <div className="cm-toolbar" role="group" aria-label="封面工具">
          <div className="cm-tools">
            <Button
              size="icon-md"
              variant="ghost"
              aria-label="撤销"
              title="撤销"
              onClick={undo}
              disabled={!state.past.length || !!busy}
            >
              <Icon name="undo" />
            </Button>
            <Button
              size="icon-md"
              variant="ghost"
              aria-label="重做"
              title="重做"
              onClick={redo}
              disabled={!state.future.length || !!busy}
            >
              <Icon name="redo" />
            </Button>
            <Button
              size="icon-md"
              variant="ghost"
              aria-label="保存草稿"
              title={saveLabel}
              data-dirty={dirty}
              onClick={save}
              disabled={!dirty || !!busy}
            >
              <Icon name="save" />
            </Button>
            <span className="cm-rule" />
            <Button
              size="icon-md"
              variant="ghost"
              title="换成当前帧"
              aria-label="换成当前帧"
              disabled={!!busy}
              onClick={takeFrame}
            >
              <Icon name="frame" />
            </Button>
          </div>
          <div className="cm-info">
            <span className="cm-size">
              <select
                aria-label="封面画幅"
                title="切换封面画幅"
                value={ratio}
                disabled={!!busy}
                onChange={(event) => change(reframe(draft, event.currentTarget.value as Ratio))}
              >
                {Object.keys(sizes).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <span className="cm-rule" />
              <span className="cm-dimensions">
                {w} × {h}
              </span>
            </span>
            {design && hasWords && (
              <label className="cm-depth" title="拖动标题与人物轮廓重叠，查看遮挡">
                <Checkbox
                  checked={design.depth}
                  disabled={!!busy}
                  onCheckedChange={(value) =>
                    change({ design: togglePortrait(design, value === true) })
                  }
                />
                标题置于人像后
              </label>
            )}
          </div>
          <div className="cm-tools">
            <Button
              size="icon-md"
              variant="ghost"
              aria-label="加入素材库"
              title="加入素材库"
              disabled={!!busy}
              onClick={() => publish(true)}
            >
              <Icon name="library" />
            </Button>
            <span className="cm-rule" />
            <Button
              className="cm-export"
              size="dense"
              title="导出 PNG"
              aria-label="导出 PNG"
              disabled={!!busy}
              onClick={() => publish(false)}
            >
              <Icon name="download" />
              <span className="cm-label">导出 PNG</span>
            </Button>
          </div>
        </div>
      )}
      <div className="cm-workspace">
        <div
          className="cm-stage"
          onPointerDownCapture={() => {
            pressing.current = true;
          }}
          onPointerUpCapture={release}
          onPointerCancelCapture={release}
          onLostPointerCapture={release}
        >
          {photo ? (
            <div
              className="cm-art"
              style={{
                aspectRatio: w / h,
                maxWidth: "calc(100cqh * " + w / h + ")",
                pointerEvents: busy ? "none" : "auto",
              }}
            >
              <Player
                model={model}
                editable={{ mode: "element" }}
                onChange={updateModel}
                onSelectionChange={(next) => {
                  if (pressing.current) pending.current = next;
                  else {
                    setSelection(next);
                    if (next) setCollapsed(false);
                  }
                }}
              />
            </div>
          ) : (
            <div className="cm-empty">
              <strong>从时间线选一帧</strong>
              <span>移动播放头指定画面，或让 AI 选帧并设计</span>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={takeFrame}>
                <Icon name="frame" />
                取当前帧
              </Button>
            </div>
          )}
          {(busy || message) && (
            <div className="cm-note" role="status" data-error={failed}>
              {busy || message}
              {failed && !busy && (
                <Button variant="ghost" size="dense" onClick={() => setMessage("")}>
                  关闭
                </Button>
              )}
            </div>
          )}
        </div>
        {selected?.type === "motion-graphic" &&
          selection &&
          (selection.elementKind === "html-text" || selection.elementKind === "svg-text") &&
          (collapsed ? (
            <Button
              className="cm-reopen"
              variant="outline"
              size="dense"
              onClick={() => setCollapsed(false)}
            >
              文字属性
            </Button>
          ) : (
            <Inspector
              key={selection.itemId + selection.address}
              selection={selection}
              item={selected}
              disabled={!!busy}
              close={() => setCollapsed(true)}
              end={() => dispatch({ type: "end" })}
              update={(patch, group) => {
                const item = withStyle(selected, selection, patch);
                if (item === selected) return;
                const next = { ...timeline, items: { ...timeline.items, [item.id]: item } };
                updateModel(
                  { ...model, timelines: { ...model.timelines, [timeline.id]: next } },
                  group && JSON.stringify([item.id, selection.address, group]),
                );
              }}
            />
          ))}
      </div>
      <form
        className="cm-prompt"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !preparing) createDesign();
        }}
      >
        <input
          type="file"
          hidden
          multiple
          ref={picker}
          accept={referenceTypes}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void attach(files);
          }}
        />
        <Button
          type="button"
          size="icon-md"
          variant="ghost"
          aria-label="添加参考图"
          title="添加参考图，也可以直接粘贴图片"
          disabled={!!busy || preparing || references.length >= referenceLimit}
          onClick={() => picker.current?.click()}
        >
          <Icon name="image" />
        </Button>
        {references.map((image, i) => (
          <div className="cm-reference" key={image}>
            <img src={image} alt={"参考图 " + (i + 1)} />
            <button
              type="button"
              aria-label={"移除参考图 " + (i + 1)}
              title="移除参考图"
              disabled={!!busy}
              onClick={() => setReferences((list) => list.filter((url) => url !== image))}
            >
              <Icon name="close" />
            </button>
          </div>
        ))}
        <Input
          aria-label="设计要求"
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files).filter((f) =>
              f.type.startsWith("image/"),
            );
            if (!files.length) return;
            e.preventDefault();
            e.stopPropagation();
            void attach(files);
          }}
          placeholder={
            preparing
              ? "正在处理参考图…"
              : references.length
                ? "想参考哪些细节？"
                : "描述想要的封面，或粘贴参考图…"
          }
          value={direction}
          maxLength={600}
          disabled={!!busy}
          onChange={(e) => setDirection(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
          }}
        />
        {busy && job.current ? (
          <Button type="button" size="compact" variant="ghost" onClick={() => job.current?.abort()}>
            <Icon name="stop" />
            停止
          </Button>
        ) : (
          <Button
            type="submit"
            size="compact"
            variant="ghost"
            data-primary={!photo || !hasWords}
            disabled={!!busy || preparing}
            title="新建项目 AI 会话，读取候选画面和参考图并设计封面"
          >
            <Icon name="sparkle" />
            {action}
          </Button>
        )}
      </form>
    </section>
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
