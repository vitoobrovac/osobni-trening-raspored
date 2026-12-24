import { id, shift, monday, visibleWeek, monthEnd, min, hhmm, validDay, validTime, live, charged,
  activeOn, pausedOn, isPast, isLate, coverage, trainerFor, trainerHours, studioHours, fail, membershipUsage, availability, book, cancel,
  notify, notifyWaitlist, waitTimes, slotIsFree, unavailableWatchedSlots, notifyOpenedWatchedSlots,
  announcePause, discountFor, nextWeekMissing, reminders, isStandardMembership, membershipLimit, membershipForDay, blockMatchesDay, bookingDateAllowed } from './domain.js';
import { whatsappPhone, whatsappOptedIn } from './domain.js';
import { studioStatistics } from './statistics.js';

const safeUser = ({ password, passwordEncoding, authVersion, whatsappConsent, whatsappDeclined, ...user }) => user;
const clientUser = ({ recurring, deletionRequest, referralSource, referralDetail, departureReason, departureDetail, departures, joinedAt, ...user }) => ({
  ...safeUser(user), whatsappOptedIn:whatsappOptedIn(user),
  whatsappConsentNeeded: Boolean(whatsappPhone(user.phone) && !user.whatsappDeclined && !whatsappOptedIn(user))
});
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
function membershipSelection(body,fallback = 'standard') {
  const membershipType = body.membershipType ?? fallback;
  if (!['standard','pack10','single','trial'].includes(membershipType)) fail('Odaberite vrstu članarine.');
  return {membershipType,plan:membershipType === 'standard' ? planOf(body.plan) : null};
}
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
function memberOf(db, clientId, body, now) {
  if (!validDay(body.start)) fail('Unesite ispravan početak članarine.');
  const selection = membershipSelection(body);
  const fixedEnd = monthEnd(body.start,selection.membershipType === 'pack10' ? 6 : 1);
  const fixed = ['standard','pack10'].includes(selection.membershipType);
  const end = fixed ? fixedEnd : body.end || fixedEnd;
  if (!validDay(end) || end <= body.start) fail('Datum isteka mora biti nakon početka.');
  if (fixed && body.end && body.end !== end) fail(selection.membershipType === 'pack10' ? 'Paket vrijedi šest mjeseci.' : 'Članarina završava mjesec dana nakon početka.');
  const overlapping = db.memberships.filter(m => m.clientId === clientId && body.start < m.end && end > m.start);
  for (const m of overlapping) {
    const consumed = !isStandardMembership(m) && m.start <= body.start && membershipUsage(db,m,body.start).total === 0 &&
      db.bookings.filter(b => b.membershipId === m.id && charged(b)).every(b => b.day <= body.start && (b.status === 'late' || isPast(b.day,b.time,now)));
    if (!consumed) fail('Datumi se preklapaju s postojećom članarinom.');
  }
  return { id: id(), clientId, start: body.start, end, ...selection, paid: body.paid === true, pauses: [] };
}
function confirmPayment(membership, user, paid, now) {
  membership.paid = paid;
  membership.paymentChangedBy = user.id;
  membership.paymentChangedAt = now.day + 'T' + now.time;
}
function updatePayment(db, membership, user, paid, now) {
  confirmPayment(membership,user,paid,now);
  if (!paid) {
    for (const booking of db.bookings.filter(b => b.membershipId === membership.id && b.status === 'booked' && !isPast(b.day,b.time,now))) cancel(db,booking,now,true);
  }
  reminders(db,now);
}
const find = (rows, key, label) => rows.find(row => row.id === key) || fail(label + ' nije pronađen/a.', 404);
const clientOf = (db, key) => find(db.users.filter(u => u.role === 'client' && !u.deletedAt), key, 'Klijent');
function updateTrainerAssignments(db, trainerId, now, week) {
  for (const booking of db.bookings) {
    if (booking.status !== 'booked' || isPast(booking.day,booking.time,now) ||
      (week && monday(booking.day) !== week) ||
      (booking.trainerId && booking.trainerId !== trainerId)) continue;
    const available = coverage(db,booking.day,booking.time);
    if (!booking.trainerId || !available.some(trainer => trainer.id === trainerId)) {
      booking.trainerId = trainerFor(db,booking.day,booking.time,available);
    }
  }
}
function archiveClient(db, client, now, reason, detail) {
  client.deletedAt = now.day;
  client.departureReason = reason;
  client.departureDetail = detail;
  (client.departures ||= []).push({day:now.day, reason, detail});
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
    const dateOpen = staff ? day <= shift(now.day,db.settings.advanceDays) : bookingDateAllowed(db,user,day,now);
    const { windows, last } = studioHours(db,day);
    const targeted = new Set(db.blocks.filter(block => blockMatchesDay(block,day) && block.time).map(block => block.time));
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
        time: label, full: slot.count >= slot.capacity, open: slot.open && dateOpen,
        past: isPast(day, label, now), waiting,
        bookings: staff ? bookings.map(showBooking) : own ? [showBooking(own)] : [],
        ...(staff ? { count: slot.count, capacity: slot.capacity, blocked: slot.blocked, trainers: slot.trainers.map(u => u.id) } : {})
      });
    }
    const blocked = db.blocks.find(b => b.day === day && !b.time);
    const membership = staff ? null : membershipForDay(db,user.id,day);
    const usage = membership?.paid && !pausedOn(membership,day) ? membershipUsage(db,membership,day) : null;
    const shifts = staff && !blocked ? activeTrainers(db).flatMap(u =>
      trainerHours(db, u.id, day).flatMap(([from,to]) => windows.map(([open,close]) => ({
        trainerId:u.id, from:from > open ? from : open, to:to < close ? to : close
      })).filter(shift => shift.from < shift.to))) : [];
    return { day, slots, closed: blocked?.reason || (!windows.length ? 'Centar je zatvoren' : ''),
      ...(!staff ? {reservationLimited: Boolean(usage && (usage.week === 0 || !usage.total)),
        weeklyReservationLimited: Boolean(usage && usage.week === 0), membershipReservationLimited: Boolean(usage && !usage.total)} : {}),
      ...(staff ? { shifts, hours: windows, last, note: db.staffNotices?.[day] || '' } : {}) };
  });
  const memberships = db.memberships.filter(currentClient).map(m => staff ? {
    ...m, active:activeOn(m,now.day), limit:membershipLimit(m), usage:membershipUsage(db,m,now.day), discount:discountFor(db,m)
  } : {
    id:m.id, clientId:m.clientId, start:m.start, end:m.end, membershipType:m.membershipType || 'standard',
    paid:m.paid === true, pauses:m.pauses || [], active:activeOn(m,now.day),
    ...(!isStandardMembership(m) ? {remaining:membershipUsage(db,m,now.day).total} : {})
  });
  const month = validDay(query.get('month')) ? query.get('month').slice(0,7) + '-01' : now.day.slice(0,7) + '-01';
  const calendarDays = [];
  if (!staff) {
    for (let day = month; day < monthEnd(month); day = shift(day,1)) {
      if (day < now.day || !bookingDateAllowed(db,user,day,now)) continue;
      const { windows, last } = studioHours(db,day);
      if (windows.some(([from,to]) => {
        for (let time = min(from); time + 60 <= min(to); time += 30) {
          const label = hhmm(time);
          if (last && label > last) break;
          if (!isPast(day,label,now) && availability(db,day,label).open) return true;
        }
        return false;
      })) calendarDays.push(day);
    }
  }
  return {
    user: staff ? safeUser(user) : clientUser(user), now, week, days, memberships, calendarDays,
    users: staff ? db.users.filter(u => !u.deletedAt && (u.role !== 'admin' || user.role === 'admin')).map(safeUser) : [],
    bookings: db.bookings.filter(client).map(b => ({ ...showBooking(b), late: isLate(b.day, now), past: isPast(b.day,b.time,now) })),
    weights: db.weights.filter(currentClient), feedback: feedbackOf(db).filter(currentClient),
    series: staff ? db.series.filter(currentClient) : [], waitlist: db.waitlist.filter(currentClient),
    notifications: notificationsFor(db, user.id),
    privateNotes: staff ? db.privateNotes.filter(currentClient) : [],
    availability: staff ? db.availability : {}, settings: staff ? db.settings : null,
    blocks: staff ? db.blocks : [], staffNotices: user.role === 'admin' ? db.staffNotices || {} : {},
    ...(staff ? { archivedClients: archived.map(({ id,first,last,deletedAt,departureReason,departureDetail,referralSource,referralDetail }) => ({ id,first,last,deletedAt,...(user.role === 'admin' ? {departureReason:departureReason || '',departureDetail:departureDetail || '',referralSource:referralSource || '',referralDetail:referralDetail || ''} : {}) })) } : {}),
    ...(user.role === 'admin' ? { statistics:studioStatistics(db,now.day), trainerLimit, missingNextWeek: nextWeekMissing(db,now).map(u => ({
      id:u.id,
      reminded:db.notifications.some(n => n.clientId === u.id && n.key === 'weekly-reminder:' + shift(monday(now.day),7))
    })) } : {})
  };
}
export const notificationsFor = (db, userId) => db.notifications.filter(n => n.clientId === userId && !n.key.startsWith('message:')).sort((a,b) => b.created.localeCompare(a.created)).map(({ whatsappDelivery, ...n }) => ({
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
      const options = { override: admin && body.override === true, staff };
      if (!body.recurring) {
        book(db, client, body.day, body.time, now, options);
        return 'Termin je rezerviran.';
      }
      requireStaff();
      if (!client.recurring && !options.override) fail('Ponavljanje termina nije omogućeno za ovaj račun.');
      const membership = membershipForDay(db,client.id,body.day);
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
      const radius = body.radius ?? 0;
      if (!validDay(body.day) || !validTime(body.time) || body.time > '23:00' || ![0,30,60].includes(radius)) fail('Termin nije ispravan.');
      const membership = membershipForDay(db,client.id,body.day);
      if (!membership?.paid || pausedOn(membership,body.day)) fail('Za praćenje termina potrebna je plaćena članarina.');
      if (isPast(body.day,body.time,now) || !bookingDateAllowed(db,client,body.day,now)) fail('Lista čekanja nije dostupna za taj termin.');
      const { windows, last } = studioHours(db,body.day);
      const watched = waitTimes(body.time,radius).filter(time => !isPast(body.day,time,now) &&
        (!last || time <= last) && windows.some(([from,to]) => time >= from && min(time)+60 <= min(to)));
      if (!watched.length) fail('Lista čekanja nije dostupna za odabrano vrijeme.');
      if (body.radius === undefined && watched.every(time => slotIsFree(db,body.day,time,now))) fail('Termin je trenutno slobodan.');
      if (db.bookings.some(b => b.clientId === client.id && b.day === body.day && b.time === body.time && live(b))) fail('Već imate taj termin.');
      const existing = db.waitlist.find(w => w.clientId === client.id && w.day === body.day && w.time === body.time);
      if (existing) existing.radius = radius;
      else db.waitlist.push({ id: id(), clientId: client.id, day: body.day, time: body.time,radius });
      return 'Obavijestit ćemo vas ako se oslobodi mjesto u željenom vremenu.';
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
      const clearWhatsappConsent = existing?.whatsappConsent &&
        existing.whatsappConsent.phone !== whatsappPhone(account.phone);
      if (!existing || (body.password !== undefined && body.password !== '')) {
        if (typeof body.password !== 'string' || !body.password.length) fail('Unesite lozinku.');
        account.password = body.password;
        account.passwordEncoding = 'plain';
        account.authVersion = (account.authVersion || 0) + 1;
      }
      if (role === 'client') {
        if (!validDay(body.birth) || body.birth > now.day) fail('Unesite ispravan datum rođenja.');
        Object.assign(account, { birth: body.birth, ...membershipSelection(body,existing?.membershipType), recurring: Boolean(body.recurring),
          initial: weightOf(body.initial), goals: optional(body.goals, 'Ciljevi', 2000), notes: optional(body.notes, 'Napomene', 2000) });
        if (body.referralSource !== undefined) account.referralSource = optional(body.referralSource, 'Kako je klijent saznao za nas', 120);
        if (body.referralDetail !== undefined) account.referralDetail = optional(body.referralDetail, 'Detalji izvora', 500);
        if (!existing) {
          account.joinedAt = now.day;
          const paid = body.paid === true && (account.membershipType !== 'trial' || admin);
          const membership = memberOf(db, account.id, {...body,paid},now);
          if (membership.paid) confirmPayment(membership,user,true,now);
          db.memberships.push(membership);
          db.weights.push({ id: id(), clientId: account.id, day: now.day, kg: account.initial });
        } else if (body.paid !== undefined) {
          if (typeof body.paid !== 'boolean') fail('Odaberite status uplate.');
          const eligible = db.memberships.filter(m => m.clientId === account.id && m.end > now.day);
          const membership = find(eligible,body.paymentMembershipId,'Članarina');
          if (membership.membershipType === 'trial') requireAdmin();
          if (Boolean(membership.paid) !== body.paid) updatePayment(db,membership,user,body.paid,now);
        }
      }
      if (existing) {
        Object.assign(existing, account);
        if (clearWhatsappConsent) delete existing.whatsappConsent;
      }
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
      const reason = optional(body.departureReason, 'Razlog odlaska', 120) || 'Nepoznato';
      const detail = optional(body.departureDetail, 'Detalji odlaska', 500);
      if (!admin && (body.requestOnly === true || db.memberships.some(m => m.clientId === client.id && m.end > now.day))) {
        const requestId = id();
        client.deletionRequest = { id:requestId, trainerId:user.id, day:now.day, reason, detail };
        for (const administrator of db.users.filter(u => u.role === 'admin' && !u.blocked)) {
          notify(db,administrator.id,'client-removal:' + requestId,`Zahtjev za brisanje klijenta ${client.first} ${client.last} čeka odluku u odjeljku Klijenti.`);
        }
        return 'Zahtjev je poslan administratoru. Klijentov račun je i dalje dostupan.';
      }
      return archiveClient(db,client,now,reason,detail);
    }
    case 'client-remove-decision': {
      requireAdmin();
      const client = clientOf(db,body.id);
      if (!client.deletionRequest || client.deletionRequest.id !== body.requestId) fail('Zahtjev više nije otvoren.', 409);
      if (body.decision === 'approve') {
        const reason = optional(body.departureReason, 'Razlog odlaska', 120) || client.deletionRequest.reason || 'Nepoznato';
        const detail = body.departureDetail === undefined ? client.deletionRequest.detail || '' : optional(body.departureDetail, 'Detalji odlaska', 500);
        return archiveClient(db,client,now,reason,detail);
      }
      if (body.decision !== 'reject') fail('Odaberite odluku o zahtjevu.');
      delete client.deletionRequest;
      return 'Zahtjev je odbijen. Klijent ostaje na popisu.';
    }
    case 'client-restore': {
      requireAdmin();
      const client = find(db.users.filter(u => u.role === 'client' && u.deletedAt),body.id,'Arhivirani klijent');
      if (!client.departures?.some(event => event.day === client.deletedAt)) {
        (client.departures ||= []).push({day:client.deletedAt,reason:client.departureReason || 'Nepoznato',detail:client.departureDetail || ''});
      }
      delete client.deletedAt;
      delete client.departureReason;
      delete client.departureDetail;
      return 'Klijent je vraćen na popis.';
    }
    case 'archived-client-details': {
      requireAdmin();
      const client = find(db.users.filter(u => u.role === 'client' && u.deletedAt),body.id,'Arhivirani klijent');
      const reason = required(body.departureReason,'Razlog odlaska',120);
      const detail = optional(body.departureDetail,'Detalji odlaska',500);
      client.referralSource = required(body.referralSource,'Kako je klijent saznao za nas',120);
      client.referralDetail = optional(body.referralDetail,'Detalji izvora',500);
      client.departureReason = reason;
      client.departureDetail = detail;
      const events = client.departures ||= [];
      const latest = events.findLast(event => event.day === client.deletedAt);
      if (latest) Object.assign(latest,{reason,detail});
      else events.push({day:client.deletedAt,reason,detail});
      return 'Podaci arhiviranog klijenta su spremljeni.';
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
      const membership = memberOf(db, client.id, {...body, paid:admin && body.paid === true},now);
      if (membership.paid) confirmPayment(membership,user,true,now);
      db.memberships.push(membership);
      client.plan = membership.plan;
      client.membershipType = membership.membershipType;
      reminders(db,now);
      return 'Članarina je spremljena.';
    }
    case 'payment': {
      requireAdmin();
      if (typeof body.paid !== 'boolean') fail('Odaberite status uplate.');
      const membership = find(db.memberships, body.id, 'Članarina');
      updatePayment(db,membership,user,body.paid,now);
      return 'Status plaćanja je spremljen.';
    }
    case 'pause': {
      announcePause(db,ownClient(),body.start,Number(body.duration),now);
      return 'Pauza je evidentirana i članarina produljena.';
    }
    case 'reschedule': {
      const booking = ownBooking();
      if (booking.status !== 'booked' || isPast(booking.day,booking.time,now)) fail('Termin više nije moguće promijeniti.');
      const targetDay = body.day ?? booking.day;
      if (targetDay === booking.day && body.time === booking.time) fail('Odaberite drugo vrijeme.');
      if (targetDay !== booking.day && isLate(booking.day,now)) fail('Rok za promjenu datuma je prošao. Vrijeme treninga možete promijeniti unutar istog dana.');
      const wasFree = slotIsFree(db,booking.day,booking.time,now);
      booking.status = 'cancelled';
      try {
        book(db,clientOf(db,booking.clientId),targetDay,body.time,now,{staff});
      } catch (error) {
        booking.status = 'booked';
        throw error;
      }
      if (!wasFree) notifyWaitlist(db,booking.day,booking.time,now,booking.id);
      return 'Termin treninga je promijenjen.';
    }
    case 'weekly-reminder': {
      requireAdmin();
      const client = nextWeekMissing(db,now).find(u => u.id === body.clientId);
      if (!client) fail('Klijent više nije na popisu za podsjetnik.');
      notify(db,client.id,'weekly-reminder:' + shift(monday(now.day),7),'Niste rezervirali trening za sljedeći tjedan. Odaberite termin u rasporedu.');
      return 'Podsjetnik je poslan.';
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
    case 'whatsapp-preference': {
      if (staff) fail('Ova je postavka dostupna klijentima.',403);
      if (typeof body.enabled !== 'boolean') fail('Odaberite želite li WhatsApp obavijesti.');
      if (!body.enabled) {
        delete user.whatsappConsent;
        user.whatsappDeclined = true;
        return 'WhatsApp obavijesti su isključene.';
      }
      const phone = whatsappPhone(user.phone);
      if (!phone) fail('Broj telefona nije ispravan. Obratite se studiju za izmjenu broja.');
      if (!whatsappOptedIn(user)) user.whatsappConsent = {phone,grantedAt:new Date().toISOString()};
      delete user.whatsappDeclined;
      return 'Privola za WhatsApp obavijesti je spremljena.';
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
      } else if (body.week) {
        if (!validDay(body.week) || monday(body.week) !== body.week || shift(body.week,6) < now.day) fail('Odaberite aktualni ili budući tjedan.');
        if (!Array.isArray(body.windows) || body.windows.length !== 7) fail('Unesite raspored za svih sedam dana.');
        const windows = body.windows.map(windowsOf);
        for (const [index,dayWindows] of windows.entries()) {
          const day = shift(body.week,index);
          if (day < now.day) continue;
          if (JSON.stringify(dayWindows) === JSON.stringify(schedule.weekly?.[index] || [])) delete schedule[day];
          else schedule[day] = dayWindows;
        }
      } else {
        if (!validDay(body.day) || body.day < now.day) fail('Odaberite današnji ili budući datum.');
        if (body.reset) delete schedule[body.day];
        else schedule[body.day] = windowsOf(body.windows);
      }
      updateTrainerAssignments(db,trainer.id,now,body.weekly ? undefined : body.week);
      return 'Dostupnost je spremljena.';
    }
    case 'settings': {
      requireAdmin();
      if (!Array.isArray(body.hours) || body.hours.length !== 7) fail('Unesite radno vrijeme za sedam dana.');
      if (!Number.isInteger(body.advanceDays) || body.advanceDays < 1 || body.advanceDays > 180) fail('Rok rezervacije mora biti od 1 do 180 dana.');
      if (!Array.isArray(body.lastStarts) || body.lastStarts.length !== 7) fail('Provjerite zadnje početke treninga.');
      const hours = body.hours.map(windowsOf);
      const unavailable = unavailableWatchedSlots(db,now);
      Object.assign(db.settings, { hours, advanceDays:body.advanceDays, lastStarts:body.lastStarts.map((value,i) => lastStartOf(value,hours[i])) });
      notifyOpenedWatchedSlots(db,unavailable,now);
      return 'Postavke su spremljene.';
    }
    case 'studio-date': {
      requireAdmin();
      if (!validDay(body.day) || body.day < now.day) fail('Odaberite današnji ili budući datum.');
      const unavailable = unavailableWatchedSlots(db,now,body.day);
      const dates = db.settings.dates ||= {};
      if (body.remove) delete dates[body.day];
      else {
        const windows = windowsOf(body.windows);
        dates[body.day] = { windows, last:lastStartOf(body.last, windows) };
      }
      notifyOpenedWatchedSlots(db,unavailable,now);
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
    case 'slot-capacity': {
      requireAdmin();
      const {day,time,capacity} = body;
      if (!validDay(day) || !validTime(time) || time > '23:00' || isPast(day,time,now) || ![0,1,2].includes(capacity)) fail('Odaberite budući termin i kapacitet od 0 do 2 mjesta.');
      const matching = db.blocks.filter(block => block.time === time && blockMatchesDay(block,day));
      const repeated = matching.filter(block => block.weekly === true).sort((a,b) => a.day.localeCompare(b.day));
      const weekly = body.weekly === true;
      const unavailable = unavailableWatchedSlots(db,now,weekly || repeated.length ? undefined : day);
      db.blocks = db.blocks.filter(block => !matching.includes(block));
      if (capacity < 2) db.blocks.push({id:id(),day:weekly ? repeated[0]?.day || day : day,time,capacity,weekly,
        reason:capacity === 0 ? 'Zatvoren termin' : 'Ograničeno na jednog klijenta'});
      notifyOpenedWatchedSlots(db,unavailable,now);
      return 'Kapacitet termina je spremljen.';
    }
    case 'block-slot': {
      requireAdmin();
      if (!validDay(body.day) || body.day < now.day || (body.time && (!validTime(body.time) || body.time > '23:00'))) fail('Odaberite ispravan datum i vrijeme.');
      if (body.weekly === true && !body.time) fail('Tjedna blokada mora imati vrijeme početka treninga.');
      db.blocks.push({ id: id(), day: body.day, time: body.time || null, weekly:body.weekly === true, reason: required(body.reason, 'Razlog') });
      return 'Blokada je spremljena. Postojeće rezervacije možete pregledati u rasporedu.';
    }
    case 'unblock-slot': {
      requireAdmin();
      const block = find(db.blocks, body.id, 'Blokada');
      const unavailable = unavailableWatchedSlots(db,now,block.weekly ? undefined : block.day);
      db.blocks = db.blocks.filter(b => b.id !== block.id);
      notifyOpenedWatchedSlots(db,unavailable,now);
      return 'Blokada je uklonjena.';
    }
    default: fail('Radnja nije pronađena.', 404);
  }
}
