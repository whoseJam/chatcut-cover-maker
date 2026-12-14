import test from "node:test";
import assert from "node:assert/strict";
import { history } from "../src/history.ts";
import { score, candidates } from "../src/frames.ts";
import { buildModel, initialEdit, readEdit, sizes, timelineId } from "../src/model.ts";
test("typing coalesces by gesture, later edits discard redo", () => {
  let state = { past: [], future: [], current: "" };
  const edit = (value) => {
    state = history(state, { type: "edit", group: "title", value });
  };
  edit("a");
  edit("ab");
  state = history(state, { type: "end" });
  edit("abc");
  state = history(state, { type: "undo" });
  assert.equal(state.current, "ab");
  assert.equal(history(state, { type: "redo" }).current, "abc");
  edit("x");
  assert.deepEqual(state.future, []);
  assert.equal(history(state, { type: "undo" }).current, "ab");
});
test("sample frames are unique, in bounds, and empty for an empty timeline", () => {
  for (const count of [0, 1, 2, 6, 10000]) {
    const frames = candidates(count);
    assert.equal(new Set(frames).size, frames.length);
    assert.ok(frames.every((n) => n >= 0 && n < count));
    assert.equal(frames.length, Math.min(5, count));
  }
});
test("score rejects blank or clipped frames in favor of detail", () => {
  const rgba = (l) => new Uint8ClampedArray(l.flatMap((v) => [v, v, v, 255]));
  const detailed = score(rgba([60, 160, 160, 60]), 2);
  for (const v of [0, 128, 255]) assert.ok(detailed > score(rgba([v, v, v, v]), 2));
});
for (const ratio of Object.keys(sizes)) {
  test("independent draft round-trips native edits at " + ratio, () => {
    const base = Object.freeze({ projectId: "test", schemaVersion: 70 });
    const background = Object.freeze({ type: "image", id: "frame" });
    const edit = initialEdit(ratio, { title: "你好 <video>", subtitle: "", tag: "Episode 1" });
    const m = buildModel(base, "Cover.tsx", { ratio, layout: "大字", background, edit });
    const t = m.timelines[timelineId];
    assert.deepEqual(Object.keys(m.timelines), [timelineId]);
    assert.equal(m.state.timelineId, timelineId);
    assert.deepEqual([t.compositionWidth, t.compositionHeight], sizes[ratio]);
    const item = t.items[t.videoTracks[0].items[0]];
    assert.equal(m.assets[item.propertyOverrides.photo], background);
    assert.deepEqual(readEdit(m), edit);
    item.propertyOverrides.title = "修改";
    assert.equal(readEdit(m).propertyOverrides.title, "修改");
    assert.equal(edit.propertyOverrides.title, "你好 <video>");
  });
}

import { cleanFrameModel } from "../src/model.ts";
test("clean capture only removes overlays in the active copy", () => {
  const timeline = {
    captionSettings: { enabled: true },
    videoTracks: [{ items: ["t"] }, { items: ["v", "t"] }, { items: ["g"] }],
    items: { v: { type: "video" }, t: { type: "text" }, g: { type: "motion-graphic" } },
  };
  const input = { state: { timelineId: "a" }, timelines: { a: timeline, b: timeline } };
  const original = structuredClone(input);
  const { a, b } = cleanFrameModel(input).timelines;
  assert.equal(a.captionSettings.enabled, false);
  assert.deepEqual(
    a.videoTracks.map((track) => !!track.hidden),
    [true, false, true],
  );
  assert.equal(b, timeline);
  assert.deepEqual(input, original);
});
