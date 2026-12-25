// Serves the finished site and writes down every request the whole browser makes: page, worker, service worker or the browser itself.
import http from "node:http";
import { chromium } from "playwright";
import { preview } from "vite";

export async function start(port, launch = {}) {
  const site = await preview({ preview: { port, strictPort: true }, logLevel: "error" }),
    home = `http://localhost:${port}/`,
    seen = [],
    state = { online: true, late: 0 };
  const recorder = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, body: Buffer.concat(chunks).length, part: !!req.headers.range });
      if (!state.online || !req.url.startsWith(home)) return res.destroy();
      const pass = () =>
        http
          .get(req.url, { headers: req.headers }, (r) => {
            // GitHub Pages lets browsers keep files for ten minutes, also parts of a video. The test must do the same.
            res.writeHead(r.statusCode, { ...r.headers, "cache-control": "max-age=600", ...(r.headers.etag && { etag: r.headers.etag.replace("W/", "") }) });
            r.pipe(res);
          })
          .on("error", () => res.destroy());
      // A late sw.js: on a real connection the page has begun to play its video by then.
      if (state.late && req.url.endsWith("/sw.js")) setTimeout(pass, state.late);
      else pass();
    });
  });
  for (const kind of ["connect", "upgrade"])
    recorder.on(kind, (req, socket) => {
      seen.push({ method: kind.toUpperCase(), url: req.url, body: 0 });
      socket.destroy();
    });
  await new Promise((r) => recorder.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ...launch,
    args: ["--use-fake-ui-for-media-stream", "--enable-unsafe-swiftshader", ...(launch.args ?? [])],
    proxy: { server: `http://127.0.0.1:${recorder.address().port}`, bypass: "<-loopback>" },
  });
  return {
    home,
    seen,
    browser,
    online: (on) => (state.online = on),
    late: (ms) => (state.late = ms),
    /** What left the browser that should not have: another site, or anything with content. */
    leaks: () => seen.filter((r) => !r.url.startsWith(home) || r.method !== "GET" || r.body > 0 || r.url.length > 200 || r.url.includes("?")),
    async stop() {
      await browser.close();
      recorder.close();
      await site.close();
    },
  };
}

/** The argument that makes a video file the camera. Chromium plays it from the start each time the camera opens, and repeats it. */
export const camera = (file) => [`--use-fake-device-for-media-stream=fps=30`, `--use-file-for-fake-video-capture=${file}`];

/** Opens the site, starts the camera and waits until hands can be found. The guide is closed. */
export async function live(context, home, how = "#go") {
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  await p.goto(home);
  await p.locator(how).click();
  await p.waitForFunction(() => document.body.dataset.mode !== "start");
  if (how === "#go") await p.locator("#ok").click();
  await p.waitForFunction(() => document.body.dataset.hands === "ready", null, { timeout: 60000 });
  return p;
}
export const names = (p) => p.evaluate(() => window.otherpane.log.map((e) => e.type));
