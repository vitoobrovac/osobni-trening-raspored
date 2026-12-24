import { pausedOn, shift, loyaltyBefore, membershipForDay, isStandardMembership } from './domain.js';

const count = (rows, predicate) => rows.filter(predicate).length;
const daysBetween = (start,end) => Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 86400000));
const daysCovered = (memberships, until) => {
  let days = 0;
  let previousEnd = '';
  for (const membership of memberships) {
    const start = membership.start > previousEnd ? membership.start : previousEnd;
    const end = membership.end < until ? membership.end : until;
    if (end > start) days += daysBetween(start,end);
    if (end > previousEnd) previousEnd = end;
  }
  return days;
};

export function clientStatistics(db, today) {
  const histories = new Map();
  for (const membership of db.memberships) {
    if (!histories.has(membership.clientId)) histories.set(membership.clientId,[]);
    histories.get(membership.clientId).push(membership);
  }
  return db.users.filter(user => user.role === 'client').map(user => {
    const history = (histories.get(user.id) || []).sort((a,b) => a.start.localeCompare(b.start));
    const paid = history.filter(m => m.paid === true);
    const current = membershipForDay(db,user.id,today);
    const departures = [...(user.departures || [])];
    if (user.deletedAt && !departures.some(event => event.day === user.deletedAt)) {
      departures.push({day:user.deletedAt,reason:user.departureReason || 'Nepoznato',detail:user.departureDetail || ''});
    }
    const until = user.deletedAt && user.deletedAt < today ? user.deletedAt : today;
    const serviceEnd = paid.filter(m => m.start <= until).reduce((end,m) => m.end > end ? m.end : end,'');
    const firstPaid = paid.find(m => m.start <= until)?.start || '';
    const lastPaidEnd = serviceEnd && (serviceEnd < shift(until,1) ? serviceEnd : shift(until,1));
    const status = user.deletedAt ? 'Arhiviran' : user.blocked ? 'Blokiran' : current?.paid ? 'Aktivan (plaćeno)' : current ? 'Čeka uplatu' : 'Bez aktivne članarine';
    return {
      id:user.id, first:user.first || '', last:user.last || '', username:user.username || '', email:user.email || '', phone:user.phone || '', birth:user.birth || '',
      joinedAt:user.joinedAt || history[0]?.start || '', referralSource:user.referralSource || 'Nepoznato', referralDetail:user.referralDetail || '',
      status, plan:!isStandardMembership(current || user) ? ({pack10:'10 treninga / 6 mjeseci',single:'1 trening',trial:'1 probni trening'}[(current || user).membershipType]) : current?.plan || user.plan || '', totalMemberships:history.length, paidMemberships:paid.length, unpaidMemberships:history.length - paid.length,
      firstPaid, lastMembershipEnd:history.reduce((end,m) => m.end > end ? m.end : end,''),
      paidDays:daysCovered(paid,shift(until,1)), durationDays:firstPaid && lastPaidEnd ? daysBetween(firstPaid,lastPaidEnd) : 0,
      departedAt:user.deletedAt || '', departureReason:user.deletedAt ? user.departureReason || departures.at(-1)?.reason || 'Nepoznato' : '',
      departureDetail:user.deletedAt ? user.departureDetail || departures.at(-1)?.detail || '' : '', departures
    };
  });
}

function categoryCounts(values) {
  const counts = new Map();
  for (const value of values) counts.set(value,(counts.get(value) || 0) + 1);
  return [...counts].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0],'hr'));
}

export function studioStatistics(db, today) {
  const clients = db.users.filter(user => user.role === 'client');
  const profiles = clientStatistics(db,today);
  const departures = profiles.flatMap(profile => profile.departures).filter(event => event.day <= today);
  const current = clients.filter(user => !user.deletedAt && !user.blocked);
  const histories = new Map(clients.map(user => [user.id, []]));
  for (const membership of db.memberships) histories.get(membership.clientId)?.push(membership);
  for (const history of histories.values()) history.sort((a,b) => a.start.localeCompare(b.start));
  const memberships = [...histories.values()].flat();
  const started = memberships.filter(m => m.start <= today);
  const first = new Map([...histories].map(([id, history]) => [id, history[0]?.start]));
  const average = rows => rows.length ? Math.round(rows.reduce((sum,p) => sum + p.paidDays,0) / rows.length) : 0;
  const period = (from, to) => {
    const cycles = started.filter(m => m.start >= from && m.start < to);
    const ids = [...new Set(cycles.map(m => m.clientId))];
    const newProfiles = profiles.filter(profile => profile.joinedAt && profile.joinedAt >= from && profile.joinedAt < to && profile.joinedAt <= today);
    const newClients = newProfiles.length;
    const returningClients = count(ids, id => first.get(id) < from);
    const bookings = db.bookings.filter(b => b.day >= from && b.day < to && b.day <= today);
    return {
      memberships: cycles.length, paid: count(cycles, m => m.paid === true), unpaid: count(cycles, m => m.paid !== true),
      newClients, returningClients, departures:count(departures, event => event.day >= from && event.day < to),
      newClientsActive:count(newProfiles, p => p.status === 'Aktivan (plaćeno)'),
      newClientsPaid:count(newProfiles, p => p.firstPaid),
      newClientsAvgDays:average(newProfiles.filter(p => p.firstPaid)),
      renewals: count(cycles, m => first.get(m.clientId) < m.start),
      consecutive: count(cycles, m => m.paid === true && loyaltyBefore({ memberships: histories.get(m.clientId) }, m) > 0),
      attended: count(bookings, b => b.status === 'attended'), missed: count(bookings, b => b.status === 'missed'),
      cancelled: count(bookings, b => b.status === 'cancelled'), late: count(bookings, b => b.status === 'late'),
      booked: count(bookings, b => b.status === 'booked')
    };
  };
  const active = current.map(user => membershipForDay(db,user.id,today)).filter(Boolean);
  const paid = active.filter(m => m.paid === true);
  const paidIds = new Set(paid.map(m => m.clientId));
  const activeIds = new Set(active.map(m => m.clientId));
  const streaks = paid.filter(isStandardMembership).map(m => loyaltyBefore({ memberships: histories.get(m.clientId) },m) + 1);
  const monthPeriods = length => Array.from({length}, (_,index) => {
    const date = new Date(today.slice(0,7) + '-01T12:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + index - length + 1);
    const from = date.toISOString().slice(0,10);
    date.setUTCMonth(date.getUTCMonth() + 1);
    return { month:from.slice(0,7), ...period(from,date.toISOString().slice(0,10)) };
  });
  const monthly = monthPeriods(12);
  const firstRecordedMonth = [today,...profiles.map(p => p.joinedAt).filter(Boolean),...memberships.map(m => m.start),...departures.map(e => e.day)].sort()[0].slice(0,7);
  const monthsSinceFirst = (Number(today.slice(0,4)) - Number(firstRecordedMonth.slice(0,4))) * 12 + Number(today.slice(5,7)) - Number(firstRecordedMonth.slice(5,7)) + 1;
  const former = profiles.filter(p => p.departedAt && p.firstPaid);
  const paying = profiles.filter(p => p.firstPaid);
  const tomorrow = shift(today,1);
  return {
    monthly, month:period(today.slice(0,7) + '-01',tomorrow), year:period(today.slice(0,4) + '-01-01',tomorrow),
    total:period('0000-01-01',tomorrow),
    retention: {
      profiles, sources:categoryCounts(profiles.map(p => p.referralSource)), reasons:categoryCounts(departures.map(e => e.reason || 'Nepoznato')),
      averagePaidDays:average(paying), averageFormerDays:average(former), payingClients:paying.length, formerPayingClients:former.length,
      durationGroups:[['Do 30 dana',count(paying,p => p.paidDays <= 30)],['31–90 dana',count(paying,p => p.paidDays > 30 && p.paidDays <= 90)],['91–180 dana',count(paying,p => p.paidDays > 90 && p.paidDays <= 180)],['181+ dana',count(paying,p => p.paidDays > 180)]]
    },
    allMonths:monthPeriods(monthsSinceFirst),
    clients: {
      total:clients.length, active:paidIds.size, unpaid:count([...activeIds], id => !paidIds.has(id)),
      inactive:count(current, user => !activeIds.has(user.id)), blocked:count(clients, user => user.blocked && !user.deletedAt),
      archived:count(clients, user => user.deletedAt), paused:count(paid, m => pausedOn(m,today)),
      plan2:count(paid, m => Number(m.plan) === 2), plan3:count(paid, m => Number(m.plan) === 3),
      pack10:count(paid,m => m.membershipType === 'pack10'), single:count(paid,m => m.membershipType === 'single'), trial:count(paid,m => m.membershipType === 'trial'),
      streak2:count(streaks, n => n >= 2), streak3:count(streaks, n => n >= 3), streak6:count(streaks, n => n >= 6),
      longest:Math.max(0,...streaks), upcoming:count(memberships, m => m.start > today),
      pending:count(memberships, m => m.paid !== true && m.end > today && current.some(u => u.id === m.clientId))
    }
  };
}
