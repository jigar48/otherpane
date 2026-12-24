import type { Quad, Spot } from "../hand/window.ts";
import { Gestures, type Event as Gesture, type Seen } from "../hand/gestures.ts";
import { after, LOOKS, type LookId } from "../looks.ts";
import { MOST, Prints, type Print } from "../prints.ts";
import { Tracker, type Found } from "../track/tracker.ts";
import { View, type Taken } from "../view/view.ts";
import { Camera, trouble, TROUBLE, type Facing, type Trouble } from "./camera.ts";
import { canRecord, Clip, cut, LONGEST, type Shape } from "./clip.ts";
import { collage, jpeg, save, sheet } from "./collage.ts";
import { Guide } from "./guide.ts";
import { changed, darkness, gains } from "./light.ts";
import { LEVELS, Speed } from "./speed.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = $<HTMLCanvasElement>("picture"),
  camera = new Camera($<HTMLVideoElement>("camera")),
  video = camera.video,
  tracker = new Tracker(),
  speed = new Speed(),
  prints = new Prints(),
  guide = new Guide($("guide"));
let gestures = new Gestures(),
  view: View | null = null,
  mode: "start" | "camera" | "sample" = "start",
  mirror = true,
  facing: Facing = "user",
  promised = 30,
  look: LookId = "cartoon",
  seen: Seen | null = null,
  quad: Quad | null = null,
  shown = 0,
  hold: Quad | null = null,
  result: Found | null = null,
  room: { light: Uint8ClampedArray } | null = null,
  gain = [1, 1, 1],
  session = 0,
  drawnAt = 0,
  onScreen = 0,
  clip: Clip | null = null;
const photos = new Map<number, HTMLCanvasElement>(),
  arrived = new Map<number, number>();

/** What the app noticed, in order. The tests read this. It stays in the page and is never sent. */
const log: { type: string; t: number; print?: number; look?: string }[] = [];
let started = 0;
const note = (type: string, t: number, more: object = {}) => {
  log.push({ type, t: Math.round(t - started), ...more });
  if (log.length > 500) log.shift();
};

/* ---------- messages ---------- */
const WAIT = "Getting the hand tracking ready…";
type Say = { text: string; until: number; rank: number; button?: string; act?: () => void };
let saying: Say | null = null;
function say(text: string, seconds = 4, rank = 1, button?: string, act?: () => void) {
  const now = performance.now();
  if (saying && saying.until > now && saying.rank > rank) return;
  const same = saying?.text === text && !$("say").hidden;
  saying = { text, until: now + seconds * 1000, rank, button, act };
  if (same) return;
  const box = $("say");
  box.querySelector("span")!.textContent = text;
  const b = box.querySelector("button")!;
  b.hidden = !button;
  b.textContent = button ?? "";
  box.hidden = false;
}
const hush = () => {
  saying = null;
  $("say").hidden = true;
};
$("say").querySelector("button")!.onclick = () => {
  const act = saying?.act;
  hush();
  act?.();
};

/* ---------- looks ---------- */
const looks = LOOKS.map((l, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.role = "radio";
  b.dataset.look = l.id;
  b.title = `${l.hint} (${i + 1})`;
  b.textContent = l.name;
  b.onclick = () => choose(l.id, true);
  return b;
});
$("looks").append(...looks);
$("looks").onkeydown = (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  const i = (LOOKS.findIndex((l) => l.id === look) + d + LOOKS.length) % LOOKS.length;
  choose(LOOKS[i]!.id, true);
  looks[i]!.focus();
};
function choose(id: LookId, byHand = false) {
  look = id;
  document.body.dataset.look = id;
  looks.forEach((b) => {
    const on = b.dataset.look === id;
    b.ariaChecked = String(on);
    b.tabIndex = on ? 0 : -1;
    if (on) b.scrollIntoView({ block: "nearest", inline: "center", behavior: calm.matches ? "auto" : "smooth" });
  });
  const n = $("name");
  n.textContent = LOOKS.find((l) => l.id === id)!.name;
  n.classList.remove("on");
  void n.offsetWidth;
  n.classList.add("on");
  if (mode === "start") return;
  if (id === "freeze") view?.freeze(onScreen);
  if (id === "before" && !view?.hasPast(onScreen)) say("The past needs 3 seconds to fill up.", 3);
  if (id === "vanish" && byHand && !view?.hasRoom) void saveRoom();
}

/* ---------- the empty room ---------- */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let saving = false;
async function saveRoom(wait = 5, quiet = false) {
  if (saving || !view) return;
  saving = true;
  const mine = session,
    count = $("count");
  try {
    if (!quiet) {
      say("Step out of the picture and keep the camera still. I am saving the empty room.", wait + 2, 3);
      for (let i = wait; i > 0; i--) {
        count.textContent = String(i);
        count.hidden = false;
        await sleep(1000);
        if (mine !== session) return;
      }
      count.hidden = true;
    }
    if (quiet) {
      // The sample clip waits at its first picture, so a slow device gets a clean room too.
      video.pause();
      const from = performance.now();
      while (!(result && result.t >= from) && performance.now() - from < 8000) {
        await new Promise(requestAnimationFrame);
        if (mine !== session) return;
        picture(performance.now());
      }
    }
    const first = result?.light,
      from = onScreen;
    let n = 0,
      last = from,
      hands = false;
    const until = performance.now() + 6000;
    while (n < 14 && performance.now() < until) {
      await new Promise(requestAnimationFrame);
      if (mine !== session) return;
      if (quiet) picture(performance.now());
      const newest = Math.max(0, ...view.times());
      if (newest <= last) continue;
      last = newest;
      view.addRoom(n++);
      hands ||= (result?.hands.length ?? 0) > 0;
    }
    const light = result?.light;
    if (!first || !light || n < 5 || hands || changed(first, light, [1, 1, 1]) > 0.06) {
      view.dropRoom();
      room = null;
      if (!quiet)
        say(hands ? "I still see a hand. Step right out of the picture and try again." : "Something moved while I saved the room. Let's try again.", 9, 3, "Try again", () => void saveRoom());
      return;
    }
    room = { light: light.slice() };
    note("room", performance.now());
    if (!quiet) say("Empty room saved. Come back and make a frame. If somebody was still in it, save it again.", 8, 3, "Save again", () => void saveRoom());
  } finally {
    if (quiet && mine === session) void video.play().catch(() => {});
    saving = false;
    count.hidden = true;
  }
}

/* ---------- prints ---------- */
function count() {
  const n = prints.kept.length;
  $("photos").querySelector("b")!.textContent = String(n);
}
function takePicture(at: number | null) {
  const got = view?.cut(at, quad);
  if (!got) return say("Open the window first: make a frame with your fingers, or press Frame without hands.", 5);
  const { taken, quad: q } = got,
    mid = [0, 1].map((i) => q.reduce((s, p) => s + p[i]!, 0) / 4) as Spot,
    tall = (Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 4,
    turn = Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]);
  keep(taken, mid, tall / 0.775, turn);
}
function keep(taken: Taken, mid: Spot, half: number, turn: number) {
  const aspect = taken.image.width / taken.image.height,
    p = prints.add(0.11 + 0.775 * aspect, mid[0], mid[1], half, turn);
  if (!p) {
    view!.gl.deleteTexture(taken.tex);
    return say(`The wall is full with ${MOST} pictures. Save them, then delete some.`, 7, 2, "Pictures", () => openWall());
  }
  view!.keepPrint(p.id, taken);
  const c = document.createElement("canvas");
  [c.width, c.height] = [taken.image.width, taken.image.height];
  c.getContext("2d")!.putImageData(taken.image, 0, 0);
  photos.set(p.id, c);
  canvas.dataset.prints = String(prints.kept.length);
  note("print", performance.now(), { print: p.id });
  count();
}
let undo: { print: Print } | null = null;
function crumple(id: number) {
  const p = prints.find(id);
  if (!p || p.mode === "crumpling") return;
  forgetUndo();
  undo = { print: { ...p } };
  prints.crumple(id);
  gestures.forget(id);
  count();
  say("Picture deleted.", 7, 2, "Undo", () => {
    if (!undo) return;
    prints.list = prints.list.filter((q) => q.id !== undo!.print.id);
    prints.restore(undo.print);
    undo = null;
    count();
  });
}
function forgetUndo() {
  if (!undo) return;
  view?.dropPrint(undo.print.id);
  photos.delete(undo.print.id);
  prints.list = prints.list.filter((p) => p.id !== undo!.print.id);
  undo = null;
}
function openWall() {
  const list = $("prints");
  list.replaceChildren(
    ...prints.kept.map((p, i) => {
      const li = document.createElement("li"),
        c = sheet(photos.get(p.id)!),
        s = document.createElement("button"),
        d = document.createElement("button");
      c.role = "img";
      c.ariaLabel = `Picture ${i + 1}`;
      s.textContent = "Save";
      d.textContent = "Delete";
      s.ariaLabel = `Save picture ${i + 1}`;
      d.ariaLabel = `Delete picture ${i + 1}`;
      s.onclick = async () => save(await jpeg(sheet(photos.get(p.id)!)), `otherpane-${i + 1}.jpg`);
      d.onclick = () => {
        crumple(p.id);
        openWall();
      };
      const r = document.createElement("div");
      r.append(s, d);
      li.append(c, r);
      return li;
    }),
  );
  const any = prints.kept.length > 0;
  $("none").hidden = any;
  $<HTMLButtonElement>("collage").disabled = !any;
  const w = $<HTMLDialogElement>("wall");
  if (!w.open) w.showModal();
}
$("photos").onclick = openWall;
$("collage").onclick = async () =>
  save(
    await jpeg(
      collage(
        prints.kept.map((p) => photos.get(p.id)!),
        $<HTMLInputElement>("sign-wall").checked,
      ),
    ),
    "otherpane-collage.jpg",
  );

/* ---------- gestures ---------- */
function act(e: Gesture, t: number) {
  note(e.type, t, "print" in e ? { print: e.print } : {});
  if (e.type === "open") {
    if (look === "freeze") view?.freeze(t);
    hush();
  } else if (e.type === "look") {
    choose(after(look, !!view?.hasRoom));
    log.at(-1)!.look = look;
  } else if (e.type === "shoot") takePicture(e.at);
  else if (e.type === "grab") prints.hold(e.print);
  else if (e.type === "drop") prints.drop(e.print);
  else if (e.type === "throw") prints.throw(e.print, ...e.speed);
  else if (e.type === "crumple") crumple(e.print);
}
let dark = 0,
  moved = 0;
tracker.found = (f) => {
  if (mode === "start" || f.t < started) return;
  result = f;
  speed.note("hand", f.ms);
  const before = seen?.quad;
  seen = gestures.next(guide.open ? [] : f.hands, f.t, prints.targets());
  for (const h of seen.held) prints.drag(h.print, h.x, h.y);
  for (const e of seen.events) act(e, f.t);
  if (seen.quad && !before) view?.freeze(f.t);
  const now = performance.now();
  if (guide.open) return;
  dark = darkness(f.light) < 0.13 ? dark || now : 0;
  if (dark && now - dark > 1500) say("It is quite dark. Turn on a light so I can see your fingers.", 2, 2);
  else if (seen.hint === "one-hand" && !hold) say("I see one hand. Show both hands to make a frame.", 1.5, 0);
  if (room) {
    gain = gains(room.light, f.light).map((g, i) => gain[i]! + (g - gain[i]!) * 0.1);
    moved = look === "vanish" && (seen.quad || hold) && changed(room.light, f.light, gain) > 0.62 ? moved || now : 0;
    if (moved && now - moved > 2000) say("The camera or the room moved, so Vanish no longer fits.", 4, 1, "Save the room again", () => void saveRoom());
  }
};

/* ---------- mouse and touch ---------- */
const spot = (e: PointerEvent): Spot => {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * (canvas.width / canvas.height), (e.clientY - r.top) / r.height];
};
let drag: { print?: number; corner?: number; last: Spot; path: { t: number; p: Spot }[] } | null = null;
canvas.onpointerdown = (e) => {
  const p = spot(e),
    hit = prints.targets().findLast((r) => Math.abs(p[0] - r.x) < r.w && Math.abs(p[1] - r.y) < r.h);
  if (hit) {
    prints.hold(hit.id);
    drag = { print: hit.id, last: p, path: [{ t: e.timeStamp, p }] };
  } else if (hold) {
    const d = hold.map((c) => Math.hypot(c[0] - p[0], c[1] - p[1])),
      corner = d.indexOf(Math.min(...d));
    drag = { corner: d[corner]! < 0.09 ? corner : -1, last: p, path: [] };
  } else return;
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  const p = spot(e);
  if (drag.print) {
    prints.drag(drag.print, ...p);
    drag.path = [...drag.path.filter((q) => e.timeStamp - q.t < 120), { t: e.timeStamp, p }];
  } else if (hold) {
    const wide = canvas.width / canvas.height,
      inside = ([x, y]: Spot): Spot => [Math.max(0.01, Math.min(wide - 0.01, x)), Math.max(0.01, Math.min(0.99, y))],
      next = hold.map((c, i) => (drag!.corner === -1 || drag!.corner === i ? inside([c[0] + p[0] - drag!.last[0], c[1] + p[1] - drag!.last[1]]) : c)) as Quad;
    if (sound(next)) hold = next;
  }
  drag.last = p;
};
const sound = (q: Quad) => q.every((p, i) => { const b = q[(i + 1) % 4]!, c = q[(i + 2) % 4]!; return (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]) > 0.004; }); // prettier-ignore
canvas.onpointerup = canvas.onpointercancel = () => {
  if (drag?.print) {
    const a = drag.path[0]!,
      b = drag.path.at(-1)!,
      dt = Math.max(16, b.t - a.t) / 1000,
      v: Spot = [(b.p[0] - a.p[0]) / dt, (b.p[1] - a.p[1]) / dt];
    if (drag.path.length > 1 && Math.hypot(...v) > 1.15) prints.throw(drag.print, ...v);
    else prints.drop(drag.print);
  }
  drag = null;
};
function freeHands(on: boolean) {
  const wide = canvas.width / canvas.height,
    [w, h] = wide > 1 ? [0.36, 0.24] : [wide * 0.34, wide * 0.27];
  hold = on ? [[wide / 2 - w, 0.42 - h], [wide / 2 + w, 0.42 - h], [wide / 2 + w, 0.42 + h], [wide / 2 - w, 0.42 + h]] : null; // prettier-ignore
  $("hold").ariaPressed = String(on);
  $("hold").textContent = on ? "Close the frame" : "Frame without hands";
  if (on) {
    view?.freeze(onScreen);
    say("Drag the frame to move it. Drag a corner to stretch it.", 4);
  }
}
$("hold").onclick = () => freeHands(!hold);
$("shoot").onclick = () => {
  if (!hold && !seen?.quad) {
    freeHands(true);
    say("Here is a frame. Move it, then press Take picture.", 5, 2);
  } else takePicture(null);
};

/* ---------- drawing ---------- */
function picture(now: number) {
  if (mode === "start" || !view || video.readyState < 2) return;
  view.take(video, now, mirror);
  arrived.set(now, now);
  if (arrived.size > 20) arrived.delete(arrived.keys().next().value!);
  void tracker.look(video, now, LEVELS[speed.level]!.track, mirror);
}
function size() {
  if (!view || !video.videoWidth) return;
  const { videoWidth: w, videoHeight: h } = video,
    k = Math.min(1, LEVELS[speed.level]!.height / Math.min(w, h));
  view.resize(Math.round((w * k) / 2) * 2, Math.round((h * k) / 2) * 2);
  prints.wide = canvas.width / canvas.height;
  $("stage").style.setProperty("--wide", String(prints.wide));
}
function frame(now: number) {
  if (mode === "start" || !view) return;
  requestAnimationFrame(frame);
  speed.note("drawn", now);
  const times = view.times();
  if (!times.length) return;
  const newest = Math.max(...times),
    known = result?.t ?? 0;
  // If the hand tracking keeps up, show the picture the hands were found in, so the window sits exactly on the fingers.
  // If not, show the newest picture and move the window on to where the hands are going.
  const wait = speed.together && newest - known < 110,
    show = wait ? Math.max(...times.filter((t) => t <= known), 0) || newest : newest;
  const fresh = show !== onScreen,
    dt = Math.min(0.05, (now - drawnAt) / 1000);
  if (!fresh && speed.together && !prints.list.some((p) => p.mode !== "wall") && !drag && shown === (quad ? 1 : 0)) {
    drawnAt = now;
    return tidy(now);
  }
  drawnAt = now;
  if (fresh) {
    speed.note("shown", now);
    speed.note("delay", performance.now() - (arrived.get(show) ?? now));
    onScreen = show;
  }
  const live = seen?.quad ? (show > known ? gestures.ahead(Math.min(100, show - known)) : seen.quad) : null,
    target = live ?? hold;
  if (target) quad = target;
  const speedOfDoor = calm.matches ? 1 : dt / 0.16;
  shown = Math.max(0, Math.min(1, shown + (target ? speedOfDoor : -speedOfDoor)));
  if (!shown) quad = null;
  for (const gone of prints.step(dt)) if (undo?.print.id !== gone.id) view.dropPrint(gone.id);
  const tips = seen && !seen.quad && result && !guide.open && (seen.near !== null || seen.held.length) ? fingers(result) : [];
  if (hold && !live) for (const [x, y] of hold) tips.push({ x, y, on: false });
  view.draw({ t: show, quad, shown, look, gain, prints: prints.list, lit: seen?.held[0]?.print ?? seen?.near ?? null, tips, keep: !!target });
  if (clip) film();
  canvas.dataset.window = target
    ? target
        .flat()
        .map((n) => n.toFixed(4))
        .join(" ")
    : "";
  tidy(now);
}
const fingers = (f: Found) => f.hands.map((h) => ({ x: (h.points[4]![0] + h.points[8]![0]) / 2, y: (h.points[4]![1] + h.points[8]![1]) / 2, on: !!seen?.held.length }));
function tidy(now: number) {
  if (saying && saying.until < now) hush();
  if (speed.check(now, promised)) {
    size();
    note("quality", now);
  }
  document.body.dataset.quality = LEVELS[speed.level]!.name;
}

/* ---------- clips ---------- */
const maker = $<HTMLDialogElement>("maker");
let made: File | null = null,
  url = "";
function showMaker(done: boolean) {
  $("before").hidden = done;
  $("after").hidden = !done;
  if (!maker.open) maker.showModal();
}
$("clip").onclick = () => {
  if (clip) return clip.stop();
  if (!canRecord()) return say("This browser can't record video. Pictures still work.", 6, 2);
  showMaker(false);
};
$("again").onclick = () => showMaker(false);
$("record").onclick = async () => {
  maker.close();
  const mine = session,
    shape = (document.querySelector('input[name="shape"]:checked') as HTMLInputElement).value as Shape,
    c = $("count");
  guides(shape);
  for (let i = 3; i > 0; i--) {
    c.textContent = String(i);
    c.hidden = false;
    await sleep(1000);
    if (mine !== session) return;
  }
  c.hidden = true;
  const now = (clip = new Clip(shape, $<HTMLInputElement>("sign-clip").checked));
  $("clip").textContent = "Stop recording";
  $("rec").hidden = false;
  const file = await now.done;
  if (clip === now) clip = null;
  $("clip").textContent = "Record clip";
  $("rec").hidden = $("crop").hidden = true;
  if (!file || mine !== session) return;
  made = file;
  URL.revokeObjectURL(url);
  url = URL.createObjectURL(file);
  const v = $<HTMLVideoElement>("result");
  v.src = url;
  if (!calm.matches) void v.play().catch(() => {});
  const mb = (file.size / 1e6).toFixed(1);
  $("kind").textContent = file.type.includes("mp4") ? `MP4, ${mb} MB. Ready to post.` : `WebM, ${mb} MB. This browser can't make MP4. LinkedIn accepts WebM too.`;
  $("share-clip").hidden = !navigator.canShare?.({ files: [file] });
  showMaker(true);
};
function guides(shape: Shape, at: readonly [number, number] = [0.5, 0.5], c = cut(canvas.width / canvas.height, shape, at)) {
  const s = $("crop").style;
  $("crop").hidden = false;
  s.setProperty("--x", `${c.x * 100}%`);
  s.setProperty("--y", `${c.y * 100}%`);
  s.setProperty("--w", `${c.w * 100}%`);
  s.setProperty("--h", `${c.h * 100}%`);
}
function film() {
  if (!clip) return;
  const wide = canvas.width / canvas.height,
    c = clip.add(canvas, quad ? [quad.reduce((s, p) => s + p[0], 0) / 4 / wide, quad.reduce((s, p) => s + p[1], 0) / 4] : null);
  guides(clip.shape, [0, 0], c);
  $("rec").querySelector("span")!.textContent = `0:${String(Math.min(LONGEST, Math.floor(clip.seconds))).padStart(2, "0")}`;
  if (clip.seconds >= LONGEST) clip.stop();
}
$("save-clip").onclick = () => made && save(made, made.name);
$("share-clip").onclick = () => made && navigator.share({ files: [made] }).catch(() => {});
maker.onclose = () => $<HTMLVideoElement>("result").pause();

/* ---------- start and stop ---------- */
async function begin(kind: "camera" | "sample") {
  const mine = ++session;
  complain(null);
  document.body.classList.add("busy");
  const engine = tracker.start().then(
    () => ((document.body.dataset.hands = "ready"), null),
    (e: Error) => e,
  );
  try {
    view ??= new View(canvas);
    if (kind === "camera") {
      ({ mirror } = await camera.open(facing));
      promised = (video.srcObject as MediaStream).getVideoTracks()[0]!.getSettings().frameRate ?? 30;
    } else {
      mirror = true;
      promised = 30;
      await camera.sample(video.canPlayType('video/webm; codecs="vp9"') ? "sample.webm" : "sample.mp4");
    }
  } catch (e) {
    if (mine !== session) return;
    camera.close();
    document.body.classList.remove("busy");
    if ((e as Error).message === "no-webgl") return complain(["This browser can't draw the effects", "Turn on graphics acceleration in the browser settings, or try another browser."]);
    return complain(kind === "camera" ? TROUBLE[trouble(e)] : ["The sample clip did not load", "Check the internet connection and try again."]);
  }
  if (mine !== session) return camera.close();
  document.body.classList.remove("busy");
  mode = kind;
  document.body.dataset.mode = kind;
  $("start").hidden = true;
  $("live").hidden = false;
  $<HTMLVideoElement>("hero").pause();
  started = performance.now();
  gestures = new Gestures();
  [seen, result, quad, shown, onScreen, drawnAt, dark, room] = [null, null, null, 0, 0, started, 0, null];
  prints.calm = calm.matches;
  view.forgetPictures();
  view.dropRoom();
  size();
  speed.reset(started);
  choose(look);
  count();
  if (kind === "camera") {
    void camera.several().then((s) => ($("turn").hidden = !s));
    $("loading").textContent = WAIT;
    guide.show(calm.matches);
  }
  pump(mine);
  requestAnimationFrame(frame);
  const bad = await engine;
  if (mine !== session) return;
  $("loading").textContent = "";
  if (saying?.text === WAIT) hush();
  if (bad) return say("The hand tracking did not load. Use the buttons, or reload the page.", 60, 4);
  speed.reset(performance.now());
  navigator.serviceWorker?.controller?.postMessage("keep");
  if (kind === "sample") {
    // The clip begins with an empty room, so Vanish can be tried as well.
    say("This is a sample clip with a drawn person. Pick a look below.", 6, 2);
    const there = new Promise((r) => video.addEventListener("seeked", r, { once: true }));
    video.pause();
    video.currentTime = 0.1;
    await Promise.race([there, sleep(1500)]);
    if (mine === session) await saveRoom(0, true);
  }
}
/** Asks for every new camera picture. */
function pump(mine: number) {
  const again = () => mine === session && mode !== "start" && pump(mine);
  if (typeof video.requestVideoFrameCallback === "function")
    video.requestVideoFrameCallback((now) => {
      if (mine !== session) return;
      picture(now);
      again();
    });
  else {
    const old = $<HTMLVideoElement>("camera");
    let last = -1;
    const look = (now: number) => {
      if (mine !== session || mode === "start") return;
      if (old.currentTime !== last) {
        last = old.currentTime;
        picture(now);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }
}
function complain(what: readonly [string, string] | null) {
  const p = $("trouble");
  p.hidden = !what;
  if (what) [p.querySelector("strong")!.textContent, p.querySelector("span")!.textContent] = what;
}
/** Switches the camera off and goes back to the start page. */
function stop(why: Trouble | null = null) {
  if (mode === "start" && !camera.on) return;
  session++;
  mode = "start";
  clip?.drop();
  clip = null;
  camera.close();
  result = null;
  hush();
  guide.close();
  for (const d of document.querySelectorAll("dialog")) d.close();
  forgetUndo();
  for (const p of prints.list) view?.dropPrint(p.id);
  prints.list = [];
  photos.clear();
  hold = null;
  freeHands(false);
  view?.forgetPictures();
  view?.dropRoom();
  $("rec").hidden = $("crop").hidden = $("count").hidden = true;
  $("clip").textContent = "Record clip";
  document.body.dataset.mode = "start";
  document.body.classList.remove("busy");
  $("live").hidden = true;
  $("start").hidden = false;
  if (!calm.matches)
    void $<HTMLVideoElement>("hero")
      .play()
      .catch(() => {});
  away = false;
  if (why) complain(TROUBLE[why]);
}
let away = false;
$("go").onclick = () => void begin("camera");
$("try").onclick = () => void begin("sample");
$("stop").onclick = () => {
  if (prints.kept.length && !confirm("Stop and remove your pictures? Save the ones you like first.")) return;
  stop();
  $("go").focus();
};
$("turn").onclick = () => {
  facing = facing === "user" ? "environment" : "user";
  void reopen(true);
};
camera.gone = () => stop("gone");
// Leaving the page switches the camera off, not only closing it.
addEventListener("pagehide", () => stop());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (mode !== "camera" || away) return;
    camera.close();
    session++;
    clip?.stop();
    away = true;
  } else if (away) say("The camera went off when you left.", 1e6, 5, "Switch it on again", () => void reopen());
});
/** Opens the camera again without going back to the start page. Prints stay. */
async function reopen(turned = false) {
  const mine = ++session;
  try {
    const got = await camera.open(facing);
    if (mine !== session) return camera.close();
    mirror = got.mirror;
    away = false;
    view?.forgetPictures();
    if (turned) {
      view?.dropRoom();
      room = null;
    }
    gestures = new Gestures();
    seen = result = null;
    onScreen = 0;
    size();
    speed.reset(performance.now());
    pump(mine);
  } catch (e) {
    away = false;
    stop(trouble(e));
  }
}
video.addEventListener("resize", size);

/* ---------- help ---------- */
guide.over = () => {
  if (mode === "camera" && document.body.dataset.hands !== "ready") say(WAIT, 30, 0);
  canvas.focus({ preventScroll: true });
};
const more = $<HTMLDialogElement>("more");
$("help").onclick = () => {
  $("room-state").textContent = view?.hasRoom ? "Saved. Save it again if you moved the camera." : "Not saved yet. You will have 5 seconds to step out of the picture.";
  more.showModal();
  facts();
};
$("room").onclick = () => {
  more.close();
  look = "vanish";
  choose("vanish");
  void saveRoom();
};
function facts() {
  if (!more.open || !view) return;
  const now = performance.now();
  $("speed").textContent = [
    `Pictures a second: ${speed.rate("shown", now).toFixed(0)} (camera promises ${promised.toFixed(0)})`,
    `Finding hands: ${speed.handMs.toFixed(0)} ms`,
    `Camera picture to screen: ${speed.delayMs.toFixed(0)} ms`,
    `Quality: ${LEVELS[speed.level]!.name}, ${canvas.width} × ${canvas.height}`,
    `Graphics: ${view.name}`,
    `Processor cores: ${navigator.hardwareConcurrency}`,
  ].join("\n");
  setTimeout(facts, 1000);
}
$("copy").onclick = () => navigator.clipboard.writeText($("speed").textContent!).then(() => ($("copy").textContent = "Copied"));
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-close]")) b.onclick = () => b.closest("dialog")!.close();
addEventListener("keydown", (e) => {
  if (mode === "start" || document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = Number(e.key);
  if (n >= 1 && n <= LOOKS.length) choose(LOOKS[n - 1]!.id, true);
  else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    $("shoot").click();
  }
});
calm.addEventListener("change", () => (prints.calm = calm.matches));
if (calm.matches) $<HTMLVideoElement>("hero").autoplay = false;
else
  void $<HTMLVideoElement>("hero")
    .play()
    .catch(() => {});
Object.assign(window, { otherpane: { log, speed, prints, get seen() { return seen; }, get quad() { return quad; }, get result() { return result; } } }); // prettier-ignore

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.onmessage = (e) => e.data === "kept" && (document.body.dataset.kept = "yes");
  void navigator.serviceWorker.register("sw.js").then(async () => {
    await navigator.serviceWorker.ready;
    navigator.serviceWorker.controller?.postMessage("keep");
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => navigator.serviceWorker.controller?.postMessage("keep"));
}
