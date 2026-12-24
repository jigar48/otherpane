// Draws everything with WebGL: the camera picture, the window with its look, and the prints.
import type { Quad } from "../hand/window.ts";
import type { LookId } from "../looks.ts";
import type { Print } from "../prints.ts";
import { BLEND, COPY, DOT_F, FULL, LOOK, PAPER_F, PAPER_V, STRAIGHT, TAKE, WINDOW } from "./shaders.ts";

type Program = { p: WebGLProgram; at: (n: string) => WebGLUniformLocation | null };
type Picture = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number; t: number };
type Shot = Picture & { quad: Quad | null };
export type Taken = { image: ImageData; tex: WebGLTexture };

const SHOTS = 5;
/** Room for the picture on the paper: left, top, width, height. The bottom strip is wider, like an instant photo. */
export const paperOf = (aspect: number) => {
  const side = 0.055,
    foot = 0.17,
    h = 1 - side - foot,
    w = h * aspect,
    all = w + side * 2;
  return { shape: all, image: [side / all, side, w / all, h] as const };
};

export class View {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  #full: WebGLVertexArrayObject;
  #sheet: WebGLVertexArrayObject;
  #sheetSize = 0;
  #programs = new Map<string, Program>();
  #camera: WebGLTexture;
  #ring: Picture[] = [];
  #fx: Picture | null = null;
  #shots: Shot[] = [];
  #past: Picture[] = [];
  #pastAt = 0;
  #room: Picture | null = null;
  #frozen: Picture | null = null;
  #prints = new Map<number, { tex: WebGLTexture; aspect: number }>();
  lost = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance", desynchronized: false });
    if (!gl) throw new Error("no-webgl");
    this.gl = gl;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.#full = this.#mesh([-1, -1, 1, -1, -1, 1, 1, 1]);
    const N = 18,
      grid: number[] = [];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [a, b, c, d] = [(x / N) * 2 - 1, (y / N) * 2 - 1, ((x + 1) / N) * 2 - 1, ((y + 1) / N) * 2 - 1];
        grid.push(a, b, c, b, a, d, a, d, c, b, c, d);
      }
    this.#sheet = this.#mesh(grid);
    this.#sheetSize = grid.length / 2;
    this.#camera = this.#texture();
  }

  get name() {
    const x = this.gl.getExtension("WEBGL_debug_renderer_info");
    return String(this.gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER));
  }
  #mesh(points: number[]) {
    const { gl } = this,
      v = gl.createVertexArray()!;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return v;
  }
  #texture() {
    const { gl } = this,
      t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  #picture(w: number, h: number): Picture {
    const { gl } = this,
      tex = this.#texture(),
      fbo = gl.createFramebuffer()!;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h, t: -1e9 };
  }
  #free(...l: (Picture | null)[]) {
    for (const p of l) {
      if (!p) continue;
      this.gl.deleteTexture(p.tex);
      this.gl.deleteFramebuffer(p.fbo);
    }
  }
  #use(name: string, fragment: string, vertex = FULL): Program {
    const { gl } = this;
    let made = this.#programs.get(name);
    if (!made) {
      const p = gl.createProgram()!;
      for (const [type, text] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
      }
      gl.bindAttribLocation(p, 0, "corner");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error(`${name}: ${gl.getProgramInfoLog(p)} ${gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s))}`);
      const spots = new Map<string, WebGLUniformLocation | null>();
      made = {
        p,
        at: (n) => {
          if (!spots.has(n)) spots.set(n, gl.getUniformLocation(p, n));
          return spots.get(n)!;
        },
      };
      this.#programs.set(name, made);
    }
    gl.useProgram(made.p);
    return made;
  }
  #bind(unit: number, tex: WebGLTexture) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, tex);
  }
  #paint(to: Picture | null) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fbo ?? null);
    gl.viewport(0, 0, to?.w ?? this.canvas.width, to?.h ?? this.canvas.height);
    gl.bindVertexArray(this.#full);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  #copy(from: WebGLTexture, to: Picture, gain: readonly number[] = [1, 1, 1]) {
    const u = this.#use("copy", COPY);
    this.#bind(0, from);
    this.gl.uniform3f(u.at("gain"), gain[0]!, gain[1]!, gain[2]!);
    this.#paint(to);
  }

  /** Sets the size of the working pictures. Prints and the saved room stay. */
  resize(w: number, h: number) {
    if (this.canvas.width === w && this.canvas.height === h && this.#ring.length) return;
    // Only the size changed, so the frozen picture, the last seconds and the last shots still fit.
    const same = this.#ring.length > 0 && Math.abs(this.canvas.width / this.canvas.height - w / h) < 0.02;
    this.canvas.width = w;
    this.canvas.height = h;
    this.#free(...this.#ring, this.#fx);
    this.#ring = Array.from({ length: 4 }, () => this.#picture(w, h));
    this.#fx = this.#picture(w, h);
    if (same) return;
    this.#free(...this.#shots, ...this.#past, this.#frozen);
    this.#shots = Array.from({ length: SHOTS }, () => ({ ...this.#picture(w, h), quad: null }));
    this.#past = [];
    this.#frozen = null;
  }

  /** Stores a new camera picture. */
  take(source: TexImageSource, t: number, mirror: boolean) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    const slot = this.#ring.reduce((a, b) => (b.t < a.t ? b : a));
    this.#bind(0, this.#camera);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const u = this.#use("take", TAKE);
    gl.uniform1f(u.at("flip"), mirror ? 1 : 0);
    this.#paint(slot);
    slot.t = t;
    this.#remember(slot, t);
  }
  times() {
    return this.#ring.map((r) => r.t).filter((t) => t > 0);
  }
  forgetPictures() {
    for (const p of [...this.#ring, ...this.#shots]) p.t = -1e9;
    this.#free(...this.#past, this.#frozen);
    this.#past = [];
    this.#frozen = null;
  }

  /** Keeps a small copy of the last 3.2 seconds, 15 a second. */
  #remember(from: Picture, t: number) {
    if (t - this.#pastAt < 60 && t > this.#pastAt) return;
    this.#pastAt = t;
    const k = Math.min(1, 640 / Math.max(this.canvas.width, this.canvas.height)),
      oldest = this.#past[0];
    const to = oldest && t - oldest.t > 3300 ? this.#past.shift()! : this.#picture(Math.round(this.canvas.width * k), Math.round(this.canvas.height * k));
    this.#copy(from.tex, to);
    to.t = t;
    this.#past.push(to);
  }
  /** The kept picture closest to 3 seconds before `t`, or null while there is none yet. */
  #ago(t: number): Picture | null {
    const want = t - 3000;
    if (!this.#past.length || this.#past[0]!.t > want + 90) return null;
    return this.#past.reduce((a, b) => (Math.abs(b.t - want) < Math.abs(a.t - want) ? b : a));
  }
  hasPast(t: number) {
    return !!this.#ago(t);
  }

  get hasRoom() {
    return !!this.#room;
  }
  /** Adds the newest picture to the picture of the empty room. `n` is how many there were before. The average removes camera noise. */
  addRoom(n: number) {
    const { gl } = this,
      now = this.#newest();
    if (!now) return;
    if (n === 0) {
      this.#free(this.#room);
      this.#room = this.#picture(now.w, now.h);
    }
    const u = this.#use("blend", BLEND);
    this.#bind(0, now.tex);
    gl.uniform1f(u.at("part"), 1 / (n + 1));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.#paint(this.#room);
    gl.disable(gl.BLEND);
  }
  dropRoom() {
    this.#free(this.#room);
    this.#room = null;
  }
  #newest() {
    const p = this.#ring.reduce<Picture | null>((a, b) => (b.t > (a?.t ?? 0) ? b : a), null);
    return p;
  }
  /** Freeze: keeps the picture that is on the screen now. */
  freeze(t: number) {
    const from = this.#ring.find((r) => r.t === t) ?? this.#newest();
    if (!from) return;
    this.#frozen ??= this.#picture(this.canvas.width, this.canvas.height);
    this.#copy(from.tex, this.#frozen);
  }

  /** Draws one picture. `quad` is in picture heights. */
  draw(o: { t: number; quad: Quad | null; shown: number; look: LookId; gain: readonly number[]; prints: readonly Print[]; lit: number | null; tips: readonly { x: number; y: number; on: boolean }[]; keep: boolean }) {
    const { gl } = this,
      { width: w, height: h } = this.canvas,
      now = this.#ring.find((r) => r.t === o.t) ?? this.#newest();
    if (!now || !this.#fx) return;
    gl.disable(gl.BLEND);
    if (o.quad && o.shown > 0) {
      const grow = 0.55 + 0.45 * o.shown,
        c = [0, 1].map((i) => o.quad!.reduce((s, p) => s + p[i]!, 0) / 4) as [number, number],
        q = o.quad.map((p) => [c[0] + (p[0] - c[0]) * grow, c[1] + (p[1] - c[1]) * grow] as const);
      const pad = h * 0.03,
        box = [Math.min(...q.map((p) => p[0])) * h - pad, Math.min(...q.map((p) => p[1])) * h - pad, Math.max(...q.map((p) => p[0])) * h + pad, Math.max(...q.map((p) => p[1])) * h + pad] as const;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(box[0]), Math.floor(h - box[3]), Math.ceil(box[2] - box[0]), Math.ceil(box[3] - box[1]));
      let from = now.tex,
        gain: readonly number[] = [1, 1, 1];
      if (o.look === "vanish" && this.#room) [from, gain] = [this.#room.tex, o.gain];
      if (o.look === "before") from = this.#ago(o.t)?.tex ?? now.tex;
      if (o.look === "freeze" && this.#frozen) from = this.#frozen.tex;
      const u = this.#use(o.look, LOOK[o.look]),
        // Looks are designed for a picture 720 dots high and keep their line width at any size.
        k = Math.max(h, 360) / 720 / h;
      this.#bind(0, from);
      gl.uniform2f(u.at("dot1"), (k * h) / w, k);
      gl.uniform3f(u.at("gain"), gain[0]!, gain[1]!, gain[2]!);
      this.#paint(this.#fx);
      gl.disable(gl.SCISSOR_TEST);
      if (o.keep) this.#keepShot(o.t, o.quad);
      const v = this.#use("window", WINDOW);
      this.#bind(0, now.tex);
      this.#bind(1, this.#fx.tex);
      gl.uniform1i(v.at("inside"), 1);
      gl.uniform2f(v.at("size"), w, h);
      gl.uniform1f(v.at("shown"), o.shown);
      gl.uniform1f(v.at("line"), Math.max(2, h * 0.0062));
      gl.uniform2fv(v.at("q[0]"), q.flat());
      this.#paint(null);
    } else {
      const u = this.#use("copy", COPY);
      this.#bind(0, now.tex);
      gl.uniform3f(u.at("gain"), 1, 1, 1);
      this.#paint(null);
    }
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const p of o.prints) this.#print(p, p.id === o.lit);
    for (const d of o.tips) this.#tip(d);
    gl.disable(gl.BLEND);
  }
  #keepShot(t: number, quad: Quad) {
    const last = Math.max(...this.#shots.map((s) => s.t));
    if (t - last < 80 && t >= last) return;
    const s = this.#shots.reduce((a, b) => (b.t < a.t ? b : a));
    this.#copy(this.#fx!.tex, s);
    s.t = t;
    s.quad = quad;
  }

  /** Cuts the window out of the picture that was on the screen at `at`, straightens it and prints it. */
  cut(at: number | null, quad: Quad | null): { taken: Taken; quad: Quad } | null {
    const { gl } = this,
      usable = this.#shots.filter((s) => s.quad && s.t > 0);
    if (!usable.length) return null;
    const shot = at === null ? usable.reduce((a, b) => (b.t > a.t ? b : a)) : usable.reduce((a, b) => (Math.abs(b.t - at) < Math.abs(a.t - at) ? b : a)),
      q = shot.quad ?? quad!,
      side = (i: number) => Math.hypot(q[i]![0] - q[(i + 1) % 4]![0], q[i]![1] - q[(i + 1) % 4]![1]),
      aspect = Math.max(0.4, Math.min(2.6, (side(0) + side(2)) / (side(1) + side(3)))),
      long = Math.min(1080, Math.round((Math.max(side(0), side(1), side(2), side(3)) * this.canvas.height * 1.6) / 2) * 2),
      w = Math.max(16, Math.round(aspect >= 1 ? long : long * aspect)),
      h = Math.max(16, Math.round(aspect >= 1 ? long / aspect : long)),
      to = this.#picture(w, h),
      wide = this.canvas.width / this.canvas.height;
    gl.disable(gl.BLEND);
    const u = this.#use("straight", STRAIGHT);
    this.#bind(0, shot.tex);
    gl.uniformMatrix3fv(u.at("way"), false, square(q.map(([x, y]) => [x / wide, y]) as Quad));
    this.#paint(to);
    const raw = new Uint8ClampedArray(w * h * 4),
      image = new ImageData(w, h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    for (let y = 0; y < h; y++) image.data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    gl.deleteFramebuffer(to.fbo);
    return { taken: { image, tex: to.tex }, quad: q };
  }
  keepPrint(id: number, taken: Taken) {
    this.#prints.set(id, { tex: taken.tex, aspect: taken.image.width / taken.image.height });
  }
  #print(p: Print, lit: boolean) {
    const { gl } = this,
      made = this.#prints.get(p.id);
    if (!made) return;
    const u = this.#use("paper", PAPER_F, PAPER_V),
      { shape, image } = paperOf(made.aspect);
    this.#bind(0, made.tex);
    gl.uniform2f(u.at("half_"), p.half * shape, p.half);
    gl.uniform1f(u.at("turn"), p.turn);
    gl.uniform1f(u.at("ball"), p.crumple);
    gl.uniform2f(u.at("size"), this.canvas.width / this.canvas.height, 1);
    gl.uniform1f(u.at("shape"), shape);
    // The picture slowly appears on the paper, like an instant photo.
    gl.uniform1f(u.at("ink"), Math.min(1, 0.35 + p.age * 0.6));
    gl.uniform4f(u.at("image"), image[0], image[1], image[2], image[3]);
    gl.uniform1f(u.at("lit"), lit ? 1 : 0);
    gl.bindVertexArray(this.#sheet);
    const lift = p.mode === "held" ? 0.022 : 0.009,
      sheet = (shadow: number, grow: number, dx: number, dy: number) => {
        gl.uniform1f(u.at("shadow"), shadow);
        gl.uniform1f(u.at("grow"), grow);
        gl.uniform2f(u.at("mid"), p.x + dx, p.y + dy);
        gl.drawArrays(gl.TRIANGLES, 0, this.#sheetSize);
      };
    if (p.mode !== "crumpling") sheet(0.42, 1.1, lift * 0.4, lift);
    sheet(0, 1, 0, 0);
  }
  #tip(d: { x: number; y: number; on: boolean }) {
    const { gl } = this,
      u = this.#use("dot", DOT_F, PAPER_V);
    gl.uniform2f(u.at("half_"), d.on ? 0.016 : 0.022, d.on ? 0.016 : 0.022);
    gl.uniform1f(u.at("turn"), 0);
    gl.uniform1f(u.at("ball"), 0);
    gl.uniform1f(u.at("grow"), 1);
    gl.uniform2f(u.at("size"), this.canvas.width / this.canvas.height, 1);
    gl.uniform2f(u.at("mid"), d.x, d.y);
    gl.uniform4f(u.at("tint"), 1, d.on ? 0.36 : 1, d.on ? 0.23 : 1, 0.95);
    gl.bindVertexArray(this.#full);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  dropPrint(id: number) {
    const p = this.#prints.get(id);
    if (p) this.gl.deleteTexture(p.tex);
    this.#prints.delete(id);
  }
}

/** The matrix that lays a unit square onto four corners (Heckbert, 1989). Written column by column. */
export function square([a, b, c, d]: Quad): number[] {
  const sx = a[0] - b[0] + c[0] - d[0],
    sy = a[1] - b[1] + c[1] - d[1],
    [x1, y1, x2, y2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]],
    det = x1 * y2 - x2 * y1 || 1e-9,
    g = (sx * y2 - x2 * sy) / det,
    h = (x1 * sy - sx * y1) / det;
  return [b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], g, d[0] - a[0] + h * d[0], d[1] - a[1] + h * d[1], h, a[0], a[1], 1];
}
