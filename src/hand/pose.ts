// Reads the pose of one hand from its 21 points. Plain geometry, so every rule can be read and tested.
export type Point = readonly [x: number, y: number, z: number];
/** x runs from 0 to the picture's width divided by its height, y from 0 to 1. So a square stays a square. */
export type Hand = { points: Point[]; score: number };
export type Pose = "corner" | "two" | "pinch" | "fist" | "open" | "none";

export const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angle = (a: Point, b: Point, c: Point, d: Point) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
    v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as const;
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI;
};

export type Reading = {
  pose: Pose;
  /** How long the palm is. All other lengths are compared with it, so distance to the camera does not matter. */
  size: number;
  /** Space between the tips of thumb and index finger, in palms. */
  gap: number;
  /** For index to little finger: is it stretched out (1), curled in (-1) or in between (0)? */
  fingers: [number, number, number, number];
  /** How far the index tip reaches away from the wrist. Below 0.82 it lies in the palm, as in a fist. */
  reach: number;
};

export function read(hand: Hand): Reading {
  const p = hand.points,
    at = (i: number) => p[i]!,
    size = Math.max(dist(at(0), at(5)), dist(at(0), at(9)), dist(at(0), at(17)), dist(at(5), at(17)) * 1.5) || 1e-6,
    gap = dist(at(4), at(8)) / size;
  const out = [5, 9, 13, 17].map((m) => dist(at(m + 3), at(0)) / (dist(at(m + 1), at(0)) || 1));
  const fingers = [5, 9, 13, 17].map((m, k) => {
    const straight = dist(at(m), at(m + 3)) / (dist(at(m), at(m + 1)) + dist(at(m + 1), at(m + 2)) + dist(at(m + 2), at(m + 3)) || 1);
    return straight > 0.9 && out[k]! > 1.08 ? 1 : out[k]! < 1 || straight < 0.7 ? -1 : 0;
  }) as [number, number, number, number];
  const [index, middle, ring, little] = fingers,
    reach = out[0]!,
    thumb = angle(at(2), at(4), at(5), at(8)),
    vee = angle(at(5), at(8), at(9), at(12)),
    // A V stands up, with the tips well apart. People who talk with their hands often stretch the same two fingers sideways.
    across = (at(8)[0] + at(12)[0] - at(5)[0] - at(9)[0]) / 2,
    up = (at(5)[1] + at(9)[1] - at(8)[1] - at(12)[1]) / 2,
    stands = up > Math.abs(across) * 1.2 && Math.hypot(at(8)[0] - at(12)[0], at(8)[1] - at(12)[1]) > size * 0.36;
  let pose: Pose = "none";
  if (index === 1 && middle < 1 && ring < 1 && middle + ring < 0 && gap > 0.6 && thumb > 28) pose = "corner";
  else if (index === 1 && middle === 1 && ring < 0 && little < 1 && vee > 9 && stands) pose = "two";
  else if (reach < 0.82 && middle < 0 && ring < 0 && little < 1) pose = "fist";
  else if (reach >= 0.86 && gap < 0.36) pose = "pinch";
  else if (fingers.every((f) => f === 1)) pose = "open";
  return { size, gap, fingers, reach, pose };
}
