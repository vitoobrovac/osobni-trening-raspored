import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { activeOn, availability, book, cancel, isLate, localNow, membershipUsage, monthEnd, visibleWeek, reminders, discountFor, shift, trainerHours } from '../lib/domain.js';
import { encodeStudioConfig, readConfig } from '../public/firestore-config.js';
import { mutate, snapshot } from '../lib/api.js';
import { seed } from '../test-support/seed.js';

const day = '2026-12-15';
const now = { day:'2026-12-13', time:'17:00' };
function setup() {
  const users = ['ana','iva','toni','maja','josip'].map(id => ({
    id, role:'client', username:id, password:'private', recurring:true
  }));
  const trainer = { id:'trener', role:'trainer', password:'private' };
  const membership = client => ({ id:'m-' + client.id, clientId:client.id, start:'2026-12-09', end:'2027-01-09', plan:2, paid:true });
  const hours = Array.from({ length:7 }, () => [['08:00','14:00']]);
  return {
    users:[...users, trainer], settings:{ hours, advanceDays:42 },
    availability:{ trener:{ weekly:hours.map(() => [['08:00','11:30'],['12:00','14:00']]) } },
    memberships:users.map(membership), blocks:[], bookings:[], waitlist:[], notifications:[], series:[],
    feedback:[], weights:[], privateNotes:[]
  };
}
test('trainers and admins can record payment when adding or editing a client', () => {
  const db = setup();
  const trainer = db.users.at(-1);
  const admin = {id:'admin',role:'admin'};
  const details = {role:'client',username:'novi',first:'Ivo',last:'Test',email:'ivo@example.test',phone:'123',
    password:'test',birth:'1990-01-01',initial:65,plan:2,start:now.day};
  mutate(db,trainer,'account',{...details,paid:true},now);
  const client = db.users.find(u => u.username === details.username);
  const membership = db.memberships.find(m => m.clientId === client.id);
  assert.equal(membership.paid,true);
  assert.equal(membership.paymentChangedBy,trainer.id);
  const booking = book(db,client,day,'09:00',now);
  const edit = {...details,id:client.id,paymentMembershipId:membership.id};
  delete edit.password;
  mutate(db,admin,'account',{...edit,first:'Ivan'},now);
  assert.equal(membership.paid,true);
  assert.throws(() => mutate(db,trainer,'account',{...edit,paymentMembershipId:'m-ana',paid:false},now),/nije pronađen/);
  mutate(db,admin,'account',{...edit,paid:false},now);
  assert.equal(membership.paid,false);
  assert.equal(booking.status,'cancelled');
  mutate(db,trainer,'account',{...edit,paid:true},now);
  assert.equal(membership.paid,true);
  assert.equal(membership.paymentChangedBy,trainer.id);
});
test('administrator statistics include archived history, separate new clients and renewals, and exclude future starts', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const trainer = db.users.at(-1);
  db.users[1].deletedAt = '2026-12-10';
  db.memberships = [
    {clientId:'ana',id:'old',start:'2026-11-09',end:'2026-12-09',paid:true,plan:2},
    {clientId:'ana',id:'renewed',start:'2026-12-09',end:'2027-01-09',paid:true,plan:2},
    {clientId:'iva',id:'archived',start:'2026-12-01',end:'2027-01-01',paid:true,plan:3},
    {clientId:'toni',id:'unpaid',start:'2026-12-10',end:'2027-01-10',paid:false,plan:3},
    {clientId:'ana',id:'future',start:'2027-01-09',end:'2027-02-09',paid:true,plan:2}
  ];
  const query = new URLSearchParams();
  const stats = snapshot(db,admin,now,query).statistics;
  assert.equal(stats.month.memberships,3);
  assert.equal(stats.month.paid,2);
  assert.equal(stats.month.unpaid,1);
  assert.equal(stats.month.newClients,2);
  assert.equal(stats.month.returningClients,1);
  assert.equal(stats.month.consecutive,1);
  assert.equal(stats.year.memberships,4);
  assert.equal(stats.clients.active,1);
  assert.equal(stats.clients.archived,1);
  assert.equal(stats.clients.streak2,1);
  assert.equal(stats.clients.upcoming,1);
  assert.equal(stats.monthly.length,12);
  assert.deepEqual(stats.monthly.at(-1),{month:'2026-12',...stats.month});
  assert.equal(snapshot(db,trainer,now,query).statistics,undefined);
  assert.equal(snapshot(db,db.users[0],now,query).statistics,undefined);
});
test('new clients, referral sources, paid duration and departure history are recorded for administration', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const trainer = db.users.at(-1);
  mutate(db,admin,'account',{role:'client',first:'Iva',last:'Test',username:'iva.test',email:'iva@example.test',phone:'123',password:'test',birth:'1990-01-01',initial:65,plan:2,start:'2026-12-15',paid:true,referralSource:'Instagram',referralDetail:'Objava'},now);
  const client = db.users.find(u => u.username === 'iva.test');
  assert.equal(client.joinedAt,now.day);
  assert.equal(client.referralSource,'Instagram');
  const query = new URLSearchParams();
  assert.equal(snapshot(db,client,now,query).user.referralSource,undefined);
  assert.equal(snapshot(db,admin,now,query).statistics.month.newClients,6);
  const archiveDay = {day:'2026-12-20',time:'12:00'};
  mutate(db,trainer,'client-remove',{id:client.id,departureReason:'Preseljenje',departureDetail:'Drugi grad'},archiveDay);
  mutate(db,admin,'client-remove-decision',{id:client.id,requestId:client.deletionRequest.id,decision:'approve'},archiveDay);
  const statistics = snapshot(db,admin,archiveDay,query).statistics;
  const profile = statistics.retention.profiles.find(p => p.id === client.id);
  assert.equal(profile.departureReason,'Preseljenje');
  assert.equal(profile.paidMemberships,1);
  assert.equal(profile.paidDays,6);
  assert.equal(statistics.month.departures,1);
  mutate(db,admin,'archived-client-details',{id:client.id,referralSource:'Google / Google Maps',departureReason:'Cijena / financije'},archiveDay);
  assert.equal(client.departures[0].reason,'Cijena / financije');
  mutate(db,admin,'client-restore',{id:client.id},archiveDay);
  assert.equal(snapshot(db,admin,archiveDay,query).statistics.month.departures,1);
  assert.equal(snapshot(db,trainer,archiveDay,query).statistics,undefined);
});
test('Zagreb time, Sunday rollover and one calendar month', () => {
  assert.deepEqual(localNow(new Date('2026-12-13T23:30:00Z')), {day:'2026-12-14',time:'00:30'});
  assert.equal(visibleWeek('2026-12-13'),'2026-12-14');
  assert.equal(visibleWeek(day),'2026-12-14');
  assert.equal(monthEnd('2028-01-31'),'2028-02-29');
  assert.equal(activeOn({start:'2028-01-31',end:'2028-02-29'},'2028-02-29'),false);
});
test('ordinary clients can book through the end of next week and recurring clients through their membership', () => {
  const db = setup();
  const client = db.users[0];
  client.recurring = false;
  const state = snapshot(db,client,now,new URLSearchParams('week=2026-12-21'));
  assert.ok(state.calendarDays.includes('2026-12-20'));
  assert.ok(!state.calendarDays.includes('2026-12-21'));
  assert.equal(state.days[0].slots.find(s => s.time === '09:00').open,false);
  assert.throws(() => book(db,client,'2026-12-21','09:00',now),/još nije otvoren/);
  assert.throws(() => mutate(db,client,'wait',{day:'2026-12-21',time:'09:00',radius:0},now),/nije dostupna/);
  book(db,client,'2026-12-20','09:00',now);
  mutate(db,db.users.at(-1),'book',{clientId:client.id,day:'2026-12-21',time:'09:00'},now);
  client.recurring = true;
  db.settings.advanceDays = 1;
  const recurring = snapshot(db,client,now,new URLSearchParams('month=2027-01-01&week=2027-01-04'));
  assert.ok(recurring.calendarDays.includes('2027-01-08'));
  assert.ok(!recurring.calendarDays.includes('2027-01-09'));
  book(db,client,'2027-01-08','09:00',now);
  assert.throws(() => book(db,client,'2027-01-09','09:00',now),/aktivnu članarinu/);
});
test('trainer can save a temporary weekly schedule and return to the base schedule', () => {
  const db = setup();
  const trainer = db.users.at(-1);
  const admin = {id:'admin',role:'admin'};
  const week = '2026-12-14';
  const base = structuredClone(db.availability[trainer.id].weekly);
  const temporary = structuredClone(base);
  temporary[0] = [['12:00','14:00']];
  temporary[1] = [];
  const future = book(db,db.users[0],shift(week,7),'09:00',now);
  future.trainerId = null;
  assert.throws(() => mutate(db,db.users[0],'availability',{trainerId:trainer.id,week,windows:temporary},now),/pristup/);
  mutate(db,trainer,'availability',{trainerId:trainer.id,week,windows:temporary},now);
  assert.deepEqual(trainerHours(db,trainer.id,week),temporary[0]);
  assert.deepEqual(trainerHours(db,trainer.id,shift(week,1)),[]);
  assert.deepEqual(trainerHours(db,trainer.id,shift(week,7)),base[0]);
  assert.equal(future.trainerId,null);
  assert.deepEqual(db.availability[trainer.id].weekly,base);
  const saved = readConfig(encodeStudioConfig(db));
  assert.deepEqual(saved.availability[trainer.id][week],temporary[0]);
  mutate(db,admin,'availability',{trainerId:trainer.id,week,windows:base},now);
  assert.equal(db.availability[trainer.id][week],undefined);
  assert.equal(db.availability[trainer.id][shift(week,1)],undefined);
  assert.deepEqual(trainerHours(db,trainer.id,week),base[0]);
  assert.throws(() => mutate(db,trainer,'availability',{trainerId:trainer.id,week:'2026-12-01',windows:base},now),/tjedan/);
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
test('administrator can restrict a single start to one client or close it without cancelling bookings', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const trainer = db.users.at(-1);
  const reserve = client => book(db,client,day,'09:00',now);
  const set = capacity => mutate(db,admin,'slot-capacity',{day,time:'09:00',capacity},now);
  assert.throws(() => mutate(db,trainer,'slot-capacity',{day,time:'09:00',capacity:1},now),/administratoru/);
  const first = reserve(db.users[0]);
  set(1);
  assert.equal(availability(db,day,'09:00').capacity,1);
  assert.equal(availability(db,day,'09:30').capacity,2);
  assert.throws(() => reserve(db.users[1]),/popunjen/);
  assert.throws(() => book(db,db.users[1],day,'09:00',now,{override:true}),/popunjen/);
  const clientSlot = snapshot(db,db.users[1],now,new URLSearchParams()).days.find(d => d.day === day).slots.find(s => s.time === '09:00');
  assert.equal(clientSlot.full,true);
  assert.equal(clientSlot.capacity,undefined);
  mutate(db,db.users[1],'wait',{day,time:'09:00'},now);
  set(0);
  assert.equal(first.status,'booked');
  assert.throws(() => reserve(db.users[1]),/dostupan/);
  set(2);
  assert.equal(db.notifications.filter(n => n.clientId === db.users[1].id).length,1);
  const second = reserve(db.users[1]);
  set(1);
  assert.equal(second.status,'booked');
  assert.equal(availability(db,day,'09:00').count,2);
  cancel(db,first,now,true);
  assert.throws(() => reserve(db.users[2]),/popunjen/);
  cancel(db,second,now,true);
  reserve(db.users[2]);
  assert.throws(() => reserve(db.users[3]),/popunjen/);
});
test('weekly slot blocks apply from the chosen date until removed from the calendar or settings', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const next = shift(day,7);
  const later = shift(day,14);
  mutate(db,admin,'slot-capacity',{day,time:'09:00',capacity:0,weekly:true},now);
  assert.equal(availability(db,day,'09:00').capacity,0);
  assert.equal(availability(db,next,'09:00').capacity,0);
  assert.equal(availability(db,later,'09:00').capacity,0);
  assert.equal(availability(db,shift(day,-7),'09:00').capacity,2);
  assert.equal(availability(db,shift(day,1),'09:00').capacity,2);
  assert.equal(availability(db,next,'09:30').capacity,2);
  mutate(db,db.users[0],'wait',{day:next,time:'09:00',radius:0},now);
  mutate(db,admin,'slot-capacity',{day:next,time:'09:00',capacity:2},now);
  assert.equal(availability(db,later,'09:00').capacity,2);
  assert.equal(db.notifications[0].day,next);
  mutate(db,admin,'block-slot',{day,time:'09:30',reason:'Tjedna blokada',weekly:true},now);
  assert.equal(availability(db,next,'09:30').capacity,0);
  mutate(db,admin,'unblock-slot',{id:db.blocks[0].id},now);
  assert.equal(availability(db,later,'09:30').capacity,2);
  assert.throws(() => mutate(db,admin,'block-slot',{day,reason:'Dan',weekly:true},now),/vrijeme/);
});
test('flexible memberships enforce their own validity and session totals without weekly limits', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const [packClient,trialClient,singleClient] = db.users;
  db.memberships = db.memberships.filter(m => ![packClient.id,trialClient.id,singleClient.id].includes(m.clientId));
  mutate(db,admin,'renew',{clientId:packClient.id,membershipType:'pack10',start:day,paid:true},now);
  const pack = db.memberships.at(-1);
  assert.equal(pack.end,'2027-06-15');
  for (let i=0;i<5;i++) {
    book(db,packClient,shift(day,i),'09:00',now);
    book(db,packClient,shift(day,i),'10:00',now);
  }
  assert.deepEqual(membershipUsage(db,pack,day),{week:null,total:0});
  assert.throws(() => book(db,packClient,shift(day,5),'09:00',now),/sve treninge/);
  assert.throws(() => book(db,packClient,pack.end,'09:00',{day:shift(pack.end,-1),time:'08:00'}),/članarinu/);
  assert.throws(() => mutate(db,packClient,'pause',{start:shift(day,1),duration:7},now),/standardnu/);
  const packState = snapshot(db,packClient,{day,time:'08:00'},new URLSearchParams());
  assert.equal(packState.memberships[0].remaining,0);
  assert.equal(packState.days.find(d => d.day === day).weeklyReservationLimited,false);
  assert.equal(packState.days.find(d => d.day === day).membershipReservationLimited,true);

  mutate(db,admin,'renew',{clientId:trialClient.id,membershipType:'trial',start:day,paid:false},now);
  const trial = db.memberships.at(-1);
  assert.throws(() => book(db,trialClient,day,'09:00',now),/odobrio/);
  mutate(db,admin,'payment',{id:trial.id,paid:true},now);
  const trialBooking = book(db,trialClient,day,'08:00',now);
  const oldEnd = trial.end;
  assert.throws(() => book(db,trialClient,day,'11:00',now),/sve treninge/);
  assert.throws(() => mutate(db,admin,'renew',{clientId:trialClient.id,membershipType:'standard',start:day,plan:2,paid:true},now),/preklapaju/);
  const afterTrial = {day,time:'10:00'};
  mutate(db,admin,'renew',{clientId:trialClient.id,membershipType:'standard',start:day,plan:2,paid:true},afterTrial);
  const standard = db.memberships.at(-1);
  assert.equal(trial.end,oldEnd);
  assert.equal(trialBooking.membershipId,trial.id);
  assert.equal(book(db,trialClient,day,'11:00',afterTrial).membershipId,standard.id);
  assert.equal(membershipUsage(db,standard,day).week,1);

  mutate(db,admin,'renew',{clientId:singleClient.id,membershipType:'single',start:day,end:'2026-12-20',paid:true},now);
  const single = db.memberships.at(-1);
  assert.equal(single.end,'2026-12-20');
  book(db,singleClient,day,'12:00',now);
  assert.throws(() => book(db,singleClient,day,'13:00',now),/sve treninge/);
});
test('a time watch notifies the client about openings in the selected range only', () => {
  const db = setup();
  const admin = {id:'admin',role:'admin'};
  const near = book(db,db.users[0],day,'09:30',now);
  book(db,db.users[1],day,'09:30',now);
  const outside = book(db,db.users[2],day,'10:00',now);
  book(db,db.users[3],day,'10:00',now);
  const watcher = db.users[4];
  mutate(db,watcher,'wait',{day,time:'09:00',radius:30},now);
  mutate(db,watcher,'wait',{day,time:'09:00',radius:30},now);
  assert.equal(db.waitlist.length,1);
  cancel(db,outside,now,true);
  assert.equal(db.notifications.length,0);
  cancel(db,near,now,true);
  assert.equal(db.notifications.length,1);
  assert.equal(db.notifications[0].kind,'slot-available');
  assert.equal(db.notifications[0].day,day);
  assert.equal(db.notifications[0].time,'09:30');
  mutate(db,admin,'slot-capacity',{day,time:'08:30',capacity:0},now);
  mutate(db,admin,'slot-capacity',{day,time:'08:30',capacity:2},now);
  assert.equal(db.notifications.length,2);
  assert.equal(db.notifications[1].time,'08:30');
  book(db,watcher,day,'08:30',now);
  assert.equal(db.waitlist.length,0);
});
test('client can switch a future booking to a different day in the same week without exceeding limits', () => {
  const db = setup();
  const client = db.users[0];
  const first = book(db,client,day,'09:00',now);
  const second = book(db,client,'2026-12-16','09:00',now);
  const targetDay = '2026-12-17';
  book(db,db.users[1],targetDay,'09:00',now);
  book(db,db.users[2],targetDay,'09:00',now);
  assert.throws(() => book(db,client,targetDay,'10:00',now),/tjedni/);
  assert.throws(() => mutate(db,client,'reschedule',{id:first.id,day:targetDay,time:'09:00'},now),/popunjen/);
  assert.equal(first.status,'booked');
  mutate(db,client,'reschedule',{id:first.id,day:targetDay,time:'10:00'},now);
  assert.equal(first.status,'cancelled');
  assert.ok(db.bookings.some(b => b.clientId === client.id && b.day === targetDay && b.time === '10:00' && b.status === 'booked'));
  assert.equal(membershipUsage(db,db.memberships[0],targetDay).week,0);
  const late = {day:'2026-12-15',time:'21:00'};
  assert.throws(() => mutate(db,client,'reschedule',{id:second.id,day:targetDay,time:'12:00'},late),/Rok/);
  assert.equal(second.status,'booked');
  mutate(db,client,'reschedule',{id:second.id,time:'10:30'},late);
  assert.equal(second.status,'cancelled');
  assert.equal(membershipUsage(db,db.memberships[0],targetDay).week,0);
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
test('three weekly sessions cannot exceed thirteen per membership', () => {
  const db = setup();
  const user = db.users[0];
  db.memberships[0].plan = 3;
  const dates = ['2026-12-09','2026-12-10','2026-12-11','2026-12-14','2026-12-15','2026-12-16',
    '2026-12-21','2026-12-22','2026-12-23','2026-12-28','2026-12-29','2026-12-30','2027-01-04'];
  for (const date of dates) book(db,user,date,'09:00',{day:'2026-12-08',time:'09:00'});
  assert.throws(() => book(db,user,'2027-01-05','09:00',now),/sve treninge/);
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
test('only admin can confirm payment and booked sessions can move within the same day', () => {
  const db = setup();
  const client = db.users[0];
  const trainer = db.users.at(-1);
  const admin = {id:'admin',role:'admin'};
  db.users.push(admin);
  const membership = db.memberships[0];
  membership.paid = false;
  assert.throws(() => book(db,client,day,'09:00',now,{override:true}),/uplatu/);
  assert.throws(() => mutate(db,trainer,'payment',{id:membership.id,paid:true},now),/administratoru/);
  mutate(db,admin,'payment',{id:membership.id,paid:true},now);
  const booking = book(db,client,day,'09:00',now);
  book(db,client,day,'10:00',now);
  const late = {day,time:'08:00'};
  assert.throws(() => mutate(db,client,'reschedule',{id:booking.id,time:'10:00'},late),/preklapa/);
  assert.equal(booking.status,'booked');
  mutate(db,client,'reschedule',{id:booking.id,time:'12:00'},late);
  assert.equal(booking.status,'cancelled');
  assert.equal(membershipUsage(db,membership,day).week,0);
  assert.equal(membershipUsage(db,membership,day).total,7);
});
test('announced pauses extend membership and keep limits, with two weeks per three cycles', () => {
  const db = setup();
  const client = db.users[0];
  const membership = db.memberships[0];
  const future = {...membership,id:'next',start:membership.end,end:'2027-02-09'};
  db.memberships.push(future);
  const booking = book(db,client,day,'09:00',now);
  assert.throws(() => mutate(db,client,'pause',{start:day,duration:5},now),/7 ili 14/);
  mutate(db,client,'pause',{start:day,duration:7},now);
  assert.equal(booking.status,'cancelled');
  assert.equal(membership.end,'2027-01-16');
  assert.equal(future.start,membership.end);
  assert.throws(() => book(db,client,day,'10:00',now),/pauzu/);
  mutate(db,client,'pause',{start:'2026-12-29',duration:7},now);
  assert.equal(membership.end,'2027-01-23');
  assert.equal(membershipUsage(db,membership,'2027-01-05').total,9);
  assert.throws(() => mutate(db,client,'pause',{start:'2027-01-12',duration:7},now),/14 dana/);
});
test('weekend reminders and loyalty discounts are generated once', () => {
  const db = setup();
  const client = db.users[0];
  const admin = {id:'admin',role:'admin'};
  db.users.push(admin);
  const m = db.memberships[0];
  db.memberships.push({...m,id:'first',start:'2026-10-09',end:'2026-11-09'},
    {...m,id:'second',start:'2026-11-09',end:m.start});
  const saturday = {day:'2026-12-19',time:'08:00'};
  reminders(db,saturday);
  reminders(db,saturday);
  assert.equal(db.notifications.filter(n => n.key === 'loyalty:' + m.id).length,2);
  const fourth = {...m,id:'fourth',start:m.end,end:monthEnd(m.end)};
  assert.equal(discountFor(db,fourth),5);
  db.memberships.push(fourth,{...m,id:'fifth',start:fourth.end,end:monthEnd(fourth.end)},
    {...m,id:'sixth',start:monthEnd(fourth.end),end:monthEnd(fourth.end,2)});
  assert.equal(discountFor(db,{...m,id:'seventh',start:monthEnd(fourth.end,2)}),10);
  const pausedClient = db.users[1];
  const pausedMembership = db.memberships.find(m => m.clientId === pausedClient.id);
  pausedMembership.pauses = [{start:'2026-12-21',end:'2026-12-28',days:7}];
  assert.throws(() => mutate(db,admin,'weekly-reminder',{clientId:pausedClient.id},saturday),/nije na popisu/);
  assert.equal(db.notifications.filter(n => n.key === 'weekly:' + shift(saturday.day,2) + ':' + client.id).length,1);
  mutate(db,admin,'weekly-reminder',{clientId:client.id},saturday);
  mutate(db,admin,'weekly-reminder',{clientId:client.id},saturday);
  assert.equal(db.notifications.filter(n => n.key.startsWith('weekly-reminder:')).length,1);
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
    async function login(username, password = 'Forma123!', maxAge, remember = true) {
      const result = await request('/api/login',{username,password,remember});
      assert.equal(result.status,200);
      const cookie = result.headers.get('set-cookie');
      if (maxAge) assert.match(cookie,new RegExp('Max-Age=' + maxAge + '(?:;|$)'));
      if (!remember) assert.doesNotMatch(cookie,/Max-Age=/);
      return cookie.split(';')[0];
    }
    assert.equal((await request('/')).status,200);
    assert.equal((await request('/api/state')).status,401);
    const client = await login('ana','Forma123!',180*86400);
    const trainer = await login('trener','Forma123!',90*86400);
    const admin = await login('admin','Forma123!',30*86400);
    for (const [session,status] of [[undefined,401],[client,403],[trainer,403]]) {
      assert.equal((await request('/api/statistics.xlsx',null,session)).status,status);
    }
    const report = await request('/api/statistics.xlsx',null,admin);
    assert.equal(report.status,200);
    assert.equal(report.headers.get('content-type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(report.headers.get('content-disposition'),/\.xlsx/);
    const workbook = Buffer.from(await report.arrayBuffer());
    assert.equal(workbook.readUInt32LE(0),0x04034b50);
    assert.ok(workbook.includes(Buffer.from('Klijenti')));
    assert.ok(workbook.includes(Buffer.from('Mjesečno')));
    assert.ok(!workbook.includes(Buffer.from('Forma123!')));
    const temporary = await login('ana','Forma123!',undefined,false);
    const loggedOut = await login('ana');
    assert.equal((await request('/api/logout',{},loggedOut)).status,200);
    assert.equal((await request('/api/state',null,loggedOut)).status,401);
    for (const [session,role] of [[client,'client'],[trainer,'trainer'],[admin,'admin']]) {
      const result = await request('/api/state',null,session);
      assert.equal((await result.json()).user.role,role);
    }
    assert.equal((await request('/api/settings',{},client)).status,403);
    const schedule = await (await request('/api/state',null,admin)).json();
    const week = shift(schedule.week,7);
    const futureSchedule = await (await request('/api/state?week=' + week,null,admin)).json();
    const restrictedDay = futureSchedule.days.find(d => d.slots.some(s => s.open && !s.past && s.capacity === 2));
    const restrictedSlot = restrictedDay.slots.find(s => s.open && !s.past && s.capacity === 2);
    const restriction = {day:restrictedDay.day,time:restrictedSlot.time,capacity:1};
    assert.equal((await request('/api/slot-capacity',restriction,trainer)).status,403);
    assert.equal((await request('/api/slot-capacity',restriction,admin)).status,200);
    const restrictedSchedule = await (await request('/api/state?week=' + week,null,admin)).json();
    assert.equal(restrictedSchedule.days.find(d => d.day === restriction.day).slots.find(s => s.time === restriction.time).capacity,1);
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
    const restoredSchedule = await (await request('/api/state?week=' + week,null,admin)).json();
    assert.equal(restoredSchedule.days.find(d => d.day === restriction.day).slots.find(s => s.time === restriction.time).capacity,1);
    for (const [session,days] of [[client,180],[trainer,90],[admin,30]]) {
      const restored = await request('/api/state',null,session);
      assert.equal(restored.status,200);
      assert.match(restored.headers.get('set-cookie'),new RegExp('Max-Age=' + days*86400 + '(?:;|$)'));
    }
    assert.equal((await request('/api/state',null,temporary)).status,401);
    assert.equal((await request('/api/state',null,loggedOut)).status,401);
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
