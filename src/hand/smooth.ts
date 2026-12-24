// The "1 euro" filter (Casiez, Roussel and Vogel, 2012): calm when the hand is still, quick when it moves.
export class Smooth {
  #x: number[] | null = null;
  #v: number[] = [];
  #t = 0;
  readonly calm: number;
  readonly quick: number;
  constructor(calm = 1.1, quick = 9) {
    this.calm = calm;
    this.quick = quick;
  }
  reset() {
    this.#x = null;
  }
  next(raw: number[], t: number): number[] {
    if (!this.#x || t - this.#t > 400 || raw.length !== this.#x.length) {
      this.#v = raw.map(() => 0);
      this.#t = t;
      return (this.#x = [...raw]);
    }
    const dt = Math.max(1, t - this.#t) / 1000,
      old = this.#x,
      keep = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    this.#t = t;
    this.#v = this.#v.map((v, i) => v + ((raw[i]! - old[i]!) / dt - v) * keep(1.5));
    // One speed for all numbers, so the shape does not wobble while it moves.
    const speed = Math.hypot(...this.#v) / Math.sqrt(raw.length / 2),
      k = keep(this.calm + this.quick * speed);
    return (this.#x = old.map((x, i) => x + (raw[i]! - x) * k));
  }
  /** Where the numbers will probably be, `ms` after the last one. */
  ahead(ms: number): number[] | null {
    return this.#x?.map((x, i) => x + (this.#v[i]! * ms) / 1000) ?? null;
  }
}
