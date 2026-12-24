import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { snapshot } from '../lib/api.js';
import { seed } from '../test-support/seed.js';

test('client can log in and see available dates when the API returns only weekly schedules', async () => {
  const db = seed();
  const client = db.users.find(user => user.role === 'client');
  const now = {day:'2026-12-13',time:'17:00'};
  const date = '2026-12-15';
  const membership = db.memberships.find(m => m.clientId === client.id);
  Object.assign(membership,{start:'2026-12-01',end:'2027-01-01',plan:2,paid:true});
  db.bookings = [
    {id:'own-booking',clientId:client.id,membershipId:membership.id,day:date,time:'14:00',status:'booked'},
    ...db.users.filter(user => user.role === 'client' && user.id !== client.id).slice(0,2).map((user,index) => ({
      id:'full-'+index,clientId:user.id,day:date,time:'16:00',status:'booked'
    }))
  ];
  const root = {innerHTML:'',querySelector:() => null};
  const dialog = {open:false,innerHTML:'',showModal() { this.open = true; },querySelector:() => ({focus() {}})};
  const handlers = {};
  const error = {hidden:true};
  const submit = {disabled:false};
  const form = {
    id:'login-form',
    elements:{remember:{checked:true}},
    querySelectorAll:() => [],
    querySelector:selector => selector === '.login-submit' ? submit : error
  };
  let loggedIn = false;
  const source = await readFile(new URL('../public/app.js',import.meta.url),'utf8');

  await runInNewContext('(async () => {\n' + source + '\n})()',{
    URLSearchParams, Intl,
    document:{
      querySelector:selector => ({'#app':root,'#dialog':dialog,'#toast':{}}[selector] || null),
      addEventListener:(name,handler) => { handlers[name] = handler; }
    },
    window:{scrollTo() {}},
    navigator:{},
    setInterval() {},
    FormData:class { constructor() { return [['username',client.username],['password','Forma123!']]; } },
    async fetch(path) {
      const url = new URL(path,'http://localhost');
      if (url.pathname === '/api/login') {
        loggedIn = true;
        return {ok:true,json:async () => ({ok:true})};
      }
      if (!loggedIn) return {ok:false,status:401,json:async () => ({})};
      const state = snapshot(db,client,now,url.searchParams);
      delete state.calendarDays;
      return {ok:true,json:async () => state};
    }
  });

  assert.match(root.innerHTML,/id="login-form"/);
  await handlers.submit({target:form,preventDefault() {}});
  assert.equal(error.hidden,true,error.textContent);
  assert.match(root.innerHTML,/Rezervirajte trening/);
  assert.doesNotMatch(root.innerHTML,/Preostali treninzi/);
  assert.equal(dialog.open,true);
  assert.match(dialog.innerHTML,/WhatsApp obavijesti/);
  assert.match(dialog.innerHTML,/Ne, hvala/);
  assert.match(dialog.innerHTML,/Prihvaćam/);
  dialog.open = false;

  const expected = snapshot(db,client,now,new URLSearchParams()).calendarDays;
  assert.ok(expected.some(day => day >= '2026-12-21'));
  const buttons = [...root.innerHTML.matchAll(/<button[^>]*data-cmd="client-date" data-id="(\d{4}-\d{2}-\d{2})"[^>]*>/g)];
  const available = buttons.filter(([html]) => !html.includes(' disabled ')).map(([,day]) => day);
  assert.deepEqual(available,expected);

  const click = async dataset => {
    handlers.click({target:{closest:() => ({dataset})}});
    await new Promise(resolve => setImmediate(resolve));
  };
  await click({cmd:'client-date',id:date});
  assert.match(root.innerHTML,/class="btn client-booked" data-cmd="booking" data-id="own-booking"/);
  assert.match(root.innerHTML,/data-cmd="slot" data-id="17:00"/);
  assert.doesNotMatch(root.innerHTML,/data-id="16:00"|Lista čekanja/);
  await click({cmd:'booking',id:'own-booking'});
  assert.equal(dialog.open,true);
  assert.match(dialog.innerHTML,/Promijeni vrijeme/);

  db.bookings.push({id:'second-booking',clientId:client.id,membershipId:membership.id,day:'2026-12-16',time:'14:00',status:'booked'});
  dialog.open = false;
  await click({cmd:'client-date',id:date});
  assert.match(root.innerHTML,/class="btn client-booked" data-cmd="booking" data-id="own-booking"/);
  assert.match(root.innerHTML,/data-cmd="slot" data-id="17:00"/);
  await click({cmd:'slot',id:'17:00'});
  assert.match(dialog.innerHTML,/Koji termin želite zamijeniti/);
  assert.match(dialog.innerHTML,/value="second-booking"/);
  dialog.open = false;
  await click({cmd:'watch-dialog'});
  assert.match(dialog.innerHTML,/name="radius"/);
  assert.match(dialog.innerHTML,/16:00 · nedostupno/);
  dialog.open = false;
  Object.assign(membership,{membershipType:'pack10',plan:null});
  // Reload the selected date, then return to the month screen.
  await click({cmd:'client-date',id:date});
  await click({cmd:'client-calendar'});
  assert.match(root.innerHTML,/Preostali treninzi/);
  assert.match(root.innerHTML,/<b>8<\/b>/);
});
