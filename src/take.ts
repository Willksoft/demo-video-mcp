// One recording: drives the page like a person would and writes down what happened and when.
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
// @ts-ignore plain JavaScript shared with the browser
import { along } from "../pages/camera.js";
import { MARK, helperPage, openBrowser, pull, type Opened } from "./browser.js";

export const HOME = process.env.DEMO_VIDEO_HOME || path.join(homedir(), ".demo-video-mcp");
export interface Size { width: number; height: number }
export type Step =
  | { do: "click" | "hover"; target: string; say?: string }
  | { do: "type"; target?: string; text: string; say?: string }
  | { do: "select"; target: string; option: string; say?: string }
  | { do: "press"; key: string; say?: string }
  | { do: "scroll"; target?: string; by?: number; say?: string }
  | { do: "goto"; url: string; say?: string }
  | { do: "wait"; seconds: number; say?: string }
  | { do: "highlight"; target: string; seconds?: number; say?: string }
  | { do: "wide"; say?: string };
interface Box { x: number; y: number; w: number; h: number }
export interface Event extends Partial<Box> { type: "focus" | "wide" | "click" | "mark"; t: number; end?: number }
export interface TakeData { id: string; url: string; view: Size; touch: boolean; size: [number, number]; duration: number; moves: { t0: number; t1: number; x0: number; y0: number; x1: number; y1: number; kind: string }[]; events: Event[]; captions: { t: number; end: number; text: string }[] }
export interface StartOptions { url: string; device: "desktop" | "phone"; width?: number; height?: number; dark: boolean; hide: string[]; profile?: string; visible: boolean }

type Session = Awaited<ReturnType<BrowserContext["storageState"]>>;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
export function webAddress(url: string): string {
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : (/^(localhost|127\.|\[::1\])/.test(url) ? "http://" : "https://") + url); } catch { throw new Error(`That isn't a web address: ${url}`); }
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only http and https addresses can be recorded.");
  return u.href;
}

export class Take {
  readonly id = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
  private moves: TakeData["moves"] = []; private events: Event[] = []; private captions: TakeData["captions"] = [];
  private since = 0; private base = 0; private on = false;
  private at: { x: number; y: number };
  private constructor(private browser: Opened, readonly page: Page, private recorder: Page | null, private view: Size, private options: StartOptions) { this.at = { x: view.width * 0.62, y: view.height * 0.72 }; }

  static async start(o: StartOptions, session?: Session): Promise<Take> {
    const phone = o.device === "phone", view = { width: o.width ?? (phone ? 390 : 1280), height: o.height ?? (phone ? 844 : 720) }, scale = 2, url = webAddress(o.url);
    if (o.profile && !/^[\w-]{1,40}$/.test(o.profile)) throw new Error("A profile name can only have letters, numbers and dashes.");
    const folder = o.profile && path.join(HOME, "profiles", o.profile);
    if (o.visible) { // a window for the person to sign in; the filming happens later, in a hidden one of the exact size
      const browser = await openBrowser({ viewport: null, colorScheme: o.dark ? "dark" : "light" }, true, folder);
      try { const page = browser.context.pages()[0] ?? (await browser.context.newPage()); await page.goto(url, { waitUntil: "load", timeout: 45_000 }); return new Take(browser, page, null, view, o); } catch (e) { await browser.close().catch(() => {}); throw e; }
    }
    const browser = await openBrowser({ viewport: view, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone, colorScheme: o.dark ? "dark" : "light", ...(phone && { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" }), ...(!folder && session && { storageState: session }) }, false, folder);
    try {
      if (folder && session) await browser.context.addCookies(session.cookies);
      const page = browser.context.pages()[0] ?? (await browser.context.newPage());
      // the take is one tab: links that would open another stay in it
      await page.addInitScript(() => { addEventListener("click", (e) => { const a = (e.target as Element)?.closest?.("a[target]"); if (a) a.setAttribute("target", "_self"); }, true); window.open = (u) => { if (u) location.href = String(u); return null; }; });
      if (o.hide.length) await page.addInitScript((css) => { const put = () => { const s = document.createElement("style"); s.textContent = css; document.documentElement.append(s); }; document.documentElement ? put() : addEventListener("DOMContentLoaded", put); }, `${o.hide.join(",")}{filter:blur(9px)!important}`);
      await page.setContent(`<title>${MARK}</title><body style="background:${o.dark ? "#111" : "#fff"}">`);
      const recorder = await helperPage(browser.context, "recorder.js");
      await recorder.waitForFunction(() => "start" in window);
      await recorder.evaluate(([w, h]) => { (document.querySelector("#go") as HTMLButtonElement).onclick = () => (window as any).start(w, h); }, [view.width * scale, view.height * scale]);
      const until = async (what: "open" | "ready" | "sharp", timeout: number) => { const r = await recorder.waitForFunction((k) => { const s = (window as any).rec; return s.error || (s[k] && "ok"); }, what, { timeout, polling: 50 }).then((h) => h.jsonValue(), () => "it sent no picture"); if (r !== "ok") throw new Error("The browser didn't let the tab be recorded: " + r); };
      // the order matters: changing tab or page while the capture is starting breaks it
      await recorder.bringToFront();
      await recorder.click("#go");
      await until("open", 15_000);
      await page.bringToFront();
      const take = new Take(browser, page, recorder, view, o);
      await page.goto(url, { waitUntil: "load", timeout: 45_000 });
      await take.settle();
      // a still page sends no pictures, so something invisible moves until a sharp one arrives
      const stir = await page.evaluateHandle(() => { const i = document.createElement("i"); i.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;z-index:2147483647;pointer-events:none;background:#888"; document.documentElement.append(i); i.animate([{ opacity: 0.01 }, { opacity: 0.03 }], { duration: 300, iterations: Infinity }); return i; });
      await until("ready", 15_000);
      await until("sharp", 2500).catch(() => {});
      await stir.evaluate((i) => i.remove());
      await pause(120);
      return take;
    } catch (e) { await browser.close().catch(() => {}); throw e; }
  }

  /** Moves from the window where the person signed in to the one that is filmed, keeping the session. */
  async filming(): Promise<Take> {
    if (this.recorder) return this;
    const session = await this.browser.context.storageState(), url = this.page.url();
    await this.close();
    return Take.start({ ...this.options, url, visible: false }, session);
  }

  private now = () => (this.on ? this.base + (Date.now() - this.since) / 1000 : this.base);
  private async roll() { if (!this.on) { ({ since: this.since, base: this.base } = await this.recorder!.evaluate(() => (window as any).resume())); this.on = true; } }
  private async cut() { if (this.on) { this.base = await this.recorder!.evaluate(() => (window as any).pause()); this.on = false; } }
  private async settle() { await this.page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {}); await this.page.evaluate(() => document.fonts?.ready.then(() => {})).catch(() => {}); await pause(250); }

  /** Finds what the agent named: a CSS selector, or the words a person would read on it. */
  async find(target: string): Promise<Locator> {
    const p = this.page, css = /^(css=|[#.\[])/.test(target) || /^\w+([#.\[>:])\S/.test(target);
    const ways: Locator[] = css ? [p.locator(target.replace(/^css=/, ""))] : [true, false].flatMap((exact) => [
      ...(["button", "link", "tab", "menuitem", "checkbox", "radio", "option", "switch", "combobox", "textbox"] as const).map((r) => p.getByRole(r, { name: target, exact })), p.getByLabel(target, { exact }), p.getByPlaceholder(target, { exact }), p.getByText(target, { exact })]);
    const start = Date.now(), end = start + 5000, filming = this.on;
    do { for (const w of ways) { const n = Math.min(await w.count().catch(() => 0), 8); for (let i = 0; i < n; i++) if (await w.nth(i).isVisible().catch(() => false)) { if (filming) await this.roll(); return w.nth(i); } }
      // waiting for something to appear is not part of the demo
      if (this.on && Date.now() - start > 500) await this.cut();
      await pause(150);
    } while (Date.now() < end);
    throw new Error(`Nothing visible matches "${target}". Call demo_look to see what is on the page.`);
  }
  private async box(l: Locator): Promise<Box> { const b = await l.boundingBox(); if (!b) throw new Error("That element has no visible area."); return { x: b.x, y: b.y, w: b.width, h: b.height }; }
  /** Scrolls gently until the element is comfortably in view. Returns its box. */
  private async bring(l: Locator): Promise<Box> {
    let b = await this.box(l);
    const H = this.view.height, off = b.y < H * 0.08 || b.y + Math.min(b.h, H * 0.8) > H * 0.92;
    if (off) { this.events.push({ type: "wide", t: this.now() }); await this.glide(b.y + Math.min(b.h, H) / 2 - H / 2, l); await pause(200); b = await this.box(l); }
    return b;
  }
  private async glide(by: number, l?: Locator) {
    const run = (el: Element | null, [by, ms]: [number, number]) => new Promise<void>((done) => {
      const can = (e: Element) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll|overlay/.test(getComputedStyle(e).overflowY), page = document.scrollingElement!;
      let box: Element | null = el?.parentElement ?? document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      while (box && box !== document.body && box !== page && !can(box)) box = box.parentElement;
      const s = box && box !== document.body ? box : page, from = s.scrollTop, start = performance.now();
      const step = (now: number) => { const p = Math.min(1, (now - start) / ms), e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2; s.scrollTo({ top: from + by * e, behavior: "instant" }); p < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
    const arg: [number, number] = [by, Math.min(1600, 450 + Math.abs(by) * 0.7)];
    if (l) await l.evaluate(run, arg); else await this.page.evaluate(`(${run})(null, ${JSON.stringify(arg)})`);
  }
  private async moveTo(b: Box, l?: Locator) {
    const to = { x: Math.min(b.x + b.w / 2, b.x + 220), y: b.y + b.h / 2 }, far = Math.hypot(to.x - this.at.x, to.y - this.at.y), time = this.options.device === "phone" ? 0.25 : Math.min(1, 0.32 + far / 1500);
    const raw = l ? await l.evaluate((e) => getComputedStyle(e).cursor).catch(() => "default") : "default", kind = raw === "pointer" ? "pointer" : raw === "text" ? "text" : "default";
    const t0 = this.now(), m = { t0, t1: t0 + time, x0: this.at.x, y0: this.at.y, x1: to.x, y1: to.y, kind };
    this.moves.push(m);
    for (let t = t0; t < m.t1; t = this.now()) { const q = along(m, (t - t0) / time); await this.page.mouse.move(q.x, q.y); await pause(8); }
    await this.page.mouse.move(to.x, to.y);
    this.at = to;
    return to;
  }

  /** Getting the page ready, off camera. */
  async prepare(steps: Step[]) {
    const p = this.page;
    for (const s of steps) {
      if (s.do === "click") await (await this.find(s.target)).click({ timeout: 8000 });
      else if (s.do === "hover") await (await this.find(s.target)).hover({ timeout: 8000 });
      else if (s.do === "type") { if (s.target) await (await this.find(s.target)).click({ timeout: 8000 }); await p.keyboard.insertText(s.text); }
      else if (s.do === "select") await (await this.find(s.target)).selectOption({ label: s.option }, { timeout: 5000 });
      else if (s.do === "press") await p.keyboard.press(s.key);
      else if (s.do === "scroll") { if (s.target) await (await this.find(s.target)).evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); else await p.evaluate((y) => scrollBy({ top: y, behavior: "instant" }), s.by ?? 0); }
      else if (s.do === "goto") await p.goto(webAddress(s.url), { waitUntil: "load", timeout: 45_000 });
      else if (s.do === "wait") await pause(Math.min(20, s.seconds) * 1000);
      await pause(120);
    }
    await this.settle();
  }
  async act(steps: Step[]) {
    await this.roll();
    try {
      for (const s of steps) {
        const from = this.now();
        await this.one(s);
        if (s.say) { // long enough to read it
          const read = Math.max(1.6, 0.7 + s.say.length * 0.05), left = read - (this.now() - from);
          if (left > 0) await pause(left * 1000);
          this.captions.push({ t: from, end: this.now(), text: s.say.slice(0, 160) });
        }
      }
      await pause(650);
    } finally { await this.cut(); }
  }
  private async one(s: Step) {
    const focus = (b: Box, t: number, end = t) => this.events.push({ type: "focus", t, end, ...b });
    switch (s.do) {
      case "click": case "hover": {
        const l = await this.find(s.target), b = await this.bring(l), arrives = this.now() + 0.4; focus(b, arrives, arrives + 0.5);
        const to = await this.moveTo(b, l);
        await pause(s.do === "hover" ? 700 : 110);
        if (s.do === "click") { const url = this.page.url(); this.events.push({ type: "click", t: this.now(), ...to }); await (this.options.device === "phone" ? this.page.touchscreen.tap(to.x, to.y) : this.page.mouse.click(to.x, to.y, { delay: 70 })); await pause(380); await this.arrived(url); await pause(250); }
        return;
      }
      case "type": {
        if (s.target) await this.one({ do: "click", target: s.target });
        const i = this.events.findLastIndex((e) => e.type === "focus"), slow = Math.max(18, Math.min(75, 2600 / Math.max(1, s.text.length)));
        for (const c of s.text) { await this.page.keyboard.type(c); await pause(slow * (0.7 + Math.random() * 0.6)); }
        if (i >= 0) this.events[i].end = this.now();
        await pause(300);
        return;
      }
      case "select": {
        // the browser draws its own list outside the page, so it can't be filmed: the field just changes
        const l = await this.find(s.target), b = await this.bring(l), arrives = this.now() + 0.4; focus(b, arrives, arrives + 0.9);
        const to = await this.moveTo(b, l); await pause(110); this.events.push({ type: "click", t: this.now(), ...to }); await pause(260);
        await l.selectOption({ label: s.option }, { timeout: 5000 }); await pause(600);
        return;
      }
      case "press": { const url = this.page.url(); await this.page.keyboard.press(s.key); await pause(450); await this.arrived(url); return; }
      case "scroll": {
        this.events.push({ type: "wide", t: this.now() });
        if (s.target) await this.bring(await this.find(s.target)); else await this.glide(s.by ?? this.view.height * 0.7);
        await pause(300);
        return;
      }
      case "goto": { const url = this.page.url(); this.events.push({ type: "wide", t: this.now() }); await this.page.goto(webAddress(s.url), { waitUntil: "commit", timeout: 45_000 }); await this.arrived(url, true); return; }
      case "wait": await pause(Math.min(20, s.seconds) * 1000); return;
      case "highlight": { const b = await this.bring(await this.find(s.target)), t = this.now() + 0.45, end = t + Math.min(12, s.seconds ?? 1.8); focus(b, t, end); this.events.push({ type: "mark", t, end, ...b }); await pause((end - this.now()) * 1000 + 200); return; }
      case "wide": this.events.push({ type: "wide", t: this.now() }); await pause(1000); return;
    }
  }
  /** If a new page is loading, the wait stays out of the video. */
  private async arrived(before: string, sure = false) {
    if (!sure && this.page.url() === before && (await this.page.evaluate(() => document.readyState).catch(() => "loading")) === "complete") return;
    this.events.push({ type: "wide", t: this.now() });
    await this.cut();
    await this.page.waitForLoadState("load", { timeout: 30_000 }).catch(() => {});
    await this.settle();
    await this.roll();
    await pause(350);
  }

  async look() {
    const items = await this.page.evaluate(() => {
      const out: { what: string; text: string; in_view: boolean }[] = [], seen = new Set<string>();
      for (const e of document.querySelectorAll<HTMLElement>("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox],[contenteditable=true],h1,h2,h3")) {
        const r = e.getBoundingClientRect(), st = getComputedStyle(e); if (r.width < 4 || r.height < 4 || st.visibility === "hidden" || st.opacity === "0") continue;
        const secret = (e as HTMLInputElement).type === "password", text = (e.getAttribute("aria-label") || (e as HTMLInputElement).labels?.[0]?.innerText || (e as HTMLInputElement).placeholder || (secret ? "password" : e.innerText) || e.title || "").trim().replace(/\s+/g, " ").slice(0, 80), what = e.getAttribute("role") || (e.tagName === "A" ? "link" : e.tagName === "INPUT" ? `input ${(e as HTMLInputElement).type}` : e.tagName.toLowerCase());
        if (!text || seen.has(what + text)) continue; seen.add(what + text); out.push({ what, text, in_view: r.bottom > 0 && r.top < innerHeight }); if (out.length >= 120) break;
      }
      return { title: document.title, scroll: Math.round(scrollY), height: document.documentElement.scrollHeight, items: out };
    });
    return { ...items, url: this.page.url(), recorded: Number(this.now().toFixed(1)), picture: await this.page.screenshot({ type: "jpeg", quality: 70, scale: "css" }) };
  }

  async finish(): Promise<{ dir: string; data: TakeData }> {
    try {
      if (!this.events.length && !this.moves.length && this.base === 0) { await this.roll(); await pause(1500); }
      await this.cut();
      const r = await this.recorder!.evaluate(() => (window as any).finish());
      if (r.error) throw new Error(r.error);
      const dir = path.join(HOME, "takes", this.id), data: TakeData = { id: this.id, url: this.options.url, view: this.view, touch: this.options.device === "phone", size: r.size, duration: r.duration, moves: this.moves, events: this.events, captions: this.captions };
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, "take.mp4"), await pull(this.recorder!, r.bytes));
      await writeFile(path.join(dir, "take.json"), JSON.stringify(data));
      return { dir, data };
    } finally { await this.close(); }
  }
  close = () => this.browser.close().catch(() => {});
}
