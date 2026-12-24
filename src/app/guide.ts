export const STEPS = [
  { file: "frame", text: "Make a frame. Stretch and tilt it." },
  { file: "two", text: "Two fingers up: next look." },
  { file: "shoot", text: "Close both hands: take a picture." },
  { file: "throw", text: "Pinch a print to move or throw it." },
  { file: "fist", text: "Open hand, then a fist: delete it." },
] as const;

/** Shows the five gestures, two seconds each. Without motion, all five stay still and are shown together. */
export class Guide {
  #box: HTMLElement;
  #timer = 0;
  over: () => void = () => {};
  constructor(box: HTMLElement) {
    this.#box = box;
    box.querySelector("ol")!.replaceChildren(
      ...STEPS.map((s) => {
        const li = document.createElement("li"),
          img = new Image(260, 200),
          p = document.createElement("p");
        img.alt = "";
        img.dataset.name = s.file;
        p.textContent = s.text;
        li.append(img, p);
        return li;
      }),
    );
    box.querySelector("button")!.onclick = () => this.close();
  }
  get open() {
    return !this.#box.hidden;
  }
  show(calm: boolean) {
    const items = [...this.#box.querySelectorAll("li")];
    for (const i of this.#box.querySelectorAll("img")) i.src = `guide/${i.dataset.name}${calm ? "-still" : ""}.webp`;
    this.#box.hidden = false;
    let at = 0;
    const step = () => {
      items.forEach((l, i) => l.classList.toggle("on", calm || i === at));
      if (!calm) this.#timer = window.setTimeout(() => (++at < items.length ? step() : this.close()), 2000);
    };
    clearTimeout(this.#timer);
    step();
  }
  close() {
    clearTimeout(this.#timer);
    if (this.#box.hidden) return;
    this.#box.hidden = true;
    this.over();
  }
}
