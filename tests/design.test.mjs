import test from "node:test";
import assert from "node:assert/strict";
import { buildModel, coverText, readDesign, reframe, timelineId, togglePortrait } from "../src/model.ts";
import { brief, parseReply } from "../src/design.ts";
import { waitForDesign, designWithAgent } from "../src/agent.ts";
const photo = { id: "photo", type: "image", width: 608, height: 1080, path: "/project/frame.png" };
const layer = {
  x: 3,
  y: 20,
  width: 94,
  size: 27,
  text: "咖啡豆",
  color: "#ffde86",
  font: "sans",
  weight: 900,
  shadow: false,
  fill: "transparent",
  tracking: 0,
  angle: 0,
  align: "center",
  behind: true,
};
const design = {
  depth: true,
  edits: [],
  layers: [layer, { ...layer, behind: false, text: "第一包怎么选？", y: 72, size: 9 }],
};
function render(value) {
  return buildModel({ projectId: "p" }, "Layers.tsx", {
    background: photo,
    ratio: "9:16",
    design: value,
  });
}
test("portrait cutout uses identical framing between editable rear and front layers", () => {
  const m = render(design);
  const t = m.timelines[timelineId];
  const [back, title, cut, sub] = t.videoTracks.map((track) => t.items[track.items[0]]);
  assert.deepEqual(
    t.videoTracks.map((v) => v.locked),
    [true, false, true, false],
  );
  assert.deepEqual(back.transform, cut.transform);
  assert.equal(cut.mask.masks[0].kind, "portrait");
  assert.equal(cut.assetId, back.assetId);
  assert.equal(title.propertyOverrides.title, "咖啡豆");
  assert.equal(sub.propertyOverrides.title, "第一包怎么选？");
  title.propertyOverrides.title = "换个标题";
  sub.transform.left = 123;
  const updated = readDesign(m, design);
  const after = render(togglePortrait(updated, false)).timelines[timelineId];
  assert.equal(after.videoTracks.length, 3);
  assert.equal(after.items[title.id].propertyOverrides.title, "换个标题");
  assert.equal(after.items[sub.id].transform.left, 123);
  assert.equal(design.layers[0].text, "咖啡豆");
});
test("a manual depth toggle picks the largest type when there is no rear layer", () => {
  const layers = [
    { ...layer, behind: false, size: 5 },
    { ...layer, behind: false },
  ];
  assert.deepEqual(
    togglePortrait({ ...design, layers }, true).layers.map((l) => l.behind),
    [false, true],
  );
});
test("only frame paths and design intent enter the prompt, code is not executed", () => {
  const text = brief([photo], "9:16", "选豆", "留白");
  assert.match(text, /选豆/);
  assert.match(text, /留白/);
  assert.match(text, /frame.png/);
  assert.deepEqual(parseReply('Here\n```json\n{"choice":2}\n```'), { choice: 2 });
  assert.throws(() => parseReply('alert("oops")'));
});
test("waits until streaming finishes and releases listener", async () => {
  let s = { running: true, messages: [] },
    notify;
  const promise = waitForDesign(
    {
      getSnapshot: () => s,
      subscribe(fn) {
        notify = fn;
        return () => {
          notify = null;
        };
      },
    },
    new AbortController().signal,
  );
  s.messages = [{ role: "assistant", blocks: [{ type: "text", text: "partial" }] }];
  notify();
  s.running = false;
  s.messages[0].blocks[0].text = "complete";
  notify();
  assert.equal(await promise, "complete");
  assert.equal(notify, null);
});
test("stopping cancels only the session created for this design", async () => {
  const c = new AbortController();
  let cancelled = false;
  const session = {
    prompt: async () => ({ ok: true }),
    cancel: async () => {
      cancelled = true;
    },
    getSnapshot: () => ({ running: true, messages: [] }),
    subscribe() {
      queueMicrotask(() => c.abort());
      return () => {};
    },
  };
  const sessions = {
    create: async () => "new",
    using(id, opts, fn) {
      assert.equal(id, "new");
      return fn({ ready: Promise.resolve({ session }) });
    },
  };
  await assert.rejects(designWithAgent(sessions, "brief", c.signal), /已停止/);
  assert(cancelled);
});

test("style references stay separate from candidate cover frames", () => {
  const refs = ["/project/reference.jpg"];
  const prompt = brief([photo], "9:16", "选豆", "留白", refs);
  const data = JSON.parse(prompt.split("\n")[1]);
  assert.deepEqual(data.images, [photo.path]);
  assert.deepEqual(data.styleReferences, refs);
});

test("reframe a manually edited landscape cover without stretching text or changing the original", () => {
  const initial = { background: photo, ratio: "16:9", design };
  const build = (draft) => buildModel({ projectId: "p" }, "Layers.tsx", draft);
  const wide = build(initial);
  const timeline = wide.timelines[timelineId];
  const title = timeline.items[timeline.videoTracks[1].items[0]];
  title.propertyOverrides.title = "保留文案";
  title.attributeOverrides = {
    sourceVersion: "one",
    targets: { heading: { transform: { translate: [192, 54], rotation: 5 } } },
  };
  const edited = { ...initial, design: readDesign(wide, design) };
  assert.equal(reframe(edited, "16:9"), edited);
  const portrait = reframe(edited, "9:16");
  const next = build(portrait).timelines[timelineId];
  assert.deepEqual([next.compositionWidth, next.compositionHeight], [1080, 1920]);
  const [back, text, cut] = next.videoTracks.map((track) => next.items[track.items[0]]);
  assert.deepEqual(back.transform, cut.transform);
  assert.equal(text.propertyOverrides.title, "保留文案");
  const delta = (item) => item.attributeOverrides.targets.heading.transform.translate;
  assert.deepEqual(delta(text), [108, 96]);
  assert.deepEqual(delta(title), [192, 54]);
  const natural = render({ ...design, layers: [{ ...layer, text: "保留文案" }] });
  const expected = natural.timelines[timelineId].items[text.id].transform;
  assert.equal(text.transform.height, expected.height);
  assert.equal(text.transform.width, expected.width);
  const square = build(reframe(portrait, "1:1")).timelines[timelineId];
  assert.deepEqual([square.compositionWidth, square.compositionHeight], [1080, 1080]);
  const prompt = brief([photo], "16:9", "选豆", "改成竖屏", [], coverText(edited));
  const context = JSON.parse(prompt.split("\n")[1]);
  assert.equal(context.currentRatio, "16:9");
  assert.equal(context.currentText[0], "保留文案");
  assert.match(prompt, /9:16/);
});
