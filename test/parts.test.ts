import { describe, expect, it } from "vitest";
import { cut, SIZE } from "../src/app/clip.ts";
import { rows } from "../src/app/collage.ts";
import { trouble } from "../src/app/camera.ts";
import { changed, darkness, gains } from "../src/app/light.ts";
import { Speed } from "../src/app/speed.ts";
import { after, LOOKS } from "../src/looks.ts";
import { MOST, PAPER, Prints, SMALL } from "../src/prints.ts";
import { square } from "../src/view/view.ts";
import { upright, type Quad } from "../src/hand/window.ts";

const run = (p: Prints, s: number) => { for (let i = 0; i < s * 60; i++) p.step(1 / 60); }; // prettier-ignore

describe("prints", () => {
  it("fall, rest, and then hang themselves on the edge", () => {
    const p = new Prints(), a = p.add(1.2, 0.9, 0.4, 0.2, 0.2)!; // prettier-ignore
    run(p, 3);
    expect(a.mode).toBe("resting");
    expect(a.half).toBeCloseTo(PAPER, 2);
    run(p, 9);
    expect(a.mode).toBe("wall");
    expect(a.half).toBeCloseTo(SMALL, 2);
    expect(a.x).toBeGreaterThan(p.wide - 0.2);
  });
  it("a throw in any direction ends on the edge, on the screen", () => {
    for (const [vx, vy] of [[3, 0], [-9, 1], [0, -4], [1, 9]] as const) {
      const p = new Prints(), a = p.add(1, 0.9, 0.5, 0.2, 0)!; // prettier-ignore
      run(p, 2);
      p.hold(a.id);
      p.throw(a.id, vx, vy);
      run(p, 4);
      expect(a.mode).toBe("wall");
      expect(a.x > 0 && a.x < p.wide && a.y > 0 && a.y < 1).toBe(true);
    }
  });
  it("twelve fit on the edge, a thirteenth is refused", () => {
    const p = new Prints();
    for (let i = 0; i < MOST; i++) expect(p.add(1, 0.9, 0.5, 0.2, 0)).not.toBeNull();
    expect(p.add(1, 0.9, 0.5, 0.2, 0)).toBeNull();
    run(p, 14);
    for (const a of p.list) expect(a.y > 0.02 && a.y < 0.98).toBe(true);
  });
  it("a crumpled print goes away and can be brought back", () => {
    const p = new Prints(), a = p.add(1, 0.9, 0.5, 0.2, 0)!, copy = { ...a }; // prettier-ignore
    p.crumple(a.id);
    expect(p.kept).toHaveLength(0);
    run(p, 2);
    expect(p.list).toHaveLength(0);
    p.restore(copy);
    expect(p.kept).toHaveLength(1);
  });
  it("with reduced motion nothing falls or flies", () => {
    const p = new Prints();
    p.calm = true;
    const a = p.add(1, 0.9, 0.2, 0.2, 0.3)!;
    expect(a.mode).toBe("resting");
    p.hold(a.id);
    p.throw(a.id, 3, 0);
    expect(a.mode).toBe("wall");
  });
});

describe("small parts", () => {
  it("the next look goes round, and skips Vanish until a room is saved", () => {
    let l = LOOKS[0]!.id; const seen = new Set([l]); // prettier-ignore
    for (let i = 0; i < 12; i++) seen.add((l = after(l, false)));
    expect(seen.has("vanish")).toBe(false);
    expect(seen.size).toBe(LOOKS.length - 1);
    expect(after("neon", true)).toBe("vanish");
  });
  it("a clip has the right shape and never leaves the picture", () => {
    for (const wide of [16 / 9, 4 / 3, 1, 9 / 16]) for (const s of ["tall", "square"] as const) for (const x of [0, 0.5, 1]) {
      const c = cut(wide, s, [x, x]); // prettier-ignore
      expect((c.w * wide) / c.h).toBeCloseTo(SIZE[s][0] / SIZE[s][1], 5);
      expect(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001).toBe(true);
    }
  });
  it("collage rows are even and lose nothing", () => {
    for (let n = 1; n <= MOST; n++) expect(rows(n).reduce((a, b) => a + b)).toBe(n);
    expect(rows(5)).toEqual([3, 2]);
  });
  it("the straightening matrix puts the corners on the corners", () => {
    const q: Quad = [[0.1, 0.2], [0.8, 0.1], [0.9, 0.7], [0.2, 0.9]], m = square(q); // prettier-ignore
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const w = m[2]! * u! + m[5]! * v! + m[8]!;
      expect((m[0]! * u! + m[3]! * v! + m[6]!) / w).toBeCloseTo(q[i]![0], 6);
      expect((m[1]! * u! + m[4]! * v! + m[7]!) / w).toBeCloseTo(q[i]![1], 6);
    });
  });
  it("a window starts at its top left corner, whichever hand came first", () => {
    const q: Quad = [[0, 0], [2, 0.2], [2, 1], [0, 1.1]]; // prettier-ignore
    for (let k = 0; k < 4; k++) {
      const r = [0, 1, 2, 3].map((i) => q[(i + k) % 4]!) as Quad;
      expect(upright(r)).toEqual(q);
      expect(upright([...r].reverse() as Quad)).toEqual(q);
    }
  });
  const dots = (f: (i: number) => number) => Uint8ClampedArray.from({ length: 32 * 18 * 4 }, (_, i) => f(i >> 2));
  it("sees darkness, brighter light, and a moved camera", () => {
    const room = dots((i) => 60 + (i % 32) * 4), bright = dots((i) => (60 + (i % 32) * 4) * 1.2), other = dots((i) => 60 + ((i + 16) % 32) * 4); // prettier-ignore
    expect(darkness(dots(() => 20))).toBeLessThan(0.13);
    expect(gains(room, bright)[0]).toBeCloseTo(1.2, 1);
    expect(changed(room, bright, gains(room, bright))).toBe(0);
    expect(changed(room, other, [1, 1, 1])).toBeGreaterThan(0.62);
  });
  it("camera errors get the right words", () => {
    expect(trouble({ name: "NotAllowedError" })).toBe("refused");
    expect(trouble({ name: "NotFoundError" })).toBe("none");
    expect(trouble({ name: "NotReadableError" })).toBe("busy");
  });
  it("quality goes down when the app is slow, but not when only the camera is slow", () => {
    const go = (screen: number, shown: number, hand: number) => {
      const s = new Speed();
      s.reset(0);
      for (let t = 0; t < 12000; t += 10) {
        if (t % Math.round(1000 / screen / 10) * 10 === 0 || t % (1000 / screen) < 10) s.note("drawn", t);
        if (t % (1000 / shown) < 10) s.note("shown", t);
        if (t % 50 === 0) s.note("hand", hand);
        s.check(t, 30);
      }
      return s.level;
    };
    expect(go(60, 30, 15)).toBe(0);
    expect(go(60, 15, 15)).toBe(0);
    expect(go(14, 14, 60)).toBeGreaterThan(0);
  });
});
