// What the drawn person does, as a list of key moments. x and y are picture heights from the middle, y goes up.
// The person's right hand is on the left of the picture, as a camera sees it. The app then shows it mirrored.
const ease = (k) => k * k * (3 - 2 * k);
const blend = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => blend(v, b[i], k)) : a + (b - a) * k);
const name = (p) => (Array.isArray(p) ? (p[2] > 0.5 ? p[1] : p[0]) : p);

/** Finds the state at time `t` between two key moments. */
export function at(keys, t) {
  let i = keys.findIndex((k) => k.t > t);
  if (i === 0) return keys[0];
  if (i < 0) return keys.at(-1);
  const a = keys[i - 1],
    b = keys[i],
    k = (b.how === "line" ? (x) => x : ease)((t - a.t) / (b.t - a.t)),
    out = {};
  for (const n of ["x", "y", "z", "up", "face"]) out[n] = blend(a[n], b[n], k);
  out.pose = [name(a.pose), name(b.pose), k];
  return out;
}

/** Writes both hands at once. `lean` tilts the index fingers outward, `turn` tilts the whole frame. */
export function script() {
  const right = [],
    left = [],
    down = (s) => ({ x: s * 0.3, y: -0.72, z: 0.02, up: [s * 0.15, 1, 0], face: [-s * 0.5, 0, 1], pose: "rest" });
  const api = {
    one(side, t, k) {
      const list = side === "right" ? right : left,
        s = side === "right" ? -1 : 1,
        base = { ...down(s), ...(list.at(-1) ?? {}) };
      list.push({ ...base, how: undefined, ...k, t });
      return api;
    },
    rest: (t) => api.one("right", t, down(-1)).one("left", t, down(1)),
    frame(t, { x = 0, y = 0.02, wide = 0.27, turn = 0, lean = 0.12, z = 0.3, pose = "corner" }) {
      const c = Math.cos(turn),
        s = Math.sin(turn);
      for (const [side, m] of [["right", -1], ["left", 1]]) {
        const px = m * wide,
          py = -0.13,
          ux = m * lean;
        api.one(side, t, { x: x + px * c - py * s, y: y + px * s + py * c, z, up: [ux * c - s, ux * s + c, 0.05], face: [0, 0, 1], pose });
      }
      return api;
    },
    keys: { right, left },
  };
  return api;
}

export function sample() {
  const s = script();
  s.rest(0).rest(3.3);
  s.frame(4.1, { wide: 0.23 }).frame(4.6, { wide: 0.23 });
  s.frame(5.5, { wide: 0.38, y: 0.05 }).frame(6.4, { wide: 0.24, y: 0.1, turn: 0.3 }).frame(7.3, { wide: 0.24, y: 0.1, turn: -0.26 }).frame(8.1, { wide: 0.2, y: 0.1 }).frame(8.7, { wide: 0.2, y: 0.1 });
  s.frame(8.95, { wide: 0.2, y: 0.1, pose: "pinch" }).frame(9.25, { wide: 0.2, y: 0.1, pose: "pinch" }).frame(9.5, { wide: 0.3, y: -0.05, pose: "open" });
  s.one("left", 10.1, { x: 0.3, y: -0.72, pose: "rest" });
  const side = { up: [0.3, 1, 0.1], face: [0.75, 0, 0.75], z: 0.25 };
  s.one("right", 10.3, { x: -0.06, y: -0.42, pose: "open", ...side }).one("right", 10.7, { pose: "open" }).one("right", 10.95, { pose: "pinch" });
  s.one("right", 11.7, { x: 0.12, y: -0.2 }).one("right", 11.95, { x: 0.1, y: -0.2 }).one("right", 12.17, { x: -0.36, y: -0.1, how: "line" }).one("right", 12.24, { x: -0.5, y: -0.08, pose: "open", how: "line" });
  s.one("right", 12.9, { x: -0.34, y: -0.1, z: 0.25, up: [0, 1, 0], face: [0, 0, 1], pose: "rest" }).one("right", 13.2, { pose: "two" }).one("right", 14.0, { pose: "two" }).one("right", 14.3, { pose: "rest" });
  s.one("left", 14.2, { x: 0.3, y: -0.72, pose: "rest" });
  s.frame(14.9, { wide: 0.21, y: 0.12 }).frame(15.7, { wide: 0.28, y: 0.12, turn: 0.12 }).frame(16.5, { wide: 0.2, y: 0.1, turn: 0 }).frame(17, { wide: 0.2, y: 0.1 });
  s.frame(17.25, { wide: 0.2, y: 0.1, pose: "pinch" }).frame(17.55, { wide: 0.2, y: 0.1, pose: "pinch" }).frame(17.8, { wide: 0.3, y: -0.05, pose: "open" });
  s.one("left", 18.4, { x: 0.3, y: -0.72, pose: "rest" });
  s.one("right", 18.9, { x: 0, y: -0.4, z: 0.25, up: [0.05, 1, 0], face: [0, 0, 1], pose: "open" }).one("right", 19.6, { pose: "open" }).one("right", 19.9, { pose: "fist" }).one("right", 20.6, { pose: "fist" }).one("right", 20.9, { y: -0.4, pose: "rest" });
  s.one("right", 21.4, { x: -0.34, y: -0.1, pose: "rest" }).one("right", 21.7, { pose: "two" }).one("right", 22.4, { pose: "two" }).one("right", 22.7, { pose: "rest" });
  s.one("left", 22.6, { x: 0.3, y: -0.72, pose: "rest" });
  s.frame(23.3, { wide: 0.23, y: 0.08 }).frame(24.4, { wide: 0.36, y: 0.08, turn: 0.1 }).frame(25.4, { wide: 0.3, y: 0.08, turn: -0.12 }).frame(25.8, { wide: 0.3, y: 0.08 });
  s.rest(26.5).rest(28);
  const body = (t) => {
    const k = t < 2 ? 1 : t < 3.2 ? 1 - ease((t - 2) / 1.2) : t < 26.8 ? 0 : ease(Math.min(1, (t - 26.8) / 1));
    return { x: k * 1.7 + Math.sin(t * 0.9) * 0.012 * (1 - k), y: Math.abs(Math.sin(t * 7)) * 0.012 * Math.min(1, k * (1 - k) * 8), show: k < 1, turn: k * -0.7 };
  };
  return { length: 28, keys: s.keys, body };
}

/** The second film: Vanish, neon, 3 seconds ago and Freeze. */
export function more() {
  const s = script(),
    // Where the person stands: [time, place]. Between two moments they walk.
    walk = [[0, 1.7], [1.4, 1.7], [2.6, 0], [17.3, 0], [18.2, -0.22], [20.4, -0.22], [21.7, 0.24], [25.4, 0.24], [26.4, 0], [29.2, 0], [30.6, 0.4], [32.6, 0.4], [33.6, 0], [34.4, 0], [35.6, 1.7], [36, 1.7]],
    x = (t) => {
      const i = Math.max(1, walk.findIndex((w) => w[0] >= t)),
        [a, b] = [walk[i - 1], walk[i]];
      return a[1] + (b[1] - a[1]) * ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
    };
  s.rest(0).rest(2.7);
  s.frame(3.5, { wide: 0.24, y: 0.12 }).frame(4.4, { wide: 0.24, y: 0.12 }).frame(5.6, { wide: 0.31, y: 0.14 }).frame(6.7, { wide: 0.27, y: -0.08 }).frame(7.8, { wide: 0.26, y: 0.13, turn: 0.12 }).frame(8.8, { wide: 0.26, y: 0.13 });
  s.rest(9.6).rest(10);
  s.frame(10.8, { wide: 0.24, y: 0.1 }).frame(11.8, { wide: 0.37, y: 0.06 }).frame(13, { wide: 0.25, y: 0.1, turn: -0.28 }).frame(14.2, { wide: 0.25, y: 0.1, turn: 0.28 }).frame(15.2, { wide: 0.32, y: 0.08 }).frame(15.9, { wide: 0.32, y: 0.08 });
  s.rest(16.7).rest(20.4);
  // The frame points at the place where the person stood 3 seconds before.
  s.frame(21.7, { x: -0.41, y: 0.14, wide: 0.21 }).frame(24.6, { x: -0.41, y: 0.14, wide: 0.21 }).rest(25.4).rest(27);
  // The frame stays where it is on the screen, the person steps aside.
  s.frame(27.9, { x: 0, y: 0.12, wide: 0.25 }).frame(29.2, { x: 0, y: 0.12, wide: 0.25 }).frame(30.6, { x: -0.36, y: 0.12, wide: 0.25 }).frame(32.4, { x: -0.36, y: 0.12, wide: 0.25 });
  s.rest(33.2).rest(36);
  const body = (t) => {
    const v = (x(t + 0.05) - x(t - 0.05)) * 10;
    return { x: x(t) + Math.sin(t * 0.9) * 0.01, y: Math.abs(Math.sin(t * 7)) * 0.012 * Math.min(1, Math.abs(v)), show: x(t) < 1.65, turn: Math.max(-0.7, Math.min(0.7, v * 0.5)) };
  };
  return { length: 36, keys: s.keys, body };
}

/** One pose for the thumbnail. */
export function still() {
  const s = script();
  s.frame(0, { wide: 0.23, y: 0.02 }).frame(0.8, { wide: 0.23, y: 0.02 }).frame(1.7, { wide: 0.29, y: 0.225, turn: 0.1, lean: 0.05 }).frame(2.2, { wide: 0.29, y: 0.225, turn: 0.1, lean: 0.05 });
  return { length: 2.2, keys: s.keys, body: () => ({ x: 0, y: 0, show: true, turn: 0 }) };
}

export function state(play, t) {
  const body = play.body?.(t) ?? { x: 0, y: 0, show: true },
    hand = (keys, k) => {
      if (!keys.length) return { show: false };
      const h = at(keys, t);
      return { ...h, x: h.x + body.x + Math.sin(t * 2.1 + k) * 0.003, y: h.y + Math.cos(t * 1.7 + k) * 0.003, show: body.show };
    };
  return { body, right: hand(play.keys.right, 0), left: hand(play.keys.left, 2) };
}

/** Two-second loops for the guide. Hands are larger here, and the window or print they work on is drawn with them. */
const side = { up: [0.25, 1, 0.1], face: [0.8, 0, 0.7], z: 0.55 },
  front = { up: [0, 1, 0], face: [0, 0, 1], z: 0.55 };
/** Both hands close: turned a little, so that you see thumb and index finger meet. */
const close = (s, t, wide) => {
  for (const [name, m] of [["right", -1], ["left", 1]]) s.one(name, t, { x: m * (wide + 0.02), y: -0.1, z: 0.5, up: [-m * 0.3, 1, 0], face: [-m * 0.8, 0, 0.7], pose: "pinch" });
  return s;
};
export const GUIDE = {
  frame: () => script().frame(0, { wide: 0.13, y: 0.04, z: 0.5 }).frame(0.7, { wide: 0.2, y: 0.04, z: 0.5 }).frame(1.35, { wide: 0.16, y: 0.04, z: 0.5, turn: 0.3 }).frame(2, { wide: 0.13, y: 0.04, z: 0.5 }).keys,
  two: () => script().one("right", 0, { x: 0, y: -0.13, ...front, pose: "rest" }).one("right", 0.45, { pose: "two" }).one("right", 1.5, { pose: "two" }).one("right", 2, { pose: "rest" }).keys,
  shoot: () => close(close(script().frame(0, { wide: 0.16, y: 0.04, z: 0.5 }).frame(0.65, { wide: 0.16, y: 0.04, z: 0.5 }), 0.95, 0.16), 1.6, 0.16).frame(2, { wide: 0.16, y: 0.04, z: 0.5 }).keys,
  throw: () => script().one("right", 0, { x: 0, y: -0.12, ...side, pose: "open" }).one("right", 0.4, { pose: "pinch" }).one("right", 0.8, { x: 0.09 }).one("right", 1.1, { x: -0.1, how: "line" }).one("right", 1.2, { x: -0.15, pose: "open", how: "line" }).one("right", 2, { x: 0 }).keys,
  fist: () => script().one("right", 0, { x: 0, y: -0.12, ...front, pose: "open" }).one("right", 0.6, { pose: "open" }).one("right", 0.9, { pose: "fist" }).one("right", 1.6, { pose: "fist" }).one("right", 2, { pose: "open" }).keys,
};

/** Draws the window or the print behind the hands. `joint` gives a place in the picture in dots. */
export function dress(g, what, t, joint, h) {
  const print = (x, y, half, turn = 0, crush = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn + crush * 0.6);
    const w = half * 1.25 * (1 - crush * 0.55),
      k = half * (1 - crush * 0.45);
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.2832,
        c = Math.cos(a),
        s = Math.sin(a),
        q = 1 / Math.max(Math.abs(c), Math.abs(s)),
        r = q + (0.95 + ((i * 7) % 5) * 0.05 - q) * crush;
      g.lineTo(c * r * w, s * r * k);
    }
    g.closePath();
    g.shadowColor = "rgba(43,8,24,.35)";
    g.shadowBlur = h * 0.03;
    g.shadowOffsetY = h * 0.01;
    g.fillStyle = "#fbfaf6";
    g.fill();
    g.shadowColor = "transparent";
    g.globalAlpha = 1 - crush;
    g.fillStyle = "#ff5c3a";
    g.fillRect(-w * 0.86, -k * 0.86, w * 1.72, k * 1.36);
    g.restore();
  };
  if (what === "frame" || (what === "shoot" && t < 0.85)) {
    const q = [joint("right", "index-finger-tip"), joint("left", "index-finger-tip"), joint("left", "thumb-tip"), joint("right", "thumb-tip")];
    g.beginPath();
    q.forEach((p) => g.lineTo(...p));
    g.closePath();
    g.fillStyle = "#ff5c3a";
    g.fill();
    g.lineWidth = h * 0.011;
    g.strokeStyle = "#fbfaf6";
    g.lineJoin = "round";
    g.stroke();
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    pinch = () => mid(joint("right", "index-finger-tip"), joint("right", "thumb-tip")),
    W = g.canvas.width;
  if (what === "shoot" && t >= 0.85) {
    const k = Math.min(1, (t - 0.85) / 0.55);
    if (t < 1.9) print(W / 2, h * (0.5 + 0.24 * k * k), h * 0.085, 0.1 * k);
  }
  if (what === "throw") {
    if (t < 0.4) print(W * 0.53, h * 0.43, h * 0.12);
    else if (t < 1.15) print(pinch()[0], pinch()[1] + h * 0.02, h * 0.12, (t - 0.8) * -0.3);
    else if (t < 1.6) print(W * 0.36 - (t - 1.15) * W * 1.1, h * 0.42, h * 0.12, -0.3 - (t - 1.15) * 3);
  }
  if (what === "fist") {
    const p = joint("right", "middle-finger-phalanx-proximal"),
      c = Math.max(0, Math.min(1, (t - 0.6) / 0.3));
    if (t < 1.15) print(p[0], p[1] - h * 0.02 + Math.max(0, t - 0.9) * h * 0.9, h * 0.14, 0.06, c);
  }
}
