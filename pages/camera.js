// Where the camera looks and where the pointer is, at any moment. Pure functions: tested in Node, used in the browser.

export const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Pointer path between two points: a slight arc, like a hand. `p` goes from 0 to 1. */
export function along(m, p) {
  const e = ease(clamp(p, 0, 1)), dx = m.x1 - m.x0, dy = m.y1 - m.y0, bend = Math.sin(e * Math.PI) * 0.08;
  return { x: m.x0 + dx * e - dy * bend, y: m.y0 + dy * e + dx * bend };
}
export function pointerAt(moves, t) {
  let at = null;
  for (const m of moves) { if (t < m.t0) break; at = along(m, (t - m.t0) / Math.max(0.001, m.t1 - m.t0)); at.kind = t >= m.t1 - 0.04 ? m.kind : "default"; }
  return at ?? (moves[0] ? { x: moves[0].x0, y: moves[0].y0, kind: "default" } : null);
}

/**
 * What to look at over time, from what was done. Each focus is { t, x, y, zoom } and holds until the next one.
 * Actions close together keep the camera in and pan between them; a quiet stretch brings it back out.
 */
export function focuses(events, view, crop, { zoom = 1.8, lead = 0.55, hold = 1.3, join = 1.6 } = {}) {
  const narrow = crop.width < view.width, first = events.find((e) => e.type === "focus");
  // in a narrow crop, "out" stays over the part of the page where things happen
  const centre = { x: narrow && first ? first.x + first.w / 2 : view.width / 2, y: view.height / 2, zoom: 1 }, out = [{ t: 0, ...centre }];
  let until = 0;
  for (const e of events) {
    if (e.type === "wide") { if (until > e.t) until = e.t; continue; }
    if (e.type !== "focus") continue;
    const start = Math.max(0, e.t - lead), wanted = Math.max(1, Math.min(zoom, (crop.width * (narrow ? 0.88 : 0.6)) / Math.max(40, e.w), (crop.height * 0.6) / Math.max(20, e.h)));
    if (until && start - until > join) out.push({ t: until, ...centre });
    // a narrow crop has to follow the action even when there is no room to get closer
    if (narrow) centre.x = e.x + e.w / 2;
    if (wanted > 1.12 || narrow) { out.push({ t: start, x: e.x + e.w / 2, y: e.y + e.h / 2, zoom: wanted }); until = e.end + hold; }
    else if (until) { out.push({ t: start, ...centre }); until = 0; }
  }
  // a "wide" after the last focus has already shortened `until`
  if (until) out.push({ t: until, ...centre });
  return out.sort((a, b) => a.t - b.t);
}

/** The camera at every output frame: a critically damped spring that chases the focus. Never shows past the page edge. */
export function cameraPath(list, view, crop, duration, fps, speed = 6.5) {
  const n = Math.max(1, Math.ceil(duration * fps)), dt = 1 / fps, path = new Array(n);
  const s = { x: list[0].x, y: list[0].y, z: Math.log(list[0].zoom), vx: 0, vy: 0, vz: 0 };
  let k = 0;
  const step = (v, vel, to) => { const a = speed * speed * (to - v) - 2 * speed * vel; vel += a * dt; return [v + vel * dt, vel]; };
  for (let i = 0; i < n; i++) {
    while (k + 1 < list.length && list[k + 1].t <= i * dt) k++;
    [s.x, s.vx] = step(s.x, s.vx, list[k].x); [s.y, s.vy] = step(s.y, s.vy, list[k].y); [s.z, s.vz] = step(s.z, s.vz, Math.log(list[k].zoom));
    const zoom = Math.max(1, Math.exp(s.z)), w = crop.width / zoom, h = crop.height / zoom;
    path[i] = { zoom, w, h, x: clamp(s.x - w / 2, 0, view.width - w), y: clamp(s.y - h / 2, 0, view.height - h) };
  }
  return path;
}

/** Where the page goes inside the video for each format. */
export function layout(format, view, frame, captions) {
  const [W, H] = { landscape: [1920, 1080], vertical: [1080, 1920], square: [1080, 1080] }[format], tall = view.height > view.width, bar = frame === "browser" && !tall ? Math.round(W > H ? 44 : 40) : 0;
  let width, height, crop = { width: view.width, height: view.height };
  if (tall) { height = H * ((format === "vertical" ? 0.86 : 0.88) - (captions ? 0.08 : 0)); width = (height * view.width) / view.height; if (width > W * 0.88) { width = W * 0.88; height = (width * view.height) / view.width; } }
  else if (format === "landscape") { const s = Math.min((W * 0.88) / view.width, (H * (captions ? 0.8 : 0.88) - bar) / view.height); width = view.width * s; height = view.height * s; }
  else {
    // a wide page in a tall video: keep the full height of the page and follow the action sideways
    width = W * 0.92; height = format === "vertical" ? width * 1.06 : W * 0.92 - bar;
    const ratio = width / height; crop = view.width / view.height > ratio ? { width: view.height * ratio, height: view.height } : { width: view.width, height: view.width / ratio };
  }
  const total = height + bar, y = (H - total) / 2 - (!captions ? 0 : tall ? H * 0.045 : format === "vertical" ? 90 : format === "landscape" ? 46 : 0);
  return { W, H, bar, crop, x: (W - width) / 2, y: y + bar, width, height, phone: tall };
}
