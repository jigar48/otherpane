// Turns hands into a window and a few clear events. Knows nothing about cameras or screens, so it can be tested with plain numbers.
import { dist, read, type Hand, type Reading } from "./pose.ts";
import { Smooth } from "./smooth.ts";
import { corners, far, upright, usable, web, type Quad, type Spot, type Way } from "./window.ts";

export type Event =
  | { type: "open" }
  | { type: "close" }
  | { type: "look" }
  | { type: "shoot"; at: number }
  | { type: "grab"; print: number }
  | { type: "drop"; print: number }
  | { type: "throw"; print: number; speed: Spot }
  | { type: "crumple"; print: number };

/** A printed picture that hands can touch: middle, and half its width and height. */
export type Target = { id: number; x: number; y: number; w: number; h: number };
export type Held = { print: number; x: number; y: number };
export type Seen = { quad: Quad | null; hands: number; hint: "one-hand" | null; held: Held[]; near: number | null; events: Event[] };

type Track = {
  id: number;
  hand: Hand;
  read: Reading;
  seen: number;
  pinched: boolean;
  /** The hand has been open since the last pinch or fist, so a new one counts. */
  ready: boolean;
  over: { print: number; t: number } | null;
  fist: number;
  /** Since when a hand that holds a print is no longer pinching. */
  loose: number;
  held: number | null;
  tip: Smooth;
  path: { t: number; p: Spot; raw: Spot }[];
};

export const RULES = {
  /** How long the frame must be there before the window opens, and how long it may be lost before it closes. */
  open: 110,
  close: 260,
  /** The two-finger sign must be held this long, and be gone this long before it counts again. */
  look: 330,
  again: 350,
  /** A picture needs a window that has been open this long; both hands must close within `together`. */
  aim: 350,
  together: 280,
  crumple: 170,
  loose: 80,
  /** Picture heights a second. */
  throw: 1.15,
};

/** The fastest movement just before the hand let go. Raw places, because smoothed ones arrive late, over at least 60 ms, so that jitter does not count. */
function swing(path: { t: number; raw: Spot }[]): Spot {
  let best: Spot = [0, 0];
  for (const [i, a] of path.entries())
    for (const b of path.slice(i + 1)) {
      const dt = (b.t - a.t) / 1000,
        v: Spot = [(b.raw[0] - a.raw[0]) / dt, (b.raw[1] - a.raw[1]) / dt];
      if (dt >= 0.06 && Math.hypot(...v) > Math.hypot(...best)) best = v;
    }
  return best;
}

/** The tracker sometimes reports one hand twice for a moment. Keeps the surer one. */
const single = (hands: Hand[]) =>
  hands.filter((h, i) => !hands.some((o, k) => k !== i && dist(h.points[9]!, o.points[9]!) < Math.max(read(h).size, read(o).size) * 0.4 && (o.score > h.score || (o.score === h.score && k < i))));

const letGo = (print: number, speed: Spot): Event => (Math.hypot(...speed) > RULES.throw ? { type: "throw", print, speed } : { type: "drop", print });

export class Gestures {
  #tracks: Track[] = [];
  #next = 1;
  #pair: [number, number] | null = null;
  #way: Way | null = null;
  #corner = new Smooth();
  #quad: Quad | null = null;
  #since = 0;
  #last = 0;
  #open = false;
  #opened = 0;
  #aims: { t: number; gap: number }[] = [];
  #shut = false;
  #busy = 0;
  #sign = 0;
  #signed = false;
  #signSeen = 0;
  #one = 0;
  #oneSeen = 0;
  #before = 0;
  #gap = 33;

  /** `hands` are the hands in one camera picture, `t` its time in milliseconds. */
  next(found: Hand[], t: number, prints: readonly Target[] = []): Seen {
    const hands = single(found);
    const events: Event[] = [];
    // On a slow device the pictures come far apart. Hands must not be forgotten in between.
    if (this.#before) this.#gap += (Math.min(600, t - this.#before) - this.#gap) * 0.3;
    this.#before = t;
    this.#follow(hands, t, events);
    this.#window(t, events);
    this.#look(t, events);
    const near = this.#touch(t, prints, events);
    const corners = this.#tracks.filter((k) => k.seen === t && k.read.pose === "corner").length;
    if (!this.#open && hands.length === 1 && corners === 1) {
      this.#one ||= t;
      this.#oneSeen = t;
    } else if (this.#open || hands.length > 1 || t - this.#oneSeen > 300) this.#one = 0;
    return {
      quad: this.#open && this.#quad ? upright(this.#quad) : null,
      hands: hands.length,
      hint: this.#one && t - this.#one > 900 ? "one-hand" : null,
      held: this.#tracks.filter((k) => k.held !== null && k.path.length).map((k) => ({ print: k.held!, x: k.path.at(-1)!.p[0], y: k.path.at(-1)!.p[1] })),
      near,
      events,
    };
  }

  /** The window a little later than the last picture, for screens that are ahead of the hand tracking. */
  ahead(ms: number): Quad | null {
    const q = this.#open ? this.#corner.ahead(ms) : null;
    if (!q) return null;
    const quad = [0, 2, 4, 6].map((i) => [q[i]!, q[i + 1]!]) as Quad;
    return upright(quad);
  }

  /** Forget a print that was removed by other means. */
  forget(print: number) {
    for (const k of this.#tracks) if (k.held === print) k.held = null;
  }

  #follow(hands: Hand[], t: number, events: Event[]) {
    const free = new Set(this.#tracks);
    for (const hand of hands) {
      const reading = read(hand),
        near = [...free].map((k) => ({ k, d: dist(k.hand.points[9]!, hand.points[9]!) })).sort((a, b) => a.d - b.d)[0];
      let k = near && near.d < 0.3 + reading.size ? near.k : null;
      if (k) free.delete(k);
      else {
        k = {
          id: this.#next++,
          hand,
          read: reading,
          seen: t,
          pinched: true,
          ready: false,
          over: null,
          fist: 0,
          loose: 0,
          held: null,
          tip: new Smooth(1.6, 12),
          path: [],
        };
        this.#tracks.push(k);
      }
      k.hand = hand;
      k.read = reading;
      k.seen = t;
    }
    this.#tracks = this.#tracks.filter((k) => {
      const keep = t - k.seen < Math.max(300, this.#gap * 2.2);
      // A hand that swings out of the picture, or too fast to see, has thrown the print.
      if (!keep && k.held !== null) events.push(letGo(k.held, swing(k.path)));
      return keep;
    });
  }

  #window(t: number, events: Event[]) {
    const here = this.#tracks.filter((k) => k.seen === t),
      find = (id: number) => here.find((k) => k.id === id);
    let pair: [Track, Track] | null = null;
    const old = this.#pair && ([find(this.#pair[0]), find(this.#pair[1])] as const);
    if (old?.[0] && old[1]) pair = [old[0], old[1]];
    if (!pair || (!this.#open && pair.some((k) => k.read.pose !== "corner"))) {
      // The two biggest hands that make a corner and are about equally far away.
      const able = here.filter((k) => k.read.pose === "corner").sort((a, b) => b.read.size - a.read.size);
      pair = null;
      for (let i = 0; i + 1 < able.length && !pair; i++) if (able[i + 1]!.read.size > able[i]!.read.size * 0.55) pair = [able[i]!, able[i + 1]!];
      if (pair && web(pair[0].hand)[0] > web(pair[1].hand)[0]) pair.reverse();
    }
    const framing = !!pair && pair.every((k) => k.read.pose === "corner");
    let good = false;
    if (pair && framing) {
      const same = this.#pair?.[0] === pair[0].id && this.#pair[1] === pair[1].id;
      if (!same) this.#way = null;
      const { way, quad } = corners(pair[0].hand, pair[1].hand, this.#way);
      if (usable(quad, (pair[0].read.size + pair[1].read.size) / 2)) {
        good = true;
        if (!same) {
          this.#corner.reset();
          this.#since = t;
        }
        this.#pair = [pair[0].id, pair[1].id];
        this.#way = way;
        const s = this.#corner.next(quad.flat(), t);
        this.#quad = [0, 2, 4, 6].map((i) => [s[i]!, s[i + 1]!]) as Quad;
        this.#last = t;
        this.#aims.push({ t, gap: Math.min(pair[0].read.gap, pair[1].read.gap) });
        this.#aims = this.#aims.filter((a) => t - a.t < 700);
        if (!this.#open && t - this.#since >= RULES.open) {
          this.#open = true;
          this.#opened = t;
          this.#shut = false;
          events.push({ type: "open" });
        }
      }
    }
    // On a slow device one hand is seen closing a few pictures after the other. So wait longer when one is shut already.
    const half = !!pair?.some((k) => k.read.gap < 0.42 && k.read.reach > 0.8),
      wait = Math.max(pair ? RULES.together : RULES.close, half ? Math.min(800, this.#gap * 5) : this.#gap * 3.2);
    // Both hands pinch shut: that is the shutter.
    if (this.#open && pair && !this.#shut && t - this.#opened > RULES.aim) {
      const shut = pair.every((k) => k.read.gap < 0.42 && k.read.reach > 0.8);
      if (shut && t - this.#last <= wait) {
        // The picture is from just before the fingers began to close.
        const wide = Math.max(...this.#aims.map((a) => a.gap)),
          best = this.#aims.filter((a) => a.gap > wide * 0.85).at(-1);
        events.push({ type: "shoot", at: best?.t ?? this.#last });
        this.#shut = true;
        this.#busy = t;
        for (const k of pair) k.ready = false;
        this.#finish(events);
        return;
      }
    }
    if (!good && this.#open && t - this.#last > wait) this.#finish(events);
    if (!good && !this.#open && t - this.#last > Math.max(RULES.close, this.#gap * 3.2)) this.#pair = null;
  }

  #finish(events: Event[]) {
    this.#open = false;
    this.#pair = null;
    this.#way = null;
    this.#aims = [];
    events.push({ type: "close" });
  }

  #look(t: number, events: Event[]) {
    const here = this.#tracks.filter((k) => k.seen === t),
      sign = here.filter((k) => k.read.pose === "two"),
      still = sign.length === 1 && !this.#open && !here.some((k) => k.read.pose === "corner" || k.held !== null);
    if (still) {
      this.#signSeen = t;
      this.#sign ||= t;
      if (!this.#signed && t - this.#sign >= RULES.look) {
        this.#signed = true;
        events.push({ type: "look" });
      }
    } else {
      if (!this.#signed && t - this.#signSeen > 90) this.#sign = 0;
      if (t - this.#signSeen > RULES.again) {
        this.#signed = false;
        this.#sign = 0;
      }
    }
  }

  #touch(t: number, prints: readonly Target[], events: Event[]): number | null {
    let near: number | null = null;
    const blocked = this.#open || t - this.#busy < 350,
      taken = new Set(this.#tracks.flatMap((k) => (k.held === null ? [] : [k.held])));
    const under = (p: Spot, slack: number) =>
      [...prints].reverse().find((r) => !taken.has(r.id) && Math.abs(p[0] - r.x) < r.w + slack && Math.abs(p[1] - r.y) < r.h + slack);
    for (const k of this.#tracks) {
      if (k.seen !== t) continue;
      const h = k.hand.points,
        { gap, reach, pose, size } = k.read,
        fist = pose === "fist",
        tip: Spot = [(h[4]![0] + h[8]![0]) / 2, (h[4]![1] + h[8]![1]) / 2],
        palm: Spot = [h[9]![0], h[9]![1]];
      const s = k.tip.next(tip, t) as Spot;
      k.path.push({ t, p: s, raw: tip });
      while (k.path.length > 2 && t - k.path[0]!.t > Math.max(160, this.#gap * 2.2)) k.path.shift();
      // Different limits for closing and opening, so a pinch does not flicker.
      const pinch = !fist && reach >= 0.84 && gap < (k.pinched ? 0.5 : 0.36);
      if (!pinch && !fist && gap > 0.5) k.ready = true;

      if (k.held !== null) {
        if (fist) {
          k.fist ||= t;
          if (t - k.fist >= RULES.crumple) this.#crumple(k, k.held, events);
        } else {
          k.fist = 0;
          // Fast hands are blurred, and a pinch can be misread in one picture. So look a moment longer before letting go.
          if (pinch) k.loose = 0;
          else k.loose ||= t;
          if (k.loose && t - k.loose >= RULES.loose) {
            events.push(letGo(k.held, swing(k.path)));
            k.held = null;
          }
        }
      } else if (!blocked) {
        const target = under(pose === "pinch" ? tip : palm, size * 0.35);
        if (target) near = target.id;
        if (target && !fist && !pinch) k.over = { print: target.id, t };
        if (fist && k.over && t - k.over.t < 700 && prints.some((r) => r.id === k.over!.print)) {
          k.fist ||= t;
          if (t - k.fist >= RULES.crumple) this.#crumple(k, k.over.print, events);
        } else if (!fist) k.fist = 0;
        if (pinch && !k.pinched && k.ready) {
          const grab = under(tip, size * 0.35);
          if (grab) {
            k.held = grab.id;
            k.loose = 0;
            taken.add(grab.id);
            events.push({ type: "grab", print: grab.id });
          }
          k.ready = false;
        }
      }
      k.pinched = pinch;
    }
    return near;
  }

  #crumple(k: Track, print: number, events: Event[]) {
    events.push({ type: "crumple", print });
    k.held = null;
    k.over = null;
    k.fist = 0;
    k.ready = false;
  }
}
export { far };
