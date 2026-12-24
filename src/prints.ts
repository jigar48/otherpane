// The printed pictures: how they fall, are held, thrown, kept on the edge and crumpled. Lengths are picture heights, times are seconds.
import type { Target } from "./hand/gestures.ts";

export type Mode = "falling" | "resting" | "held" | "flying" | "wall" | "crumpling";
export type Print = {
  id: number;
  /** Width of the paper divided by its height. */
  shape: number;
  x: number;
  y: number;
  /** Half of the paper's height. */
  half: number;
  turn: number;
  vx: number;
  vy: number;
  spin: number;
  mode: Mode;
  age: number;
  still: number;
  crumple: number;
};
export const PAPER = 0.16, SMALL = 0.068, MOST = 12;
const REST_Y = 0.77, WAIT = 7;
const near = (a: number, b: number, k: number) => a + (b - a) * k;

export class Prints {
  list: Print[] = [];
  #next = 1;
  wide = 16 / 9;
  /** With "reduce motion" on, prints go straight to their place. */
  calm = false;

  get kept() {
    return this.list.filter((p) => p.mode !== "crumpling");
  }
  add(shape: number, x: number, y: number, half: number, turn: number): Print | null {
    if (this.kept.length >= MOST) return null;
    const p: Print = { id: this.#next++, shape, x, y, half, turn, vx: 0, vy: 0.1, spin: -turn * 1.5 + (this.#next % 2 ? 0.35 : -0.35), mode: "falling", age: 0, still: 0, crumple: 0 };
    if (this.calm) Object.assign(p, { mode: "resting", half: PAPER, y: REST_Y, turn: 0, spin: 0 });
    this.list.push(p);
    return p;
  }
  find = (id: number) => this.list.find((p) => p.id === id);
  hold(id: number) {
    const p = this.find(id);
    if (!p || p.mode === "crumpling") return;
    Object.assign(p, { mode: "held", vx: 0, vy: 0, spin: 0 });
    // The one in the hand is on top.
    this.list = [...this.list.filter((q) => q !== p), p];
  }
  drag(id: number, x: number, y: number) {
    const p = this.find(id);
    if (p?.mode !== "held") return;
    p.turn = near(p.turn, Math.max(-0.35, Math.min(0.35, (x - p.x) * 5)), 0.2);
    [p.x, p.y] = [x, y];
  }
  drop(id: number) {
    const p = this.find(id);
    if (p?.mode === "held") Object.assign(p, { mode: p.x > this.wide - 0.16 ? "wall" : "resting", still: 0 });
  }
  throw(id: number, vx: number, vy: number) {
    const p = this.find(id);
    if (p?.mode !== "held") return;
    const k = Math.min(1, 3.2 / Math.hypot(vx, vy));
    Object.assign(p, this.calm ? { mode: "wall" } : { mode: "flying", vx: vx * k, vy: vy * k, spin: vx * 1.4, still: 0 });
  }
  crumple(id: number) {
    const p = this.find(id);
    if (p && p.mode !== "crumpling") Object.assign(p, { mode: "crumpling", crumple: this.calm ? 0.9 : 0, vx: 0, vy: 0 });
  }
  restore(p: Print) {
    this.list.push({ ...p, mode: "wall", crumple: 0, age: 9 });
  }
  /** Where the kept prints hang: down the right edge, closer together when there are many. */
  place(i: number, n: number): [number, number] {
    const step = Math.min(SMALL * 2.25, (0.8 - SMALL) / Math.max(1, n - 1));
    return [this.wide - SMALL * 1.35, 0.1 + i * step];
  }
  /** Moves everything on by `dt` seconds. Returns the prints that are gone. */
  step(dt: number): Print[] {
    const wall = this.list.filter((p) => p.mode === "wall").sort((a, b) => a.id - b.id),
      gone: Print[] = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.mode === "falling") {
        p.vy += 2.6 * dt;
        p.y += p.vy * dt;
        p.turn += p.spin * dt;
        p.half = near(p.half, PAPER, 1 - Math.exp(-dt * 5));
        p.x = near(p.x, Math.max(0.25, Math.min(this.wide - 0.32, p.x)), 1 - Math.exp(-dt * 5));
        if (p.y >= REST_Y) {
          p.y = REST_Y;
          if (p.vy > 0.5) p.vy *= -0.28;
          else Object.assign(p, { mode: "resting", vy: 0, spin: 0 });
        }
      } else if (p.mode === "resting") {
        p.half = near(p.half, PAPER, 1 - Math.exp(-dt * 8));
        p.turn = near(p.turn, 0, 1 - Math.exp(-dt * 6));
        p.still += dt;
        if (p.still > WAIT) p.mode = "wall";
      } else if (p.mode === "held") {
        p.half = near(p.half, PAPER * 0.92, 1 - Math.exp(-dt * 10));
      } else if (p.mode === "flying") {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 1.2 * dt;
        p.turn += p.spin * dt;
        p.still += dt;
        const out = p.x < 0.05 || p.x > this.wide - 0.05 || p.y < 0.05 || p.y > 0.95;
        if (out || p.still > 0.7) {
          p.mode = "wall";
          p.turn %= Math.PI;
        }
      } else if (p.mode === "wall") {
        const [x, y] = this.place(wall.indexOf(p), wall.length),
          k = this.calm ? 1 : 1 - Math.exp(-dt * 7);
        p.x = near(p.x, x, k);
        p.y = near(p.y, y, k);
        p.half = near(p.half, SMALL, k);
        p.turn = near(p.turn, (p.id % 3) * 0.05 - 0.05, k);
      } else {
        p.crumple = Math.min(1.6, p.crumple + dt * 2.6);
        if (p.crumple > 1) {
          p.vy += 4 * dt;
          p.y += p.vy * dt;
          p.half *= Math.exp(-dt * 3);
        }
        if (p.crumple >= 1.6) gone.push(p);
      }
    }
    if (gone.length) this.list = this.list.filter((p) => !gone.includes(p));
    return gone;
  }
  targets(): Target[] {
    return this.list.filter((p) => p.mode !== "crumpling" && p.mode !== "flying").map((p) => ({ id: p.id, x: p.x, y: p.y, w: p.half * p.shape, h: p.half }));
  }
}
