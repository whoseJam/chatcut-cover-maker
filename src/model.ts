import type { Design, Layer } from "./design";
import type { MemoryProjectModel as Model } from "@chatcut/plugin";
export type { Model };
export const sizes = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as const;
export type Ratio = keyof typeof sizes;
export const layouts = ["大字", "画报", "留白"] as const;
export type Layout = (typeof layouts)[number];
type TextValues = Record<"title" | "subtitle" | "tag", string>;
export type Asset = Model["assets"][string];
export type Photo = Extract<Asset, { type: "image" }>;
type Timeline = Model["timelines"][string];
export type Graphic = Extract<Timeline["items"][string], { type: "motion-graphic" }>;
export type Edit = Pick<Graphic, "transform" | "attributeOverrides" | "propertyOverrides">;
export type Draft = {
  background: Photo | null;
  ratio: Ratio;
  layout?: Layout;
  design?: Design;
  edit?: Edit;
};
export type Base = Pick<Model, "projectId" | "schemaVersion" | "cacheDirectory">;
export type Setup = {
  base: Base;
  source: string;
  legacy: string;
  projectName: string;
  draft: Draft;
  revision: string;
};
export const timelineId = "b90ef9c1-e738-4c71-a82b-72740b19a3a0";
const itemId = "c843cd6d-a351-4664-9d0c-bb7396dcb1ec";
const trackId = "042c6422-b1be-4af3-b79a-2c922818ae66";
const assetId = "aab5af57-935b-4f97-b900-0f755859d7e6";
export function initialEdit(ratio: Ratio, values: TextValues): Edit {
  const [width, height] = sizes[ratio];
  return {
    transform: { enabled: true, left: 0, top: 0, width, height, rotation: 0 },
    attributeOverrides: null,
    propertyOverrides: { ...values, accent: "#ffdb54" },
  };
}
export function readEdit(model: Model): Edit {
  const item = model.timelines[timelineId].items[itemId];
  if (item.type !== "motion-graphic") throw Error("封面图层已失效");
  const { title, subtitle, tag, accent } = item.propertyOverrides ?? {};
  return {
    attributeOverrides: item.attributeOverrides,
    transform: item.transform,
    propertyOverrides: { title, subtitle, tag, accent },
  };
}
export function buildModel(base: Base, source: string, draft: Draft): Model {
  const { background, ratio } = draft;
  const layout = draft.layout ?? "";
  const edit = draft.edit ?? initialEdit(ratio, { title: "", tag: "", subtitle: "" });
  const [width, height] = sizes[ratio];
  const { projectId } = base;
  const name = "封面";
  const props = { ...edit.propertyOverrides, width: String(width), height: String(height), layout };
  const asset: Extract<Asset, { type: "motion-graphic" }> = {
    type: "motion-graphic",
    runtime: "remotion",
    id: assetId,
    projectId,
    path: source,
    width,
    height,
    name,
    description: "",
    duration: 2000000 as Extract<Asset, { type: "motion-graphic" }>["duration"],
    hidden: false,
    folderId: null,
    sortOrder: 0,
    properties: [
      ...Object.entries(props).map(([key, value]) => ({
        key,
        label: key,
        type: "text" as const,
        defaultValue: String(value),
      })),
      ...(background
        ? [{ type: "image" as const, key: "photo", label: "画面", defaultValue: background.id }]
        : []),
    ],
  };
  const graphic: Graphic = {
    ...edit,
    id: itemId,
    type: "motion-graphic",
    assetId,
    keepAspectRatio: true,
    playbackRate: 1,
    startFrame: 0 as Graphic["startFrame"],
    durationFrames: 60 as Graphic["durationFrames"],
    fadeInDurationFrames: 0 as Graphic["fadeInDurationFrames"],
    fadeOutDurationFrames: 0 as Graphic["fadeOutDurationFrames"],
    composite: { enabled: true, opacity: 1, blendingMode: "normal", borderRadius: 0 },
    crop: { enabled: false, left: 0, right: 0, top: 0, bottom: 0 },
    propertyOverrides: { ...props, ...(background ? { photo: background.id } : {}) },
  };
  const timeline: Timeline = {
    id: timelineId,
    projectId,
    name,
    type: "timeline",
    order: 0,
    hidden: false,
    compositionWidth: width,
    compositionHeight: height,
    originalAspectRatio: width / height,
    smoothAudioCuts: false,
    videoTracks: [],
    items: {},
    audioTracks: [],
    audioEffects: [],
    audioTransitions: [],
    pixelEffects: [],
    pixelTransitions: [],
    markers: [],
    captionTracks: [],
    captionSettings: null,
    relations: [],
  };
  const track: Timeline["videoTracks"][number] = {
    id: trackId,
    name: "封面",
    type: "video",
    hidden: false,
    locked: false,
    muted: false,
    items: [itemId],
  };
  const assets: Model["assets"] = background ? { [background.id]: background } : {};
  if (!draft.design) {
    assets[asset.id] = asset;
    timeline.videoTracks.push(track);
    timeline.items[itemId] = graphic;
  } else if (background) {
    composeLayers(timeline, assets, track, asset, graphic, draft.design, background);
  }
  return {
    ...base,
    frameRate: 30,
    name,
    description: null,
    readOnly: false,
    assets,
    folders: {},
    timelines: { [timelineId]: timeline },
    transcriptionAssets: [],
    transcriptionSpeakers: [],
    nextTranscriptionSpeakerId: 1,
    state: {
      timelineId,
      activeCaptionCardId: null,
      activeCaptionTrackId: null,
      interactionMode: "trim",
      isSnappingEnabled: true,
      selectedItemIds: [],
      selectedEffectIds: [],
      selectedTransitionId: null,
      selectedGap: null,
      timelineHeight: 300,
      zone: null,
    },
  };
}

// Hide overlay-only tracks in a temporary capture model. Mixed tracks remain
// visible so stripping a title can never drop an ordinary video on that track.
export function cleanFrameModel(project: Model): Model {
  const id = project.state.timelineId;
  const timeline = project.timelines[id];
  if (!timeline) throw Error("请先打开时间线");
  const graphics = (track: Timeline["videoTracks"][number]) =>
    track.items.length > 0 &&
    track.items.every((key) => {
      const item = timeline.items[key];
      return item?.type === "motion-graphic" || item?.type === "text";
    });
  const hasPicture = timeline.videoTracks.some(
    (track) => !track.hidden && track.items.length && !graphics(track),
  );
  const videoTracks = timeline.videoTracks.map((track) =>
    hasPicture && graphics(track) ? { ...track, hidden: true } : track,
  );
  const capture = {
    ...timeline,
    videoTracks,
    captionSettings: { ...timeline.captionSettings, enabled: false },
  };
  return { ...project, timelines: { ...project.timelines, [id]: capture } };
}

function lettering(layer: Layer, w: number, h: number) {
  // Reserve room for each explicit line, including tracking and CJK glyphs.
  const lines = layer.text.split("\n");
  const units = Math.max(
    1,
    ...lines.map((line) =>
      Array.from(line).reduce((n, c) => n + (/[ -~]/.test(c) ? 0.71 : 1) + layer.tracking, 0),
    ),
  );
  const fontSize = Math.max(
    1,
    Math.floor(
      Math.min(
        (Math.min(w, h) * layer.size) / 100,
        (w * layer.width * 0.0099) / units,
        ((100 - layer.y) * h) / 125 / lines.length,
      ),
    ),
  );
  const family = {
    sans: "PingFang SC, Microsoft YaHei, sans-serif",
    serif: "Songti SC, SimSun, serif",
    mono: "Menlo, Consolas, monospace",
  };
  return {
    width: Math.round((w * layer.width) / 100),
    fontFamily: family[layer.font],
    fontSize,
    fontWeight: layer.weight,
    color: layer.color,
    backgroundColor: layer.fill,
    textAlign: layer.align,
    letterSpacing: layer.tracking * fontSize,
    textShadow: layer.shadow
      ? "0 2px " + Math.round(fontSize * 0.12) + "px rgba(0,0,0,.65)"
      : "none",
  };
}

export function coverText(draft: Draft): string[] {
  if (draft.design) {
    const { layers, edits } = draft.design;
    return layers.map((layer, i) => String(edits[i]?.propertyOverrides?.title ?? layer.text));
  }
  const text = draft.edit?.propertyOverrides;
  return [text?.title, text?.subtitle, text?.tag].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
}

function layerSize(layer: Layer, w: number, h: number) {
  const style = lettering(layer, w, h);
  const height = Math.min(h, Math.ceil(style.fontSize * 1.25 * layer.text.split("\n").length));
  return { style, height };
}

export function reframe(draft: Draft, ratio: Ratio): Draft {
  if (draft.ratio === ratio) return draft;
  const [oldW, oldH] = sizes[draft.ratio];
  const [w, h] = sizes[ratio];
  const sx = w / oldW, sy = h / oldH;
  function resize(edit: Edit, layer?: Layer): Edit {
    const t = edit.transform;
    const overrides = edit.attributeOverrides && structuredClone(edit.attributeOverrides);
    for (const target of Object.values(overrides?.targets ?? {})) {
      const transform = target.transform;
      if (transform?.translate) {
        const [x, y] = transform.translate;
        transform.translate = [x * sx, y * sy];
      }
    }
    // Use the same type metrics as the renderer so switching orientation
    // preserves manual scaling without stretching the lettering.
    const before = layer && layerSize(layer, oldW, oldH);
    const after = layer && layerSize(layer, w, h);
    return {
      ...edit,
      attributeOverrides: overrides,
      transform: {
        ...t,
        left: t.left * sx,
        top: t.top * sy,
        width: after && before ? (t.width / before.style.width) * after.style.width : t.width * sx,
        height: after && before ? (t.height / before.height) * after.height : t.height * sy,
      },
    };
  }
  const { design, edit } = draft;
  if (!design) return { ...draft, ratio, edit: edit && resize(edit) };
  const text = coverText(draft);
  const edits = design.layers.map((layer, i) => {
    const current = design.edits[i];
    return current ? resize(current, { ...layer, text: text[i] }) : null;
  });
  return { ...draft, ratio, design: { ...design, edits } };
}

const uid = (n: number) => "40ba8c61-ec31-412c-a0b0-" + String(n).padStart(12, "0");
export function readDesign(model: Model, design: Design): Design {
  const items = model.timelines[timelineId].items;
  return {
    ...design,
    edits: design.layers.map((_, i) => {
      const item = items[uid(i)];
      if (item?.type !== "motion-graphic") throw Error("文字图层已失效");
      return {
        transform: item.transform,
        attributeOverrides: item.attributeOverrides,
        propertyOverrides: { title: String(item.propertyOverrides?.title ?? "") },
      };
    }),
  };
}

function composeLayers(
  tl: Timeline,
  assets: Model["assets"],
  track: Timeline["videoTracks"][number],
  asset: Extract<Asset, { type: "motion-graphic" }>,
  graphic: Graphic,
  design: Design,
  background: Photo,
) {
  const { compositionWidth: w, compositionHeight: h } = tl;
  const scale = Math.max(w / background.width, h / background.height);
  const width = Math.round(background.width * scale),
    height = Math.round(background.height * scale);
  const {
    startFrame,
    durationFrames,
    fadeInDurationFrames,
    fadeOutDurationFrames,
    composite,
    crop,
  } = graphic;
  const image = {
    type: "image" as const,
    assetId: background.id,
    keepAspectRatio: true,
    startFrame,
    durationFrames,
    fadeInDurationFrames,
    fadeOutDurationFrames,
    composite,
    crop,
    transform: {
      enabled: true,
      width,
      height,
      left: (w - width) / 2,
      top: (h - height) / 2,
      rotation: 0,
    },
  };

  function add(item: Timeline["items"][string], name: string) {
    tl.items[item.id] = item;
    tl.videoTracks.push({
      ...track,
      id: uid(100 + tl.videoTracks.length),
      locked: item.type === "image",
      items: [item.id],
      name,
    });
  }
  add({ ...image, id: uid(10) }, "底图");
  const draw = (layer: Layer, i: number) => {
    const edit = design.edits[i];
    const title = String(edit?.propertyOverrides?.title ?? layer.text);
    const { style, height } = layerSize({ ...layer, text: title }, w, h);
    const id = uid(20 + i);
    const props = { title, style: JSON.stringify(style) };
    assets[id] = {
      ...asset,
      id,
      width: style.width,
      height,
      properties: Object.entries(props).map(([key, defaultValue]) => ({
        key,
        label: key,
        type: "text",
        defaultValue,
      })),
    };
    add(
      {
        ...graphic,
        id: uid(i),
        assetId: id,
        transform: edit?.transform ?? {
          enabled: true,
          width: style.width,
          height,
          left: Math.round((layer.x * w) / 100),
          top: Math.round((layer.y * h) / 100),
          rotation: layer.angle,
        },
        attributeOverrides: edit?.attributeOverrides ?? null,
        propertyOverrides: props,
      },
      props.title,
    );
  };
  design.layers.forEach((l, i) => {
    if (l.behind) draw(l, i);
  });
  if (design.depth && design.layers.some((l) => l.behind)) {
    // Flux resolves a portrait mask on the image to its native portrait-matte capability.
    add(
      {
        ...image,
        id: uid(11),
        mask: {
          enabled: true,
          mode: "set",
          transparency: 0,
          alphaProcessing: "none",
          paintCorrections: [],
          masks: [
            {
              id: uid(12),
              enabled: true,
              kind: "portrait",
              operation: "union",
              invert: false,
              startFrame,
              durationFrames,
              parameters: { feather: 0, matteOffset: 0 },
            },
          ],
          stroke: {
            style: "none",
            color: "#ffffff",
            width: 4,
            placement: 4,
            dashLength: 12,
            dashGap: 8,
            dashOffset: 0,
          },
        },
      },
      "人像",
    );
  }
  design.layers.forEach((l, i) => {
    if (!l.behind) draw(l, i);
  });
}

export function togglePortrait(design: Design, depth: boolean): Design {
  if (!depth || design.layers.some((layer) => layer.behind)) return { ...design, depth };
  const largest = design.layers.reduce(
    (best, layer, i) => (layer.size > design.layers[best].size ? i : best),
    0,
  );
  return {
    ...design,
    depth,
    layers: design.layers.map((l, i) => ({ ...l, behind: i === largest })),
  };
}
