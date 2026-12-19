import assert from "node:assert/strict";
import { test } from "node:test";
import { along, cameraPath, focuses, layout, pointerAt } from "../pages/camera.js";
const view = { width: 1280, height: 720 };
const click = (t, x, y, w = 100, h = 40) => ({ type: "focus", t, end: t, x, y, w, h });

test("the pointer starts and ends exactly where it should", () => {
  const m = { t0: 1, t1: 2, x0: 10, y0: 20, x1: 500, y1: 300, kind: "pointer" };
  assert.deepEqual(along(m, 0), { x: 10, y: 20 });
  const end = along(m, 1); assert.ok(Math.abs(end.x - 500) < 1e-6 && Math.abs(end.y - 300) < 1e-6);
  assert.equal(pointerAt([m], 0).x, 10); assert.equal(pointerAt([m], 1.5).kind, "default"); assert.equal(pointerAt([m], 3).kind, "pointer"); assert.equal(pointerAt([], 3), null);
});
test("close actions keep the camera in, a quiet stretch brings it out", () => {
  const near = focuses([click(2, 100, 100), click(3.5, 900, 500)], view, view); assert.deepEqual(near.map((f) => f.zoom > 1), [false, true, true, false]);
  const far = focuses([click(2, 100, 100), click(12, 900, 500)], view, view); assert.deepEqual(far.map((f) => f.zoom > 1), [false, true, false, true, false]);
  assert.deepEqual(focuses([click(2, 0, 0, 1280, 700)], view, view).map((f) => f.zoom), [1], "nothing to gain from a huge element");
});
test("the camera never shows past the page, in any format", () => {
  for (const format of ["landscape", "vertical", "square"]) for (const captions of [true, false]) for (const v of [view, { width: 390, height: 844 }]) {
    const L = layout(format, v, "browser", captions), path = cameraPath(focuses([click(1, v.width - 40, v.height - 20, 40, 20), click(2.5, 0, 0, 30, 20)], v, L.crop), v, L.crop, 5, 60);
    assert.equal(path.length, 300); assert.ok(L.x >= 0 && L.y >= 0 && L.x + L.width <= L.W && L.y + L.height <= L.H, format);
    for (const c of path) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= v.width + 1e-6 && c.y + c.h <= v.height + 1e-6 && Number.isFinite(c.zoom));
    assert.ok(Math.abs(L.width / L.height - L.crop.width / L.crop.height) < 0.01, "not stretched");
  }
});
