import { id, shift, monday, visibleWeek, monthEnd, min, hhmm, validDay, validTime, cap, live,
  activeOn, isPast, isLate, coverage, trainerFor, trainerHours, studioHours, fail, membershipUsage, availability, book, cancel,
  notify, notifyWaitlist } from './domain.js';

const safeUser = ({ password, authVersion, ...user }) => user;
const clientUser = ({ recurring, deletionRequest, ...user }) => safeUser(user);
const clientBooking = ({ seriesId, trainerId, override, ...booking }) => booking;
const feedbackOf = db => [...(db.feedback || []), ...(db.messages || []).filter(item => item.kind === 'feedback' && item.bookingId)];
const trainerLimit = 5;
const activeTrainers = db => db.users.filter(user => user.role === 'trainer' && !user.blocked);
function requireTrainerSpace(db) {
  if (activeTrainers(db).length >= trainerLimit) fail('Dopušteno je najviše pet aktivnih trenera.', 409);
}
const required = (value, label, max = 120) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(`Provjerite polje „${label}”.`);
  return value.trim();
};
const optional = (value, label, max) => value ? required(value, label, max) : '';
const planOf = value => {
  const plan = Number(value);
  if (![2, 3].includes(plan)) fail('Odaberite dva ili tri treninga tjedno.');
  return plan;
};
function windowsOf(value) {
  if (!Array.isArray(value) || value.length > 12) fail('Provjerite radno vrijeme.');
  const windows = value.map(window => {
    if (!Array.isArray(window) || window.length !== 2 || !validTime(window[0]) ||
      !(validTime(window[1]) || window[1] === '24:00') || window[0] >= window[1]) fail('Unesite ispravne vremenske intervale u koracima od 30 minuta.');
    return window;
  }).sort((a, b) => a[0].localeCompare(b[0]));
  if (windows.some((window, i) => i && windows[i - 1][1] > window[0])) fail('Vremenski se intervali preklapaju.');
  return windows;
}
function lastStartOf(value, windows) {
  if (!value) return '';
  if (!validTime(value) || !windows.some(([start,end]) => value >= start && min(value) + 60 <= min(end))) fail('Zadnji početak mora odgovarati radnom vremenu i ostaviti 60 minuta za trening.');
  return value;
}
function memberOf(db, clientId, body) {
  if (!validDay(body.start)) fail('Unesite ispravan početak članarine.');
  const end = monthEnd(body.start);
  if (body.end && body.end !== end) fail('Članarina završava mjesec dana nakon početka.');
  if (db.memberships.some(m => m.clientId === clientId && body.start < m.end && end > m.start)) fail('Datumi se preklapaju s postojećom članarinom.');
  return { id: id(), clientId, start: body.start, end, plan: planOf(body.plan), paid: Boolean(body.paid) };
}
const find = (rows, key, label) => rows.find(row => row.id === key) || fail(label + ' nije pronađen/a.', 404);
const clientOf = (db, key) => find(db.users.filter(u => u.role === 'client' && !u.deletedAt), key, 'Klijent');
function updateTrainerAssignments(db, trainerId, now) {
  for (const booking of db.bookings) {
    if (booking.status !== 'booked' || isPast(booking.day,booking.time,now) ||
      (booking.trainerId && booking.trainerId !== trainerId)) continue;
    const available = coverage(db,booking.day,booking.time);
    if (!booking.trainerId || !available.some(trainer => trainer.id === trainerId)) {
      booking.trainerId = trainerFor(db,booking.day,booking.time,available);
    }
  }
}
function archiveClient(db, client, now) {
  client.deletedAt = now.day;
  client.authVersion = (client.authVersion || 0) + 1;
  delete client.deletionRequest;
  db.waitlist = db.waitlist.filter(w => w.clientId !== client.id);
  for (const booking of db.bookings.filter(b => b.clientId === client.id && b.status === 'booked' && !isPast(b.day,b.time,now))) {
    cancel(db,booking,now,true);
  }
  for (const series of db.series.filter(s => s.clientId === client.id)) series.active = false;
  return 'Klijent je uklonjen s popisa i premješten u arhivu.';
}
const weightOf = value => {
  const kg = Number(value);
  if (!Number.isFinite(kg) || kg < 15 || kg > 500) fail('Unesite težinu od 15 do 500 kg.');
  return kg;
};

export function snapshot(db, user, now, query) {
  const staff = user.role !== 'client';
  const archived = staff ? db.users.filter(u => u.role === 'client' && u.deletedAt) : [];
  const archivedIds = new Set(archived.map(u => u.id));
  const client = row => staff || row.clientId === user.id;
  const currentClient = row => client(row) && !archivedIds.has(row.clientId);
  const visibleBooking = b => ({
    ...b, trainerId: b.trainerId === undefined ? coverage(db, b.day, b.time)[0]?.id ?? null : b.trainerId
  });
  const showBooking = staff ? visibleBooking : clientBooking;
  const week = validDay(query.get('week')) ? monday(query.get('week')) : visibleWeek(now.day);
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = shift(week, index);
    const { windows, last } = studioHours(db,day);
    const targeted = new Set(db.blocks.filter(block => block.day === day && block.time).map(block => block.time));
    const slots = [];
    for (let time = 0; time <= 1380; time += 30) {
      const label = hhmm(time);
      const slot = availability(db, day, label);
      const bookings = db.bookings.filter(b => b.day === day && b.time === label && live(b));
      const waiting = db.waitlist.some(w => w.clientId === user.id && w.day === day && w.time === label);
      const inHours = (!last || label <= last) && windows.some(([from, to]) => time >= min(from) && time + 60 <= min(to));
      const own = bookings.find(b => b.clientId === user.id);
      if (!(inHours || (staff && bookings.length) || own || (staff && targeted.has(label)))) continue;
      slots.push({
        time: label, full: slot.count >= 2, open: slot.open && day <= shift(now.day, db.settings.advanceDays),
        past: isPast(day, label, now), waiting,
        bookings: staff ? bookings.map(showBooking) : own ? [showBooking(own)] : [],
        ...(staff ? { count: slot.count, blocked: slot.blocked, trainers: slot.trainers.map(u => u.id) } : {})
      });
    }
    const blocked = db.blocks.find(b => b.day === day && !b.time);
    const shifts = staff && !blocked ? activeTrainers(db).flatMap(u =>
      trainerHours(db, u.id, day).flatMap(([from,to]) => windows.map(([open,close]) => ({
        trainerId:u.id, from:from > open ? from : open, to:to < close ? to : close
      })).filter(shift => shift.from < shift.to))) : [];
    return { day, slots, closed: blocked?.reason || (!windows.length ? 'Centar je zatvoren' : ''),
      ...(staff ? { shifts, hours: windows, last, note: db.staffNotices?.[day] || '' } : {}) };
  });
  const memberships = db.memberships.filter(currentClient).map(m => ({
    ...m, active: activeOn(m, now.day), limit: cap(m.plan), usage: membershipUsage(db, m, now.day)
  }));
  return {
    user: staff ? safeUser(user) : clientUser(user), now, week, days, memberships,
    users: staff ? db.users.filter(u => !u.deletedAt && (u.role !== 'admin' || user.role === 'admin')).map(safeUser) : [],
    bookings: db.bookings.filter(client).map(b => ({ ...showBooking(b), late: isLate(b.day, now), past: isPast(b.day,b.time,now) })),
    weights: db.weights.filter(currentClient), feedback: feedbackOf(db).filter(currentClient),
    series: staff ? db.series.filter(currentClient) : [], waitlist: db.waitlist.filter(currentClient),
    notifications: notificationsFor(db, user.id),
    privateNotes: staff ? db.privateNotes.filter(currentClient) : [],
    availability: staff ? db.availability : {}, settings: staff ? db.settings : null,
    blocks: staff ? db.blocks : [], staffNotices: user.role === 'admin' ? db.staffNotices || {} : {},
    ...(staff ? { archivedClients: archived.map(({ id,first,last,deletedAt }) => ({ id,first,last,deletedAt })) } : {}),
    ...(user.role === 'admin' ? { trainerLimit } : {})
  };
}
export const notificationsFor = (db, userId) => db.notifications.filter(n => n.clientId === userId && !n.key.startsWith('message:')).sort((a,b) => b.created.localeCompare(a.created)).map(n => ({
  ...n, message: n.message.replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, '$1/$2/$3').replace(/\b(\d{4})\/(\d{2})\/(\d{2})\b/g,'$3/$2/$1').replace('Dobro došli u Formu!', 'Dobro došli!')
}));
export function mutate(db, user, action, body, now) {
  const staff = user.role !== 'client';
  const admin = user.role === 'admin';
  const requireStaff = () => { if (!staff) fail('Nemate pristup ovoj radnji.', 403); };
  const requireAdmin = () => { if (!admin) fail('Ova je radnja dostupna administratoru.', 403); };
  const ownClient = () => staff ? clientOf(db, body.clientId) : user;
  const ownBooking = () => {
    const booking = find(db.bookings, body.id, 'Termin');
    if (!staff && booking.clientId !== user.id) fail('Nemate pristup ovom terminu.', 403);
    return booking;
  };

  switch (action) {
    case 'book': {
      const client = ownClient();
      const options = { override: admin && body.override === true };
      if (!body.recurring) {
        book(db, client, body.day, body.time, now, options);
        return 'Termin je rezerviran.';
      }
      requireStaff();
      if (!client.recurring && !options.override) fail('Ponavljanje termina nije omogućeno za ovaj račun.');
      const membership = db.memberships.find(m => m.clientId === client.id && activeOn(m, body.day));
      if (!membership) fail('Za taj datum nema aktivne članarine.');
      const series = { id: id(), clientId: client.id, day: body.day, time: body.time, end: membership.end, active: true };
      options.seriesId = series.id;
      book(db, client, body.day, body.time, now, options);
      let added = 1;
      let skipped = 0;
      for (let day = shift(body.day, 7); day < membership.end; day = shift(day, 7)) {
        try {
          book(db, client, day, body.time, now, { ...options, seriesContinuation: true });
          added++;
        } catch (error) {
          if (!error.status) throw error;
          skipped++;
        }
      }
      db.series.push(series);
      return `Rezervirano termina: ${added}.${skipped ? ' Preskočeno zbog dostupnosti ili članarine: ' + skipped + '.' : ''}`;
    }
    case 'cancel': {
      const booking = ownBooking();
      const free = admin && body.free === true;
      if (!free && isLate(booking.day, now) && body.confirmLate !== true) fail('Prije kasnog otkazivanja potvrdite gubitak treninga.', 409);
      cancel(db, booking, now, free);
      return booking.status === 'late' ? 'Termin je otkazan i trening je iskorišten.' : 'Termin je otkazan.';
    }
    case 'cancel-series': {
      requireStaff();
      const series = find(db.series, body.id, 'Serija');
      const future = db.bookings.filter(b => b.seriesId === series.id && b.status === 'booked' && !isPast(b.day, b.time, now));
      if (future.some(b => isLate(b.day, now)) && body.confirmLate !== true) fail('Potvrdite otkazivanje termina nakon roka.', 409);
      future.forEach(b => cancel(db, b, now));
      series.active = false;
      return 'Budući termini iz serije su otkazani.';
    }
    case 'wait': {
      const client = ownClient();
      if (!validDay(body.day) || !validTime(body.time)) fail('Termin nije ispravan.');
      const slot = availability(db, body.day, body.time);
      if (!slot.open || slot.count < 2 || isPast(body.day, body.time, now) || body.day > shift(now.day, db.settings.advanceDays)) fail('Lista čekanja nije dostupna za taj termin.');
      if (db.bookings.some(b => b.clientId === client.id && b.day === body.day && b.time === body.time && live(b))) fail('Već imate taj termin.');
      if (!db.waitlist.some(w => w.clientId === client.id && w.day === body.day && w.time === body.time)) db.waitlist.push({ id: id(), clientId: client.id, day: body.day, time: body.time });
      return 'Obavijestit ćemo vas ako se mjesto oslobodi.';
    }
    case 'unwait':
      db.waitlist = db.waitlist.filter(w => w.id !== body.id || (!staff && w.clientId !== user.id));
      return 'Uklonjeni ste s liste čekanja.';
    case 'attendance': {
      requireStaff();
      const booking = ownBooking();
      if (!live(booking) || !isPast(booking.day, booking.time, now) || !['booked', 'attended', 'missed'].includes(body.status)) fail('Dolazak možete evidentirati nakon početka termina.');
      booking.status = body.status;
      return 'Dolazak je spremljen.';
    }
    case 'account': {
      requireStaff();
      const existing = body.id ? find(db.users.filter(u => !u.deletedAt), body.id, 'Račun') : null;
      const role = existing?.role || body.role;
      if (role !== 'client') requireAdmin();
      if (!['client', 'trainer'].includes(role)) fail('Odaberite ispravnu ulogu.');
      if (!existing && role === 'trainer') requireTrainerSpace(db);
      const username = required(body.username, 'Korisničko ime', 40).toLowerCase();
      if (!/^[\p{L}\p{N}._-]{3,40}$/u.test(username)) fail('Korisničko ime mora imati najmanje 3 znaka bez razmaka.');
      if (db.users.some(u => u.username === username && u.id !== existing?.id)) fail('Korisničko ime je zauzeto.');
      const email = required(body.email, 'E-pošta');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Unesite ispravnu adresu e-pošte.');
      const account = {
        ...(existing || { id: id(), blocked: false }), role, username, email,
        first: required(body.first, 'Ime'), last: required(body.last, 'Prezime'),
        phone: required(body.phone, 'Telefon', 40)
      };
      if (!existing || (body.password !== undefined && body.password !== '')) {
        if (typeof body.password !== 'string' || !body.password.length) fail('Unesite lozinku.');
        account.password = body.password;
        account.authVersion = (account.authVersion || 0) + 1;
      }
      if (role === 'client') {
        if (!validDay(body.birth) || body.birth > now.day) fail('Unesite ispravan datum rođenja.');
        Object.assign(account, { birth: body.birth, plan: planOf(body.plan), recurring: Boolean(body.recurring),
          initial: weightOf(body.initial), goals: optional(body.goals, 'Ciljevi', 2000), notes: optional(body.notes, 'Napomene', 2000) });
        if (!existing) {
          db.memberships.push(memberOf(db, account.id, body));
          db.weights.push({ id: id(), clientId: account.id, day: now.day, kg: account.initial });
        }
      }
      if (existing) Object.assign(existing, account);
      else {
        db.users.push(account);
        if (role === 'trainer') db.availability[account.id] = { weekly: Array.from({ length: 7 }, () => []) };
      }
      return 'Račun je spremljen.';
    }
    case 'client-remove': {
      requireStaff();
      const client = clientOf(db,body.id);
      if (client.deletionRequest) fail('O tom zahtjevu treba odlučiti administrator.', 409);
      if (!admin && (body.requestOnly === true || db.memberships.some(m => m.clientId === client.id && m.end > now.day))) {
        const requestId = id();
        client.deletionRequest = { id:requestId, trainerId:user.id, day:now.day };
        for (const administrator of db.users.filter(u => u.role === 'admin' && !u.blocked)) {
          notify(db,administrator.id,'client-removal:' + requestId,`Zahtjev za brisanje klijenta ${client.first} ${client.last} čeka odluku u odjeljku Klijenti.`);
        }
        return 'Zahtjev je poslan administratoru. Klijentov račun je i dalje dostupan.';
      }
      return archiveClient(db,client,now);
    }
    case 'client-remove-decision': {
      requireAdmin();
      const client = clientOf(db,body.id);
      if (!client.deletionRequest || client.deletionRequest.id !== body.requestId) fail('Zahtjev više nije otvoren.', 409);
      if (body.decision === 'approve') return archiveClient(db,client,now);
      if (body.decision !== 'reject') fail('Odaberite odluku o zahtjevu.');
      delete client.deletionRequest;
      return 'Zahtjev je odbijen. Klijent ostaje na popisu.';
    }
    case 'client-restore': {
      requireAdmin();
      const client = find(db.users.filter(u => u.role === 'client' && u.deletedAt),body.id,'Arhivirani klijent');
      delete client.deletedAt;
      return 'Klijent je vraćen na popis.';
    }
    case 'trainer-remove': {
      requireAdmin();
      const trainer = find(db.users.filter(account => account.role === 'trainer'),body.id,'Trener');
      db.users = db.users.filter(account => account.id !== trainer.id);
      delete db.availability[trainer.id];
      updateTrainerAssignments(db,trainer.id,now);
      return 'Trener je izbrisan.';
    }
    case 'block-account': {
      requireAdmin();
      const account = find(db.users.filter(u => !u.deletedAt), body.id, 'Račun');
      if (account.role === 'admin') fail('Administratorski račun nije moguće blokirati.');
      const blocked = Boolean(body.blocked);
      if (account.role === 'trainer' && account.blocked && !blocked) requireTrainerSpace(db);
      if (blocked && !account.blocked) account.authVersion = (account.authVersion || 0) + 1;
      account.blocked = blocked;
      if (account.role === 'trainer') updateTrainerAssignments(db,account.id,now);
      return account.blocked ? 'Račun je blokiran.' : 'Račun je aktiviran.';
    }
    case 'renew': {
      requireStaff();
      const client = ownClient();
      db.memberships.push(memberOf(db, client.id, body));
      client.plan = planOf(body.plan);
      return 'Članarina je spremljena.';
    }
    case 'payment': {
      requireAdmin();
      find(db.memberships, body.id, 'Članarina').paid = Boolean(body.paid);
      return 'Status plaćanja je spremljen.';
    }
    case 'weight': {
      requireStaff();
      const client = ownClient();
      if (!validDay(body.day) || body.day > now.day) fail('Unesite današnji ili raniji datum mjerenja.');
      const kg = weightOf(body.kg);
      const existing = db.weights.find(w => w.clientId === client.id && w.day === body.day);
      if (existing) existing.kg = kg;
      else db.weights.push({ id: id(), clientId: client.id, day: body.day, kg });
      return 'Mjerenje je spremljeno.';
    }
    case 'private-note':
      requireStaff();
      db.privateNotes.push({ id: id(), clientId: ownClient().id, author: user.id, text: required(body.text, 'Bilješka', 2000), day: now.day });
      return 'Privatna bilješka je spremljena.';
    case 'feedback': {
      if (staff) fail('Bilješku o treningu može ostaviti klijent.', 403);
      const booking = ownBooking();
      if (!isPast(booking.day, hhmm(min(booking.time) + 60), now) || !['booked','attended'].includes(booking.status)) fail('Bilješku možete ostaviti nakon treninga.');
      if (feedbackOf(db).some(item => item.bookingId === booking.id)) fail('Za taj je trening već spremljena bilješka.', 409);
      (db.feedback ||= []).push({ id: id(), clientId: user.id, bookingId: booking.id,
        text: required(body.text, 'Bilješka o treningu', 2000), day: now.day });
      return 'Bilješka o treningu je spremljena.';
    }
    case 'read':
      db.notifications.forEach(n => { if (n.clientId === user.id) n.read = true; });
      return 'Obavijesti su pročitane.';
    case 'availability': {
      requireStaff();
      const trainer = find(db.users.filter(u => u.role === 'trainer'), body.trainerId, 'Trener');
      if (!admin && trainer.id !== user.id) fail('Možete uređivati samo vlastitu dostupnost.', 403);
      const schedule = db.availability[trainer.id] ||= { weekly: Array.from({ length: 7 }, () => []) };
      if (body.weekly) {
        if (!Array.isArray(body.weekly) || body.weekly.length !== 7) fail('Unesite raspored za svih sedam dana.');
        schedule.weekly = body.weekly.map(windowsOf);
      } else {
        if (!validDay(body.day) || body.day < now.day) fail('Odaberite današnji ili budući datum.');
        if (body.reset) delete schedule[body.day];
        else schedule[body.day] = windowsOf(body.windows);
      }
      updateTrainerAssignments(db,trainer.id,now);
      return 'Dostupnost je spremljena.';
    }
    case 'settings': {
      requireAdmin();
      if (!Array.isArray(body.hours) || body.hours.length !== 7) fail('Unesite radno vrijeme za sedam dana.');
      if (!Number.isInteger(body.advanceDays) || body.advanceDays < 1 || body.advanceDays > 180) fail('Rok rezervacije mora biti od 1 do 180 dana.');
      if (!Array.isArray(body.lastStarts) || body.lastStarts.length !== 7) fail('Provjerite zadnje početke treninga.');
      const hours = body.hours.map(windowsOf);
      Object.assign(db.settings, { hours, advanceDays:body.advanceDays, lastStarts:body.lastStarts.map((value,i) => lastStartOf(value,hours[i])) });
      return 'Postavke su spremljene.';
    }
    case 'studio-date': {
      requireAdmin();
      if (!validDay(body.day) || body.day < now.day) fail('Odaberite današnji ili budući datum.');
      const dates = db.settings.dates ||= {};
      if (body.remove) delete dates[body.day];
      else {
        const windows = windowsOf(body.windows);
        dates[body.day] = { windows, last:lastStartOf(body.last, windows) };
      }
      return 'Radno vrijeme za odabrani datum je spremljeno.';
    }
    case 'staff-notice': {
      requireAdmin();
      if (!validDay(body.day) || body.day < now.day) fail('Odaberite današnji ili budući datum.');
      const notices = db.staffNotices ||= {};
      if (body.remove) delete notices[body.day];
      else notices[body.day] = required(body.text,'Obavijest za trenere',1000);
      return body.remove ? 'Obavijest je uklonjena.' : 'Obavijest za trenere je spremljena.';
    }
    case 'block-slot': {
      requireAdmin();
      if (!validDay(body.day) || body.day < now.day || (body.time && (!validTime(body.time) || body.time > '23:00'))) fail('Odaberite ispravan datum i vrijeme.');
      db.blocks.push({ id: id(), day: body.day, time: body.time || null, reason: required(body.reason, 'Razlog') });
      return 'Blokada je spremljena. Postojeće rezervacije možete pregledati u rasporedu.';
    }
    case 'unblock-slot': {
      requireAdmin();
      const block = find(db.blocks, body.id, 'Blokada');
      db.blocks = db.blocks.filter(b => b.id !== block.id);
      db.waitlist.filter(w => w.day === block.day).forEach(w => notifyWaitlist(db, w.day, w.time, now, block.id + ':' + w.time));
      return 'Blokada je uklonjena.';
    }
    default: fail('Radnja nije pronađena.', 404);
  }
}
