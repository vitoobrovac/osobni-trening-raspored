import { passwordHash, passwordMatches, localNow, fail } from './domain.js';
import { notificationsFor, snapshot, mutate } from './api.js';
import { statisticsWorkbook } from './statistics-workbook.js';

export const sessionDuration = 12 * 60 * 60 * 1000;
const rememberedDays = { client:180, trainer:90, admin:30 };
export const rememberedSessionDuration = role => (rememberedDays[role] || 30) * 24 * 60 * 60 * 1000;
const dummyHash = passwordHash('Unused dummy credential');

async function readBody(req, origins) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail('Potreban je JSON zahtjev.',415);
  if (req.headers.origin) {
    if (origins) {
      if (!origins.includes(req.headers.origin)) fail('Zahtjev nije dopušten.',403);
    } else {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) fail('Zahtjev nije dopušten.',403);
      } catch {
        fail('Zahtjev nije dopušten.',403);
      }
    }
  }
  let body = '';
  if (req.rawBody) {
    if (req.rawBody.length > 100_000) fail('Zahtjev je prevelik.',413);
    body = req.rawBody.toString('utf8');
  } else {
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 25_000) fail('Zahtjev je prevelik.',413);
    }
  }
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    fail('Zahtjev nije ispravan.');
  }
}

function signedIn(user, session) {
  return user && !user.blocked && !user.deletedAt && (user.authVersion || 0) === session.version;
}

export function apiHandler({store,sessions,secure = false,origins,whatsapp,sendWelcomeEmail}) {
  const setCookie = (res, token, age) => res.setHeader('Set-Cookie',
    `__session=${token}; Path=/; HttpOnly; SameSite=Strict${age === undefined ? '' : `; Max-Age=${age}`}${secure ? '; Secure' : ''}`);
  const tokenOf = req => /(?:^|;\s*)__session=([A-Za-z0-9._-]{1,3500})(?:;|$)/.exec(req.headers.cookie || '')?.[1];

  return async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','private, no-store');
    const json = (value,status = 200) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(value));
    };
    try {
      const url = new URL(req.url,'http://localhost');
      if (!url.pathname.startsWith('/api/')) fail('Stranica nije pronađena.',404);
      const token = tokenOf(req);
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const body = await readBody(req,origins);
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const user = username.length <= 40 ? await store.userByName(username) : undefined;
        if (user) await sessions.limitLogin?.(user.id);
        const stored = user?.password || dummyHash;
        const matches = typeof body.password === 'string' && (/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(stored)
          ? passwordMatches(body.password,stored) : body.password === stored);
        if (!user || !matches) fail('Korisničko ime ili lozinka nisu ispravni.',401);
        if (user.blocked || user.deletedAt) fail('Račun nije dostupan. Obratite se centru.',403);
        const remember = body.remember !== false;
        const ticket = await sessions.issue(user,remember);
        await sessions.clearLogin?.(user.id);
        await sessions.revoke(token);
        setCookie(res,ticket,remember ? rememberedSessionDuration(user.role)/1000 : undefined);
        return json({ok:true});
      }
      if (req.method === 'POST' && url.pathname === '/api/logout') {
        await readBody(req,origins);
        await sessions.revoke(token);
        setCookie(res,'',0);
        return json({ok:true});
      }
      const session = await sessions.verify(token);
      const user = session && await store.userById(session.userId);
      if (!session || !signedIn(user,session)) fail('Prijavite se za nastavak.',401);
      if (session.remember && await sessions.renew(token,user)) {
        setCookie(res,token,rememberedSessionDuration(user.role)/1000);
      }
      if (req.method === 'GET' && url.pathname === '/api/statistics.xlsx') {
        if (user.role !== 'admin') fail('Nemate pristup statistici.',403);
        const state = await store.read();
        const current = state.users.find(account => account.id === user.id);
        if (!signedIn(current,session) || current.role !== 'admin') fail('Nemate pristup statistici.',403);
        const today = localNow().day;
        const report = statisticsWorkbook(state,today);
        res.writeHead(200,{
          'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition':`attachment; filename="statistika-${today}.xlsx"`,
          'Content-Length':report.length
        });
        return res.end(report);
      }
      if (req.method === 'GET' && ['/api/state','/api/notifications'].includes(url.pathname)) {
        const now = localNow();
        const withNotifications = await store.notificationsForUser(user.id,now);
        if (url.pathname === '/api/notifications') return json(notificationsFor(withNotifications,user.id));
        const state = await store.read();
        const current = state.users.find(account => account.id === user.id);
        if (!signedIn(current,session)) fail('Prijavite se za nastavak.',401);
        return json(snapshot(state,current,now,url.searchParams));
      }
      if (req.method === 'POST') {
        const body = await readBody(req,origins);
        const action = url.pathname.slice(5);
        if (action === 'account' && typeof body.password === 'string' && body.password.length) body.password = passwordHash(body.password);
        const newClient = action === 'account' && !body.id && body.role === 'client';
        const {message,welcomeClient} = await store.update(state => {
          const current = state.users.find(account => account.id === user.id);
          if (!signedIn(current,session)) fail('Prijavite se za nastavak.',401);
          const firstNotice = state.notifications.length;
          const message = mutate(state,current,action,body,localNow());
          whatsapp?.queue(state,firstNotice);
          if (!newClient) return {message};
          const {id,email,first,username} = state.users.at(-1);
          return {message,welcomeClient:{id,email,first,username}};
        });
        if (!welcomeClient) return json({message});
        if (!sendWelcomeEmail) return json({message:message + ' Slanje pozdravnog e-maila nije postavljeno.'});
        try {
          await sendWelcomeEmail(welcomeClient);
          return json({message:message + ' Pozdravni e-mail predan je na slanje.'});
        } catch {
          console.error('Slanje pozdravnog e-maila nije potvrđeno.');
          return json({message:message + ' Slanje pozdravnog e-maila nije potvrđeno.'});
        }
      }
      fail('Radnja nije pronađena.',404);
    } catch (error) {
      if (!error.status) console.error(error);
      return json({error:error.status ? error.message : 'Došlo je do pogreške. Pokušajte ponovno.'},error.status || 500);
    }
  };
}
