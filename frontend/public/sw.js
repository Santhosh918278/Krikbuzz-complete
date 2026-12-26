const CACHE = "krikbuzz-shell-v3"
const shell = ["/", "/manifest.webmanifest", "/ball.svg", "/icon-192.png", "/icon-512.png"]
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const home = await fetch("/", { cache: "reload" })
      const html = await home.clone().text()
      const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), (m) => m[1])
      await cache.addAll([...shell.slice(1), ...assets])
      await cache.put("/", home)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("krikbuzz-shell-") && key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url)
  if (url.origin !== location.origin || request.method !== "GET" || url.pathname.startsWith("/api/"))
    return
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/")))
  } else if (url.pathname.startsWith("/assets/") || shell.includes(url.pathname)) {
    event.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request)))
  }
})
self.addEventListener("push", (event) => {
  let msg = { title: "Wicket update", body: "Open Krikbuzz Live for the latest score.", url: "/", seq: 0 }
  try {
    if (event.data) msg = { ...msg, ...event.data.json() }
  } catch {
    /* Ignore malformed push payloads and fall back to a generic alert. */
  }
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body,
      data: { url: msg.url === "/scorer" ? "/scorer" : "/" },
      icon: "/icon-192.png",
      tag: "wicket-" + msg.seq,
    }),
  )
})
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || "/"))
})
