// Turns a take (video + what was done) into the finished demo. Runs in a hidden tab; everything is drawn on one canvas.
import { Input, UrlSource, ALL_FORMATS, VideoSampleSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource } from "./mediabunny.js";
import { cameraPath, focuses, layout, pointerAt } from "./camera.js";

const ARROW = new Path2D("M0 0v18.6l4.5-4.1 3 7.1 3.500-1.500-3-7h6.300z");
const HAND = new Path2D("M6.200 1.800C6.200.8 7 0 8 0s1.800.8 1.800 1.800v7l.3-.1c.3-.8 1-1.200 1.800-1.200.9 0 1.600.6 1.800 1.400.3-.4.8-.6 1.300-.6.9 0 1.700.7 1.800 1.600.2-.1.5-.2.8-.2 1 0 1.800.8 1.800 1.800v5.300c0 3.900-2.600 6.700-6.500 6.700h-1.400c-2.300 0-4-.9-5.300-2.700L.9 13.900c-.6-.9-.4-2 .4-2.600.8-.5 1.800-.4 2.500.3l2.400 2.600z");
const p = { done: 0, total: 1 };
window.progress = p;

function background(g, L, bg, image) {
  if (image) { const s = Math.max(L.W / image.width, L.H / image.height); g.drawImage(image, (L.W - image.width * s) / 2, (L.H - image.height * s) / 2, image.width * s, image.height * s); return; }
  if (bg.length > 1) { const f = g.createLinearGradient(0, 0, L.W, L.H); bg.forEach((c, i) => f.addColorStop(i / (bg.length - 1), c)); g.fillStyle = f; } else g.fillStyle = bg[0];
  g.fillRect(0, 0, L.W, L.H);
}
/** Background and window never move: drawn once. */
function scenery(L, o, image) {
  const c = new OffscreenCanvas(L.W, L.H), g = c.getContext("2d"), r = L.phone ? L.width * 0.1 : 14;
  background(g, L, o.background, image);
  if (o.frame === "none") return { c, r: 0 };
  const b = L.phone ? L.width * 0.028 : 0, x = L.x - b, y = L.y - L.bar - b, w = L.width + b * 2, h = L.height + L.bar + b * 2;
  g.save(); g.shadowColor = "rgb(0 0 0 / .34)"; g.shadowBlur = 70; g.shadowOffsetY = 28; g.fillStyle = L.phone ? "#111214" : "#f1f1f3"; g.beginPath(); g.roundRect(x, y, w, h, r + b); g.fill(); g.restore();
  if (L.bar) {
    const my = L.y - L.bar / 2; g.fillStyle = "#c6c7cc"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(L.x + 24 + i * 21, my, 6, 0, 7); g.fill(); }
    if (o.address) { const aw = Math.min(L.width * 0.5, 560); g.fillStyle = "#fff"; g.beginPath(); g.roundRect(L.x + (L.width - aw) / 2, my - 14, aw, 28, 8); g.fill(); g.fillStyle = "#6a6c74"; g.font = "500 15px system-ui, 'Segoe UI', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o.address, L.x + L.width / 2, my + 1, aw - 30); }
  }
  return { c, r };
}
function windowPath(g, L, r) { g.beginPath(); g.roundRect(L.x, L.y, L.width, L.height, L.bar ? [0, 0, r, r] : r); }
function pointer(g, at, x, y, size, press) {
  const s = size * (1 - 0.16 * press);
  g.save(); g.translate(x, y); g.shadowColor = "rgb(0 0 0 / .35)"; g.shadowBlur = 8 * size; g.shadowOffsetY = 3 * size;
  if (at.kind === "text") { g.scale(s, s); g.strokeStyle = "#fff"; g.lineWidth = 4.500; const bar = new Path2D("M-4-11h3l1 1 1-1h3M0-10v20M-4 11h3l1-1 1 1h3"); g.stroke(bar); g.shadowColor = "transparent"; g.strokeStyle = "#17181b"; g.lineWidth = 1.900; g.stroke(bar); }
  else { const hand = at.kind === "pointer", shape = hand ? HAND : ARROW; g.scale(s, s); if (hand) g.translate(-8, -1); g.lineJoin = "round"; g.strokeStyle = "#fff"; g.lineWidth = 3; g.stroke(shape); g.shadowColor = "transparent"; g.fillStyle = "#17181b"; g.fill(shape); }
  g.restore();
}
function wrap(g, text, max) { const out = []; let line = ""; for (const w of text.split(/\s+/)) { const n = line ? line + " " + w : w; if (line && g.measureText(n).width > max) { out.push(line); line = w; } else line = n; } return line ? [...out, line] : out; }
function caption(g, L, text, a) {
  const tall = L.H > L.W, size = tall ? 50 : 38, pad = size * 0.62;
  g.save(); g.globalAlpha = a; g.font = `650 ${size}px system-ui, 'Segoe UI', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  const lines = wrap(g, text, L.W * (tall ? 0.8 : 0.62)), lh = size * 1.28, w = Math.max(...lines.map((x) => g.measureText(x).width)) + pad * 2, h = lines.length * lh + pad * 1.1;
  const below = L.y + L.height, y = tall && !L.phone ? (below + L.H * 0.9) / 2 - h / 2 : L.W === L.H && !L.phone ? L.H - h - 34 : Math.min((below + L.H) / 2 - h / 2 + (L.phone ? L.width * 0.014 : 0), L.H - h - 12);
  g.translate(0, (1 - a) * 16); g.fillStyle = "rgb(20 21 24 / .92)"; g.beginPath(); g.roundRect((L.W - w) / 2, y, w, h, Math.min(h / 2, 26)); g.fill(); g.fillStyle = "#fff"; lines.forEach((x, i) => g.fillText(x, L.W / 2, y + h / 2 + (i - (lines.length - 1) / 2) * lh + 1)); g.restore();
}
const fade = (t, a, b, d = 0.25) => Math.max(0, Math.min(1, (t - a) / d, (b - t) / d));

window.render = async (take, o) => {
  const view = take.view, L = layout(o.format, view, o.frame, take.captions.length > 0 && o.captions), fps = o.fps, image = o.image ? await createImageBitmap(await (await fetch("./background")).blob()) : null, { c: back, r } = scenery(L, o, image);
  const input = new Input({ formats: ALL_FORMATS, source: new UrlSource("./take.mp4") }), track = await input.getPrimaryVideoTrack(), duration = take.duration, path = cameraPath(focuses(take.events, view, L.crop, { zoom: o.zoom }), view, L.crop, duration, fps), total = path.length;
  const canvas = new OffscreenCanvas(L.W, L.H), g = canvas.getContext("2d", { alpha: false, desynchronized: false });
  const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target }), out = new CanvasSource(canvas, { codec: "avc", bitrate: o.bitrate, keyFrameInterval: 2, latencyMode: "quality" });
  output.addVideoTrack(out, { frameRate: fps }); await output.start(); p.total = total;
  const samples = new VideoSampleSink(track).samples(), px = take.size[0] / view.width, moves = take.moves, clicks = take.events.filter((e) => e.type === "click"), marks = take.events.filter((e) => e.type === "mark");
  let now = (await samples.next()).value, next = (await samples.next()).value;
  const scale = (cam) => L.width / cam.w;
  const draw = (cam) => now.draw(g, cam.x * px, cam.y * px, cam.w * px, cam.h * px, L.x, L.y, L.width, L.height);
  for (let i = 0; i < total; i++) {
    const t = i / fps, cam = path[i];
    while (next && next.timestamp <= t + 0.001) { now.close(); now = next; next = (await samples.next()).value; }
    g.drawImage(back, 0, 0); g.save(); windowPath(g, L, r); g.clip(); g.imageSmoothingQuality = "high";
    // motion blur: average a few positions of the camera while it moves fast
    const before = path[Math.max(0, i - 1)], k = scale(cam), travel = Math.max(Math.abs(cam.x - before.x), Math.abs(cam.y - before.y), Math.abs(cam.w - before.w) / 2) * k, passes = o.blur && travel > 2 ? Math.min(20, 2 + Math.round(travel / 2)) : 1;
    for (let q = 0; q < passes; q++) { const f = passes === 1 ? 0 : (q / (passes - 1)) * 0.8; g.globalAlpha = 1 / (q + 1); draw({ x: cam.x + (before.x - cam.x) * f, y: cam.y + (before.y - cam.y) * f, w: cam.w + (before.w - cam.w) * f, h: cam.h + (before.h - cam.h) * f }); }
    g.globalAlpha = 1;
    const X = (x) => L.x + (x - cam.x) * k, Y = (y) => L.y + (y - cam.y) * k;
    for (const m of marks) { const a = fade(t, m.t, m.end); if (a) { g.save(); g.globalAlpha = a; g.fillStyle = "rgb(10 11 13 / .45)"; g.beginPath(); g.rect(L.x, L.y, L.width, L.height); const pad = 8 * k; g.roundRect(X(m.x) - pad, Y(m.y) - pad, m.w * k + pad * 2, m.h * k + pad * 2, 12 * k); g.fill("evenodd"); g.restore(); } }
    for (const c of clicks) { const q = (t - c.t) / 0.5; if (q >= 0 && q < 1) { g.save(); g.globalAlpha = (1 - q) * 0.55; g.fillStyle = o.accent; g.beginPath(); g.arc(X(c.x), Y(c.y), (6 + 26 * (1 - (1 - q) ** 3)) * Math.sqrt(k) * 1.200, 0, 7); g.fill(); g.restore(); } }
    const at = o.pointer && !take.touch && pointerAt(moves, t);
    if (at) { const press = clicks.reduce((a, c) => Math.max(a, 1 - Math.abs(t - c.t) / 0.14), 0); pointer(g, at, X(at.x), Y(at.y), 1.550 * Math.sqrt(k), Math.max(0, press)); }
    g.restore();
    if (o.captions) for (const c of take.captions) { const a = fade(t, c.t, c.end); if (a) caption(g, L, c.text, a); }
    await out.add(t, 1 / fps); p.done = i + 1;
  }
  now?.close(); next?.close(); await samples.return?.(); await output.finalize(); window.file = new Uint8Array(target.buffer);
  return { bytes: window.file.length, width: L.W, height: L.H, duration: total / fps };
};
window.part = (from, size) => { let s = ""; const b = window.file.subarray(from, from + size); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
window.loaded = true;
