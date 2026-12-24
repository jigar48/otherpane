// Made-up hands for the rule tests, so no real person's data is needed here.
import type { Hand, Point } from "../src/hand/pose.ts";

export type Shape = "corner" | "two" | "pinch" | "fist" | "open";
const LONG = { corner: [1, 0, 0, 0], two: [1, 1, 0, 0], pinch: [0.6, 1, 1, 1], fist: [0, 0, 0, 0], open: [1, 1, 1, 1] };

/** A hand with its wrist at x, y. `m` is 1 when the thumb points right, -1 when it points left. `turn` in radians. */
export function hand(shape: Shape, x: number, y: number, m = 1, turn = 0, size = 0.1, gap?: number): Hand {
  const p: [number, number, number][] = [[0, 0, 0]],
    base = [[0.28, -0.95], [0.08, -1], [-0.12, -0.96], [-0.3, -0.86]] as const; // prettier-ignore
  const tips = LONG[shape].map((long, i) => {
    const [bx, by] = base[i]!,
      lean = shape === "two" ? [0.12, -0.14, 0, 0][i]! : 0;
    if (long === 1) return [0.34, 0.6, 0.85].map((d) => [bx + lean * d, by - d, 0]);
    if (long === 0) return [[bx, by - 0.3, -0.12], [bx, by - 0.02, -0.3], [bx, by + 0.3, -0.18]]; // prettier-ignore
    return [[bx + 0.06, by - 0.32, -0.1], [bx + 0.2, by - 0.42, -0.2], [bx + 0.34, by - 0.32, -0.24]]; // prettier-ignore
  });
  const index = tips[0]!.at(-1)!,
    out = { corner: [1.05, -0.62, 0], open: [0.95, -0.85, 0], two: [0.05, -0.75, -0.2], fist: [0.05, -0.72, -0.25], pinch: [index[0]! + 0.08, index[1]! + 0.06, index[2]!] }[shape];
  const end = gap === undefined ? out : [index[0]! + gap, index[1]!, index[2]!],
    root = [0.22, -0.2, 0];
  for (const k of [0, 0.36, 0.7, 1]) p.push([0, 1, 2].map((i) => root[i]! + (end[i]! - root[i]!) * k) as [number, number, number]);
  base.forEach(([bx, by], i) => p.push([bx, by, 0], ...(tips[i] as [number, number, number][])));
  const c = Math.cos(turn),
    s = Math.sin(turn);
  return { score: 0.9, points: p.map(([a, b, z]): Point => [x + (a * m * c - b * s) * size, y + (a * m * s + b * c) * size, z * size]) };
}
/** Both hands as a frame: `wide` between the wrists, `turn` tilts all of it. */
export function frame(x = 0.88, y = 0.6, wide = 0.5, turn = 0, shape: Shape = "corner", gap?: number): Hand[] {
  const c = Math.cos(turn) * (wide / 2),
    s = Math.sin(turn) * (wide / 2);
  return [hand(shape, x - c, y - s, 1, turn, 0.1, gap), hand(shape, x + c, y + s, -1, turn, 0.1, gap)];
}
