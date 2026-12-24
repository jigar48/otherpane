// Makes the five short loops and still pictures of the guide.   node studio/guide.mjs
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ffmpeg, film } from "./film.mjs";

const out = fileURLToPath(new URL("../public/guide/", import.meta.url)),
  still = { frame: 5, two: 14, shoot: 19, throw: 9, fist: 12 };
await Promise.all(
  Object.keys(still).map(async (name) => {
    const dir = mkdtempSync(join(tmpdir(), "otherpane-guide-")),
      // The app shows a front camera like a mirror, so the guide does too.
      crop = name === "frame" || name === "shoot" ? "crop=ih*0.96:ih*0.738:(iw-ow)/2:ih*0.15" : "crop=ih*0.76:ih*0.585:(iw-ow)/2:ih*0.2",
      vf = `hflip,${crop},scale=390:300`;
    await film(`guide:${name}`, dir, { width: 1040, height: 800, fps: 15, workers: 1 });
    await ffmpeg(["-framerate", "15", "-i", join(dir, "%05d.png"), "-vf", vf, "-c:v", "libwebp_anim", "-pix_fmt", "yuva420p", "-q:v", "62", "-loop", "0", join(out, `${name}.webp`)]);
    await ffmpeg(["-i", join(dir, `${String(still[name]).padStart(5, "0")}.png`), "-vf", vf, "-c:v", "libwebp", "-pix_fmt", "yuva420p", "-q:v", "78", join(out, `${name}-still.webp`)]);
    rmSync(dir, { recursive: true });
  }),
);
