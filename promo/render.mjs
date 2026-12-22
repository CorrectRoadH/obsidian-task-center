// node promo/render.mjs [plan-week] [meeting-notes] [safe-notes] [en] [zh] [--at=1.5,8]   see promo/README.md
import { spawn, execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { soundtrack } from "./audio.mjs";

const run = promisify(execFile), here = import.meta.dirname, out = join(here, "out"), FPS = 60, PAGES = 3;
const args = process.argv.slice(2), pages = args.filter((a) => a.endsWith(".html")).map((a) => resolve(a)), stills = args.find((a) => a.startsWith("--at="))?.slice(5).split(",").map(Number);
const picked = args.filter((a) => a === "en" || a === "zh"), langs = picked.length ? picked : ["en", "zh"];
const all = ["plan-week", "meeting-notes", "safe-notes"], named = args.filter((a) => all.includes(a)), films = pages.length ? pages : named.length ? named : all;
const chromePath = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const tmp = mkdtempSync(join(tmpdir(), "task-center-promo-"));
mkdirSync(out, { recursive: true });

const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(tmp, "profile")}`, "--no-first-run", "--disable-background-networking", "--disable-component-update", "--disable-extensions", "--use-mock-keychain", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const endpoint = await new Promise((ok, fail) => {
  let log = "";
  chrome.on("error", fail);
  chrome.on("exit", () => fail(new Error(`Chrome exited early:\n${log}`)));
  chrome.stderr.on("data", (d) => { log += d; const m = log.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
});
const ws = new WebSocket(endpoint), waiting = new Map(); let id = 0;
await new Promise((ok) => (ws.onopen = ok));
ws.onmessage = ({ data }) => { const m = JSON.parse(data), w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); };
const send = (method, params = {}, sessionId) => new Promise((ok, fail) => { waiting.set(++id, [ok, fail]); ws.send(JSON.stringify({ id, method, params, sessionId })); });

// A film is one of ours by name, or the path of a self-contained .html film from another project.
const source = (name) => (name.endsWith(".html") ? name : join(here, `${name}.html`)), title = (name) => basename(name, ".html");

async function openPage(name, lang) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send("Page.navigate", { url: `${pathToFileURL(source(name))}?lang=${lang}` }, sessionId);
  while (!(await evaluate("document.readyState==='complete' && typeof render==='function'").catch(() => false))) await new Promise((r) => setTimeout(r, 50));
  return { evaluate, async shoot(t, file) {
    await evaluate(`render(${t})`);
    const { data } = await send("Page.captureScreenshot", { format: file.endsWith("png") ? "png" : "jpeg", ...(file.endsWith("png") ? {} : { quality: 97 }) }, sessionId);
    writeFileSync(file, Buffer.from(data, "base64"));
  } };
}

// Every frame is a key frame: delta frames leave blocky residue in the dark areas.
async function webp(name, lang, dir) {
  const small = `${dir}-webp`; mkdirSync(small);
  await run("ffmpeg", ["-v", "error", "-framerate", String(FPS), "-i", join(dir, "%05d.jpg"), "-vf", "fps=25,scale=960:-1:flags=lanczos", join(small, "%05d.png")]);
  await run("img2webp", ["-loop", "0", "-kmin", "0", "-kmax", "1", "-lossy", "-q", "25", "-m", "4", "-d", "40", ...readdirSync(small).sort().map((f) => join(small, f)), "-o", join(dirname(name), `${title(name)}.${lang}.webp`)], { maxBuffer: 1 << 26 });
}

async function film(name, lang) {
  if (stills) { const page = await openPage(name, lang); for (const t of stills) await page.shoot(t, join(out, `${title(name)}.${lang}-${t}.png`)); return; }
  const dir = join(tmp, `${title(name)}.${lang}`); mkdirSync(dir);
  const pages = await Promise.all(Array.from({ length: PAGES }, () => openPage(name, lang)));
  const seconds = await pages[0].evaluate("DURATION"), total = Math.round(seconds * FPS);
  await Promise.all(pages.map(async (page, p) => { for (let f = p; f < total; f += PAGES) await page.shoot(f / FPS, join(dir, `${String(f).padStart(5, "0")}.jpg`)); }));
  const wav = join(tmp, `${title(name)}.${lang}.wav`), frames = ["-v", "error", "-y", "-framerate", String(FPS), "-i", join(dir, "%05d.jpg")];
  writeFileSync(wav, soundtrack(seconds, await pages[0].evaluate("SCORE")));
  await Promise.all([
    run("ffmpeg", [...frames, "-i", wav, "-c:v", "libx264", "-crf", "16", "-preset", "fast", "-pix_fmt", "yuv420p", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-af", "loudnorm=I=-18:TP=-1.5", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-t", String(seconds), "-movflags", "+faststart", join(out, `${title(name)}.${lang}.mp4`)]),
    // Particle films need full colour, so another project's film becomes an animated WebP next to its source.
    name.endsWith(".html") ? webp(name, lang, dir) :
    // GIF delays are whole centiseconds; 3 cs is the fastest step close to 30 fps.
    run("ffmpeg", [...frames, "-vf", "fps=100/3,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", join(here, "..", "screenshots", `${name}.${lang}.gif`)]),
  ]);
}

try { for (const name of films) await Promise.all(langs.map((lang) => film(name, lang))); }
finally { chrome.removeAllListeners("exit"); const gone = new Promise((r) => chrome.once("exit", r)); chrome.kill(); await gone; rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
