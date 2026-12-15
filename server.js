import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiHandler, sessionDuration } from './lib/http.js';
import { localStore } from './lib/local-store.js';
import { firestoreStore } from './lib/firestore-store.js';

const directory = process.env.FORMA_DATA_DIR
  ? pathToFileURL(resolve(process.env.FORMA_DATA_DIR) + '/')
  : new URL('./data/',import.meta.url);
const activeSessions = new Map();
const sessions = {
  issue(user) {
    const ticket = randomBytes(32).toString('hex');
    const now = Date.now();
    for (const [key,session] of activeSessions) if (session.expires <= now) activeSessions.delete(key);
    activeSessions.set(ticket,{userId:user.id,version:user.authVersion || 0,expires:now+sessionDuration});
    return ticket;
  },
  verify(ticket) {
    const session = activeSessions.get(ticket);
    return session?.expires > Date.now() ? session : null;
  },
  revoke(ticket) { activeSessions.delete(ticket); }
};
const staticTypes = {
  '/': ['index.html','text/html; charset=utf-8'],
  '/app.js': ['app.js','text/javascript; charset=utf-8'],
  '/style.css': ['style.css','text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest','application/manifest+json'],
  '/sw.js': ['sw.js','text/javascript; charset=utf-8'],
  '/hero.jpg': ['hero.jpg','image/jpeg'],
  '/logo.png': ['logo.png','image/png'],
  '/icon-192.png': ['icon-192.png','image/png'],
  '/icon-512.png': ['icon-512.png','image/png']
};

export async function startServer({ firestore, projectId = process.env.FORMA_FIRESTORE_PROJECT } = {}) {
  const dataset = process.env.FORMA_DATASET || 'demo';
  if ((firestore || projectId) && !['demo','studio'].includes(dataset)) throw new Error('Nepoznat Firestore prostor.');
  if (!firestore && projectId) {
    const { Firestore } = await import('@google-cloud/firestore');
    firestore = new Firestore({projectId});
  }
  const store = firestore ? firestoreStore(firestore,dataset) : localStore(directory);
  if (firestore) await store.checkConnection();
  const publicUrl = process.env.FORMA_PUBLIC_URL && new URL(process.env.FORMA_PUBLIC_URL);
  const api = apiHandler({store,sessions,secure:publicUrl?.protocol === 'https:',
    origins:publicUrl ? [publicUrl.origin] : undefined,demo:!firestore || dataset === 'demo'});
  const server = createServer((req,res) => {
    const path = new URL(req.url,'http://localhost').pathname;
    const item = Object.hasOwn(staticTypes,path) && staticTypes[path];
    if (req.method === 'GET' && item) {
      const [name,type] = item;
      res.writeHead(200,{
        'Content-Type':type, 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
      });
      res.end(readFileSync(new URL('./public/' + name,import.meta.url)));
      return;
    }
    return api(req,res);
  });
  const port = Number(process.env.FORMA_PORT || process.env.PORT || 3000);
  const host = process.env.FORMA_HOST || '127.0.0.1';
  server.listen(port,host,() => console.log(`Osobni trening je dostupan na http://${host}:${server.address().port}`));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await startServer();
