import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiHandler } from '../lib/http.js';
import { localSessions } from '../lib/local-sessions.js';
import { localNow, shift } from '../lib/domain.js';
import { whatsappNotifications } from '../lib/whatsapp.js';
import { localStore } from '../test-support/local-store.js';

test('a watched opening is sent once to each consenting client’s own number', async t => {
  const directory = await mkdtemp(join(tmpdir(),'forma-whatsapp-'));
  const store = localStore(pathToFileURL(directory + '/'));
  const day = shift(localNow().day,2);
  const time = '10:00';
  const recipient = '+385925550150';
  const whatsapp = whatsappNotifications('csk_live_local_fixture');
  store.update(state => {
    state.bookings = [];
    state.settings.dates = {[day]:{windows:[['08:00','13:00']],last:'12:00'}};
    state.memberships.find(membership => membership.clientId === 'tomislav').paid = true;
  });
  const server = createServer(apiHandler({store,sessions:localSessions(join(directory,'sessions.json')),whatsapp}));
  server.listen(0,'127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(directory,{force:true,recursive:true});
  });
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = globalThis.fetch;
  async function api(action,body,cookie) {
    const response = await request(origin + '/api/' + action,{
      method:body ? 'POST' : 'GET',
      headers:{'Content-Type':'application/json',...(cookie ? {Cookie:cookie} : {})},
      body:body ? JSON.stringify(body) : undefined
    });
    const result = await response.json();
    assert.equal(response.status,200,result.error);
    return {result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  const login = async (username,password) => (await api('login',{username,password,remember:false})).cookie;
  const admin = await login('admin','Forma123!');
  await api('account',{
    role:'client',username:'proba',password:'proba',first:'Proba',last:'Test',
    phone:recipient,email:'proba@example.test',birth:'1990-01-01',plan:2,paid:true,
    start:localNow().day,initial:65
  },admin);
  const client = await login('proba','proba');
  const firstProfile = (await api('state',null,client)).result.user;
  assert.equal(firstProfile.whatsappOptedIn,false);
  assert.equal(firstProfile.whatsappConsentNeeded,true);
  await api('whatsapp-preference',{enabled:true},client);
  const optedIn = (await api('state',null,client)).result.user;
  assert.equal(optedIn.whatsappOptedIn,true);
  assert.equal(optedIn.whatsappConsentNeeded,false);
  await api('book',{clientId:'ana',day,time},admin);
  await api('book',{clientId:'josip',day,time},admin);
  await api('wait',{day,time},client);
  const otherClient = await login('maja','Forma123!');
  await api('whatsapp-preference',{enabled:true},otherClient);
  await api('wait',{day,time},otherClient);
  const decliningClient = await login('tomislav','Forma123!');
  await api('wait',{day,time},decliningClient);
  await api('whatsapp-preference',{enabled:true},decliningClient);
  const booking = store.read().bookings[0];
  await api('cancel',{id:booking.id,free:true},admin);
  await api('whatsapp-preference',{enabled:false},decliningClient);
  const notices = (await api('notifications',null,client)).result;
  const opening = notices.find(notice => notice.kind === 'slot-available');
  assert.ok(opening);
  assert.equal(opening.whatsappDelivery,undefined);
  const sends = t.mock.method(globalThis,'fetch',async () => Response.json({id:'msg_fixture',status:'queued'},{status:201}));
  await whatsapp.sendPending(store,store.read());
  await whatsapp.sendPending(store,store.read());
  assert.equal(sends.mock.callCount(),2);
  assert.deepEqual(sends.mock.calls.map(call => JSON.parse(call.arguments[1].body).to),[recipient,'+385925550125']);
  const [url,options] = sends.mock.calls[0].arguments;
  assert.equal(url,'https://api.cosend.app/v1/messages');
  assert.equal(options.headers['Idempotency-Key'],opening.id);
  assert.deepEqual(JSON.parse(options.body),{
    to:recipient,type:'template',template:{
      name:'termin_osloboden',language:{code:'hr'},
      components:[{type:'body',parameters:[
        {type:'text',text:day.split('-').reverse().join('.') + '.'},{type:'text',text:'10:00 sati'}
      ]}]
    }
  });
  await api('whatsapp-preference',{enabled:false},client);
  const optedOut = (await api('state',null,client)).result.user;
  assert.equal(optedOut.whatsappOptedIn,false);
  assert.equal(optedOut.whatsappConsentNeeded,false);
});
