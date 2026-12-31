const prefix = 'myfinance:' + self.registration.scope + ':'
const cache = prefix + 'BUILD_ID'
const files = ASSET_LIST
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cache)
      .then((store) =>
        store.addAll(
          files.map((path) => new Request(new URL(path, self.registration.scope), { cache: 'reload' })),
        ),
      ),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(prefix) && k !== cache).map((k) => caches.delete(k))),
      ),
  ),
)
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting()
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const target = request.mode === 'navigate' ? new URL('index.html', self.registration.scope) : request
  event.respondWith(
    caches
      .open(cache)
      .then((store) => store.match(target, { ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  )
})
