// Browser tests on the finished site.   npm run build && npm run test:browser [-- part of a name]
// Films made from the sample clip play the part of the camera. Needs ffmpeg.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { camera, live, names, start } from "./recorder.mjs";
import { film } from "./step.mjs";

const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg",
  work = mkdtempSync(join(tmpdir(), "otherpane-e2e-")),
  only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
/** `cut` is the part of the sample clip to use, as start and length in seconds. */
const cameraFilm = (name, filter, cut = []) => {
  const file = join(work, `${name}.mjpeg`);
  execFileSync(ffmpeg, ["-v", "error", "-y", ...(cut.length ? ["-ss", String(cut[0]), "-t", String(cut[1])] : []), "-i", "public/sample.mp4", "-vf", `${filter},format=yuvj420p`, "-q:v", "3", file]);
  return file;
};
const ok = (is, why) => {
  if (!is) throw new Error(why);
};
const until = (p, what, arg, ms = 20000) => p.waitForFunction(what, arg, { timeout: ms });
/** The picture on the screen as 96 by 54 gray dots. */
const look = (p) =>
  p.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => {
          const c = Object.assign(document.createElement("canvas"), { width: 96, height: 54 }),
            g = c.getContext("2d");
          g.drawImage(document.querySelector("#picture"), 0, 0, 96, 54);
          const d = g.getImageData(0, 0, 96, 54).data;
          done(Array.from({ length: 96 * 54 }, (_, i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3));
        }),
      ),
  );
/** Average difference inside a box given in dots. */
const apart = (a, b, [x0, y0, x1, y1]) => {
  let s = 0,
    n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, n++) s += Math.abs(a[y * 96 + x] - b[y * 96 + x]);
  return s / n;
};
const jump = async (p, t, wait = 700) => {
  await p.evaluate(
    (t) =>
      new Promise((done) => {
        const v = document.querySelector("#camera");
        v.addEventListener("seeked", done, { once: true });
        v.currentTime = t;
      }).then(() => 0),
    t,
  );
  await p.waitForTimeout(wait);
};
const lights = (p) => p.evaluate(() => (window.tracks ?? []).map((t) => t.readyState));
/** Remembers every camera track the page opens, so the test can see that each one was ended. */
const watchCamera = (c) =>
  c.addInitScript(() => {
    window.tracks = [];
    if (!navigator.mediaDevices) return;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (o) => {
      window.asked = o;
      const s = await real(o);
      window.tracks.push(...s.getTracks());
      return s;
    };
  });
const desk = { viewport: { width: 1000, height: 700 } },
  CENTER = [38, 14, 58, 32];

const tests = {
  "Camera on: hands open the window, and nothing leaves the device": {
    film: () => cameraFilm("all", "scale=960:-2"),
    async run({ page, s }) {
      const p = await page({ permissions: ["camera"] }, "#go");
      await until(p, () => otherpane.log.some((e) => e.type === "open"), null, 75000);
      await p.locator("#shoot").click();
      await until(p, () => otherpane.log.some((e) => e.type === "print"));
      await p.waitForTimeout(4000);
      const outside = s.leaks();
      ok(s.seen.some((r) => r.url.endsWith("hand_landmarker.task")), "the recorder must have seen the model being loaded");
      ok(!outside.length, `left the device: ${JSON.stringify(outside)}`);
      ok(await p.evaluate(() => !document.cookie && !localStorage.length && !sessionStorage.length), "something about the visitor was stored");
      return `${s.seen.length} requests, all of them for the site's own files`;
    },
  },
  "Every gesture in the sample clip, and nothing else": {
    // Picture by picture, so the result does not depend on how fast this computer is.
    async run({ s }) {
      const { seen } = await film({ browser: s.browser, home: s.home, to: 27.5, fps: 15 }),
        n = (g) => seen.filter((x) => x === g).length;
      ok(n("open") === 3 && n("shoot") === 2 && n("print") === 2 && n("look") === 2 && n("throw") === 1 && n("crumple") === 1 && n("grab") <= 2, seen.join(" "));
      return seen.filter((g) => g !== "quality").join(", ");
    },
  },
  "Stop, hiding and leaving switch the camera off": {
    film: () => cameraFilm("short", "scale=640:-2", [0, 6]),
    async run({ context }) {
      const c = await context({ permissions: ["camera"] });
      await watchCamera(c);
      const p = await live(c, home());
      ok((await lights(p)).join() === "live", "the camera should be on");
      ok(await p.evaluate(() => !window.asked.audio), "the microphone was asked for");
      await p.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      ok((await lights(p)).join() === "ended", "hiding the page must end the camera");
      await p.evaluate(() => {
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await p.getByRole("button", { name: "Switch it on again" }).click();
      await until(p, () => window.tracks.at(-1).readyState === "live" && window.tracks.length === 2);
      await p.locator("#stop").click();
      ok(
        (await lights(p)).every((x) => x === "ended"),
        "Stop must end the camera",
      );
      ok(await p.locator("#start").isVisible(), "Stop goes back to the start page");
      await p.locator("#go").click();
      await until(p, () => window.tracks.length === 3 && document.body.dataset.mode === "camera");
      await p.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
      ok(
        (await lights(p)).every((x) => x === "ended"),
        "leaving must end the camera",
      );
    },
  },
  "Dark room message": {
    film: () => cameraFilm("dark", "scale=640:-2,colorlevels=romax=0.09:gomax=0.09:bomax=0.09", [4, 5]),
    async run({ page }) {
      const p = await page({ permissions: ["camera"] }, "#go");
      await p.getByText("It is quite dark").waitFor();
    },
  },
  "One hand message": {
    film: () => cameraFilm("one", "scale=960:-2,drawbox=x=0:y=0:w=iw/2:h=ih:c=gray:t=fill,tpad=stop_mode=clone:stop_duration=5", [23.9, 0.5]),
    async run({ page }) {
      const p = await page({ permissions: ["camera"] }, "#go");
      await p.getByText("I see one hand").waitFor({ timeout: 40000 });
      ok(!(await names(p)).includes("open"), "one hand must not open the window");
    },
  },
  "Refused camera, no camera, no graphics": {
    async run({ context, extra }) {
      const c = await context({});
      await c.addInitScript(() => navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = async () => Promise.reject(new DOMException("no", "NotAllowedError"))));
      const p = await c.newPage();
      await p.goto(home());
      await p.locator("#go").click();
      const said = p.locator("#trouble");
      await said.waitFor();
      ok(/camera/i.test(await said.innerText()) && /allow/i.test(await said.innerText()), `refused: ${await said.innerText()}`);
      const none = await extra([]),
        q = await (await none.newContext(desk)).newPage();
      await q.goto(home());
      await q.locator("#go").click();
      await q.locator("#trouble").waitFor();
      ok(/no camera|find a camera/i.test(await q.locator("#trouble").innerText()), `none: ${await q.locator("#trouble").innerText()}`);
      ok(await q.locator("#try").isVisible(), "the sample clip must still be offered");
      const flat = await extra(["--disable-3d-apis"]),
        r = await (await flat.newContext(desk)).newPage();
      await r.goto(home());
      await r.locator("#try").click();
      await r.getByText("can't draw the effects").waitFor();
    },
  },
  "Every look by button, and Vanish really empties the room": {
    async run({ page }) {
      const p = await page({}, "#try");
      await until(p, () => otherpane.log.some((e) => e.type === "room"));
      await jump(p, 0.4);
      const empty = await look(p);
      await p.locator("#hold").click();
      // At this moment the person stands in the middle and makes no frame.
      await p.evaluate(() => (document.querySelector("#camera").playbackRate = 0.3));
      await jump(p, 10.5);
      const seen = {};
      for (const b of await p.locator("#looks button").all()) {
        const id = await b.getAttribute("data-look");
        await b.click();
        ok((await b.getAttribute("aria-checked")) === "true", `${id} is not marked as chosen`);
        await jump(p, 10.5, 900);
        seen[id] = await look(p);
      }
      const ids = Object.keys(seen);
      ok(ids.length === 7, `${ids.length} looks`);
      for (const a of ["cartoon", "pencil", "heat", "neon"]) for (const b of ["cartoon", "pencil", "heat", "neon"]) ok(a === b || apart(seen[a], seen[b], CENTER) > 8, `${a} looks like ${b}`);
      const gone = apart(empty, seen.vanish, CENTER),
        there = apart(empty, seen.freeze, CENTER);
      ok(gone < 4 && there > 20, `inside the frame: vanish ${gone.toFixed(1)}, with the person ${there.toFixed(1)}`);
      return `difference from the empty room inside the frame: ${gone.toFixed(1)} with Vanish, ${there.toFixed(1)} without`;
    },
  },
  "Freeze stands still, 3 seconds ago is 3 seconds ago": {
    async run({ page }) {
      const p = await page({}, "#try");
      await until(p, () => otherpane.log.some((e) => e.type === "room"));
      await p.locator("#hold").click();
      const slow = (k) => p.evaluate((k) => (document.querySelector("#camera").playbackRate = k), k);
      await slow(0.4);
      await jump(p, 9.2);
      await p.locator('button[data-look="freeze"]').click();
      await p.waitForTimeout(700);
      const a = await look(p);
      // A lower quality must not lose the frozen picture.
      await p.evaluate(() => (otherpane.speed.level < 2 ? (otherpane.speed.level++, document.querySelector("#camera").dispatchEvent(new Event("resize"))) : 0));
      await p.waitForTimeout(1300);
      const b = await look(p),
        inside = apart(a, b, CENTER),
        outside = apart(a, b, [40, 38, 76, 54]);
      ok(inside < 1.5 && outside > 1.5, `inside moved ${inside.toFixed(1)}, outside ${outside.toFixed(1)}`);
      // The person walks in at 2 to 3.2 seconds. Hands make their own frame from 3.8 to 9 seconds, so look before and after that.
      await slow(1);
      await p.locator('button[data-look="before"]').click();
      await p.locator("#hold").click();
      await jump(p, 0.1, 400);
      const empty = await look(p),
        reach = (t) => until(p, (t) => document.querySelector("#camera").currentTime > t, t);
      await p.locator("#hold").click();
      await reach(3.25);
      const early = apart(empty, await look(p), CENTER);
      await reach(10.2);
      const late = apart(empty, await look(p), CENTER);
      ok(early < 8 && late > 24, `difference from the empty room in the window: ${early.toFixed(1)} early, ${late.toFixed(1)} later`);
      return `frozen part moved ${inside.toFixed(1)}, the rest ${outside.toFixed(1)}. Past window: ${early.toFixed(1)} while the room was still empty 3 seconds before, ${late.toFixed(1)} after`;
    },
  },
  "Pictures: take, drag, throw, delete, undo, collage": {
    async run({ page }) {
      const p = await page({}, "#try");
      // Almost stop the clip, so that its own gestures do not touch the prints.
      await p.evaluate(() => (document.querySelector("#camera").playbackRate = 0.1));
      await jump(p, 2.6);
      await p.locator("#shoot").click(); // The first press opens a frame.
      await p.waitForTimeout(500);
      for (const l of ["cartoon", "neon", "pencil"]) {
        await p.locator(`button[data-look="${l}"]`).click();
        await p.waitForTimeout(400);
        await p.locator("#shoot").click();
      }
      await until(p, () => otherpane.prints.kept.length === 3);
      await until(p, () => otherpane.prints.list.at(-1).mode === "resting");
      const box = await p.locator("#picture").boundingBox(),
        where = () =>
          p.evaluate(() => {
            const q = otherpane.prints.list.at(-1);
            return { id: q.id, x: q.x / otherpane.prints.wide, y: q.y, mode: q.mode };
          }),
        dot = (x, y) => [box.x + x * box.width, box.y + y * box.height],
        from = await where();
      await p.mouse.move(...dot(from.x, from.y));
      await p.mouse.down();
      await p.mouse.move(...dot(0.3, 0.4), { steps: 8 });
      await p.waitForTimeout(250);
      await p.mouse.move(...dot(0.301, 0.4));
      await p.mouse.up();
      const put = await where();
      ok(put.mode === "resting" && Math.abs(put.x - 0.3) < 0.03 && Math.abs(put.y - 0.4) < 0.05, `dropped at ${JSON.stringify(put)}`);
      await p.mouse.down();
      // A swing of a tenth of a second, made inside the page, so a slow computer cannot stretch it.
      await p.evaluate(
        ([from, to]) => {
          const c = document.querySelector("#picture"),
            send = (type, k) => c.dispatchEvent(new PointerEvent(type, { clientX: from[0] + (to[0] - from[0]) * k, clientY: from[1] + (to[1] - from[1]) * k, pointerId: 1, bubbles: true }));
          for (let i = 1; i <= 6; i++) {
            for (const t = performance.now(); performance.now() - t < 16; );
            send("pointermove", i / 6);
          }
          send("pointerup", 1);
        },
        [dot(0.3, 0.4), dot(0.75, 0.35)],
      );
      await p.mouse.up();
      ok(["flying", "wall"].includes((await where()).mode), `a fast swing must throw it, it is ${(await where()).mode}`);
      await until(p, () => otherpane.prints.list.every((q) => q.mode === "wall"));
      await p.locator("#photos").click();
      ok((await p.locator("#prints li").count()) === 3, "three prints on the wall");
      await p.getByRole("button", { name: "Delete picture 1" }).click();
      ok((await p.locator("#prints li").count()) === 2, "two prints left");
      await p.locator("#wall [data-close]").click();
      await p.getByRole("button", { name: "Undo" }).click();
      ok((await p.locator("#photos b").innerText()) === "3", "undo brings it back");
      await p.locator("#photos").click();
      const [file] = await Promise.all([p.waitForEvent("download"), p.locator("#collage").click()]),
        size = await measure(await file.path());
      ok(size.width === 2400 && size.height > 600, JSON.stringify(size));
      return `collage of ${size.width} × ${size.height}`;
    },
  },
  "Clip: tall, stops by itself at 15 seconds": {
    async run(t) {
      return clipTest(t, "tall", null, 1350);
    },
  },
  "Clip: square, stopped by hand": {
    async run(t) {
      return clipTest(t, "square", 4000, 1080);
    },
  },
  "Works without internet after the first visit": {
    async run({ page, s, context }) {
      s.late(2500);
      const c = await context({}),
        first = await c.newPage();
      // Stay on the start page until its video plays and the offline copy is made, as a real visitor would.
      await first.goto(home());
      await until(first, () => [...document.querySelectorAll("video")].find((v) => v.currentSrc.includes("hero"))?.readyState >= 3);
      const made = await first.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(r, 15000, false))]));
      ok(made, "the offline copy was not made");
      // On GitHub Pages a video kept in pieces broke the offline copy. So the whole file must be asked for again.
      ok(s.seen.some((r) => /hero\.webm$/.test(r.url) && r.part) && s.seen.some((r) => /hero\.webm$/.test(r.url) && !r.part), "the offline copy must not be made from pieces of a video");
      const p = await live(c, home(), "#try");
      await until(p, () => document.body.dataset.kept === "yes", null, 40000);
      s.online(false);
      await p.close();
      const q = await live(c, home(), "#try");
      await until(q, () => otherpane.log.some((e) => e.type === "open"), null, 45000);
      s.online(true);
      return "the hand tracking and the sample clip ran with the connection cut";
    },
  },
  "Phone: fits, back camera, big buttons": {
    film: () => cameraFilm("phone", "scale=960:-2,crop=ih*3/4:ih", [4, 5]),
    async run({ context }) {
      const c = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["camera"] });
      await watchCamera(c);
      const p = await c.newPage();
      await p.goto(home());
      const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      ok(await fits(), "the start page is too wide");
      await p.locator("#go").click();
      await p.locator("#guide").waitFor();
      ok(await fits(), "the guide is too wide");
      await p.locator("#ok").click();
      ok(await fits(), "the camera page is too wide");
      ok((await p.evaluate(() => window.asked.video.facingMode.ideal ?? window.asked.video.facingMode)) === "user", "the front camera comes first");
      for (const b of await p.locator("#dock button:visible").all()) ok((await b.boundingBox()).height >= 43, `${await b.innerText()} is too small for a thumb`);
      await p.evaluate(() => (document.querySelector("#turn").hidden = false));
      await p.locator("#turn").click();
      await until(p, () => window.tracks.length === 2);
      ok((await p.evaluate(() => window.asked.video.facingMode.ideal ?? window.asked.video.facingMode)) === "environment", "the other camera is the back camera");
      ok((await lights(p)).join() === "ended,live", "the front camera must be ended");
    },
  },
  "Reduced motion": {
    film: () => cameraFilm("calm", "scale=640:-2", [0, 6]),
    async run({ context }) {
      const c = await context({ reducedMotion: "reduce", permissions: ["camera"] }),
        p = await c.newPage();
      await p.goto(home());
      await p.waitForTimeout(700);
      ok(await p.locator("#hero").evaluate((v) => v.paused), "the opening film must not play");
      await p.locator("#go").click();
      await p.locator("#guide").waitFor();
      ok(
        await p.locator("#guide img").evaluateAll((l) => l.length === 5 && l.every((i) => i.src.endsWith("-still.webp") && i.closest("li").classList.contains("on"))),
        "the guide must show five still pictures",
      );
      await p.locator("#ok").click();
      await p.locator("#hold").click();
      await p.waitForTimeout(400);
      await p.locator("#shoot").click();
      ok(await p.evaluate(() => otherpane.prints.list[0].mode !== "falling"), "prints must not fall");
    },
  },
  "Guide: five gestures in ten seconds, and keys": {
    film: () => cameraFilm("guide", "scale=640:-2", [0, 6]),
    async run({ context }) {
      const c = await context({ permissions: ["camera"] }),
        p = await c.newPage();
      await p.goto(home());
      await p.locator("#go").click();
      await p.locator("#guide").waitFor();
      const from = Date.now();
      await p.locator("#guide").waitFor({ state: "hidden", timeout: 14000 });
      const took = (Date.now() - from) / 1000;
      ok(took > 8 && took < 13, `it took ${took} seconds`);
      await p.keyboard.press("4");
      ok((await p.locator('button[data-look="neon"]').getAttribute("aria-checked")) === "true", "key 4 is neon");
      await p.locator("#help").click();
      await p.getByText("Speed on this device").waitFor();
      ok(await p.evaluate(() => document.fonts.check('16px "Anybody Variable"')), "the font did not load");
      return `${took.toFixed(1)} seconds`;
    },
  },
};

async function clipTest({ page }, shape, stopAfter, tall) {
  const p = await page({}, "#try");
  await p.locator("#clip").click();
  await p.locator(`input[value="${shape}"]`).check();
  await p.locator("#record").click();
  await p.locator("#rec").waitFor();
  const from = Date.now();
  if (stopAfter) {
    await p.waitForTimeout(stopAfter);
    await p.locator("#clip").click();
  }
  await p.locator("#after").waitFor({ timeout: 40000 });
  const took = (Date.now() - from) / 1000,
    [file] = await Promise.all([p.waitForEvent("download"), p.locator("#save-clip").click()]),
    path = await file.path(),
    size = await measure(path);
  ok(size.width === 1080 && size.height === tall, JSON.stringify(size));
  ok(stopAfter || (took > 14 && took < 18), `it stopped after ${took} seconds`);
  ok(statSync(path).size > 100000, "the file is nearly empty");
  return `${file.suggestedFilename()}, ${size.width} × ${size.height}, ${(statSync(path).size / 1e6).toFixed(1)} MB, ${took.toFixed(1)} s`;
}
async function measure(path) {
  const r = spawnSync(ffmpeg, ["-hide_banner", "-i", path], { encoding: "utf8" }).stderr,
    m = r.match(/Video:.*?(\d{3,5})x(\d{3,5})/);
  if (!m) throw new Error(`not a picture or video: ${readFileSync(path).subarray(0, 12).toString("hex")}`);
  return { width: +m[1], height: +m[2] };
}

// PORT lets two runs with different tests go side by side.
let port = +(process.env.PORT ?? 4310),
  home = () => "";
let bad = 0;
const todo = Object.entries(tests).filter(([n]) => !only.length || only.some((o) => n.toLowerCase().includes(o.toLowerCase())));
// One after the other: hand tracking needs the whole processor, as it does for a visitor.
for (const [name, t] of todo) {
  const from = Date.now(),
    trouble = [],
    more = [],
    clip = t.film?.(),
    s = await start(port++, { args: clip ? camera(clip) : [] });
  home = () => s.home;
  const context = async (o) => {
    const c = await s.browser.newContext({ ...desk, ...o });
    c.on("weberror", (e) => trouble.push(e.error().message));
    c.on("console", (m) => m.type() === "error" && !/^INFO:|XNNPACK/.test(m.text()) && trouble.push(m.text()));
    return c;
  };
  const extra = async (args) => {
    const b = await (await import("playwright")).chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader", "--use-fake-ui-for-media-stream", ...args] });
    more.push(b);
    return b;
  };
  let why = "",
    note = "";
  try {
    note = (await t.run({ s, context, extra, page: async (o, how) => live(await context(o), s.home, how) })) ?? "";
    if (trouble.length) why = `errors on the page: ${[...new Set(trouble)].join(" | ")}`;
  } catch (e) {
    why = `${e.message}${trouble.length ? ` | errors on the page: ${trouble.join(" | ")}` : ""}`;
  }
  for (const b of more) await b.close();
  if (!why && s.leaks().length) why = `left the device: ${JSON.stringify(s.leaks())}`;
  await s.stop();
  bad += why ? 1 : 0;
  console.log(`${why ? "FAIL" : "ok  "} ${name} (${((Date.now() - from) / 1000).toFixed(0)} s)${why ? `\n     ${why}` : note ? `\n     ${note}` : ""}`);
}
rmSync(work, { recursive: true, force: true });
console.log(bad ? `${bad} of ${todo.length} failed` : `All ${todo.length} passed`);
process.exit(bad ? 1 : 0);
