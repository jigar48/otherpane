// Finds the four corners of the window between two hands.
import type { Hand, Reading } from "./pose.ts";

export type Spot = [x: number, y: number];
export type Quad = [Spot, Spot, Spot, Spot];
export type Way = "facing" | "crossed";
export type Side = { hand: Hand; read: Reading };

const spot = (h: Hand, i: number): Spot => [h.points[i]![0], h.points[i]![1]];
export const mix = (a: Spot, b: Spot, k: number): Spot => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
export const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const web = (h: Hand) => mix(spot(h, 2), spot(h, 5), 0.5);

/**
 * People hold their fingers in two ways:
 *  - facing: both index fingers point the same way or at each other, like two brackets;
 *  - crossed: one hand is upside down and each thumb meets the other index finger, like a film director.
 */
export function corners(a: Hand, b: Hand, before: Way | null): { way: Way; quad: Quad } {
  const [ai, at, bi, bt] = [spot(a, 8), spot(a, 4), spot(b, 8), spot(b, 4)],
    [aw, bw] = [web(a), web(b)],
    facing = far(ai, bi) + far(at, bt),
    crossed = far(ai, bt) + far(at, bi),
    bias = before === "crossed" ? 1.25 : before === "facing" ? 0.8 : 1;
  if (crossed < facing * bias) return { way: "crossed", quad: [aw, mix(ai, bt, 0.5), bw, mix(at, bi, 0.5)] };
  // Thumbs often reach further in than the index fingers. The tips alone would make a slanted shape, or a triangle when the thumbs touch.
  // So slide the inner corners back along the finger, towards the palm, until the sides stand straight.
  const across = mix([bi[0] - ai[0], bi[1] - ai[1]], [bt[0] - at[0], bt[1] - at[1]], 0.5),
    long = Math.hypot(...across) || 1,
    along = (p: Spot) => (p[0] * across[0] + p[1] * across[1]) / long,
    /** Moves `tip` towards `palm` until it is as far out as `other`. `side` is -1 for the first hand and 1 for the second. */
    slide = (tip: Spot, palm: Spot, other: Spot, side: number) => {
      const missing = (along(other) - along(tip)) * side,
        room = (along(palm) - along(tip)) * side;
      return missing > 0 && room > 0 ? mix(tip, palm, Math.min(1, missing / room)) : tip;
    };
  return { way: "facing", quad: [slide(ai, aw, at, -1), slide(bi, bw, bt, 1), slide(bt, bw, bi, 1), slide(at, aw, ai, -1)] };
}

export const area = (q: Quad) => q.reduce((s, p, i) => s + p[0] * q[(i + 1) % 4]![1] - q[(i + 1) % 4]![0] * p[1], 0) / 2;

/** Every corner turns the same way: no bow ties and no dents. */
export function convex(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i]!, q[(i + 1) % 4]!, q[(i + 2) % 4]!],
      turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(turn) < 1e-9) return false;
    if (sign && Math.sign(turn) !== sign) return false;
    sign = Math.sign(turn);
  }
  return true;
}

/** Starts at the top left and goes clockwise, as you see it on the screen. */
export function upright(q: Quad): Quad {
  const c = area(q) > 0 ? q : ([q[0], q[3], q[2], q[1]] as Quad);
  let best = 0,
    least = Infinity;
  // Of the four ways to turn it, take the one whose top edge is flattest and really on top.
  for (let i = 0; i < 4; i++) {
    const a = c[i]!,
      b = c[(i + 1) % 4]!,
      off = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (off < least) [best, least] = [i, off];
  }
  return [0, 1, 2, 3].map((k) => c[(best + k) % 4]!) as Quad;
}

/** Is it big and square enough to look through? `palm` is the size of a hand. */
export function usable(q: Quad, palm: number): boolean {
  const sides = q.map((p, i) => far(p, q[(i + 1) % 4]!));
  return convex(q) && Math.abs(area(q)) > palm * palm * 0.5 && Math.min(...sides) > palm * 0.35;
}
