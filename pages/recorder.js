// Runs in a hidden tab next to the page being filmed. It captures that tab and encodes it as it comes.
// Time here is "take time": it only moves while the demo is acting, so waits between orders never reach the video.
import { Output, Mp4OutputFormat, BufferTarget, EncodedVideoPacketSource, EncodedPacket } from "./mediabunny.js";

const st = { ready: false, error: "", on: false, since: 0, base: 0, off: Infinity, last: -1, frames: 0, held: null, size: null };
let encoder, output, source, chain = Promise.resolve();
window.rec = st;
let wanted = 0, opened = 0;

const takeTime = (epoch) => st.base + (epoch - st.since) / 1000;
function encode(frame, t) {
  t = Math.max(t, st.last + 0.001);
  st.last = t;
  const copy = new VideoFrame(frame, { timestamp: Math.round(t * 1e6) });
  if (encoder.encodeQueueSize < 12) { encoder.encode(copy, { keyFrame: st.frames % 120 === 0 }); st.frames++; }
  copy.close();
}
async function setUp(frame, fast) {
  st.size = [frame.displayWidth, frame.displayHeight];
  const config = { codec: "avc1.640033", width: st.size[0], height: st.size[1], bitrate: 38e6, framerate: 60, latencyMode: "realtime", hardwareAcceleration: fast };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) { if (fast !== "no-preference") return setUp(frame, "no-preference"); throw new Error("This browser can't encode H.264. Install Google Chrome or Microsoft Edge."); }
  output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  source = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(source);
  await output.start();
  encoder = new VideoEncoder({ output: (chunk, meta) => { chain = chain.then(() => source.add(EncodedPacket.fromEncodedChunk(chunk), meta)); }, error: (e) => (st.error = e.message) });
  encoder.configure(config);
}
window.start = async (width, height) => {
  try {
    wanted = width;
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 60, max: 60 }, width: { max: width }, height: { max: height }, cursor: "never" }, audio: false, surfaceSwitching: "exclude" });
    const reader = new MediaStreamTrackProcessor({ track: stream.getVideoTracks()[0], maxBufferSize: 4 }).readable.getReader();
    (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        // the capture clock has its own origin: the smallest delay seen is the real one
        st.off = Math.min(st.off, Date.now() - value.timestamp / 1000);
        st.held?.close();
        st.held = value;
        if (st.on) encode(value, takeTime(Math.max(st.since, value.timestamp / 1000 + st.off)));
        // the first frames can come at half size; give the sharp ones a moment to arrive
        opened ||= Date.now();
        if (value.displayWidth >= wanted || Date.now() - opened > 1200) st.ready = true;
      }
    })().catch((e) => (st.error = e.message));
  } catch (e) { st.error = `${e.name}: ${e.message}`; }
};
window.resume = async () => {
  if (!encoder) await setUp(st.held, "prefer-hardware");
  if (!st.on) { st.since = Date.now(); st.on = true; if (st.held) encode(st.held, st.base); } return { since: st.since, base: st.base }; };
window.pause = () => { if (st.on) { st.base = takeTime(Date.now()); st.on = false; } return st.base; };
window.finish = async () => {
  window.pause();
  if (st.held) encode(st.held, st.base);
  await encoder.flush();
  await chain;
  await output.finalize();
  window.file = new Uint8Array(output.target.buffer);
  return { bytes: window.file.length, duration: st.base, size: st.size, frames: st.frames, error: st.error };
};
window.part = (from, size) => { let s = ""; const b = window.file.subarray(from, from + size); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
