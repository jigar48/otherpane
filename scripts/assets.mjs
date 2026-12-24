// Copies the hand-tracking engine from node_modules into public/, so the site serves everything itself.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
const from = new URL("../node_modules/@mediapipe/tasks-vision/", import.meta.url),
  to = new URL("../public/engine/", import.meta.url);
// Newer versions of this package report usage to Google. This one does not, and must stay that way.
if (/odml\.pa|\/v1\/log|clearcut|sendBeacon/.test(readFileSync(new URL("vision_bundle.mjs", from), "utf8"))) throw new Error("This version of the hand tracker reports usage to another server. Go back to 0.10.35.");
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const f of ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"]) cpSync(new URL(`wasm/${f}`, from), new URL(f, to));
