// Makes the finished video from a saved take. The same take can be exported as many times as needed.
import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { helperPage, openBrowser, pull } from "./browser.js";
import { HOME, type TakeData } from "./take.js";

export interface ExportOptions { format: "landscape" | "vertical" | "square"; frame: "browser" | "plain" | "none"; background: string; zoom: number; fps: 30 | 60; captions: boolean; pointer: boolean; motion_blur: boolean; accent: string; overwrite: boolean }
const there = (f: string) => access(f).then(() => true, () => false);

export async function lastTake(): Promise<string> {
  const all = (await readdir(path.join(HOME, "takes")).catch(() => [] as string[])).sort();
  if (!all.length) throw new Error("There is no take yet. Record one with demo_start and demo_do.");
  return all.at(-1)!;
}
export async function exportTake(id: string, file: string, o: ExportOptions, tell: (done: number, total: number) => void = () => {}) {
  if (!/^[\w-]+$/.test(id)) throw new Error("That isn't a take.");
  const dir = path.join(HOME, "takes", id), out = path.resolve(file);
  if (path.extname(out).toLowerCase() !== ".mp4") throw new Error("The file has to end in .mp4");
  if (!o.overwrite && (await there(out))) throw new Error(`${out} already exists. Choose another name or pass overwrite: true.`);
  const data: TakeData = JSON.parse(await readFile(path.join(dir, "take.json"), "utf8").catch(() => { throw new Error(`There is no take called ${id}.`); }));
  const colors = o.background.split(",").map((c) => c.trim()), isColor = colors.every((c) => /^#[0-9a-f]{3,8}$|^[a-z]+$/i.test(c)), image = isColor ? "" : path.resolve(o.background);
  if (image && (!/\.(png|jpe?g|webp)$/i.test(image) || !(await there(image)))) throw new Error("The background has to be one or more colors separated by commas, or an existing PNG, JPG or WebP file.");
  const browser = await openBrowser({});
  try {
    const page = await helperPage(browser.context, "render.js", { "take.mp4": path.join(dir, "take.mp4"), ...(image && { background: image }) });
    await page.waitForFunction(() => (window as any).loaded, undefined, { timeout: 15_000 });
    const timer = setInterval(() => page.evaluate(() => (window as any).progress).then((p: any) => tell(p.done, p.total), () => {}), 2000);
    const r = await page.evaluate(([d, x]) => (window as any).render(d, x), [data, { ...o, background: colors, image: !!image, blur: o.motion_blur, address: o.frame === "browser" ? new URL(data.url.includes("://") ? data.url : "https://" + data.url).host : "", bitrate: o.fps === 60 ? 14e6 : 9e6 }] as any).finally(() => clearInterval(timer));
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, await pull(page, r.bytes));
    return { file: out, width: r.width as number, height: r.height as number, seconds: Number(r.duration.toFixed(1)), megabytes: Number((r.bytes / 1e6).toFixed(1)), take: id };
  } finally { await browser.close(); }
}
