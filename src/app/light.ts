// Works on the camera picture as 32 by 18 dots: enough to see darkness, a moved camera or changed light, far too little to see a person.
type Dots = Uint8ClampedArray;

/** 0 is black, 1 is white. */
export function darkness(d: Dots): number {
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114;
  return s / (d.length / 4) / 255;
}
/** How much brighter each color is now than in the saved room. Uses the middle value, so a person in the picture does not disturb it. */
export function gains(room: Dots, now: Dots): number[] {
  return [0, 1, 2].map((c) => {
    const r: number[] = [];
    for (let i = c; i < room.length; i += 4) if (room[i]! > 12 && now[i]! > 6 && now[i]! < 250) r.push(now[i]! / room[i]!);
    if (r.length < 40) return 1;
    return Math.max(0.6, Math.min(1.6, r.sort((a, b) => a - b)[r.length >> 1]!));
  });
}
/** The share of dots that look different, from 0 to 1. */
export function changed(room: Dots, now: Dots, gain: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < room.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(room[i + c]! * gain[c]! - now[i + c]!) > 26)) n++;
  return n / (room.length / 4);
}
