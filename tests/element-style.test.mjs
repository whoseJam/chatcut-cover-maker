import test from "node:test";
import assert from "node:assert/strict";
import { selectedStyle, withStyle } from "../src/element-style.ts";

const selection = {
  sourceVersion: "v1",
  itemId: "layer",
  address: "heading",
  styleProperties: { supported: ["color", "fontSize"] },
};
const item = {
  id: "layer",
  attributeOverrides: {
    sourceVersion: "v1",
    targets: {
      heading: { text: "标题", transform: { translate: [2, 4] }, style: { fontSize: 100 } },
      caption: { style: { color: "#ffffff" } },
    },
  },
};
test("editing a selected style preserves transforms, text, siblings and the undo snapshot", () => {
  const modified = withStyle(item, selection, { color: "#901212" });
  assert.deepEqual(selectedStyle(item, selection), { fontSize: 100 });
  assert.deepEqual(selectedStyle(modified, selection), { fontSize: 100, color: "#901212" });
  const { heading, caption } = modified.attributeOverrides.targets;
  assert.equal(heading.text, "标题");
  assert.deepEqual(heading.transform.translate, [2, 4]);
  assert.equal(caption, item.attributeOverrides.targets.caption);
});
test("only supported properties on the selected item are changed", () => {
  assert.equal(withStyle(item, selection, { fill: "#eeeeee" }), item);
  assert.equal(withStyle(item, { ...selection, itemId: "other" }, { fontSize: 32 }), item);
});
test("a new graphic source never inherits stale addresses", () => {
  const current = { ...selection, sourceVersion: "v2" };
  assert.deepEqual(selectedStyle(item, current), {});
  assert.deepEqual(withStyle(item, current, { fontSize: 32 }).attributeOverrides, {
    sourceVersion: "v2",
    targets: { heading: { style: { fontSize: 32 } } },
  });
});
