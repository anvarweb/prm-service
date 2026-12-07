// PRM Service вЂ” service worker: РѕС„Р»Р°Р№РЅ-РєСЌС€
// Р’РµСЂСЃРёСЋ РїРѕРґРЅРёРјР°С‚СЊ РїСЂРё РєР°Р¶РґРѕРј СЂРµР»РёР·Рµ: РёРЅР°С‡Рµ СѓСЃС‚Р°РЅРѕРІР»РµРЅРЅРѕРµ РїСЂРёР»РѕР¶РµРЅРёРµ
// РїСЂРѕРґРѕР»Р¶Р°РµС‚ РѕС‚РґР°РІР°С‚СЊ СЃС‚Р°СЂС‹Р№ index.html РёР· РєСЌС€Р°.
const CACHE_NAME = 'prm-service-v14';
const APP_SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './images/prm-logo.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(APP_SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (e) {
          /* navigationPreload РЅРµ РїРѕРґРґРµСЂР¶РёРІР°РµС‚СЃСЏ */
        }
      }
      await self.clients.claim();
    })()
  );
});

function fetchWithTimeout(url, ms) {
  return new Promise((resolve, reject) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort();
      reject(new Error('timeout'));
    }, ms);
    fetch(url, { signal: ctrl.signal })
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

const OFFLINE_HTML = `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>PRM Service</title>
<style>body{background:#0d111b;color:#eceef3;font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px}h1{font-size:22px}p{color:#8b95ab}</style>
</head><body><div><h1>вњ€пёЏ PRM Service</h1><p>РќРµС‚ СЃРµС‚Рё. РћС‚РєСЂРѕР№С‚Рµ РїСЂРёР»РѕР¶РµРЅРёРµ РѕРґРёРЅ СЂР°Р· СЃ РёРЅС‚РµСЂРЅРµС‚РѕРј.</p></div></body></html>`;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match('./index.html')) || (await cache.match('./'));
        // Р¤РѕРЅРѕРІРѕРµ РѕР±РЅРѕРІР»РµРЅРёРµ СЃ С‚Р°Р№РјР°СѓС‚РѕРј
        const network = fetchWithTimeout('./index.html', 2500)
          .then((res) => {
            if (res && res.ok) cache.put('./index.html', res.clone());
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(network);
          return cached;
        }
        try {
          const res = await fetchWithTimeout(req.url, 5000);
          if (res && res.ok) {
            cache.put('./index.html', res.clone());
            return res;
          }
        } catch (e) {
          /* СЃРµС‚СЊ РЅРµРґРѕСЃС‚СѓРїРЅР° */
        }
        return new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      })()
    );
    return;
  }

  // РћСЃС‚Р°Р»СЊРЅРѕРµ: cache-first, РїСЂРѕРјР°С… вЂ” СЃРµС‚СЊ Рё РІ РєСЌС€
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') {
          cache.put(req, res.clone());
        }
        return res;
      } catch (e) {
        return new Response('', { status: 504, statusText: 'offline' });
      }
    })()
  );
});
