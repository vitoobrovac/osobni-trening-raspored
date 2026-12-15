self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="hr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Osobni trening</title><body style="font:18px system-ui;padding:24px"><h1>Nema veze s centrom</h1><p>Provjerite vezu, zatim ponovno otvorite aplikaciju.</p><a href="/">Pokušaj ponovno</a></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )));
});
