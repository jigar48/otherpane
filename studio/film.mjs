// Films a play and writes a video.   node studio/film.mjs sample <out.webm|mp4|mjpeg...> [--size 1280x720] [--fps 30] [--from s --to s] [--cast '{"skin":"#..."}']
// Several browsers work side by side, each on its own part.
import { spawn } from "node:child_process";
import http from "node:http";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url)),
  TYPES = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
export const serve = () =>
  new Promise((ok) => {
    const s = http.createServer((q, a) => {
      const f = join(root, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)));
      if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) return a.writeHead(404).end();
      a.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" });
      createReadStream(f).pipe(a);
    });
    s.listen(0, "127.0.0.1", () => ok(s));
  });
export const ffmpeg = (args) => new Promise((ok, bad) => spawn(process.env.FFMPEG_PATH ?? "ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" }).on("exit", (c) => (c ? bad(new Error("ffmpeg failed")) : ok())));

/** Draws the pictures of a play into a folder. `play` is a name in plays.js, or "guide:<name>". */
export async function film(play, dir, { width = 1280, height = 720, fps = 30, from = 0, to, cast = {}, workers = 3 } = {}) {
  const s = await serve(),
    url = `http://127.0.0.1:${s.address().port}/studio/index.html`,
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  mkdirSync(dir, { recursive: true });
  let n = 0;
  await Promise.all(
    Array.from({ length: workers }, async (_, k) => {
      const p = await browser.newPage();
      p.on("pageerror", (e) => console.error(e.message));
      await p.goto(url);
      await p.waitForFunction(() => window.ready);
      const length = await p.evaluate(
        async ([play, width, height, cast]) => {
          const guide = play.startsWith("guide:");
          window.play = guide ? { length: 2, keys: P.GUIDE[play.slice(6)](), body: () => ({ x: 0, y: 0, show: false }), guide, name: play.slice(6) } : P[play]();
          window.st = await S.studio(document.querySelector("#c"), { width, height, noRoom: guide, plain: guide, ...cast });
          return window.play.length;
        },
        [play, width, height, cast],
      );
      n = Math.round(((to ?? length) - from) * fps);
      for (let i = k; i < n; i += workers) {
        const url = await p.evaluate((t) => {
          const s = P.state(window.play, t);
          if (window.play.guide) {
            for (const h of ["left", "right"]) if (s[h]) Object.assign(s[h], { alone: true, show: window.play.keys[h].length > 0 });
          }
          st.draw(s);
          if (window.play.guide) {
            const c = document.querySelector("#c"),
              out = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }),
              g = out.getContext("2d");
            P.dress(g, window.play.name, t, (side, joint) => st.joint(side, joint).map((v, i) => v * (i ? c.height : c.width)), c.height);
            g.drawImage(c, 0, 0);
            return out.toDataURL("image/png");
          }
          return document.querySelector("#c").toDataURL(window.play.guide ? "image/png" : "image/jpeg", 0.95);
        }, from + i / fps);
        writeFileSync(join(dir, `${String(i).padStart(5, "0")}.${url.startsWith("data:image/png") ? "png" : "jpg"}`), Buffer.from(url.split(",")[1], "base64"));
      }
    }),
  );
  await browser.close();
  s.close();
  return n;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [play, out, ...rest] = process.argv.slice(2),
    opt = (n, d) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : d),
    [width, height] = opt("size", "1280x720").split("x").map(Number),
    fps = Number(opt("fps", 30)),
    dir = mkdtempSync(join(tmpdir(), "otherpane-film-"));
  const to = opt("to");
  await film(play, dir, { width, height, fps, from: Number(opt("from", 0)), to: to && Number(to), cast: JSON.parse(opt("cast", "{}")) });
  await ffmpeg(["-framerate", String(fps), "-i", join(dir, "%05d.jpg"), ...(out.endsWith(".mjpeg") ? ["-c:v", "mjpeg", "-q:v", "3"] : out.endsWith(".webm") ? ["-c:v", "libvpx-vp9", "-crf", "34", "-b:v", "0", "-row-mt", "1", "-cpu-used", "3"] : ["-c:v", "libx264", "-crf", "23", "-preset", "slow", "-movflags", "+faststart"]), "-pix_fmt", out.endsWith(".mjpeg") ? "yuvj420p" : "yuv420p", out]);
  rmSync(dir, { recursive: true });
}
