import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const files = (dir: string, at = ""): string[] => readdirSync(join(dir, at), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir, `${at}${f.name}/`) : [`${at}${f.name}`]));

export default defineConfig({
  base: "./",

  worker: { format: "es" },
  build: { target: "es2022", modulePreload: { polyfill: false } },
  plugins: [
    {
      name: "keep-list",
      closeBundle() {
        // Tells the service worker which files to keep on the device, so the site works without internet.
        const dist = fileURLToPath(new URL("./dist", import.meta.url)),
          sw = join(dist, "sw.js");
        const all = files(dist).filter((f) => !/^(sw\.js|share\.png|licenses\/)/.test(f)),
          big = all.filter((f) => /^(models|engine)\/|^sample\./.test(f)),
          page = all.filter((f) => !big.includes(f));
        const mark = (list: string[]) =>
          list
            .reduce((h, f) => h.update(f).update(readFileSync(join(dist, f))), createHash("sha256"))
            .digest("hex")
            .slice(0, 12);
        const fill: Record<string, string> = {
          __PAGE__: JSON.stringify(page),
          __BIG__: JSON.stringify(big),
          __PAGE_MARK__: mark(page),
          __BIG_MARK__: mark(big),
        };
        writeFileSync(
          sw,
          Object.entries(fill).reduce((s, [k, v]) => s.replace(k, v), readFileSync(sw, "utf8")),
        );
      },
    },
  ],
  test: { include: ["test/**/*.test.ts"] },
} as Parameters<typeof defineConfig>[0]);
