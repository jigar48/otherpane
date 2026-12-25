// Keeps the site, the hand tracking and the sample clip on this device, so it works without internet.
// It only ever answers GET requests for this site's own files, and never sees a camera picture.
const PAGE = __PAGE__, BIG = __BIG__, STORES = { page: "page-__PAGE_MARK__", big: "big-__BIG_MARK__" };
const home = self.registration.scope;
/** The page plays videos in pieces, and the browser may still hold only a piece. So ask for the whole file again. */
const whole = (f) => new Request(home + f, /\.(webm|mp4)$/.test(f) ? { cache: "reload" } : {});

self.addEventListener("install", (e) => {
  const list = ["", ...PAGE.filter((f) => f !== "index.html")].map(whole);
  e.waitUntil(caches.open(STORES.page).then((c) => c.addAll(list)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  const old = (names) => names.filter((n) => !Object.values(STORES).includes(n)).map((n) => caches.delete(n));
  e.waitUntil(caches.keys().then((names) => Promise.all(old(names))).then(() => self.clients.claim()));
});

/** Video players ask for a part of a file. A kept file must be cut to that part, or Safari refuses to play it. */
async function part(request, kept) {
  const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!m) return kept;
  const all = await kept.blob(), from = Number(m[1]), to = m[2] ? Math.min(Number(m[2]), all.size - 1) : all.size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${all.size}` } });
  return new Response(all.slice(from, to + 1), { status: 206, headers: { "Content-Type": all.type, "Content-Length": String(to - from + 1), "Content-Range": `bytes ${from}-${to}/${all.size}`, "Accept-Ranges": "bytes" } });
}

async function answer(request) {
  const page = request.mode === "navigate", url = page ? home : request.url.split(/[?#]/)[0];
  const kept = await caches.match(url);
  if (kept && !page) return part(request, kept);
  try {
    // The page itself comes fresh when there is internet, so updates arrive.
    const fresh = await fetch(request);
    if (fresh.status === 200 && BIG.some((f) => home + f === url)) {
      const copy = fresh.clone();
      caches.open(STORES.big).then((c) => c.put(url, copy)).catch(() => {});
    }
    return fresh;
  } catch (err) {
    if (kept) return kept;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  if (e.request.method === "GET" && e.request.url.startsWith(home)) e.respondWith(answer(e.request));
});

// The page asks for this: fetch whatever is still missing for offline use.
self.addEventListener("message", (e) => {
  if (e.data !== "keep") return;
  e.waitUntil(
    (async () => {
      const store = await caches.open(STORES.big);
      for (const f of BIG) if (!(await store.match(home + f))) await store.add(whole(f));
      e.source?.postMessage("kept");
    })().catch(() => {}),
  );
});
