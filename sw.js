const CACHE = 'gallery-edbfe178da04';
const ASSETS = ["about/", "assets/404-dark.webp", "assets/404-light.webp", "assets/app.js", "assets/apple-touch-icon.png", "assets/dock/about.svg", "assets/dock/categories.svg", "assets/dock/home.svg", "assets/dock/locations.svg", "assets/dock/photos.svg", "assets/favicon-32.png", "assets/icon-192.png", "assets/icon-512.png", "assets/logo.png", "assets/macos.css", "assets/macos.js", "assets/map.js", "assets/og-default.jpg", "assets/share-0710465c.jpg", "assets/style.css", "assets/world.json", "categories/", "category/animal/", "category/architecture/", "category/cities/", "category/nature/", "category/night-sky/", "img/aminol-tjjar-bazzar-59bb6d381c-640.webp", "img/bryggen-bergen-3cb937ed13-640.webp", "img/holy-bethlehem-church-881ed084dd-640.webp", "img/karas-mountain-efc882f8fb-640.webp", "img/mazichal-trees-f6c8ee6c79-640.webp", "img/nasir-al-molk-mosque-9ee34aaef0-640.webp", "img/penny-the-turtle-35627048ba-640.webp", "img/shapori-house-b92262915d-640.webp", "img/sheikh-lotfollah-mosque-in-night-e8a4f4b3bb-640.webp", "img/sheikh-lotfollah-mosque-in-rainy-day-7eb5ca338b-640.webp", "img/silver-beach-in-persian-gulf-4fee3282e4-640.webp", "img/stary-night-in-vartoun-04a39737d3-640.webp", "img/store-lungegardsvannet-6ea1c11268-640.webp", "img/zayande-rod-25cfcaaf8d-640.webp", "", "license/", "location/bergen-norway/", "location/isfahan-iran/", "location/kashan-iran/", "location/lahijan-iran/", "location/mazichal-iran/", "location/naran-iran/", "location/qeshm-island-iran/", "location/shiraz-iran/", "locations/", "manifest.webmanifest", "photo/aminol-tjjar-bazzar/", "photo/bryggen-bergen/", "photo/holy-bethlehem-church/", "photo/karas-mountain/", "photo/mazichal-trees/", "photo/nasir-al-molk-mosque/", "photo/penny-the-turtle/", "photo/shapori-house/", "photo/sheikh-lotfollah-mosque-in-night/", "photo/sheikh-lotfollah-mosque-in-rainy-day/", "photo/silver-beach-in-persian-gulf/", "photo/stary-night-in-vartoun/", "photo/store-lungegardsvannet/", "photo/zayande-rod/", "photos/", "search/", "search.json", "tag/animal/", "tag/architecture/", "tag/bazzar/", "tag/beach/", "tag/ceiling/", "tag/iran/", "tag/isfahan/", "tag/kashan/", "tag/lake/", "tag/landscape/", "tag/mosque/", "tag/nature/", "tag/night/", "tag/nightphotography/", "tag/nightsky/", "tag/norway/", "tag/presian-gulf/", "tag/river/", "tag/sea/", "tag/sky/", "tag/stars/", "tag/starts/", "tag/travel/", "tag/trees/", "tags/"];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((a) => new URL(a, self.registration.scope).href)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function store(req, res) {
  if (res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}

// images have a hash in their file name, so the cached copy is always right: cache first
function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => store(req, res)).catch((err) =>
    // offline and this size was never opened: show the small copy, which is always cached
    caches.match(req.url.replace(/-(1280\.webp|2000\.jpg)$/, '-640.webp')).then((small) => { if (small) return small; throw err; })
  ));
}

// pages, CSS, JS, search index: network first so new photos show up right away; cache when offline
function fromNetwork(req) {
  return fetch(req).then((res) => store(req, res)).catch(() =>
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match(new URL('./', self.registration.scope).href))
  );
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.indexOf('/admin/') !== -1) return;  // the web admin is never cached
  e.respondWith(/\/img\//.test(url.pathname) ? fromCache(req) : fromNetwork(req));
});
