import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { activeOn, availability, book, cancel, isLate, localNow, membershipUsage, monthEnd, visibleWeek } from '../lib/domain.js';
import { mutate, snapshot } from '../lib/api.js';
import { seed } from '../test-support/seed.js';

const day = '2026-12-15';
const now = { day:'2026-12-13', time:'17:00' };
function setup() {
  const users = ['ana','iva','toni','maja','josip'].map(id => ({
    id, role:'client', username:id, password:'private', recurring:true
  }));
  const trainer = { id:'trener', role:'trainer', password:'private' };
  const membership = client => ({ id:'m-' + client.id, clientId:client.id, start:'2026-12-09', end:'2027-01-09', plan:2 });
  const hours = Array.from({ length:7 }, () => [['08:00','14:00']]);
  return {
    users:[...users, trainer], settings:{ hours, advanceDays:42 },
    availability:{ trener:{ weekly:hours.map(() => [['08:00','11:30'],['12:00','14:00']]) } },
    memberships:users.map(membership), blocks:[], bookings:[], waitlist:[], notifications:[], series:[],
    feedback:[], weights:[], privateNotes:[]
  };
}
test('Zagreb time, Sunday rollover and one calendar month', () => {
  assert.deepEqual(localNow(new Date('2026-12-13T23:30:00Z')), {day:'2026-12-14',time:'00:30'});
  assert.equal(visibleWeek('2026-12-13'),'2026-12-14');
  assert.equal(visibleWeek(day),'2026-12-14');
  assert.equal(monthEnd('2028-01-31'),'2028-02-29');
  assert.equal(activeOn({start:'2028-01-31',end:'2028-02-29'},'2028-02-29'),false);
});
test('slot capacity and client overlap apply even when there is no scheduled trainer', () => {
  const db = setup();
  book(db, db.users[0], day, '09:00', now);
  assert.throws(() => book(db, db.users[0], day, '09:30', now), /preklapa/);
  book(db, db.users[1], day, '09:00', now);
  book(db, db.users[2], day, '09:30', now);
  book(db, db.users[3], day, '09:30', now);
  assert.throws(() => book(db, db.users[4], day, '09:00', now), /popunjen/);
  const slots = snapshot(db,db.users[4],now,new URLSearchParams()).days.find(item => item.day === day).slots;
  assert.equal(slots.find(slot => slot.time === '11:00').open,true);
  assert.equal(book(db, db.users[4], day, '11:00', now).trainerId,null);
  assert.throws(() => book(db, db.users[4], day, '13:30', now), /dostupan/);
  db.blocks.push({day,time:'12:00',reason:'Blokirano'});
  assert.throws(() => book(db, db.users[4], day, '12:00', now), /dostupan/);
  assert.equal(book(db, db.users[4], day, '12:30', now).trainerId,'trener');
});
test('deadline, charged missed sessions and waiting list notification', () => {
  const db = setup();
  const booking = book(db, db.users[0], day, '09:00', now);
  const other = book(db, db.users[1], day, '09:00', now);
  mutate(db,db.users[2],'wait',{day,time:'09:00'},now);
  const before = {day:'2026-12-14',time:'20:59'};
  const deadline = {day:'2026-12-14',time:'21:00'};
  assert.equal(isLate(day,before),false);
  assert.equal(isLate(day,deadline),true);
  assert.throws(() => mutate(db,db.users[0],'cancel',{id:booking.id},deadline), /potvrdite/);
  cancel(db,booking,deadline);
  assert.equal(booking.status,'late');
  assert.equal(db.notifications[0].clientId,'toni');
  assert.deepEqual(membershipUsage(db,db.memberships[0],day),{week:1,total:8});
  cancel(db,other,before);
  assert.equal(db.notifications.length,1);
  assert.deepEqual(membershipUsage(db,db.memberships[1],day),{week:2,total:9});
  const missed = book(db, db.users[0], day, '10:00', now);
  mutate(db,db.users.at(-1),'attendance',{id:missed.id,status:'missed'},{day,time:'11:15'});
  assert.throws(() => book(db,db.users[0],day,'12:00',now), /tjedni/);
});
test('membership period limit and weekly limit across renewals', () => {
  const db = setup();
  const user = db.users[0];
  const membership = db.memberships[0];
  assert.throws(() => book(db,user,'2027-01-09','09:00',now), /članarinu/);
  const days = ['2026-12-09','2026-12-10','2026-12-14','2026-12-15','2026-12-21','2026-12-22','2026-12-28','2026-12-29','2027-01-04'];
  for (const date of days) book(db,user,date,'09:00',{day:'2026-12-08',time:'09:00'});
  assert.deepEqual(membershipUsage(db,membership,'2027-01-05'),{week:1,total:0});
  assert.throws(() => book(db,user,'2027-01-05','09:00',now), /sve treninge/);
  db.memberships.push({...membership,id:'new',start:'2027-01-09',end:'2027-02-09'});
  book(db,user,'2027-01-09','09:00',now);
  assert.throws(() => book(db,user,'2027-01-10','09:00',now), /tjedni/);
});
test('recurring bookings keep later sessions when one date is cancelled', () => {
  const db = setup();
  db.settings.advanceDays = 4;
  db.blocks.push({day:'2026-12-29',reason:'Blagdan'});
  assert.throws(() => mutate(db,db.users[0],'book',{day,time:'09:00',recurring:true},now), /Nemate pristup/);
  mutate(db,db.users.at(-1),'book',{clientId:'ana',day,time:'09:00',recurring:true},now);
  assert.deepEqual(db.bookings.map(b => b.day),[day,'2026-12-22','2027-01-05']);
  mutate(db,db.users[0],'cancel',{id:db.bookings[0].id},now);
  assert.deepEqual(db.bookings.map(b => b.status),['cancelled','booked','booked']);
  assert.ok(db.series[0].active);
});
test('client snapshot protects private notes, client data and passwords', () => {
  const db = setup();
  db.privateNotes.push({ clientId:'ana',text:'Privatno' });
  db.weights.push({ clientId:'iva',kg:66 });
  book(db,db.users[1],day,'09:00',now);
  const view = snapshot(db,db.users[0],now,new URLSearchParams());
  assert.equal(view.user.password,undefined);
  assert.equal(view.user.recurring,undefined);
  assert.deepEqual(view.series,[]);
  const slots = view.days.find(item => item.day === day).slots;
  const emptySlot = slots.find(slot => slot.time === '08:30');
  const occupiedSlot = slots.find(slot => slot.time === '09:00');
  assert.equal(occupiedSlot.count,undefined);
  assert.deepEqual(occupiedSlot,{...emptySlot,time:'09:00'});
  assert.deepEqual(view.users,[]);
  assert.deepEqual(view.privateNotes,[]);
  assert.deepEqual(view.weights,[]);
  assert.throws(() => mutate(db,db.users[0],'settings',{},now), /administratoru/);
});
test('bookings stay in place as trainer coverage is removed and restored', () => {
  const db = setup();
  const trainer = db.users.at(-1);
  const booking = book(db,db.users[0],day,'09:00',now);
  mutate(db,trainer,'availability',{trainerId:trainer.id,day,windows:[]},now);
  assert.equal(booking.trainerId,null);
  assert.equal(booking.status,'booked');
  mutate(db,trainer,'availability',{trainerId:trainer.id,day,reset:true},now);
  assert.equal(booking.trainerId,trainer.id);
  db.users.push({ id:'zamjena', role:'trainer' });
  db.availability.zamjena = { [day]:[['08:30','10:00']] };
  mutate(db,trainer,'availability',{trainerId:trainer.id,day,windows:[]},now);
  assert.equal(booking.trainerId,'zamjena');
});
test('an administrator can remove a trainer and keep future and past bookings', () => {
  const db = setup();
  const trainer = db.users.at(-1);
  const admin = {id:'admin',role:'admin'};
  db.users.push(admin);
  const past = book(db,db.users[0],'2026-12-12','09:00',{day:'2026-12-11',time:'09:00'});
  const booking = book(db,db.users[0],day,'09:00',now);
  assert.throws(() => mutate(db,trainer,'trainer-remove',{id:trainer.id},now),{status:403});
  assert.throws(() => mutate(db,admin,'trainer-remove',{id:db.users[0].id},now),{status:404});
  mutate(db,admin,'trainer-remove',{id:trainer.id},now);
  assert.equal(db.users.some(account => account.id === trainer.id),false);
  assert.equal(db.availability[trainer.id],undefined);
  assert.equal(booking.trainerId,null);
  assert.equal(booking.status,'booked');
  assert.equal(past.trainerId,trainer.id);
});
test('default shift hours, date exceptions, and staff-only notices', () => {
  const db = seed();
  const admin = db.users.find(u => u.role === 'admin');
  const client = db.users.find(u => u.role === 'client');
  const monday = '2026-12-14';
  assert.equal(availability(db,monday,'07:00').open,true);
  assert.equal(availability(db,monday,'20:30').open,true);
  assert.equal(availability(db,monday,'21:00').open,false);
  assert.equal(availability(db,day,'13:30').open,false);
  assert.equal(availability(db,day,'14:00').open,true);
  assert.equal(availability(db,day,'21:00').open,true);
  assert.equal(availability(db,'2026-12-19','10:00').open,false);
  mutate(db,admin,'studio-date',{day:monday,windows:[['08:00','13:00']],last:'11:30'},now);
  mutate(db,admin,'staff-notice',{day:monday,text:'Oprema stiže ujutro.'},now);
  assert.equal(availability(db,monday,'07:00').open,false);
  assert.equal(availability(db,monday,'11:30').open,true);
  assert.equal(availability(db,monday,'12:00').open,false);
  assert.throws(() => mutate(db,client,'staff-notice',{day:monday,text:'Test'},now), /administratoru/);
  const staffState = snapshot(db,admin,now,new URLSearchParams());
  const clientState = snapshot(db,client,now,new URLSearchParams());
  assert.equal(staffState.days[0].note,'Oprema stiže ujutro.');
  assert.ok(staffState.days[0].shifts.length >= 2);
  assert.equal(clientState.days[0].note,undefined);
  assert.deepEqual(clientState.staffNotices,{});
  mutate(db,admin,'studio-date',{day:monday,remove:true},now);
  assert.equal(availability(db,monday,'07:00').open,true);
});
test('active client removal requires an administrator and archives reservations without a late charge', () => {
  const db = setup();
  const client = db.users[0];
  const trainer = db.users.at(-1);
  const admin = { id:'admin', role:'admin' };
  db.users.push(admin);
  const booking = book(db,client,day,'09:00',now);
  book(db,db.users[1],day,'09:00',now);
  mutate(db,db.users[2],'wait',{day,time:'09:00'},now);
  db.weights.push({clientId:client.id,kg:68});
  assert.throws(() => mutate(db,client,'client-remove',{id:client.id},now), /Nemate pristup/);
  mutate(db,trainer,'client-remove',{id:client.id},now);
  let requestId = client.deletionRequest.id;
  assert.equal(booking.status,'booked');
  assert.ok(db.notifications.some(n => n.clientId === admin.id && n.key.endsWith(requestId)));
  assert.equal(snapshot(db,client,now,new URLSearchParams()).user.deletionRequest,undefined);
  assert.throws(() => mutate(db,trainer,'client-remove-decision',{id:client.id,requestId,decision:'approve'},now), /administratoru/);
  mutate(db,admin,'client-remove-decision',{id:client.id,requestId,decision:'reject'},now);
  assert.equal(client.deletionRequest,undefined);
  assert.equal(booking.status,'booked');
  mutate(db,trainer,'client-remove',{id:client.id},now);
  assert.throws(() => mutate(db,admin,'client-remove-decision',{id:client.id,requestId,decision:'approve'},now), /više nije otvoren/);
  requestId = client.deletionRequest.id;
  const late = {day:'2026-12-14',time:'21:30'};
  mutate(db,admin,'client-remove-decision',{id:client.id,requestId,decision:'approve'},late);
  assert.equal(client.deletedAt,late.day);
  assert.equal(booking.status,'cancelled');
  assert.ok(db.notifications.some(n => n.clientId === 'toni' && n.key.startsWith('wait:')));
  const staffState = snapshot(db,trainer,late,new URLSearchParams());
  assert.ok(!staffState.users.some(u => u.id === client.id));
  assert.ok(!staffState.weights.some(w => w.clientId === client.id));
  assert.ok(db.weights.some(w => w.clientId === client.id));
  mutate(db,admin,'client-restore',{id:client.id},late);
  assert.equal(client.deletedAt,undefined);
  assert.equal(booking.status,'cancelled');
  mutate(db,trainer,'client-remove',{id:client.id},{day:'2027-01-09',time:'09:00'});
  assert.equal(client.deletedAt,'2027-01-09');
  assert.equal(client.deletionRequest,undefined);
});
test('local HTTP prototype supports all roles and persists accounts and training feedback', async () => {
  const dir = await mkdtemp(join(tmpdir(),'forma-test-'));
  let child;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child,'exit');
    child.kill();
    await exited;
  }
  async function start() {
    child = spawn(process.execPath,['test-support/start-local.js'],{
      env:{ ...process.env, FORMA_PORT:'0', FORMA_DATA_DIR:dir }, stdio:['ignore','pipe','inherit']
    });
    const output = await Promise.race([
      once(child.stdout,'data').then(([chunk]) => chunk.toString()),
      once(child,'exit').then(([code]) => { throw new Error('Server exited: ' + code); })
    ]);
    return output.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  }
  try {
    let host = await start();
    async function request(url, body, session) {
      return fetch(host + url,{
        method:body ? 'POST' : 'GET',
        headers:{ ...(body ? {'Content-Type':'application/json'} : {}), ...(session ? {Cookie:session} : {}) },
        body:body ? JSON.stringify(body) : undefined
      });
    }
    async function login(username, password = 'Forma123!') {
      const result = await request('/api/login',{username,password});
      assert.equal(result.status,200);
      return result.headers.get('set-cookie').split(';')[0];
    }
    assert.equal((await request('/')).status,200);
    assert.equal((await request('/api/state')).status,401);
    const client = await login('ana');
    const trainer = await login('trener');
    const admin = await login('admin');
    for (const [session,role] of [[client,'client'],[trainer,'trainer'],[admin,'admin']]) {
      const result = await request('/api/state',null,session);
      assert.equal((await result.json()).user.role,role);
    }
    assert.equal((await request('/api/settings',{},client)).status,403);
    function trainerAccount(username,password) {
      return request('/api/account',{
        role:'trainer',first:'Ivo',last:'Knez',username,password,
        email:username+'@example.test',phone:'098 555 0111'
      },admin);
    }
    const longPassword = ' č'.repeat(300) + ' ';
    assert.equal((await trainerAccount('ivo.test','a')).status,200);
    assert.equal((await trainerAccount('duga.lozinka',longPassword)).status,200);
    assert.equal((await trainerAccount('peti.trener','p')).status,200);
    assert.equal((await trainerAccount('sesti.trener','s')).status,409);
    const adminState = await (await request('/api/state',null,admin)).json();
    const trainerId = adminState.users.find(user => user.username === 'peti.trener').id;
    assert.equal((await request('/api/block-account',{id:trainerId,blocked:true},admin)).status,200);
    assert.equal((await trainerAccount('sesti.trener','s')).status,200);
    assert.equal((await request('/api/block-account',{id:trainerId,blocked:false},admin)).status,409);
    assert.equal((await request('/api/message',{clientId:'ana',text:'Stara opcija.'},trainer)).status,404);
    const state = await (await request('/api/state',null,client)).json();
    const completed = state.bookings.find(b => b.status === 'attended');
    assert.equal((await request('/api/feedback',{id:completed.id,text:'Osjećala sam se dobro.'},client)).status,200);
    assert.equal((await request('/api/feedback',{id:completed.id,text:'Duplikat.'},client)).status,409);
    assert.equal((await request('/api/feedback',{id:completed.id,text:'Odgovor trenera.'},trainer)).status,403);
    await stop();
    host = await start();
    const removedTrainerSession = await login('ivo.test','a');
    await login('duga.lozinka',longPassword);
    const current = await login('trener');
    const updated = await (await request('/api/state',null,current)).json();
    assert.ok(updated.feedback.some(item => item.text === 'Osjećala sam se dobro.'));
    assert.equal(updated.messages,undefined);
    const restoredAdmin = await login('admin');
    const activeTrainerId = adminState.users.find(user => user.username === 'ivo.test').id;
    assert.equal((await request('/api/trainer-remove',{id:activeTrainerId},current)).status,403);
    assert.equal((await request('/api/trainer-remove',{id:activeTrainerId},restoredAdmin)).status,200);
    assert.equal((await request('/api/state',null,removedTrainerSession)).status,401);
    assert.equal((await request('/api/login',{username:'ivo.test',password:'a'})).status,401);
    const clientSession = await login('ana');
    assert.equal((await request('/api/client-remove',{id:'ana'},restoredAdmin)).status,200);
    assert.equal((await request('/api/state',null,clientSession)).status,401);
    assert.equal((await request('/api/login',{username:'ana',password:'Forma123!'})).status,403);
    assert.equal((await request('/api/client-restore',{id:'ana'},restoredAdmin)).status,200);
    assert.equal((await request('/api/state',null,clientSession)).status,401);
    await login('ana');
  } finally {
    await stop();
    await rm(dir,{recursive:true,force:true});
  }
});
