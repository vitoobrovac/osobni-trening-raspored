import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const id = () => randomUUID();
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
export function monthEnd(day) {
  const [year, month, number] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(number, last))).toISOString().slice(0, 10);
}
export const min = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const hhmm = value => String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
export const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
export const validTime = time => typeof time === 'string' && /^([01]\d|2[0-3]):(00|30)$/.test(time);
export const cap = plan => plan === 2 ? 9 : 13;
export const live = booking => ['booked', 'attended', 'missed'].includes(booking.status);
const charged = booking => live(booking) || booking.status === 'late';
export const activeOn = (membership, day) => membership.start <= day && day < membership.end;
export const isPast = (day, time, now) => day < now.day || (day === now.day && time <= now.time);
export const isLate = (day, now) => now.day > shift(day, -1) || (now.day === shift(day, -1) && now.time >= '21:00');
export const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function passwordMatches(password, saved) {
  const [salt, hash] = saved.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}
export function membershipUsage(db, membership, day) {
  const start = monday(day);
  const bookings = db.bookings.filter(b => b.membershipId === membership.id && charged(b));
  const weekly = db.bookings.filter(b => b.clientId === membership.clientId && charged(b) && b.day >= start && b.day < shift(start, 7));
  return { week: Math.max(0, membership.plan - weekly.length), total: Math.max(0, cap(membership.plan) - bookings.length) };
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
export function availability(db, day, time) {
  const trainers = coverage(db, day, time);
  const blocked = db.blocks.find(b => b.day === day && (!b.time || b.time === time));
  const { windows, last } = studioHours(db, day);
  const count = db.bookings.filter(b => b.day === day && b.time === time && live(b)).length;
  return { count, trainers, open: Boolean(trainers.length && within(time, windows) && (!last || time <= last) && !blocked), blocked: blocked?.reason || '' };
}
export function book(db, client, day, time, now, options = {}) {
  if (!validDay(day) || !validTime(time) || time > '23:00') fail('Odaberite ispravan datum i vrijeme.');
  if (client.blocked && !options.override) fail('Korisnički račun je blokiran.');
  if (isPast(day, time, now)) fail('Termin je već prošao.');
  if (day > shift(now.day, db.settings.advanceDays) && !options.override && !options.seriesContinuation) fail('Termin još nije otvoren za rezervaciju.');
  const slot = availability(db, day, time);
  if (!slot.open && !options.override) fail('Termin nije dostupan.');
  if (slot.count >= 2) fail('Termin je popunjen.');
  if (db.bookings.some(b => b.clientId === client.id && b.day === day && live(b) && overlaps(b.time, time))) fail('Ovaj se termin preklapa s postojećim treningom.');
  const membership = db.memberships.find(m => m.clientId === client.id && activeOn(m, day));
  if (!membership && !options.override) fail('Za taj datum nemate aktivnu članarinu.');
  if (membership && !options.override) {
    const usage = membershipUsage(db, membership, day);
    if (!usage.week) fail('Iskoristili ste tjedni broj treninga.');
    if (!usage.total) fail('Iskoristili ste sve treninge iz članarine.');
  }
  const load = trainer => db.bookings.filter(b => b.trainerId === trainer.id && b.day === day && live(b) && overlaps(b.time, time)).length;
  const trainer = [...slot.trainers].sort((a, b) => load(a) - load(b))[0];
  const booking = { id: id(), clientId: client.id, trainerId: trainer?.id ?? null, membershipId: membership?.id ?? null,
    day, time, status: 'booked', seriesId: options.seriesId ?? null, override: Boolean(options.override) };
  db.bookings.push(booking);
  db.waitlist = db.waitlist.filter(w => w.clientId !== client.id || w.day !== day || w.time !== time);
  return booking;
}
export function notify(db, clientId, key, message) {
  if (!db.notifications.some(n => n.clientId === clientId && n.key === key)) {
    db.notifications.push({ id: id(), clientId, key, message, read: false, created: new Date().toISOString() });
  }
}
export function notifyWaitlist(db, day, time, now, eventId = id()) {
  const slot = availability(db, day, time);
  if (!slot.open || slot.count >= 2 || isPast(day, time, now)) return;
  for (const waiter of db.waitlist.filter(w => w.day === day && w.time === time)) {
    notify(db, waiter.clientId, 'wait:' + eventId, `Oslobodilo se mjesto za trening ${displayDate(day)} u ${time}. Otvorite raspored za rezervaciju.`);
  }
}
export function cancel(db, booking, now, free = false) {
  if (booking.status !== 'booked' || isPast(booking.day, booking.time, now)) fail('Ovaj se termin više ne može otkazati.');
  const wasFull = db.bookings.filter(b => b.day === booking.day && b.time === booking.time && live(b)).length >= 2;
  booking.status = !free && isLate(booking.day, now) ? 'late' : 'cancelled';
  if (wasFull) notifyWaitlist(db, booking.day, booking.time, now, booking.id);
}
export function reminders(db, now) {
  const archived = new Set(db.users.filter(u => u.deletedAt).map(u => u.id));
  for (const membership of db.memberships) {
    if (!archived.has(membership.clientId) && activeOn(membership, now.day) && membership.end <= shift(now.day, 3)) {
      notify(db, membership.clientId, 'expiry:' + membership.id, 'Članarina uskoro istječe. Javite se centru za obnovu.');
    }
  }
  for (const booking of db.bookings) {
    if (booking.status === 'booked' && booking.day === shift(now.day, 1)) {
      notify(db, booking.clientId, 'reminder:' + booking.id, `Podsjetnik: sutra imate trening u ${booking.time}.`);
    }
  }
}

