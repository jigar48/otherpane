// Plays clips to the finished app as if they were the camera, and counts what it notices.
//   npm run build && node bench/run.mjs private/clips open|sealed
// Clips are named A1.mp4 to A7.mp4 (open) and B1.mp4 to B8.mp4 (sealed). The sealed ones run once.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { camera, start } from "../e2e/recorder.mjs";
import { GESTURES, PLAN, score } from "./plan.mjs";

const [folder, part = "open"] = process.argv.slice(2),
  letter = { open: "A", sealed: "B" }[part],
  report = `reports/${part}.json`,
  git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
if (!letter) throw new Error("Say open or sealed.");
if (part === "sealed") {
  if (existsSync(report)) throw new Error("The sealed clips have been run. They run only once.");
  if (git("status", "--porcelain", "--", "src", "public", "index.html")) throw new Error("Commit the app first. The sealed test needs a frozen app.");
}
const clips = readdirSync(folder)
  .map((f) => ({ f, m: f.match(new RegExp(`^${letter}([1-8])\\b.*\\.(mp4|mov|webm|m4v)$`, "i")) }))
  .filter((c) => c.m)
  .sort((a, b) => a.m[1] - b.m[1]);
if (!clips.length) throw new Error(`No clips named ${letter}1 to ${letter}8 in ${folder}.`);
const work = mkdtempSync(join(tmpdir(), "otherpane-bench-")),
  out = [];
let graphics = "";
for (const [i, { f, m }] of clips.entries()) {
  const plan = PLAN[m[1]],
    film = join(work, `${i}.mjpeg`),
    from = join(folder, f);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", from, "-an", "-vf", "fps=30,scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'", "-q:v", "3", film]);
  const frames = execFileSync("ffprobe", ["-v", "error", "-count_packets", "-select_streams", "v", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", film], { encoding: "utf8" }),
    seconds = parseInt(frames) / 30,
    s = await start(4330 + i, { args: camera(film) }),
    p = await (await s.browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ["camera"] })).newPage();
  await p.goto(s.home);
  // The first start only loads the hand tracking. The second plays the clip from its beginning.
  await p.locator("#go").click();
  await p.waitForFunction(() => document.body.dataset.hands === "ready", null, { timeout: 60000 });
  await p.waitForTimeout(1000);
  await p.locator("#stop").click();
  await p.evaluate(
    ([print]) => {
      otherpane.log.length = 0;
      document.querySelector("#go").click();
      const wait = setInterval(() => {
        if (document.querySelector("#guide").hidden) return;
        document.querySelector("#ok").click();
        clearInterval(wait);
        if (!print) return;
        const put = () => {
          const { list, wide } = otherpane.prints,
            own = list.find((q) => q.mode !== "crumpling" && !q.used);
          if (own) {
            if (own.mode === "falling") Object.assign(own, { mode: "resting", x: wide / 2, y: 0.55, vy: 0 });
            if (own.mode === "resting") own.still = 0;
            if (own.mode === "flying" || own.mode === "wall") own.used = true;
          } else if (!window.making) {
            window.making = true;
            setTimeout(() => {
              document.querySelector("#hold").click();
              setTimeout(() => {
                document.querySelector("#shoot").click();
                document.querySelector("#hold").click();
                window.making = false;
              }, 250);
            }, 700);
          }
        };
        setInterval(put, 30);
      }, 10);
    },
    [!!plan.print],
  );
  await p.waitForTimeout(seconds * 1000);
  const r = await p.evaluate(() => {
      const s = otherpane.speed,
        mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0,
        now = performance.now();
      return { log: otherpane.log.map(({ type, t, look }) => ({ type, t, look })), shown: s.rate("shown", now, 5000), hand: mid(s.hand), delay: mid(s.delay), quality: document.body.dataset.quality };
    }),
    log = r.log.filter((e) => e.t <= seconds * 1000),
    leaks = s.leaks();
  await p.locator("#help").click();
  graphics = (await p.locator("#speed").innerText()).match(/Graphics: (.*)/)?.[1] ?? graphics;
  let steady = null;
  if (plan.steady) {
    let on = 0,
      at = null;
    for (const e of log) if (e.type === "open") at = e.t; else if (e.type === "close" && at !== null) (on += e.t - at), (at = null); // prettier-ignore
    const a = log.find((e) => e.type === "open")?.t,
      b = at !== null ? seconds * 1000 : log.findLast((e) => e.type === "close")?.t;
    if (a !== undefined) steady = (on + (at !== null ? b - at : 0)) / (b - a);
  }
  await s.stop();
  rmSync(film);
  const counts = score(plan, log.map((e) => e.type)); // prettier-ignore
  out.push({ clip: `${letter}${m[1]}`, name: plan.name, seconds: +seconds.toFixed(1), fingerprint: createHash("sha256").update(readFileSync(from)).digest("hex").slice(0, 16), counts, steady, speed: { shown: r.shown, hand: +r.hand.toFixed(1), delay: +r.delay.toFixed(1), quality: r.quality }, leaks: leaks.length, log });
  console.log(`${letter}${m[1]}  ${log.map((e) => `${(e.t / 1000).toFixed(1)} ${e.type}`).join("  ") || "nothing"}`);
}
rmSync(work, { recursive: true });
const all = Object.fromEntries(Object.keys(GESTURES).map((g) => [g, ["want", "right", "missed", "extra"].reduce((o, k) => ({ ...o, [k]: out.reduce((s, c) => s + c.counts[g][k], 0) }), {})])),
  sum = (k) => Object.values(all).reduce((s, g) => s + g[k], 0),
  mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1],
  data = { part, code: git("rev-parse", "HEAD"), date: new Date().toISOString().slice(0, 10), computer: `${cpus()[0].model}, ${cpus().length} cores, graphics: ${graphics}`, total: { want: sum("want"), right: sum("right"), missed: sum("missed"), extra: sum("extra") }, all, speed: { shown: mid(out.map((c) => c.speed.shown)), hand: mid(out.map((c) => c.speed.hand)), delay: mid(out.map((c) => c.speed.delay)) }, clips: out };
writeFileSync(report, `${JSON.stringify(data, null, 1)}\n`);
writeFileSync(
  report.replace("json", "md"),
  `# ${part === "sealed" ? "Sealed clips, run once" : "Open clips"}

${data.date}, code \`${data.code.slice(0, 10)}\`. Computer: ${data.computer}. Rules: [bench/RULES.md](../bench/RULES.md).

**${data.total.right} of ${data.total.want} gestures recognized, ${data.total.missed} missed, ${data.total.extra} by accident.** ${out.length} clips, ${(out.reduce((s, c) => s + c.seconds, 0) / 60).toFixed(1)} minutes.

| Gesture | Made | Recognized | Missed | By accident |
|---|---|---|---|---|
${Object.entries(all).map(([g, c]) => `| ${GESTURES[g]} | ${c.want} | ${c.right} | ${c.missed} | ${c.extra} |`).join("\n")}

| Clip | Length | Recognized | Missed | By accident | Pictures a second | Finding hands |
|---|---|---|---|---|---|---|
${out.map((c) => { const n = (k) => Object.values(c.counts).reduce((s, x) => s + x[k], 0); return `| ${c.clip} ${c.name} | ${c.seconds} s | ${n("right")} of ${n("want")} | ${n("missed")} | ${n("extra")} | ${c.speed.shown.toFixed(1)} | ${c.speed.hand} ms |`; }).join("\n")}

Middle values: ${data.speed.shown.toFixed(1)} pictures a second, ${data.speed.hand} ms to find the hands, ${data.speed.delay} ms from camera picture to screen.${out[0].steady === null ? "" : ` While framing in the first clip, the window stayed open ${(out[0].steady * 100).toFixed(0)}% of the time.`} Requests to other sites: ${out.reduce((s, c) => s + c.leaks, 0)}.
`,
); // prettier-ignore
console.log(`${data.total.right} of ${data.total.want} recognized, ${data.total.missed} missed, ${data.total.extra} by accident`);
process.exit(0);
