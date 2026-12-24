export type Look = { id: LookId; name: string; hint: string };
export type LookId = "cartoon" | "pencil" | "heat" | "neon" | "vanish" | "before" | "freeze";
export const LOOKS: readonly Look[] = [
  { id: "cartoon", name: "Cartoon", hint: "Flat colors and ink lines" },
  { id: "pencil", name: "Pencil", hint: "A sketch on paper" },
  { id: "heat", name: "Heat colors", hint: "Bright is hot, dark is cold. Colors only, it does not measure heat" },
  { id: "neon", name: "Neon", hint: "Glowing outlines" },
  { id: "vanish", name: "Vanish", hint: "Shows the empty room, so people disappear" },
  { id: "before", name: "3 seconds ago", hint: "Shows what happened 3 seconds ago" },
  { id: "freeze", name: "Freeze", hint: "Stops the picture inside when the window opens" },
];
/** The next look. Vanish is skipped until an empty room is saved, because nobody can step out while holding a sign. */
export function after(now: LookId, hasRoom: boolean): LookId {
  const i = LOOKS.findIndex((l) => l.id === now);
  for (let k = 1; k <= LOOKS.length; k++) {
    const l = LOOKS[(i + k) % LOOKS.length]!;
    if (l.id !== "vanish" || hasRoom) return l.id;
  }
  return now;
}
