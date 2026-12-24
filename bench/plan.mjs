// What each clip asks for. The same list was given to the person who filmed them.
export const PLAN = {
  1: { name: "Empty room, then frame, stretch and tilt", want: { open: 1 }, steady: true },
  2: { name: "Change the look", want: { look: 5 } },
  3: { name: "Frame and take a picture", want: { open: 5, shoot: 5 } },
  4: { name: "Move a print, throw a print", want: { grab: 6, drop: 3, throw: 3 }, print: true },
  5: { name: "Crumple a print", want: { crumple: 5 }, print: true },
  6: { name: "Dim light", want: { open: 2, shoot: 2, look: 2 } },
  7: { name: "Busy room with another person", want: { open: 2, shoot: 2, look: 2 } },
  8: { name: "Normal life, no gestures", want: {} },
};
export const GESTURES = { open: "Frame (window opens)", shoot: "Take a picture", look: "Change the look", grab: "Grab a print", drop: "Put it down", throw: "Throw it", crumple: "Crumple it" };

/** Counts for one clip. `seen` is the list of event names. Only numbers are compared, see RULES.md. */
export function score(plan, seen) {
  const out = {};
  for (const g of Object.keys(GESTURES)) {
    const want = plan.want[g] ?? 0;
    let got = seen.filter((n) => n === g).length;
    // Taking hold of a print is part of crumpling for some people, and a window opens before every picture. Those are not accidents.
    const free = (g === "grab" || g === "drop") && plan.want.crumple ? got : 0;
    out[g] = { want, right: Math.min(want, got), missed: Math.max(0, want - got), extra: Math.max(0, got - want - free) };
  }
  return out;
}
