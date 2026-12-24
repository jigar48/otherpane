import type { Answer, Ask } from "./worker.ts";

export type Found = Extract<Answer, { type: "hands" }>;

/** Talks to the worker. It gets one picture at a time and always the newest, so it can never fall behind. */
export class Tracker {
  #worker: Worker | null = null;
  #ready: Promise<void> | null = null;
  #waiting = false;
  #ok = false;
  found: (f: Found) => void = () => {};

  start(): Promise<void> {
    return (this.#ready ??= new Promise((ok, bad) => {
      const w = (this.#worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
      const fail = (why: string) => {
        this.#ready = null;
        this.#ok = false;
        w.terminate();
        bad(new Error(why));
      };
      w.onerror = (e) => fail(e.message);
      w.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.type === "ready") {
          this.#ok = true;
          ok();
        } else if (data.type === "failed") fail(data.why);
        else {
          this.#waiting = false;
          this.found(data);
        }
      };
      const at = (f: string) => new URL(f, document.baseURI).href;
      this.#ask({ type: "start", engine: at("engine"), model: at("models/hand_landmarker.task") });
    }));
  }
  get idle() {
    return this.#ok && !this.#waiting;
  }
  async look(source: HTMLVideoElement, t: number, width: number, mirror: boolean) {
    if (!this.idle) return;
    this.#waiting = true;
    try {
      const w = Math.min(width, source.videoWidth),
        picture = await createImageBitmap(source, { resizeWidth: w, resizeHeight: Math.round((w * source.videoHeight) / source.videoWidth), resizeQuality: "low" });
      this.#ask({ type: "look", picture, t, mirror }, [picture]);
    } catch {
      this.#waiting = false; // The camera was just switched off.
    }
  }
  #ask(a: Ask, move: Transferable[] = []) {
    this.#worker?.postMessage(a, move);
  }
}
