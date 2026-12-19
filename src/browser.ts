// Opens Chrome or Edge, and serves the two helper pages without a local server.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "playwright-core";

const PAGES = fileURLToPath(new URL("../pages/", import.meta.url)), HOST = "https://demo-video.invalid/";
const bunny = path.join(path.dirname(createRequire(import.meta.url).resolve("mediabunny")), "mediabunny.min.mjs");
export const MARK = "demo-video-mcp take";
const ARGS = ["--hide-scrollbars", `--auto-select-tab-capture-source-by-title=${MARK}`, "--disable-features=Translate,MediaRouter"];

export interface Opened { context: BrowserContext; close: () => Promise<void> }
/** The first browser that is installed: one set by the user, then Chrome, Edge and Playwright's own. */
async function tryEach<T>(open: (o: { channel?: string; executablePath?: string }) => Promise<T>): Promise<T> {
  const own = process.env.DEMO_VIDEO_BROWSER, options = own ? [{ executablePath: own }] : [{ channel: "chrome" }, { channel: "msedge" }, {}];
  let last: unknown;
  for (const o of options) try { return await open(o); } catch (e) { last = e; if (!/not found|doesn't exist|Executable/i.test(String(e))) throw e; }
  throw new Error(`No browser found. Install Google Chrome or Microsoft Edge, or set DEMO_VIDEO_BROWSER to its path. (${String(last).split("\n")[0]})`);
}
export function openBrowser(options: BrowserContextOptions, visible = false, profile?: string): Promise<Opened> {
  return tryEach(async (o) => {
    if (profile) { const context = await chromium.launchPersistentContext(profile, { ...o, headless: !visible, args: [...ARGS, ...(process.env.EXTRA ?? "").split(" ").filter(Boolean)], ...options }); return { context, close: () => context.close() }; }
    const browser: Browser = await chromium.launch({ ...o, headless: !visible, args: [...ARGS, ...(process.env.EXTRA ?? "").split(" ").filter(Boolean)] });
    return { context: await browser.newContext(options), close: () => browser.close() };
  });
}

/** A blank page that loads one of our scripts. `files` are extra things it can read, by name. */
export async function helperPage(context: BrowserContext, script: string, files: Record<string, string> = {}): Promise<Page> {
  const page = await context.newPage();
  await page.route(HOST + "**", async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name) return route.fulfill({ contentType: "text/html", body: `<!doctype html><title>helper</title><button id="go">go</button><script type="module" src="./${script}"></script>` });
    const file = files[name] ?? (name === "mediabunny.js" ? bunny : /^\w+\.js$/.test(name) ? path.join(PAGES, name) : "");
    if (!file) return route.fulfill({ status: 404 });
    const body = await readFile(file), range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "");
    const contentType = name.endsWith(".js") ? "text/javascript" : name.endsWith(".mp4") ? "video/mp4" : "application/octet-stream";
    if (!range) return route.fulfill({ contentType, body, headers: { "accept-ranges": "bytes" } });
    const from = Number(range[1]), to = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
    return route.fulfill({ status: 206, contentType, body: body.subarray(from, to + 1), headers: { "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${body.length}` } });
  });
  await page.goto(HOST);
  return page;
}
/** Brings back the file a helper page has made, in parts. */
export async function pull(page: Page, bytes: number): Promise<Buffer> {
  const parts: Buffer[] = [], size = 4 << 20;
  for (let i = 0; i < bytes; i += size) parts.push(Buffer.from(await page.evaluate(([a, b]) => (window as any).part(a, b), [i, size]), "base64"));
  return Buffer.concat(parts);
}
