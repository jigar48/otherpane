// Writes docs/thumbnail.png and public/share.png.   node video/thumbnail.mjs
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const at = (f) => fileURLToPath(new URL(f, import.meta.url)),
  b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const [out, k] of [["../docs/thumbnail.png", 1], ["../public/share.png", 0.625]]) { // prettier-ignore
  const p = await b.newPage({ viewport: { width: 1920, height: k === 1 ? 1080 : 1008 }, deviceScaleFactor: k });
  await p.goto(new URL("cards.html", import.meta.url).href);
  await p.evaluate(async (low) => {
    await document.fonts.load("700 20px O");
    await Promise.all([...document.images].map((i) => i.decode()));
    window.seek("thumb", 0);
    if (low) document.querySelector("#thumb").style.top = "-72px";
  }, k !== 1);
  await p.screenshot({ path: at(out) });
}
await b.close();
