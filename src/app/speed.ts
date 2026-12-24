// Measures how fast the app really is, and lowers the quality by itself when it is too slow.
export const LEVELS = [
  { name: "full", height: 720, track: 960 },
  { name: "medium", height: 540, track: 640 },
  { name: "low", height: 400, track: 512 },
  { name: "lowest", height: 288, track: 448 },
] as const;
const middle = (l: number[]) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1]! : 0);

export class Speed {
  level = 0;
  shown: number[] = [];
  drawn: number[] = [];
  hand: number[] = [];
  delay: number[] = [];
  /** True while the hand tracking keeps up with the camera, so each picture can wait for its own hands. */
  together = true;
  #checked = 0;
  #slow = 0;

  reset(t: number) {
    this.shown = [];
    this.drawn = [];
    this.#checked = t;
    this.#slow = 0;
  }
  note(list: "shown" | "drawn" | "hand" | "delay", v: number) {
    const l = this[list];
    l.push(v);
    if (l.length > 600) l.splice(0, 200);
  }
  rate(list: "shown" | "drawn", t: number, ms = 2000) {
    const n = this[list].filter((x) => t - x < ms).length;
    return (n * 1000) / ms;
  }
  get handMs() {
    return middle(this.hand.slice(-60));
  }
  get delayMs() {
    return middle(this.delay.slice(-120));
  }
  /** Call often. Returns true when the quality just went down. `camera` is how many pictures a second the camera promises. */
  check(t: number, camera: number): boolean {
    const gap = 1000 / Math.max(10, camera);
    this.together = this.handMs < gap * (this.together ? 1.15 : 0.85);
    if (t - this.#checked < 2000) return false;
    this.#checked = t;
    const shown = this.rate("shown", t),
      screen = this.rate("drawn", t);
    // In a dark room the camera itself gets slow. A smaller picture would not help then.
    const cameraIsSlow = screen > 40 && this.handMs < gap;
    this.#slow = shown < 24 && camera >= 24 && !cameraIsSlow ? this.#slow + (shown < 18 ? 2 : 1) : 0; // Far too slow: do not wait for a second look.
    if (this.#slow < 2 || this.level >= LEVELS.length - 1) return false;
    this.level++;
    this.#slow = 0;
    this.#checked = t + 1000;
    return true;
  }
}
