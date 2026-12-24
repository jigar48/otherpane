import { describe, expect, it } from "vitest";
import { Gestures, type Event, type Target } from "../src/hand/gestures.ts";
import { read, type Hand } from "../src/hand/pose.ts";
import { area, convex } from "../src/hand/window.ts";
import { frame, hand, type Shape } from "./hands.ts";

/** Plays a list of [milliseconds, hands] at 30 pictures a second. */
function play(parts: [number, Hand[] | ((k: number) => Hand[])][], prints: Target[] = [], g = new Gestures()) {
  let t = 1000;
  const events: Event[] = [],
    quads: (ReturnType<Gestures["next"]>["quad"])[] = [];
  let last!: ReturnType<Gestures["next"]>;
  for (const [ms, h] of parts)
    for (let i = 0, n = Math.round(ms / 33); i < n; i++, t += 33) {
      last = g.next(typeof h === "function" ? h(i / n) : h, t, prints);
      events.push(...last.events);
      quads.push(last.quad);
    }
  return { names: events.map((e) => e.type), events, quads, last };
}
const PRINT: Target = { id: 7, x: 0.88, y: 0.6, w: 0.2, h: 0.16 };

describe("poses", () => {
  const want: Record<Shape, string> = { corner: "corner", two: "two", pinch: "pinch", fist: "fist", open: "open" };
  for (const s of Object.keys(want) as Shape[])
    it(`${s} is read at any size, tilt and side`, () => {
      for (const size of [0.05, 0.1, 0.2]) for (const turn of s === "two" ? [-0.6, 0, 0.6] : [-0.8, 0, 0.6]) for (const m of [1, -1]) expect(read(hand(s, 0.5, 0.5, m, turn, size)).pose).toBe(want[s]);
    });
});

describe("the window", () => {
  it("opens after a short moment and closes when the hands go", () => {
    expect(play([[600, frame()], [500, []]]).names).toEqual(["open", "close"]);
  });
  it("does not open for one hand, or for a frame that is only there for two pictures", () => {
    expect(play([[1500, [hand("corner", 0.5, 0.6)]]]).names).toEqual([]);
    expect(play([[66, frame()], [500, []]]).names).toEqual([]);
  });
  it("tells you when only one hand is seen", () => {
    expect(play([[1500, [hand("corner", 0.5, 0.6)]]]).last.hint).toBe("one-hand");
  });
  it("survives a short gap in the tracking", () => {
    expect(play([[600, frame()], [150, []], [600, frame()]]).names).toEqual(["open"]);
  });
  it("follows stretching, and stays a clean four-sided shape at every tilt", () => {
    const small = play([[800, frame(0.88, 0.6, 0.4)]]).last.quad!,
      big = play([[800, frame(0.88, 0.6, 0.7)]]).last.quad!;
    expect(area(big)).toBeGreaterThan(area(small) * 1.6);
    for (let a = -1.2; a <= 1.2; a += 0.1) {
      const q = play([[500, frame(0.88, 0.5, 0.5, a)]]).last.quad!;
      expect(convex(q)).toBe(true);
      expect(area(q)).toBeGreaterThan(0);
    }
  });
  it("does not shake when the tracking shakes, and does not lag far behind", () => {
    let seed = 1;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.008,
      shaky = (h: Hand[]) => h.map((x) => ({ ...x, points: x.points.map((p) => [p[0] + r(), p[1] + r(), p[2]] as const) })) as Hand[];
    const still = play([[3000, () => shaky(frame())]]).quads.slice(-60).map((q) => q![0][0]),
      spread = (l: number[]) => Math.sqrt(l.reduce((s, x) => s + (x - l.reduce((a, b) => a + b) / l.length) ** 2, 0) / l.length);
    expect(spread(still)).toBeLessThan(0.0011); // less than half of the shaking that goes in
    const moving = play([[600, frame(0.5)], [600, (k) => frame(0.5 + k * 0.6)]]).last.quad!,
      there = play([[900, frame(1.1)]]).last.quad!;
    expect(Math.abs(moving[0][0] - there[0][0])).toBeLessThan(0.09);
  });
});

describe("gestures do not get mixed up", () => {
  it("closing both hands takes one picture", () => {
    const r = play([[900, frame()], [130, (k) => frame(0.88, 0.6, 0.5, 0, "corner", 1 - k * 0.7)], [500, frame(0.88, 0.6, 0.5, 0, "pinch")], [400, []]]);
    expect(r.names.filter((n) => n === "shoot")).toHaveLength(1);
  });
  it("the picture is from before the fingers closed", () => {
    const e = play([[900, frame()], [130, (k) => frame(0.88, 0.6, 0.5, 0, "corner", 1 - k * 0.7)], [500, frame(0.88, 0.6, 0.5, 0, "pinch")]]).events.find((e) => e.type === "shoot");
    expect(e && "at" in e && e.at).toBeLessThan(2000);
  });
  it("closing one hand, stretching, tilting or lowering the hands takes no picture", () => {
    for (const then of [
      [hand("pinch", 0.63, 0.6, 1), hand("corner", 1.13, 0.6, -1)],
      (k: number) => frame(0.88, 0.6, 0.5 + k * 0.4),
      (k: number) => frame(0.88, 0.6, 0.5, k),
      (k: number) => frame(0.88, 0.6 + k * 0.5, 0.5 + k * 0.1, 0, k > 0.4 ? "open" : "corner"),
      frame(0.88, 0.6, 0.5, 0, "fist"),
      frame(0.88, 0.6, 0.5, 0, "two"),
    ])
      expect(play([[900, frame()], [600, then], [300, []]]).names).not.toContain("shoot");
  });
  it("two fingers change the look once, until the sign is gone", () => {
    expect(play([[1500, [hand("two", 0.5, 0.6)]]]).names).toEqual(["look"]);
    expect(play([[600, [hand("two", 0.5, 0.6)]], [600, []], [600, [hand("two", 0.5, 0.6)]]]).names).toEqual(["look", "look"]);
    expect(play([[200, [hand("two", 0.5, 0.6)]], [600, []]]).names).toEqual([]);
  });
  it("on a slow device a picture still works when one hand is seen closing much later", () => {
    const g = new Gestures(),
      names: string[] = [],
      open = frame(),
      place = (h: Hand, like: Hand): Hand => ({ ...h, points: h.points.map((p) => [p[0] + like.points[0]![0] - h.points[0]![0], p[1] + like.points[0]![1] - h.points[0]![1], p[2]] as const) }),
      shut = open.map((h, i) => place(hand("pinch", 0.5, 0.6, i ? -1 : 1), h));
    let t = 1000;
    for (const [n, h] of [[8, open], [3, [open[0]!, shut[1]!]], [2, shut]] as const) for (let i = 0; i < n; i++, t += 160) names.push(...g.next([...h], t).events.map((e) => e.type)); // prettier-ignore
    expect(names).toEqual(["open", "shoot", "close"]);
  });
  it("one hand reported twice is one hand", () => {
    const twice = [hand("open", 0.5, 0.6), { ...hand("open", 0.505, 0.6), score: 0.7 }];
    expect(play([[300, twice]]).last.hands).toBe(1);
  });
  it("still works when the hands are found only three times a second", () => {
    const g = new Gestures(),
      names: string[] = [];
    for (let i = 0; i < 24; i++) names.push(...g.next(i < 16 ? frame() : [], 1000 + i * 333).events.map((e) => e.type));
    expect(names).toEqual(["open", "close"]);
  });
  it("two fingers held sideways or down are not the V sign", () => {
    for (const turn of [-1.6, -1, 1, 1.6, 3.1]) expect(play([[1500, [hand("two", 0.5, 0.6, 1, turn)]]]).names).toEqual([]);
  });
  it("two fingers do nothing with both hands, or while the other hand frames", () => {
    expect(play([[1500, [hand("two", 0.4, 0.6), hand("two", 1.2, 0.6, -1)]]]).names).toEqual([]);
    expect(play([[1500, [hand("two", 0.4, 0.6), hand("corner", 1.2, 0.6, -1)]]]).names).toEqual([]);
  });
  const over = (s: Shape, x = 0.84) => [hand(s, x, 0.7)];
  it("a pinch on a print grabs it, and letting go drops it", () => {
    const r = play([[400, over("open")], [400, over("pinch")], [300, over("open")]], [PRINT]);
    expect(r.names).toEqual(["grab", "drop"]);
  });
  it("a swing throws it", () => {
    const r = play([[400, over("open")], [300, over("pinch")], [200, (k) => over("pinch", 0.84 + k * 0.5)], [200, over("open", 1.34)]], [PRINT]);
    expect(r.names).toEqual(["grab", "throw"]);
    expect((r.events[1] as { speed: number[] }).speed[0]).toBeGreaterThan(1);
  });
  it("a fist crumples it, from an open hand or while holding", () => {
    expect(play([[400, over("open")], [500, over("fist")]], [PRINT]).names).toEqual(["crumple"]);
    expect(play([[400, over("open")], [300, over("pinch")], [500, over("fist")]], [PRINT]).names).toEqual(["grab", "crumple"]);
  });
  it("a pinch never crumples and a fist never grabs", () => {
    expect(play([[400, over("open")], [3000, over("pinch")]], [PRINT]).names).toEqual(["grab"]);
    expect(play([[400, over("open")], [3000, over("fist")]], [PRINT]).names).not.toContain("grab");
  });
  it("a hand that arrives as a fist, or acts next to the print, does nothing", () => {
    expect(play([[900, over("fist")]], [PRINT]).names).toEqual([]);
    expect(play([[400, over("open", 0.2)], [400, over("pinch", 0.2)], [400, over("open", 0.2)], [500, over("fist", 0.2)]], [PRINT]).names).toEqual([]);
  });
  it("prints are safe while the window is open", () => {
    expect(play([[900, frame()], [500, (k) => frame(0.88, 0.6, 0.5 + k * 0.1)]], [PRINT]).names).toEqual(["open"]);
  });
  it("talking with open hands does nothing", () => {
    const talk = (k: number) => [hand("open", 0.5 + Math.sin(k * 20) * 0.1, 0.6), hand("open", 1.2, 0.6 + Math.cos(k * 14) * 0.1, -1)];
    expect(play([[6000, talk]], [PRINT]).names).toEqual([]);
  });
});
