// A small film studio: a made-up room, a made-up person and two jointed 3D hands (WebXR generic hand, MIT).
// It makes the sample clip, the guide pictures and the test clips, so no real person has to be in this project.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z),
  rad = Math.PI / 180;
const FINGERS = ["index-finger", "middle-finger", "ring-finger", "pinky-finger"],
  BONES = ["metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"];

/** A pose: for each finger how far its three joints bend, and how far it leans sideways. For the thumb: across, toward the palm, bend, bend. */
const curl = (a, b, c, lean = 0) => [a, b, c, lean];
export const POSES = {
  open: { f: [curl(6, 8, 4, 8), curl(4, 8, 4, 2), curl(6, 8, 4, -4), curl(8, 10, 5, -11)], t: [28, 0, 0, 0] },
  rest: { f: [curl(22, 30, 14, 3), curl(28, 34, 16, 0), curl(32, 38, 18, -2), curl(34, 40, 18, -5)], t: [12, 10, 12, 10] },
  corner: { f: [curl(0, 2, 2, 2), curl(86, 98, 55), curl(88, 98, 55), curl(88, 96, 55)], t: [44, 0, -6, -4] },
  two: { f: [curl(0, 2, 2, 11), curl(0, 2, 2, -9), curl(84, 98, 55), curl(86, 98, 55)], t: [-22, 34, 34, 40] },
  fist: { f: [curl(92, 112, 60), curl(94, 112, 60), curl(96, 112, 60), curl(98, 110, 60)], t: [10, 10, 30, 50] },
  pinch: { f: [curl(52, 44, 22, 2), curl(38, 34, 16), curl(28, 28, 14, -3), curl(20, 24, 12, -8)], t: [8, 30, 14, 22] },
};

const mixPose = (a, b, k) => ({ f: a.f.map((x, i) => x.map((v, j) => v + (b.f[i][j] - v) * k)), t: a.t.map((v, j) => v + (b.t[j] - v) * k) });

class HandModel {
  constructor(gltf, side, skin) {
    this.side = side;
    this.root = new THREE.Group();
    const s = gltf.scene;
    s.updateMatrixWorld(true);
    const get = (n) => s.getObjectByName(n);
    this.wrist = get("wrist");
    this.fingers = FINGERS.map((f) => BONES.map((b) => get(`${f}-${b}`)));
    this.thumb = ["metacarpal", "phalanx-proximal", "phalanx-distal", "tip"].map((b) => get(`thumb-${b}`));
    // The file lists all joints side by side. Hang each one on the joint before it, so a bent joint moves the rest.
    for (const chain of [...this.fingers, this.thumb]) chain.reduce((parent, bone) => (parent.attach(bone), bone), this.wrist);
    s.traverse((o) => {
      if (o.isMesh) {
        o.material = skin;
        o.frustumCulled = false;
        o.castShadow = o.receiveShadow = true;
      }
    });
    this.mesh = s;
    s.updateMatrixWorld(true);
    const p = (o) => o.getWorldPosition(V(0, 0, 0));
    const w = p(this.wrist),
      fwd = p(this.fingers[1][1]).sub(w).normalize(),
      across = p(this.fingers[0][1]).sub(p(this.fingers[3][1])).normalize();
    const palm = fwd.clone().cross(across).multiplyScalar(side === "right" ? -1 : 1).normalize();
    this.home = new THREE.Matrix4().makeBasis(across.clone().sub(fwd.clone().multiplyScalar(across.dot(fwd))).normalize(), fwd, palm).setPosition(w);
    this.rest = new Map([...this.fingers.flat(), ...this.thumb].map((b) => [b, b.quaternion.clone()]));
    this.root.add(s);
    this.root.matrixAutoUpdate = false;
  }
  /** `at` is the wrist, `up` where the middle finger points, `face` where the palm looks. */
  set({ at, up, face, pose }) {
    const turn = (bone, x, y = 0, z = 0) =>
      bone.quaternion.copy(this.rest.get(bone)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x * rad, y * rad, z * rad, "YXZ")));
    const m = this.side === "right" ? 1 : -1;
    pose.f.forEach(([a, b, c, lean], i) => {
      const [, one, two, three] = this.fingers[i];
      turn(one, -a, lean * m);
      turn(two, -b);
      turn(three, -c);
    });
    const [across, inward, b, c] = pose.t,
      [t0, t1, t2] = this.thumb;
    turn(t0, -inward, across * m);
    turn(t1, -b);
    turn(t2, -c);
    const u = up.clone().normalize(),
      f = face.clone().sub(u.clone().multiplyScalar(face.dot(u))).normalize(),
      x = u.clone().cross(f).normalize().multiplyScalar(this.side === "right" ? 1 : -1);
    // For the left hand the basis is mirrored in the same way as its resting frame.
    const target = new THREE.Matrix4().makeBasis(x, u, f).setPosition(at);
    this.root.matrix.copy(target).multiply(this.home.clone().invert());
    this.root.matrixWorldNeedsUpdate = true;
  }
}

function room(scene) {
  const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const add = (g, m, x, y, z, ry = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const box = (w, h, d, r = 0.01) => new RoundedBoxGeometry(w, h, d, 3, r);
  add(new THREE.PlaneGeometry(8, 5), mat("#c9d6cf"), 0, 0.6, -1.6);
  add(new THREE.PlaneGeometry(8, 4), mat("#a9805b"), 0, -0.95, 0).rotation.x = -Math.PI / 2;
  add(box(8, 0.12, 0.03), mat("#eef0ea"), 0, -0.89, -1.57);
  // window with evening sky
  add(box(0.86, 1.02, 0.04), mat("#f4f1ea"), -0.98, 0.42, -1.58);
  const sky = document.createElement("canvas");
  sky.width = sky.height = 128;
  const c = sky.getContext("2d"),
    g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#5d8fc4");
  g.addColorStop(0.6, "#f0c493");
  g.addColorStop(1, "#e88f6a");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = "#4a5b6d";
  for (let i = 0; i < 12; i++) c.fillRect(i * 11, 128 - 14 - ((i * 37) % 26), 10, 60);
  const t = new THREE.CanvasTexture(sky);
  t.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.74, 0.9), new THREE.MeshBasicMaterial({ map: t }), -0.98, 0.42, -1.555).castShadow = false;
  add(box(0.03, 0.9, 0.03), mat("#f4f1ea"), -0.98, 0.42, -1.54);
  // shelf with books and a plant
  add(box(0.98, 0.03, 0.2), mat("#7b5236"), 0.95, 0.36, -1.48);
  const books = ["#b5452f", "#25566b", "#e0b04a", "#48684f", "#8d3f57", "#e8e0cf", "#30435e", "#c96f3a"];
  books.forEach((b, i) => add(box(0.045 + (i % 3) * 0.012, 0.2 + ((i * 7) % 5) * 0.018, 0.14, 0.004), mat(b), 0.54 + i * 0.066, 0.485 + ((i * 7) % 5) * 0.009, -1.47));
  add(new THREE.CylinderGeometry(0.07, 0.052, 0.12, 24), mat("#d9663d"), 1.27, 0.435, -1.47);
  for (let i = 0; i < 11; i++) {
    const leaf = add(new THREE.SphereGeometry(0.075, 12, 8), mat(i % 2 ? "#3f7a4c" : "#5b9860"), 1.27 + Math.cos(i * 2.4) * 0.07, 0.56 + (i % 4) * 0.04, -1.47 + Math.sin(i * 2.4) * 0.05);
    leaf.scale.set(0.42, 1.1, 0.2);
    leaf.rotation.z = Math.cos(i * 2.4) * -0.9;
  }
  // framed print
  add(box(0.42, 0.52, 0.03), mat("#2b2b2b"), 0.72, 0.86, -1.58);
  add(new THREE.PlaneGeometry(0.35, 0.45), mat("#f3ead6"), 0.72, 0.86, -1.56);
  add(new THREE.CircleGeometry(0.1, 32), mat("#d9663d"), 0.72, 0.9, -1.555);
  add(new THREE.PlaneGeometry(0.35, 0.12), mat("#25566b"), 0.72, 0.695, -1.554);
  // sofa
  add(box(1.9, 0.5, 0.3, 0.08), mat("#40627a"), 0.1, -0.4, -1.35);
  add(box(1.9, 0.26, 0.7, 0.08), mat("#4b7089"), 0.1, -0.62, -1.15);
  add(box(0.36, 0.34, 0.14, 0.06), mat("#e0b04a"), -0.52, -0.33, -1.1, 0.3);
  // lamp
  add(new THREE.CylinderGeometry(0.012, 0.012, 1.3, 12), mat("#3a3a3a", 0.4), -1.52, -0.3, -1.3);
  add(new THREE.CylinderGeometry(0.1, 0.17, 0.24, 28, 1, true), new THREE.MeshStandardMaterial({ color: "#ffe3b0", emissive: "#ffc873", emissiveIntensity: 0.7, side: 2 }), -1.52, 0.42, -1.3);
}

function person(scene, skin, cloth, hair) {
  const g = new THREE.Group(),
    m = (geo, mat, x, y, z) => {
      const o = new THREE.Mesh(geo, mat);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
      return o;
    };
  const dark = new THREE.MeshStandardMaterial({ color: "#2a1c18", roughness: 0.5 }),
    white = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.3 });
  m(new THREE.CapsuleGeometry(0.17, 0.4, 10, 28), cloth, 0, -0.35, 0).scale.set(1.12, 1, 0.68);
  m(new THREE.CapsuleGeometry(0.165, 0.5, 10, 28), new THREE.MeshStandardMaterial({ color: "#39485c", roughness: 0.95 }), 0, -0.86, 0).scale.set(1.08, 1, 0.72);
  m(new THREE.CylinderGeometry(0.052, 0.062, 0.14, 20), skin, 0, 0.0, 0);
  m(new THREE.SphereGeometry(0.108, 32, 24), skin, 0, 0.13, 0.01).scale.set(0.88, 1.16, 0.98);
  m(new THREE.SphereGeometry(0.118, 32, 24, 0, 7, 0, 1.5), hair, 0, 0.158, -0.012).scale.set(0.93, 1.08, 1.04);
  m(new THREE.SphereGeometry(0.114, 32, 24), hair, 0, 0.13, -0.035).scale.set(0.92, 1.14, 0.86);
  for (const s of [-1, 1]) {
    m(new THREE.SphereGeometry(0.0135, 16, 12), white, s * 0.036, 0.142, 0.107).scale.set(1.25, 0.85, 0.5);
    m(new THREE.SphereGeometry(0.0082, 16, 12), dark, s * 0.036, 0.142, 0.1125).scale.z = 0.6;
    const brow = m(new RoundedBoxGeometry(0.034, 0.007, 0.01, 2, 0.003), hair, s * 0.037, 0.171, 0.106);
    brow.rotation.z = -s * 0.12;
    m(new THREE.SphereGeometry(0.02, 12, 10), skin, s * 0.095, 0.128, 0).scale.set(0.5, 1, 0.8);
  }
  m(new THREE.SphereGeometry(0.014, 16, 12), skin, 0, 0.112, 0.12).scale.set(0.85, 1.25, 0.9);
  const mouth = m(new THREE.TorusGeometry(0.026, 0.0042, 8, 20, 2.2), new THREE.MeshStandardMaterial({ color: "#a4483f" }), 0, 0.092, 0.103);
  mouth.rotation.z = Math.PI + 0.47;
  scene.add(g);
  const limb = (r0, r1, mat) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 20), mat);
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r1, 16, 12), mat);
    scene.add(cap);
    return (a, b, show) => {
      o.visible = cap.visible = show;
      o.position.copy(a).lerp(b, 0.5);
      o.scale.set(1, a.distanceTo(b), 1);
      o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
      cap.position.copy(b);
    };
  };
  const arms = { left: [limb(0.058, 0.048, cloth), limb(0.048, 0.038, cloth), limb(0.026, 0.024, skin)], right: [limb(0.058, 0.048, cloth), limb(0.048, 0.038, cloth), limb(0.026, 0.024, skin)] };
  return {
    group: g,
    /** Bends the arm so that it ends at the wrist. */
    arm(side, wrist, handUp, show) {
      const s = side === "right" ? -1 : 1,
        shoulder = g.localToWorld(V(s * 0.17, -0.12, 0)),
        d = wrist.clone().sub(shoulder),
        L = 0.29,
        len = Math.min(d.length(), L * 1.98),
        out = V(s * 0.75, -0.62, -0.2),
        n = d.clone().normalize();
      out.sub(n.clone().multiplyScalar(out.dot(n))).normalize();
      const elbow = shoulder.clone().add(d.clone().multiplyScalar(0.5)).add(out.multiplyScalar(Math.sqrt(Math.max(0, L * L - (len / 2) ** 2)))),
        end = wrist.clone().sub(handUp.clone().normalize().multiplyScalar(0.012)),
        cuff = end.clone().lerp(elbow, 0.2);
      arms[side][0](shoulder, elbow, show);
      arms[side][1](elbow, cuff, show);
      arms[side][2](cuff, end, show);
    },
  };
}

export async function studio(canvas, { width, height, skin = "#c98d68", cloth = "#e8e3d8", hair = "#33231d", plain = null, base = "/node_modules/@webxr-input-profiles/assets/dist/profiles/generic-hand/", light = 1, noRoom = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: !!plain });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05 * light;
  const scene = new THREE.Scene(),
    // At the depth of the hands, one unit of height fills the picture.
    camera = new THREE.PerspectiveCamera(2 * Math.atan(0.5 / 1.35) / rad, width / height, 0.05, 20);
  camera.position.set(0, 0, 1.35);
  const skinMat = new THREE.MeshPhysicalMaterial({ color: skin, roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color("#ff9c7a") });
  scene.add(new THREE.HemisphereLight("#fff6ea", "#6b5a50", 1.5));
  const key = new THREE.DirectionalLight("#fff0dc", 2.6);
  key.position.set(-1.3, 1.7, 1.9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 1.6, bottom: -1.6, near: 0.1, far: 6 });
  key.shadow.radius = 5;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.01;
  scene.add(key);
  const rim = new THREE.DirectionalLight("#a8c8ff", 0.9);
  rim.position.set(2, 0.8, -0.6);
  scene.add(rim);
  if (!noRoom) room(scene);
  const loader = new GLTFLoader(),
    [l, r] = await Promise.all(["left", "right"].map((s) => loader.loadAsync(`${base}${s}.glb`)));
  const hands = { left: new HandModel(l, "left", skinMat), right: new HandModel(r, "right", skinMat) };
  scene.add(hands.left.root, hands.right.root);
  const clothMat = new THREE.MeshStandardMaterial({ color: cloth, roughness: 0.95 }),
    who = person(scene, skinMat, clothMat, new THREE.MeshStandardMaterial({ color: hair, roughness: 0.7 }));
  return {
    renderer,
    hands,
    /** One picture. `state`: { left, right, body: {x, y, show} }. A hand is { x, y, z, up, face, pose } with x and y in picture heights from the middle. */
    draw(state) {
      const { body = { x: 0, y: 0, show: true } } = state;
      who.group.visible = body.show;
      who.group.position.set(body.x, 0.08 + body.y, -0.33);
      who.group.rotation.y = body.turn ?? 0;
      who.group.updateMatrixWorld(true);
      for (const side of ["left", "right"]) {
        const h = state[side],
          m = hands[side];
        m.root.visible = !!h && h.show !== false;
        if (!m.root.visible) {
          who.arm(side, V(0, -3, 0), V(0, 1, 0), false);
          continue;
        }
        const at = V(h.x, h.y, h.z ?? 0),
          up = V(...h.up),
          pose = typeof h.pose === "string" ? POSES[h.pose] : mixPose(POSES[h.pose[0]], POSES[h.pose[1]], h.pose[2]);
        m.set({ at, up, face: V(...h.face), pose });
        who.arm(side, at, up, body.show && !h.alone);
      }
      renderer.render(scene, camera);
    },
    /** Where a joint is in the picture, for checking: x and y from 0 to 1. */
    joint(side, name) {
      const o = hands[side].mesh.getObjectByName(name),
        p = o.getWorldPosition(V(0, 0, 0)).project(camera);
      return [(p.x + 1) / 2, (1 - p.y) / 2];
    },
  };
}
