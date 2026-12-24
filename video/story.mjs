// The video, clip by clip. Every caption is checked against what the app noticed while it was filmed.
// `acts` happen in the page at a second of the clip, `caps` are [second, words].
const press = (id) => `document.querySelector('button[data-look="${id}"]').click()`;

/** With the drawn person. No real person or home is shown. */
export const DRAWN = [
  {
    clip: "sample",
    from: 2.8,
    to: 26.7,
    acts: [],
    caps: [
      [0, "Make a frame with your fingers. A window opens"],
      [5.0, "Stretch it, move it, tilt it"],
      [8.4, "Close both hands. The picture drops out"],
      [10.6, "Pinch it, throw it, and it hangs on the edge"],
      [12.9, "Two fingers up: the next look"],
      [18.4, "Open hand, then a fist. The picture is gone"],
      [21.4, "Heat colors. Only colors, it measures nothing"],
    ],
    want: { open: 3, shoot: 2, throw: 1, look: 2, crumple: 1 },
  },
  {
    clip: "more",
    from: 2.5,
    to: 33.4,
    acts: [
      [2.2, press("vanish")],
      [9.5, press("neon")],
      [16.8, press("before")],
      [26.0, press("freeze")],
    ],
    caps: [
      [0, "Vanish: the app kept a picture of the empty room"],
      [9.4, "Neon"],
      [17.2, "This window shows 3 seconds ago"],
      [26.2, "Freeze: the inside stops, the world goes on"],
    ],
    want: { open: 4 },
  },
];
