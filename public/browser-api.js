import { mutate, notificationsFor, snapshot } from './booking-api.js';
import { fail, localNow, reminders } from './domain.js';
import { collections, encodeStudioConfig, readConfig } from './firestore-config.js';

const studio = '/forma/studio';
const sessionKey = 'forma-studio-session';
const sessionDays = {client:180,trainer:90,admin:30};
const legacyPassword = /^([0-9a-f]{32}):([0-9a-f]{128})$/;

async function matchesLegacyPassword(password, match) {
  const {scrypt} = await import('./vendor/scrypt.js');
  const encoder = new TextEncoder();
  const derived = await scrypt(encoder.encode(password),encoder.encode(match[1]),16384,8,1,64);
  return Array.from(derived,byte => byte.toString(16).padStart(2,'0')).join('') === match[2];
}

function encode(value) {
  if (value === null) return {nullValue:null};
  if (typeof value === 'string') return {stringValue:value};
  if (typeof value === 'boolean') return {booleanValue:value};
  if (Number.isSafeInteger(value)) return {integerValue:String(value)};
  if (typeof value === 'number') return {doubleValue:value};
  if (Array.isArray(value)) return {arrayValue:{values:value.map(encode)}};
  return {mapValue:{fields:fields(value)}};
}

function fields(object) {
  return Object.fromEntries(Object.entries(object).filter(([,value]) => value !== undefined)
    .map(([key,value]) => [key,encode(value)]));
}

function decode(value) {
  if ('mapValue' in value) return decodeFields(value.mapValue);
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
  if ('integerValue' in value) return Number(value.integerValue);
  return Object.values(value)[0];
}

function decodeFields(document) {
  return Object.fromEntries(Object.entries(document.fields || {}).map(([key,value]) => [key,decode(value)]));
}

const rowOrder = (a,b) => a.order[0] - b.order[0] || a.order[1] - b.order[1];

export function createBrowserApi({
  base = 'https://firestore.googleapis.com/v1/projects/osobni-trening-raspored/databases/(default)/documents',
  storage = window.sessionStorage,
  persistentStorage = globalThis.window?.localStorage ?? storage
} = {}) {
  async function request(path, body) {
    const response = await fetch(base + path, body === undefined ? {cache:'no-store'} : {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error('Povezivanje s bazom nije uspjelo. Pokušajte ponovno.'), {
        status:response.status, code:result.error?.status
      });
    }
    return result;
  }

  async function list(key) {
    const rows = [];
    let token;
    do {
      const query = new URLSearchParams({pageSize:'100'});
      if (token) query.set('pageToken',token);
      const page = await request(studio + '/' + key + '?' + query);
      rows.push(...(page.documents || []).map(decodeFields));
      token = page.nextPageToken;
    } while (token);
    return rows.sort(rowOrder);
  }

  async function find(key, field, value, limit) {
    const result = await request(studio + ':runQuery', {structuredQuery:{
      from:[{collectionId:key}], limit,
      where:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:encode(value)}}
    }});
    return result.filter(entry => entry.document).map(entry => decodeFields(entry.document));
  }

  async function change(operation) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const root = await request(studio);
      const results = await Promise.all(collections.map(list));
      if ((await request(studio)).updateTime !== root.updateTime) continue;
      const {revision,...config} = decodeFields(root);
      const state = {
        ...readConfig(config),
        ...Object.fromEntries(collections.map((key,index) => [key,results[index].map(row => row.data)]))
      };
      const next = structuredClone(state);
      const {result, save} = operation(next);
      if (!save) return result;
      const writes = [{
        update:{name:root.name,fields:fields({...encodeStudioConfig(next),revision:revision+1})},
        currentDocument:{updateTime:root.updateTime}
      }];
      for (const [collectionIndex,key] of collections.entries()) {
        const previous = new Map(results[collectionIndex].map(row => [row.data.id,row]));
        const path = root.name + '/' + key + '/';
        for (const [index,row] of next[key].entries()) {
          const saved = previous.get(row.id);
          if (!saved || JSON.stringify(saved.data) !== JSON.stringify(row)) {
            writes.push({update:{name:path+row.id,fields:fields({data:row,order:saved?.order || [revision+1,index]})}});
          }
          previous.delete(row.id);
        }
        for (const id of previous.keys()) writes.push({delete:path+id});
      }
      try {
        await request(':commit',{writes});
        return result;
      } catch (error) {
        if (!['FAILED_PRECONDITION','ABORTED'].includes(error.code)) throw error;
      }
    }
    fail('Raspored se upravo mijenja. Pokušajte ponovno.',409);
  }

  function signedIn(user, session) {
    if (!user || user.blocked || user.deletedAt || (user.authVersion || 0) !== session.version) {
      fail('Prijavite se za nastavak.',401);
    }
    return user;
  }

  function clearSession() {
    storage.removeItem(sessionKey);
    persistentStorage.removeItem(sessionKey);
  }

  return async (url, body) => {
    const [action,query] = url.split('?');
    if (action === 'login') {
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      let user = username.length <= 40 && (await find('users','data.username',username,1))[0]?.data;
      const password = body?.password;
      const legacy = user?.passwordEncoding !== 'plain' && legacyPassword.exec(user?.password || '');
      if (!user || typeof password !== 'string' ||
        !(legacy ? await matchesLegacyPassword(password,legacy) : user.password === password)) {
        fail('Korisničko ime ili lozinka nisu ispravni.',401);
      }
      if (user.blocked || user.deletedAt) fail('Račun nije dostupan. Obratite se centru.',403);
      if (legacy) {
        user = await change(state => {
          const current = state.users.find(account => account.id === user.id);
          if (!current || current.blocked || current.deletedAt || current.username !== username ||
            current.password !== (current.passwordEncoding === 'plain' ? password : legacy[0])) {
            fail('Pokušajte se ponovno prijaviti.',401);
          }
          const save = current.passwordEncoding !== 'plain';
          current.password = password;
          current.passwordEncoding = 'plain';
          return {result:current,save};
        });
      }
      clearSession();
      const remember = body.remember !== false;
      const lifetime = remember ? (sessionDays[user.role] || 30) * 86400000 : 43200000;
      (remember ? persistentStorage : storage).setItem(sessionKey,JSON.stringify({
        id:user.id,version:user.authVersion || 0,expires:Date.now()+lifetime
      }));
      return {ok:true};
    }
    if (action === 'logout') {
      clearSession();
      return {ok:true};
    }
    const session = JSON.parse(storage.getItem(sessionKey) ?? persistentStorage.getItem(sessionKey));
    if (!session || session.expires <= Date.now()) {
      clearSession();
      fail('Prijavite se za nastavak.',401);
    }
    if (action === 'notifications') {
      const [account, notifications] = await Promise.all([
        request(studio + '/users/' + encodeURIComponent(session.id)).catch(error => {
          if (error.status !== 404) throw error;
        }),
        find('notifications','data.clientId',session.id)
      ]);
      signedIn(account && decodeFields(account).data,session);
      return notificationsFor({notifications:notifications.map(row => row.data)},session.id);
    }
    const statisticsWorkbook = action === 'statistics.xlsx'
      ? (await import('./statistics-workbook.js')).statisticsWorkbook : undefined;
    return change(state => {
      const user = signedIn(state.users.find(account => account.id === session.id),session);
      const now = localNow();
      if (action === 'state') {
        const previous = state.notifications.length;
        reminders(state,now);
        return {result:snapshot(state,user,now,new URLSearchParams(query)),save:state.notifications.length !== previous};
      }
      if (statisticsWorkbook) {
        if (user.role !== 'admin') fail('Nemate pristup statistici.',403);
        return {result:{bytes:statisticsWorkbook(state,now.day),day:now.day},save:false};
      }
      return {result:{message:mutate(state,user,action,body,now)},save:true};
    });
  };
}
