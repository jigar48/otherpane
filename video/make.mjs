// Films the product video from the real app.   npm run build && node video/make.mjs <folder with clips as .webm> <out.mp4>
// The app is driven one picture at a time (see e2e/step.mjs), so the film is smooth. It says nothing about speed; reports/ does.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { start } from "../e2e/recorder.mjs";
import { film } from "../e2e/step.mjs";
import { DRAWN } from "./story.mjs";

const [clips, out] = process.argv.slice(2).map((f) => resolve(f)),
  here = fileURLToPath(new URL(".", import.meta.url)),
  work = mkdtempSync(join(tmpdir(), "otherpane-video-")),
  FPS = 30,
  INTRO = 4.6,
  NET = 5,
  OUTRO = 8.5,
  X = 0.4,
  // The app sits in a print: a white edge of 32, and a foot of 128 for the words.
  W = 1856,
  H = 920,
  SCALE = 4 / 3;
const run = (args) => new Promise((ok, bad) => spawn("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" }).on("exit", (c) => (c ? bad(new Error("ffmpeg failed")) : ok())));
const X264 = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", String(FPS)];
const sealed = existsSync("reports/sealed.json") ? JSON.parse(readFileSync("reports/sealed.json", "utf8")) : null;

const s = await start(4295);
const page = async () => {
  const p = await (await s.browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await p.goto(pathToFileURL(join(here, "cards.html")).href);
  await p.evaluate(() => Promise.all([document.fonts.load("700 20px O"), ...[...document.images].map((i) => i.decode().catch(() => {}))]));
  return p;
};
try {
  const parts = await Promise.all(DRAWN.map(scene));
  const bytes = s.seen.reduce((n, r) => n + r.body, 0),
    own = s.seen.filter((r) => r.url.startsWith(s.home));
  if (s.leaks().length || bytes) throw new Error(`The closing would be untrue: ${JSON.stringify(s.leaks())}`);
  const p = await page();
  await p.evaluate((d) => window.net(d), {
    total: s.seen.length,
    outside: s.seen.length - own.length,
    bytes,
    rows: ["hand_landmarker.task", ".wasm", "sample.webm", "index-"].map((k) => own.find((r) => r.url.includes(k))?.url.replace(s.home, "GET /")).filter(Boolean),
  });
  await p.screenshot({ path: join(work, "net.png") });
  await run(["-loop", "1", "-t", String(NET), "-i", join(work, "net.png"), ...X264, join(work, "net.mp4")]);
  await p.evaluate(
    (w) => window.words(w),
    sealed
      ? {
          big: [`${sealed.total.right} of ${sealed.total.want}`, "gestures recognized"],
          size: "150px",
          at: 530,
          line: `${sealed.total.missed} missed, ${sealed.total.extra} by accident, on ${sealed.clips.length} clips the app had never seen.`,
          small: `One person, one home, one run. ${sealed.speed.shown.toFixed(0)} pictures a second on the test computer.`,
        }
      : { big: ["Try it with", "your own hands."], size: "168px", at: 560, line: "It runs in the browser. Free and open source.", small: "The person in this film is drawn. The test with real, unseen clips has not been run yet." },
  );
  await p.evaluate(() => (document.querySelector("#end .by").innerHTML = "<b>Built by Jigar Prajapati</b><br><span>jigar48.github.io/automatewithjigar</span>"));
  const list = [await card("intro", INTRO, await page()), ...parts, { file: join(work, "net.mp4"), seconds: NET }, await card("outro", OUTRO, p)];
  let graph = list.map((_, i) => `[${i}:v]settb=AVTB,fps=${FPS},setsar=1[v${i}]`).join(";"),
    at = 0,
    last = "v0";
  list.slice(1).forEach((l, i) => {
    at += list[i].seconds - X;
    graph += `;[${last}][v${i + 1}]xfade=duration=${X}:offset=${at.toFixed(3)}[x${i}]`;
    last = `x${i}`;
  });
  const all = at + list.at(-1).seconds;
  if (all < 60 || all > 90) console.log("Note: outside 60 to 90 seconds.");
  await new Promise((ok) => spawn("python3", [join(here, "music.py"), all.toFixed(2)], { stdio: "inherit" }).on("exit", ok));
  await run([...list.flatMap((l) => ["-i", l.file]), "-i", join(here, "assets/music.m4a"), "-filter_complex", `${graph};[${last}]fade=t=out:st=${all - 0.6}:d=0.6,format=yuv420p[v];[${list.length}:a]afade=t=out:st=${all - 1.5}:d=1.5[a]`, "-map", "[v]", "-map", "[a]", "-t", String(all), ...X264.map((a) => (a === "17" ? "20" : a === "veryfast" ? "medium" : a)), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out]); // prettier-ignore
  console.log(`${all.toFixed(1)} seconds`);
} finally {
  await s.stop();
  rmSync(work, { recursive: true, force: true });
}
process.exit(0);

async function card(kind, seconds, p) {
  const dir = join(work, kind);
  mkdirSync(dir);
  for (let i = 0; i < seconds * FPS; i++) {
    await p.evaluate(([k, t]) => window.seek(k, t), [kind, i / FPS]);
    await p.screenshot({ path: join(dir, `${String(i).padStart(4, "0")}.jpg`), type: "jpeg", quality: 95 });
  }
  await run(["-framerate", String(FPS), "-i", join(dir, "%04d.jpg"), ...X264, `${dir}.mp4`]);
  return { file: `${dir}.mp4`, seconds };
}

async function scene(d) {
  const dir = join(work, d.clip),
    r = await film({ browser: s.browser, home: s.home, clip: join(clips, `${d.clip}.webm`), dir, size: [W / SCALE, H / SCALE], scale: SCALE, from: d.from, to: d.to, acts: d.acts, fps: FPS, say: (t) => console.log(d.clip, t) });
  for (const [g, n] of Object.entries(d.want)) if (r.seen.filter((x) => x === g).length !== n) throw new Error(`${d.clip}: the captions need ${n} × ${g}, the app noticed: ${r.seen.join(" ")}`);
  console.log(d.clip, r.n, "pictures, quality", r.quality, r.seen.join(" "));
  const p = await page(),
    seconds = r.n / FPS,
    starts = d.caps.map(([t]) => Math.max(0, t - d.from));
  for (const [i, [, text]] of d.caps.entries()) {
    await p.evaluate((t) => window.caption(t), text);
    await p.screenshot({ path: join(work, `${d.clip}-${i}.png`) });
  }
  const file = join(work, `${d.clip}.mp4`),
    under = d.caps.map((_, i) => ["-loop", "1", "-t", String((starts[i + 1] ?? seconds) - starts[i]), "-r", String(FPS), "-i", join(work, `${d.clip}-${i}.png`)]).flat();
  await run([...under, "-framerate", String(FPS), "-i", join(dir, "%05d.jpg"), "-filter_complex", `${d.caps.map((_, i) => `[${i}:v]`).join("")}concat=n=${d.caps.length}:v=1[b];[${d.caps.length}:v]scale=${W}:${H}[a];[b][a]overlay=32:32:shortest=1,format=yuv420p`, "-t", String(seconds), ...X264, file]); // prettier-ignore
  return { file, seconds };
}
