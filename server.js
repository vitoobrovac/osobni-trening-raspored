import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiHandler } from './lib/http.js';
import { firestoreStore } from './lib/firestore-store.js';
import { localSessions } from './lib/local-sessions.js';
import { firestoreSessions } from './lib/firestore-sessions.js';
import { localNow } from './lib/domain.js';
import { whatsappNotifications } from './lib/whatsapp.js';
import { welcomeEmail } from './lib/welcome-email.js';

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

export async function startServer({ firestore, store, projectId = process.env.FORMA_FIRESTORE_PROJECT || 'osobni-trening-raspored' } = {}) {
  const cloudRun = Boolean(process.env.K_SERVICE);
  const renderUrl = process.env.RENDER_EXTERNAL_URL;
  const hosted = cloudRun || Boolean(renderUrl);
  if (!store && !firestore) {
    const { Firestore } = await import('@google-cloud/firestore');
    const localKey = resolve(process.env.FORMA_DATA_DIR || 'data','service-account.json');
    const useLocalKey = !hosted && !process.env.FIRESTORE_EMULATOR_HOST &&
      !process.env.GOOGLE_APPLICATION_CREDENTIALS && existsSync(localKey);
    firestore = new Firestore({projectId,...(useLocalKey ? {keyFilename:localKey} : {})});
  }
  store ||= firestoreStore(firestore,'studio');
  if (firestore) await store.checkConnection();
  const publicUrl = process.env.FORMA_PUBLIC_URL || renderUrl;
  const sessions = hosted && firestore ? firestoreSessions(firestore) : localSessions(resolve(process.env.FORMA_DATA_DIR || 'data',`sessions-${projectId}.json`));
  const origins = cloudRun ? [`https://${projectId}.web.app`, `https://${projectId}.firebaseapp.com`] : [];
  for (const url of new Set([publicUrl, renderUrl])) {
    if (url) origins.push(new URL(url).origin);
  }
  const whatsapp = whatsappNotifications(process.env.FORMA_COSEND_API_KEY);
  const sendWelcomeEmail = welcomeEmail({apiKey:process.env.FORMA_RESEND_API_KEY,
    from:process.env.FORMA_WELCOME_EMAIL_FROM,appUrl:process.env.FORMA_APP_URL || (renderUrl ? publicUrl : undefined)});
  const api = apiHandler({store,sessions,secure:hosted || Boolean(publicUrl && new URL(publicUrl).protocol === 'https:'),
    origins:origins.length ? origins : undefined,whatsapp,sendWelcomeEmail});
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
  let runningReminders = false;
  const checkReminders = async () => {
    if (runningReminders) return;
    runningReminders = true;
    try {
      const state = await store.notificationsForUser(null,localNow());
      await whatsapp?.sendPending(store,state);
    } catch (error) {
      console.error('Provjera obavijesti nije uspjela:',error.message);
    } finally {
      runningReminders = false;
    }
  };
  const reminderTimer = setInterval(checkReminders,60_000);
  reminderTimer.unref();
  server.once('close',() => clearInterval(reminderTimer));
  server.listen(port,host,() => console.log(`Osobni trening je dostupan na http://${host}:${server.address().port}`));
  void checkReminders();
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await startServer();
