import type { MemoryProjectModel as Model } from "@chatcut/plugin";
export type { Model };
export const sizes = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] } as const;
export type Ratio = keyof typeof sizes;
export const layouts = ["大字", "画报", "留白"] as const;
export type Layout = (typeof layouts)[number];
export const fields = { tag: "眉题", title: "主标题", subtitle: "副标题" };
export type TextKey = keyof typeof fields;
export type TextValues = Record<TextKey, string>;
export type Asset = Model["assets"][string];
export type Photo = Extract<Asset, { type: "image" }>;
type Timeline = Model["timelines"][string];
export type Graphic = Extract<Timeline["items"][string], { type: "motion-graphic" }>;
export type Edit = Pick<Graphic, "transform" | "attributeOverrides" | "propertyOverrides">;
export type Draft = { background: Photo | null; ratio: Ratio; layout: Layout; edit: Edit };
export type Base = Pick<Model, "projectId" | "schemaVersion" | "cacheDirectory">;
export type Setup = { base: Base; source: string; draft: Draft; revision: string };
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
  const { background, ratio, layout, edit } = draft;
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
    videoTracks: [
      {
        id: trackId,
        name: "封面",
        type: "video",
        hidden: false,
        locked: false,
        muted: false,
        items: [itemId],
      },
    ],
    items: { [itemId]: graphic },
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
  return {
    ...base,
    frameRate: 30,
    name,
    description: null,
    readOnly: false,
    assets: { [assetId]: asset, ...(background ? { [background.id]: background } : {}) },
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
