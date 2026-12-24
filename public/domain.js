export const id = () => globalThis.crypto.randomUUID();
export const zone = 'Europe/Zagreb';
export function localNow(date = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return { day: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` };
}
export function shift(day, count) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export function weekday(day) {
  return (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
}
export const monday = day => shift(day, -weekday(day));
export const visibleWeek = day => weekday(day) === 6 ? shift(day, 1) : monday(day);
export const displayDate = day => day.split('-').reverse().join('/');
export function monthEnd(day, months = 1) {
  const [year, month, number] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month + months - 1, Math.min(number, last))).toISOString().slice(0, 10);
}
export const min = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const hhmm = value => String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
export const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
export const validTime = time => typeof time === 'string' && /^([01]\d|2[0-3]):(00|30)$/.test(time);
export const cap = plan => plan === 2 ? 9 : 13;
export const isStandardMembership = membership => !membership?.membershipType || membership.membershipType === 'standard';
export const membershipLimit = membership => isStandardMembership(membership) ? cap(membership.plan) : membership.membershipType === 'pack10' ? 10 : 1;
export const live = booking => ['booked', 'attended', 'missed'].includes(booking.status);
export const charged = booking => live(booking) || booking.status === 'late';
export const activeOn = (membership, day) => membership.start <= day && day < membership.end;
export const membershipForDay = (db,clientId,day) => db.memberships.filter(m => m.clientId === clientId && activeOn(m,day)).reverse()
  .sort((a,b) => b.start.localeCompare(a.start))[0];
export function bookingDateAllowed(db,client,day,now,{staff = false} = {}) {
  const end = staff ? shift(now.day,db.settings.advanceDays) : shift(monday(now.day),13);
  return day <= end || Boolean(client.recurring && membershipForDay(db,client.id,day));
}
export const pausedOn = (membership, day) => (membership.pauses || []).some(p => p.start <= day && day < p.end);
export const isPast = (day, time, now) => day < now.day || (day === now.day && time <= now.time);
export const isLate = (day, now) => now.day > shift(day, -1) || (now.day === shift(day, -1) && now.time >= '21:00');
export const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

export function whatsappPhone(phone) {
  const compact = String(phone ?? '').replace(/[\s().-]/g,'');
  const international = compact.replace(/^00/,'+').replace(/^0(?=\d)/,'+385');
  return /^\+[1-9]\d{6,14}$/.test(international) ? international : null;
}

export const whatsappOptedIn = user => Boolean(user.whatsappConsent &&
  user.whatsappConsent.phone === whatsappPhone(user.phone));
export function membershipUsage(db, membership, day) {
  const start = monday(day);
  const bookings = db.bookings.filter(b => b.membershipId === membership.id && charged(b));
  const total = Math.max(0,membershipLimit(membership)-bookings.length);
  if (!isStandardMembership(membership)) return {week:null,total};
  const flexibleIds = new Set(db.memberships.filter(m => m.clientId === membership.clientId && !isStandardMembership(m)).map(m => m.id));
  const weekly = db.bookings.filter(b => b.clientId === membership.clientId && charged(b) && !flexibleIds.has(b.membershipId) && b.day >= start && b.day < shift(start, 7));
  return { week: Math.max(0, membership.plan - weekly.length), total };
}
export function coverage(db, day, time) {
  const start = min(time);
  return db.users.filter(trainer => {
    if (trainer.role !== 'trainer' || trainer.blocked) return false;
    const windows = trainerHours(db, trainer.id, day);
    return windows.some(([from, to]) => min(from) <= start && min(to) >= start + 60);
  });
}
export const trainerHours = (db, trainerId, day) => db.availability[trainerId]?.[day] ?? db.availability[trainerId]?.weekly?.[weekday(day)] ?? [];
export function studioHours(db, day) {
  return db.settings.dates?.[day] ?? { windows: db.settings.hours[weekday(day)] || [], last: db.settings.lastStarts?.[weekday(day)] || '' };
}
const within = (time, windows) => windows.some(([from, to]) => min(from) <= min(time) && min(to) >= min(time) + 60);
const overlaps = (a, b) => Math.abs(min(a) - min(b)) < 60;
export const blockMatchesDay = (block,day) => block.weekly === true && block.time ? day >= block.day && weekday(day) === weekday(block.day) : block.day === day;
export function availability(db, day, time) {
  const trainers = coverage(db, day, time);
  const restrictions = db.blocks.filter(b => blockMatchesDay(b,day) && (!b.time || b.time === time));
  const blocked = restrictions.find(b => !b.time || b.capacity !== 1);
  const capacity = blocked ? 0 : restrictions.length ? 1 : 2;
  const { windows, last } = studioHours(db, day);
  const count = db.bookings.filter(b => b.day === day && b.time === time && live(b)).length;
  return { count, capacity, trainers, open: within(time, windows) && (!last || time <= last) && capacity > 0, blocked: blocked?.reason || '' };
}
export function trainerFor(db, day, time, trainers = coverage(db,day,time)) {
  const load = trainer => db.bookings.filter(b => b.trainerId === trainer.id && b.day === day && live(b) && overlaps(b.time,time)).length;
  return [...trainers].sort((a,b) => load(a) - load(b))[0]?.id ?? null;
}
export function book(db, client, day, time, now, options = {}) {
  if (!validDay(day) || !validTime(time) || time > '23:00') fail('Odaberite ispravan datum i vrijeme.');
  if (client.blocked && !options.override) fail('Korisnički račun je blokiran.');
  if (isPast(day, time, now)) fail('Termin je već prošao.');
  const membership = membershipForDay(db,client.id,day);
  if (!membership) fail('Za taj datum nemate aktivnu članarinu.');
  if (!bookingDateAllowed(db,client,day,now,{staff:options.staff === true}) && !options.override && !options.seriesContinuation) fail('Termin još nije otvoren za rezervaciju.');
  const slot = availability(db, day, time);
  if (!slot.open && !options.override) fail('Termin nije dostupan.');
  if (!slot.capacity) fail('Termin nije dostupan.');
  if (slot.count >= slot.capacity) fail('Termin je popunjen.');
  if (db.bookings.some(b => b.clientId === client.id && b.day === day && live(b) && overlaps(b.time, time))) fail('Ovaj se termin preklapa s postojećim treningom.');
  if (membership.paid !== true) fail(membership.membershipType === 'trial' ? 'Administrator još nije odobrio probni trening.' : 'Administrator još nije potvrdio uplatu članarine.');
  if (pausedOn(membership, day)) fail('Za taj datum imate najavljenu pauzu.');
  {
    const usage = membershipUsage(db, membership, day);
    if (usage.week === 0) fail('Iskoristili ste tjedni broj treninga.');
    if (!usage.total) fail('Iskoristili ste sve treninge iz članarine.');
  }
  const booking = { id: id(), clientId: client.id, trainerId: trainerFor(db,day,time,slot.trainers), membershipId: membership?.id ?? null,
    day, time, status: 'booked', seriesId: options.seriesId ?? null, override: Boolean(options.override) };
  db.bookings.push(booking);
  db.waitlist = db.waitlist.filter(w => w.clientId !== client.id || !matchesWait(w,day,time));
  return booking;
}
export function notify(db, clientId, key, message, details = {}) {
  if (!db.notifications.some(n => n.clientId === clientId && n.key === key)) {
    db.notifications.push({ id: id(), clientId, key, message, read: false, created: new Date().toISOString(), ...details });
  }
}
export const matchesWait = (waiter,day,time) => waiter.day === day && Math.abs(min(waiter.time)-min(time)) <= (waiter.radius || 0);
export function waitTimes(time,radius = 0) {
  const start = Math.max(0,min(time)-radius);
  const end = Math.min(1380,min(time)+radius);
  const times = [];
  for (let value = start; value <= end; value += 30) times.push(hhmm(value));
  return times;
}
export function slotIsFree(db,day,time,now) {
  const slot = availability(db,day,time);
  return slot.open && slot.count < slot.capacity && !isPast(day,time,now);
}
export function notifyWaitlist(db, day, time, now, eventId = id()) {
  if (!slotIsFree(db,day,time,now)) return;
  for (const waiter of db.waitlist.filter(w => matchesWait(w,day,time))) {
    const client = db.users.find(u => u.id === waiter.clientId);
    if (!client || !bookingDateAllowed(db,client,day,now)) continue;
    if (db.bookings.some(b => b.clientId === waiter.clientId && b.day === day && b.time === time && live(b))) continue;
    notify(db, waiter.clientId, 'wait:' + eventId, `Oslobodilo se mjesto za trening ${displayDate(day)} u ${time}. Otvorite raspored za rezervaciju ili promjenu termina.`,
      {kind:'slot-available',day,time});
  }
}
export function unavailableWatchedSlots(db,now,day) {
  const watched = new Map();
  for (const waiter of db.waitlist) {
    if (day && waiter.day !== day) continue;
    for (const time of waitTimes(waiter.time,waiter.radius)) {
      if (!isPast(waiter.day,time,now) && !slotIsFree(db,waiter.day,time,now)) {
        watched.set(waiter.day + 'T' + time,{day:waiter.day,time});
      }
    }
  }
  return [...watched.values()];
}
export function notifyOpenedWatchedSlots(db,slots,now) {
  for (const slot of slots) notifyWaitlist(db,slot.day,slot.time,now);
}
export function cancel(db, booking, now, free = false) {
  if (booking.status !== 'booked' || isPast(booking.day, booking.time, now)) fail('Ovaj se termin više ne može otkazati.');
  const slot = availability(db,booking.day,booking.time);
  const wasFull = slot.count >= slot.capacity;
  booking.status = !free && isLate(booking.day, now) ? 'late' : 'cancelled';
  if (wasFull) notifyWaitlist(db, booking.day, booking.time, now, booking.id);
}
export function membershipHistory(db, clientId) {
  return db.memberships.filter(m => m.clientId === clientId).sort((a,b) => a.start.localeCompare(b.start));
}
export function loyaltyBefore(db, membership) {
  if (!isStandardMembership(membership)) return 0;
  let end = membership.start;
  let count = 0;
  for (const m of membershipHistory(db,membership.clientId).filter(m => m.start < membership.start).reverse()) {
    if (m.end !== end || m.paid !== true || !isStandardMembership(m)) break;
    count++;
    end = m.start;
  }
  return count;
}
export function discountFor(db, membership) {
  const streak = loyaltyBefore(db,membership);
  return streak === 3 ? 5 : streak === 6 ? 10 : 0;
}
export function announcePause(db, client, start, duration, now) {
  if (!validDay(start) || start <= now.day || ![7,14].includes(duration)) fail('Najavite pauzu od 7 ili 14 dana, najmanje dan unaprijed.');
  const history = membershipHistory(db,client.id);
  const index = history.indexOf(membershipForDay(db,client.id,start));
  const membership = history[index];
  if (membership?.paid !== true) fail('Za početak pauze potrebna je plaćena članarina.');
  if (!isStandardMembership(membership)) fail('Pauza je dostupna za standardnu mjesečnu članarinu.');
  const end = shift(start,duration);
  const existingPauses = history.flatMap(m => m.pauses || []);
  if (existingPauses.some(p => p.start < end && p.end > start)) fail('Pauza se preklapa s već najavljenom pauzom.');
  const pausedDays = [...existingPauses,{start,end}].flatMap(p => {
    const days = [];
    for (let day = p.start; day < p.end; day = shift(day,1)) days.push(day);
    return days;
  }).sort();
  for (const [i,day] of pausedDays.entries()) {
    if (pausedDays[i+14] && pausedDays[i+14] < monthEnd(day,3)) fail('U tri mjeseca možete koristiti ukupno najviše 14 dana pauze.');
  }
  let firstCycle = index;
  while (firstCycle > 0 && isStandardMembership(history[firstCycle-1]) && history[firstCycle-1].end === history[firstCycle].start) firstCycle--;
  let lastCycle = index;
  while (lastCycle+1 < history.length && isStandardMembership(history[lastCycle+1]) && history[lastCycle].end === history[lastCycle+1].start) lastCycle++;
  for (let first = Math.max(firstCycle,index-2); first <= index; first++) {
    const used = history.slice(first,Math.min(first+3,lastCycle+1)).flatMap(m => m.pauses || []).reduce((total,p) => total + p.days,0);
    if (used + duration > 14) fail('U tri članarine možete koristiti ukupno najviše 14 dana pauze.');
  }
  const pause = {id:id(),start,end,days:duration,announced:now.day};
  const updates = [{membership,start:membership.start,end:shift(membership.end,duration)}];
  let previous = updates[0];
  for (const next of history.slice(index+1)) {
    if (next.start >= previous.end) break;
    const days = Math.round((Date.parse(previous.end)-Date.parse(next.start))/86400000);
    const update = {membership:next,start:shift(next.start,days),end:shift(next.end,days)};
    if (next.pauses?.some(p => p.start < update.start || p.end > update.end)) fail('Obratite se centru radi usklađivanja već najavljenih pauza.');
    updates.push(update);
    previous = update;
  }
  (membership.pauses ||= []).push(pause);
  for (const update of updates) {
    update.membership.start = update.start;
    update.membership.end = update.end;
  }
  for (const booking of db.bookings.filter(b => b.clientId === client.id && b.status === 'booked' && !isPast(b.day,b.time,now))) {
    const cycle = history.find(m => m.id === booking.membershipId);
    if ((start <= booking.day && booking.day < end) || (cycle && !activeOn(cycle,booking.day))) cancel(db,booking,now,true);
  }
  db.waitlist = db.waitlist.filter(w => w.clientId !== client.id || w.day < start || w.day >= end);
  for (const admin of db.users.filter(u => u.role === 'admin' && !u.blocked)) {
    notify(db,admin.id,'pause:' + pause.id,`${client.first} ${client.last} najavljuje pauzu ${displayDate(start)} – ${displayDate(shift(end,-1))}.`);
  }
}
export function nextWeekMissing(db, now) {
  const week = shift(monday(now.day),7);
  const last = shift(week,6);
  if (weekday(now.day) < 5 || (weekday(now.day) === 5 && now.time < '08:00')) return [];
  return db.users.filter(u => u.role === 'client' && !u.blocked && !u.deletedAt &&
    db.memberships.some(m => m.clientId === u.id && isStandardMembership(m) && m.paid === true && m.start <= last && m.end > week &&
      !(m.pauses || []).some(p => p.start <= last && p.end > week)) &&
    !db.bookings.some(b => b.clientId === u.id && b.status === 'booked' && b.day >= week && b.day <= last));
}
export function reminders(db, now) {
  const nextWeek = shift(monday(now.day),7);
  for (const client of nextWeekMissing(db,now)) {
    for (const admin of db.users.filter(u => u.role === 'admin' && !u.blocked)) {
      notify(db,admin.id,`weekly:${nextWeek}:${client.id}`,`${client.first} ${client.last} još nije rezervirao/la trening za tjedan od ${displayDate(nextWeek)}.`);
    }
  }
  for (const membership of db.memberships) {
    if (!isStandardMembership(membership) || membership.paid !== true || !activeOn(membership,now.day)) continue;
    const streak = loyaltyBefore(db,membership)+1;
    const discount = streak === 3 ? 5 : streak === 6 ? 10 : 0;
    if (!discount) continue;
    const client = db.users.find(u => u.id === membership.clientId && !u.deletedAt);
    if (!client) continue;
    notify(db,client.id,'loyalty:' + membership.id,`Na sljedeću članarinu ostvarujete ${discount}% popusta na vjernost!`);
    for (const admin of db.users.filter(u => u.role === 'admin' && !u.blocked)) {
      notify(db,admin.id,'loyalty:' + membership.id,`${client.first} ${client.last} ostvaruje ${discount}% popusta na sljedeću članarinu.`);
    }
  }
  const archived = new Set(db.users.filter(u => u.deletedAt).map(u => u.id));
  for (const membership of db.memberships) {
    if (!archived.has(membership.clientId) && activeOn(membership, now.day) &&
      membershipForDay(db,membership.clientId,now.day)?.id === membership.id && membership.end <= shift(now.day, 3)) {
      notify(db, membership.clientId, 'expiry:' + membership.id, 'Članarina uskoro istječe. Javite se centru za obnovu.');
    }
  }
  for (const booking of db.bookings) {
    if (booking.status === 'booked' && booking.day === shift(now.day, 1)) {
      notify(db, booking.clientId, 'reminder:' + booking.id, `Podsjetnik: sutra imate trening u ${booking.time}.`);
    }
  }
}
