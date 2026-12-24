import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { firestoreStore } from '../lib/firestore-store.js';
import { createBrowserApi } from '../public/browser-api.js';


import { seed } from '../test-support/seed.js';
import { localNow, shift, weekday } from '../lib/domain.js';

const projectId = process.env.GCLOUD_PROJECT || 'demo-forma';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;


test('Firestore emulator isolates demo data and enforces login and concurrent slot capacity',{
  skip: !projectId.startsWith('demo-') || !firestoreHost,
  timeout: 60000
}, async () => {
  const { Firestore } = await import('@google-cloud/firestore');
  const firestore = new Firestore({projectId});
  const dataset = 'studio';
  const store = firestoreStore(firestore,dataset);
  const fixture = seed();
  for (const user of fixture.users) if (user.username !== 'ana') user.password = 'Forma123!';
  await store.initialize(fixture);
  assert.equal((await store.read()).users.filter(user => user.role === 'client').length,4);
  await assert.rejects(() => firestoreStore(firestore,'demo').read(),/nije postavljen/);
  const server = spawn(process.execPath,['server.js'],{
    env:{...process.env,FORMA_FIRESTORE_PROJECT:projectId,FORMA_DATASET:dataset,FORMA_HOST:'127.0.0.1',FORMA_PORT:'0'},
    stdio:['ignore','pipe','inherit']
  });
  const exited = once(server,'exit');
  const output = await Promise.race([
    once(server.stdout,'data').then(([chunk]) => chunk.toString()),
    exited.then(([code]) => { throw new Error('Node.js se zaustavio s kodom ' + code); })
  ]);
  const url = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const request = (path, body, cookie) => fetch(url + '/api/' + path,{
    method:body ? 'POST' : 'GET',
    headers:{...(body ? {'Content-Type':'application/json'} : {}),...(cookie ? {Cookie:cookie} : {})},
    body:body ? JSON.stringify(body) : undefined
  });
  async function login(username) {
    const response = await request('login',{username,password:'Forma123!'});
    assert.equal(response.status,200,await response.text());
    const setCookie = response.headers.get('set-cookie');
    assert.match(setCookie,/^__session=/);
    return setCookie.split(';')[0];
  }
  try {
    assert.equal((await request('state')).status,401);
    const cookies = await Promise.all(['ana','maja','josip'].map(login));
    const base = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents`;
    assert.equal((await fetch(base + '/forma/studio')).status,200);
    assert.equal((await fetch(base + '/forma/demo')).status,403);
    assert.equal((await request('login',{username:'ana',password:'wrong'})).status,401);
    const now = localNow();
    let day = shift(now.day,12);
    while (![0,2,4].includes(weekday(day))) day = shift(day,1);
    const responses = await Promise.all(cookies.map(cookie => request('book',{day,time:'15:00'},cookie)));
    assert.deepEqual(responses.map(res => res.status).sort(),[200,200,400]);
    const state = await (await request('state',null,cookies[0])).json();
    assert.equal(state.user.password,undefined);
    assert.deepEqual(state.users,[]);
    const updated = await store.read();
    assert.equal(updated.bookings.filter(row => row.day === day && row.time === '15:00').length,2);
    const makeBrowser = () => {
      const session = new Map();
      return createBrowserApi({base,storage:{
        getItem:key => session.get(key) ?? null,
        setItem:(key,value) => session.set(key,value),
        removeItem:key => session.delete(key)
      }});
    };
    const browsers = await Promise.all(['ana','maja','josip'].map(async username => {
      const api = makeBrowser();
      await assert.rejects(() => api('login',{username,password:'wrong'}),{status:401});
      await api('login',{username,password:'Forma123!'});
      assert.equal((await api('state')).user.username,username);
      return api;
    }));
    assert.equal((await store.userByName('ana')).password,'Forma123!');
    const second = await Promise.allSettled(browsers.map(api => api('book',{day,time:'16:00'})));
    assert.equal(second.filter(result => result.status === 'fulfilled').length,2);
    assert.equal(second.find(result => result.status === 'rejected').reason.status,400);
    assert.equal((await store.read()).bookings.filter(row => row.day === day && row.time === '16:00').length,2);
    assert.ok(Array.isArray(await (await request('notifications',null,cookies[0])).json()));
    assert.ok(Array.isArray(await browsers[0]('notifications')));
    await assert.rejects(() => browsers[0]('statistics.xlsx'),{status:403});
    const browserAdmin = makeBrowser();
    await browserAdmin('login',{username:'admin',password:'Forma123!'});
    const workbook = await browserAdmin('statistics.xlsx');
    assert.equal(Buffer.from(workbook.bytes).readUInt32LE(0),0x04034b50);
    assert.equal((await request('logout',{},cookies[0])).status,200);
    assert.equal((await request('state',null,cookies[0])).status,401);
  } finally {
    server.kill();
    await exited;
    await firestore.terminate();
  }
});
