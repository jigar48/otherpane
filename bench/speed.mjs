// Measures the speed on this computer with the sample clip as the camera.   npm run build && node bench/speed.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { camera, live, start } from "../e2e/recorder.mjs";
const dir = mkdtempSync(join(tmpdir(), "otherpane-speed-")),
  film = join(dir, "clip.mjpeg");
execFileSync("ffmpeg", ["-v", "error", "-i", "public/sample.mp4", "-vf", "format=yuvj420p", "-q:v", "3", film]);
const s = await start(4390, { args: camera(film) }),
  p = await live(await s.browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["camera"] }), s.home),
  rates = [];
await p.waitForTimeout(12000); // Time to settle on a quality.
for (let i = 0; i < 15; i++) {
  await p.waitForTimeout(2000);
  rates.push(await p.evaluate(() => otherpane.speed.rate("shown", performance.now())));
}
const r = await p.evaluate(() => ({ hand: otherpane.speed.handMs, delay: otherpane.speed.delayMs, quality: document.body.dataset.quality, size: `${document.querySelector("#picture").width} × ${document.querySelector("#picture").height}`, together: otherpane.speed.together }));
rates.sort((a, b) => a - b);
console.log({ computer: `${cpus()[0].model}, ${cpus().length} cores`, middle: rates[7], lowest: rates[0], ...r });
await s.stop();
rmSync(dir, { recursive: true });
process.exit(0);
