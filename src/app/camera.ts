export type Facing = "user" | "environment";
export type Trouble = "none" | "refused" | "busy" | "old" | "gone";

/** Turns the browser's many error names into the few that need different words. */
export function trouble(e: unknown): Trouble {
  const n = (e as { name?: string })?.name ?? "";
  if (/NotAllowed|Security|PermissionDenied/.test(n)) return "refused";
  if (/NotFound|Overconstrained|DevicesNotFound/.test(n)) return "none";
  if (/NotReadable|TrackStart|Abort/.test(n)) return "busy";
  return "old";
}
export const TROUBLE: Record<Trouble, [title: string, help: string]> = {
  none: ["No camera found", "Plug one in, or open this page on your phone. You can also try the sample clip."],
  refused: ["The camera is blocked", "Allow it with the camera sign in the address bar, then press Start camera again. The pictures stay on this device."],
  busy: ["Another app is using the camera", "Close video calls and other camera apps, then press Start camera again."],
  old: ["This browser can't open the camera", "Try a recent version of Chrome, Edge, Safari or Firefox. The sample clip may still work."],
  gone: ["The camera stopped", "It was unplugged or switched off. Press Start camera to go on."],
};

/** The one place that opens the camera, and the one place that closes it. */
export class Camera {
  readonly video: HTMLVideoElement;
  #stream: MediaStream | null = null;
  gone: () => void = () => {};
  constructor(video: HTMLVideoElement) {
    this.video = video;
  }
  get on() {
    return !!this.#stream;
  }
  async open(facing: Facing): Promise<{ mirror: boolean }> {
    this.close();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera support");
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    this.#stream = s;
    const track = s.getVideoTracks()[0]!;
    track.addEventListener("ended", () => this.#stream === s && this.gone());
    this.video.srcObject = s;
    await this.video.play();
    // A laptop camera often does not say which way it looks. It looks at you.
    return { mirror: track.getSettings().facingMode !== "environment" };
  }
  async sample(url: string) {
    this.close();
    this.video.src = url;
    this.video.loop = true;
    await this.video.play();
  }
  close() {
    for (const t of this.#stream?.getTracks() ?? []) t.stop();
    this.#stream = null;
    this.video.pause();
    this.video.srcObject = null;
    this.video.removeAttribute("src");
    this.video.load();
  }
  async several() {
    const l = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
    return (l ?? []).filter((d) => d.kind === "videoinput").length > 1;
  }
}
