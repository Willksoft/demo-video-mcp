import { helperPage, openBrowser, MARK } from "./dist/browser.js";
const V = { normal: [], swiftshader: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], nogpu: ["--disable-gpu"], nosandbox: ["--no-sandbox"], egl: ["--use-gl=egl"], shm: ["--disable-dev-shm-usage"], ozone: ["--ozone-platform=headless"], x11: ["--ozone-platform=x11"] };
for (const head of [false, true]) for (const [n, a] of Object.entries(V)) for (const dsf of [1, 2]) {
  process.env.EXTRA = a.join(" "); let b, out;
  try {
    b = await openBrowser({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dsf }, head); const p = await b.context.newPage(); await p.setContent(`<title>${MARK}</title><body>hola`);
    const r = await helperPage(b.context, "recorder.js"); await r.waitForFunction(() => "start" in window);
    await r.evaluate((d) => { document.querySelector("#go").onclick = () => window.start(1280 * d, 720 * d); }, dsf); await r.click("#go"); await p.bringToFront();
    out = await r.waitForFunction(() => window.rec.error || (window.rec.ready && "BIEN " + window.rec.size), undefined, { timeout: 12000 }).then((h) => h.jsonValue());
  } catch (e) { out = String(e).split("\n")[0].slice(0, 120); }
  console.log("SONDA", head ? "ventana" : "oculto", n, dsf, "=>", out); await b?.close().catch(() => {});
}
process.exit(0);