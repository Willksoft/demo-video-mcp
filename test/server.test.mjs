// The whole way, like an assistant would do it: open, act, export, and look inside the file.
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";

const page = (title) => `<!doctype html><title>${title}</title><body style="font:20px sans-serif;height:2000px"><h1>${title}</h1><b class=secret>Balance 9,876</b><p><label>Name <input></label> <label>Password <input type=password value=hunter22></label><p><button onclick="this.textContent='Saved'">Save</button> <a href="/two" target=_blank>Next page</a>`;
let home, client, server, url;
const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 }), text = r.content[0].text; return r.isError ? { error: text } : { ...JSON.parse(text), picture: r.content[1]?.mimeType }; };
before(async () => {
  home = await mkdtemp(path.join(tmpdir(), "demo-video-"));
  server = http.createServer((q, r) => setTimeout(() => r.setHeader("content-type", "text/html").setHeader("set-cookie", q.url === "/in" ? ["who=Ada"] : []).end(page(q.url === "/two" ? "Second" : q.headers.cookie ? "Signed in" : "First")), q.url === "/two" ? 2000 : 0));
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); url = "127.0.0.1:" + server.address().port;
  client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...process.env, DEMO_VIDEO_HOME: home }, stderr: "inherit" }));
});
after(async () => { await client.close(); server.close(); await rm(home, { recursive: true, force: true, maxRetries: 5 }); });

test("rejects what it should", async () => {
  assert.match((await call("demo_do", { steps: [{ do: "wide" }] })).error, /demo_start/);
  assert.match((await call("demo_start", { url: "file:///etc/passwd" })).error, /http/);
  assert.match((await call("demo_start", { url, profile: "../x" })).error, /profile/);
  assert.match((await call("demo_export", { file: path.join(home, "a.mp4"), take: "../x" })).error, /take/);
});
test("records, keeps waits out, and exports each format", async () => {
  const start = await call("demo_start", { url, hide: [".secret"] });
  assert.equal(start.error, undefined); assert.equal(start.title, "First"); assert.equal(start.picture, "image/jpeg"); assert.ok(!JSON.stringify(start).includes("hunter22"), "passwords never reach the assistant");
  assert.match((await call("demo_do", { steps: [{ do: "click", target: "Nothing here" }] })).error, /Nothing visible/);
  const done = await call("demo_do", { steps: [{ do: "type", target: "Name", text: "Ada", say: "Type a name" }, { do: "click", target: "Save" }, { do: "click", target: "Next page" }] });
  assert.equal(done.title, "Second", done.error ?? "links to a new tab stay in the take");
  assert.ok(done.recorded > 3 && done.recorded < 11, `${done.recorded}s: the search that failed and the slow page are not in it`);
  assert.match((await call("demo_export", { file: path.join(home, "a.txt") })).error, /\.mp4/);
  let size;
  for (const [format, width, height, fps] of [["landscape", 1920, 1080, 60], ["vertical", 1080, 1920, 30], ["square", 1080, 1080, 30]]) {
    const file = path.join(home, format + ".mp4"), r = await call("demo_export", { file, format, fps });
    assert.equal(r.error, undefined); await access(file);
    size ??= JSON.parse(await readFile(path.join(home, "takes", r.take, "take.json"), "utf8")).size;
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(file) }), track = await input.getPrimaryVideoTrack(), stats = await track.computePacketStats();
    assert.deepEqual([track.displayWidth, track.displayHeight, track.codec], [width, height, "avc"]);
    assert.ok(Math.abs((await track.computeDuration()) - done.recorded) < 1); assert.ok(Math.abs(stats.averagePacketRate - fps) < 1, "steady frames"); input.dispose();
    assert.match((await call("demo_export", { file, format })).error, /already exists/);
  }
  assert.deepEqual(size, [2560, 1440], "filmed at double size, so zooming stays sharp");
});
test("keeps the session from the visible window", { skip: process.platform === "linux" && !process.env.DISPLAY && "needs a screen" }, async () => {
  for (const profile of [undefined, "me"]) {
    const start = await call("demo_start", { url: url + "/in", visible: true, profile }); assert.equal(start.error, undefined);
    const done = await call("demo_do", { steps: [{ do: "goto", url }] }); assert.equal(done.title, "Signed in", done.error);
  }
  await call("demo_cancel");
});
