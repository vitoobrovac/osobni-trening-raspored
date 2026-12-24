import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { apiHandler } from '../lib/http.js';
import { localNow } from '../lib/domain.js';
import { welcomeEmail } from '../lib/welcome-email.js';
import { seed } from '../test-support/seed.js';

test('admin and trainer creation sends a studio welcome email after the client is saved', async t => {
  let state = seed();
  const store = {
    userById: id => state.users.find(user => user.id === id),
    update(change) {
      const next = structuredClone(state);
      const result = change(next);
      state = next;
      return result;
    }
  };
  const sessions = {verify: userId => ({userId,version:0})};
  const calls = [];
  const sendWelcomeEmail = welcomeEmail({apiKey:'test-key'},async (url,options) => {
    const message = JSON.parse(options.body);
    const saved = state.users.find(user => user.email === message.to[0]);
    assert.ok(saved,'mail is sent after the account is saved');
    assert.equal(url,'https://api.resend.com/emails');
    assert.equal(options.headers['Idempotency-Key'],'welcome-client/' + saved.id);
    calls.push(message);
    return saved.username === 'mail-error'
      ? Response.json({}, {status:503})
      : Response.json({id:'message-' + saved.id});
  });
  const server = createServer(apiHandler({store,sessions,sendWelcomeEmail}));
  server.listen(0,'127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server,'listening');

  const account = username => ({
    role:'client',username,email:username + '@example.test',password:'fixture-password',
    first:'Ana',last:'Test',phone:'098 555 0111',birth:'1990-01-01',plan:2,
    initial:65,start:localNow().day
  });
  const create = (user,body) => fetch('http://127.0.0.1:' + server.address().port + '/api/account',{
    method:'POST',headers:{'Content-Type':'application/json',Cookie:'__session=' + user},body:JSON.stringify(body)
  });

  for (const role of ['admin','trener']) {
    const username = 'client-' + role;
    const created = await create(role,account(username));
    assert.equal(created.status,200);
    assert.match((await created.json()).message,/predan je na slanje/);
    const message = calls.at(-1);
    assert.deepEqual(message.to,[username + '@example.test']);
    assert.equal(message.from,'Osobni trening <info@osobni-trening.hr>');
    assert.match(message.html,/href="https:\/\/osobni\.trening\.hr"/);
    assert.ok(message.text.includes(username));
    assert.ok(!message.text.includes('fixture-password') && !message.html.includes('fixture-password'));
  }

  const client = state.users.find(user => user.username === 'client-admin');
  assert.equal((await create('trener',{...account(client.username),id:client.id})).status,200);
  assert.equal((await create('ana',account('client-invalid'))).status,403);
  const trainer = {...account('trainer-mail'),role:'trainer'};
  assert.equal((await create('admin',trainer)).status,200);
  assert.equal(calls.length,2);

  const failed = await create('trener',account('mail-error'));
  assert.equal(failed.status,200);
  assert.match((await failed.json()).message,/Račun je spremljen.*nije potvrđeno/);
  assert.ok(state.users.some(user => user.username === 'mail-error'));
});
