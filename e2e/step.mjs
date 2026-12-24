// Drives the real, finished app one picture at a time, so a slow computer can film it without dropped pictures.
// Only the clock and the clip are ours: hand tracking, gestures, drawing and buttons are the app's own.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Runs in the page before the app: time stands still until `tick` is called. */
function clock() {
  let now = 1000,
    frames = [],
    timers = [],
    n = 1,
    picture = null,
    playing = false;
  const film = () => document.querySelector("#camera"),
    soon = (ms) => new Promise((r) => real(r, ms)),
    real = window.setTimeout.bind(window);
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (frames.push(f), frames.length);
  window.setTimeout = (f, ms = 0, ...a) => (timers.push({ id: n, at: now + ms, f: () => f(...a) }), n++);
  window.clearTimeout = (id) => (timers = timers.filter((t) => t.id !== id));
  const play = HTMLMediaElement.prototype.play,
    pause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.play = async function () {
    if (this.id !== "camera") return play.call(this);
    if (this.readyState < 2) await new Promise((r) => this.addEventListener("loadeddata", r, { once: true }));
    playing = true;
  };
  HTMLMediaElement.prototype.pause = function () {
    if (this.id !== "camera") return pause.call(this);
    playing = false;
  };
  HTMLVideoElement.prototype.requestVideoFrameCallback = (f) => ((picture = f), 1);
  /** Moves on by `ms`. `at` is the place in the clip in seconds. */
  window.tick = async (ms, at) => {
    now += ms;
    const v = film();
    if (playing && at !== null && v.readyState >= 1) {
      const there = new Promise((r) => v.addEventListener("seeked", r, { once: true }));
      v.currentTime = at;
      await there;
      const f = picture;
      picture = null;
      if (f) {
        f(now);
        if (document.body.dataset.hands === "ready") for (let i = 0; i < 400 && window.otherpane.result?.t !== now; i++) await soon(4);
      }
    } else await soon(30);
    for (const t of timers.filter((t) => t.at <= now)) {
      timers = timers.filter((o) => o !== t);
      t.f();
      await soon(0);
    }
    const go = frames;
    frames = [];
    for (const f of go) f(now);
    for (const a of document.getAnimations()) {
      if (a.playState !== "paused") a.pause();
      a.currentTime = (a.currentTime ?? 0) + ms;
      if (a.currentTime >= a.effect.getComputedTiming().endTime) a.finish();
    }
  };
  window.playing = () => playing;
}

/**
 * Films one clip in the app. `acts` are [second, function in the page], `from` and `to` say what to keep.
 * Without `dir` nothing is saved, without `clip` the site's own sample clip plays. Returns how many pictures were kept and what the app noticed.
 */
export async function film({ browser, home, clip, dir, size = [900, 640], scale = 1, from = 0, to, acts = [], fps = 30, say }) {
  if (dir) mkdirSync(dir, { recursive: true });
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: scale, serviceWorkers: "block" }),
    p = await c.newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => console.error(e.message));
  await p.addInitScript(clock);
  if (clip) await p.route("**/sample.*", (r) => r.fulfill({ path: clip, contentType: "video/webm", headers: { "accept-ranges": "bytes" } }));
  await p.goto(home);
  await p.evaluate(() => document.querySelector("#try").click()); // A normal click waits for the clock, and the clock is ours.
  const tick = (at) => p.evaluate(([ms, at]) => window.tick(ms, at), [1000 / fps, at]);
  // The app first loads the hand tracking and saves the empty room.
  for (let i = 0; i < 2000 && !(await p.evaluate(() => window.playing() && window.otherpane.log.some((e) => e.type === "room"))); i++) await tick(null);
  const begin = await p.evaluate(() => (document.querySelector("#say").hidden = true, window.otherpane.log.length)); // prettier-ignore
  const todo = [...acts];
  let n = 0;
  for (let i = 3; i / fps < to; i++) {
    const t = i / fps;
    while (todo.length && todo[0][0] <= t) await p.evaluate(todo.shift()[1]);
    await tick(t + 0.5 / fps);
    if (!dir || t < from) continue;
    const { data } = await (p.cdp ??= await c.newCDPSession(p)).send("Page.captureScreenshot", { format: "jpeg", quality: 94 });
    writeFileSync(join(dir, `${String(n++).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
    if (n % 150 === 0) say?.(`${n} pictures`);
  }
  const seen = await p.evaluate((b) => window.otherpane.log.slice(b).map((e) => e.type), begin),
    quality = await p.evaluate(() => document.body.dataset.quality);
  await c.close();
  return { n, seen, quality };
}
