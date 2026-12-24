// Records up to 15 seconds of what you see, cut to a tall or square shape that fits a LinkedIn post. There is no sound.
export type Shape = "tall" | "square";
export const SIZE: Record<Shape, [number, number]> = { tall: [1080, 1350], square: [1080, 1080] };
export const LONGEST = 15;
const KINDS = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01F", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
export const canRecord = () => typeof MediaRecorder !== "undefined" && KINDS.some((k) => MediaRecorder.isTypeSupported(k));

/** The part of the picture that goes into the clip, as shares of the width and height. */
export type Cut = { x: number; y: number; w: number; h: number };
export function cut(wide: number, shape: Shape, focus: readonly [number, number]): Cut {
  const [a, b] = SIZE[shape],
    want = a / b,
    w = want < wide ? want / wide : 1,
    h = want < wide ? 1 : wide / want,
    fit = (c: number, s: number) => Math.max(0, Math.min(1 - s, c - s / 2));
  return { x: fit(focus[0], w), y: fit(focus[1], h), w, h };
}

export class Clip {
  #recorder: MediaRecorder;
  #paper: HTMLCanvasElement;
  #pen: CanvasRenderingContext2D;
  #parts: Blob[] = [];
  #focus: [number, number] = [0.5, 0.5];
  readonly shape: Shape;
  readonly name: boolean;
  readonly from = performance.now();
  readonly done: Promise<File | null>;
  #dropped = false;

  constructor(shape: Shape, name: boolean) {
    this.shape = shape;
    this.name = name;
    this.#paper = document.createElement("canvas");
    [this.#paper.width, this.#paper.height] = SIZE[shape];
    this.#pen = this.#paper.getContext("2d", { alpha: false })!;
    const type = KINDS.find((k) => MediaRecorder.isTypeSupported(k))!;
    this.#recorder = new MediaRecorder(this.#paper.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
    this.#recorder.ondataavailable = (e) => e.data.size && this.#parts.push(e.data);
    this.done = new Promise((ok) => {
      this.#recorder.onstop = () => {
        const mp4 = type.includes("mp4");
        ok(this.#dropped || !this.#parts.length ? null : new File(this.#parts, `otherpane-${shape}.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" }));
      };
    });
    this.#recorder.start(1000);
  }
  get seconds() {
    return (performance.now() - this.from) / 1000;
  }
  /** Adds the picture that was just drawn. The cut follows the window slowly. Returns what is in the clip. */
  add(from: HTMLCanvasElement, focus: readonly [number, number] | null): Cut {
    if (focus) this.#focus = [this.#focus[0] + (focus[0] - this.#focus[0]) * 0.05, this.#focus[1] + (focus[1] - this.#focus[1]) * 0.05];
    const c = cut(from.width / from.height, this.shape, this.#focus),
      { width: w, height: h } = this.#paper,
      g = this.#pen;
    g.drawImage(from, c.x * from.width, c.y * from.height, c.w * from.width, c.h * from.height, 0, 0, w, h);
    if (this.name) {
      g.font = `600 34px "Anybody Variable", sans-serif`;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.shadowColor = "rgba(0,0,0,.55)";
      g.shadowBlur = 10;
      g.fillStyle = "#fff";
      g.fillText("Otherpane", 40, h - 44);
      g.shadowBlur = 0;
    }
    return c;
  }
  stop() {
    if (this.#recorder.state !== "inactive") this.#recorder.stop();
  }
  drop() {
    this.#dropped = true;
    this.stop();
  }
}
