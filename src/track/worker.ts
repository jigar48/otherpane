// Finds hands, away from the page, so the picture never has to wait. Runs on the processor, which behaves the same on every device.
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { Hand, Point } from "../hand/pose.ts";

export type Ask = { type: "start"; engine: string; model: string } | { type: "look"; picture: ImageBitmap; t: number; mirror: boolean };
/** `light` is the picture as 32 by 18 dots, to see darkness, movement and changes in light. */
export type Answer = { type: "ready" } | { type: "failed"; why: string } | { type: "hands"; t: number; hands: Hand[]; ms: number; light: Uint8ClampedArray };

const say = (a: Answer) => (self as unknown as Worker).postMessage(a);
export const DOTS = [32, 18] as const;
const small = new OffscreenCanvas(...DOTS).getContext("2d", { willReadFrequently: true })!;
let finder: HandLandmarker | null = null,
  last = 0;

self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  if (data.type === "start") {
    try {
      const files = await FilesetResolver.forVisionTasks(data.engine, true),
        model = await fetch(data.model);
      if (!model.ok) throw new Error(`model ${model.status}`);
      finder = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetBuffer: new Uint8Array(await model.arrayBuffer()), delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      say({ type: "ready" });
    } catch (e) {
      say({ type: "failed", why: String(e) });
    }
    return;
  }
  const { picture, t, mirror } = data,
    from = performance.now(),
    wide = picture.width / picture.height;
  let hands: Hand[] = [];
  if (finder) {
    // The tracker wants times that only go up.
    last = Math.max(last + 1, Math.round(t));
    const r = finder.detectForVideo(picture, last);
    hands = r.landmarks.map((l, i) => ({
      score: r.handedness[i]?.[0]?.score ?? 0,
      points: l.map((p): Point => [(mirror ? 1 - p.x : p.x) * wide, p.y, p.z * wide]),
    }));
  }
  small.drawImage(picture, 0, 0, ...DOTS);
  picture.close();
  const light = small.getImageData(0, 0, ...DOTS).data;
  say({ type: "hands", t, hands, ms: performance.now() - from, light });
};
