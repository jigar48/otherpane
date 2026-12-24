// Shows a clip as the app shows it, drawn picture by picture so that a slow computer makes a smooth video too.
//   node studio/through.mjs <clip> <out.mp4> [first look]
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { ffmpeg } from "./film.mjs";

const [clip, out, look] = process.argv.slice(2),
  fps = 30,
  dir = mkdtempSync(join(tmpdir(), "otherpane-through-")),
  site = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), server: { port: 0, hmr: false, fs: { allow: ["/"] } }, logLevel: "error" });
await ffmpeg([...(clip.endsWith(".mjpeg") ? ["-r", "30"] : []), "-i", clip, "-vf", `fps=${fps}`, "-q:v", "2", join(dir, "i%05d.jpg")]);
await site.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }),
  p = await browser.newPage();
p.on("pageerror", (e) => console.error(e.message));
// The clip is read from the disk by the browser, through this test page only.
await p.route("**/__clip/*", (r) => r.fulfill({ path: join(dir, r.request().url().split("/").pop()) }));
await p.goto(`${site.resolvedUrls.local[0]}studio/through.html`);
await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
const files = readdirSync(dir).sort();
await p.evaluate(
  async ([f, look]) => {
    const im = new Image();
    im.src = `/__clip/${f}`;
    await im.decode();
    start(im.width, im.height, look);
  },
  [files[0], look],
);
for (const f of files) {
  const url = await p.evaluate(([f, fps]) => next(`/__clip/${f}`, fps), [f, fps]);
  writeFileSync(join(dir, f.replace("i", "o")), Buffer.from(url.split(",")[1], "base64"));
}
console.log((await p.evaluate(() => window.log)).join("  "));
await browser.close();
await site.close();
await ffmpeg(["-framerate", String(fps), "-i", join(dir, "o%05d.jpg"), "-c:v", "libx264", "-crf", "16", "-preset", "fast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
rmSync(dir, { recursive: true });
