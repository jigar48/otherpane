// Saves pictures: one print, or all of them together.
import { paperOf } from "../view/view.ts";

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  [c.width, c.height] = [Math.round(w), Math.round(h)];
  return c;
};
export function sheet(photo: HTMLCanvasElement): HTMLCanvasElement {
  const { shape, image } = paperOf(photo.width / photo.height),
    h = photo.height / image[3],
    c = canvas(h * shape, h),
    g = c.getContext("2d")!;
  g.fillStyle = "#fbfaf6";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(photo, image[0] * c.width, image[1] * c.height, image[2] * c.width, image[3] * c.height);
  return c;
}

/** How many prints go in each row. Rows are as even as possible: 5 becomes 3 and 2. */
export function rows(n: number): number[] {
  const count = n <= 3 ? 1 : n <= 8 ? 2 : 3;
  return Array.from({ length: count }, (_, i) => Math.floor(n / count) + (i < n % count ? 1 : 0));
}

export function collage(photos: HTMLCanvasElement[], name: boolean): HTMLCanvasElement {
  const W = 2400,
    gap = 70,
    foot = name ? 130 : gap,
    sheets = photos.map(sheet),
    lines = rows(sheets.length).map((n) => sheets.splice(0, n));
  // Every row is as wide as the page, but a print is never taller than 1300 dots.
  const heights = lines.map((l) => Math.min(1300, (W - gap * (l.length + 1)) / l.reduce((s, c) => s + c.width / c.height, 0))),
    c = canvas(W, heights.reduce((s, h) => s + h + gap, 0) + foot),
    g = c.getContext("2d")!;
  g.fillStyle = "#ff5c3a";
  g.fillRect(0, 0, c.width, c.height);
  let y = gap,
    k = 0;
  lines.forEach((l, r) => {
    const h = heights[r]!;
    let x = (W - l.reduce((s, p) => s + (p.width / p.height) * h, 0) - gap * (l.length - 1)) / 2;
    for (const p of l) {
      const w = (p.width / p.height) * h;
      g.save();
      g.translate(x + w / 2, y + h / 2);
      g.rotate((((k++ * 5) % 7) - 3) * 0.006);
      g.shadowColor = "rgba(43,8,24,.45)";
      g.shadowBlur = 36;
      g.shadowOffsetY = 14;
      g.drawImage(p, -w / 2, -h / 2, w, h);
      g.restore();
      x += w + gap;
    }
    y += h + gap;
  });
  if (name) {
    g.fillStyle = "#2b0818";
    g.font = `700 54px "Anybody Variable", sans-serif`;
    g.textAlign = "center";
    g.fillText("Otherpane", W / 2, c.height - 58);
  }
  return c;
}
export function save(file: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const jpeg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("not saved"))), "image/jpeg", 0.93));
