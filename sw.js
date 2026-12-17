// 高校物理ラボ：一度ネットで開いたら、次からは電波がなくても開けるようにする
const CACHE = 'butsuri-lab-v1';
const WAIT = 3000; // 電波が弱いとき、これ以上待たずに保存してあるページを出す（ミリ秒）
const PAGE = './index.html';
const OTHERS = ['./manifest.webmanifest', './icon.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.add(new Request(PAGE, { cache: 'reload' })); // ページ本体は必ず保存する
    await Promise.all(OTHERS.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // 同じアドレスに置いたほかのアプリ（地球儀・化学ラボ）の保存データには手をつけない
    for (const k of await caches.keys()) if (k.startsWith('butsuri-lab-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const rest = url.pathname.slice(scope.pathname.length);

  if (req.mode === 'navigate' || rest === '' || rest === 'index.html') {
    // ページ本体：ネットが使えれば新しいものを出して保存し直す。
    // 電波がない・弱いときは保存してあるものを出す。
    const net = fetch(new Request(PAGE, { cache: 'no-cache' }));
    const saving = net.then(res => {
      if (!res || !res.ok) return;
      const copy = res.clone();
      return caches.open(CACHE).then(c => c.put(PAGE, copy));
    }).catch(() => {});
    e.waitUntil(saving);
    e.respondWith((async () => {
      const saved = await caches.match(PAGE);
      if (!saved) return net;
      const fresh = net.then(res => (res && res.ok ? res : saved)).catch(() => saved);
      const late = new Promise(done => setTimeout(() => done(saved), WAIT));
      return Promise.race([fresh, late]);
    })());
    return;
  }

  // アイコンなど：保存してあればそれを出し、裏で新しいものに入れ替える
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()); return res; });
    if (saved) { e.waitUntil(net.catch(() => {})); return saved; }
    return net.catch(() => new Response('', { status: 504, statusText: 'offline' }));
  })());
});
