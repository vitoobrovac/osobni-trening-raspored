import { id, localNow, shift, monday, weekday, monthEnd, passwordHash, book } from './domain.js';

const standardHours = () => [[['07:00','22:00']], [['14:00','22:00']], [['07:00','22:00']], [['14:00','22:00']], [['07:00','22:00']], [], []];
const lastStarts = () => ['20:30', '', '20:30', '', '20:30', '', ''];
export const newStudioSettings = () => ({ hours:standardHours(), advanceDays:42, lastStarts:lastStarts(), dates:{}, scheduleVersion:1 });
const trainers = () => ({
  trener: { weekly: [[['07:00','15:00']], [['14:00','18:00']], [['07:00','15:00']], [['14:00','18:00']], [['07:00','15:00']], [], []] },
  iva: { weekly: [[['12:00','22:00']], [['16:00','22:00']], [['12:00','22:00']], [['16:00','22:00']], [['12:00','22:00']], [], []] }
});

export function updateDemoSchedule(db) {
  if (db.settings.scheduleVersion) return false;
  const legacyHours = Array.from({ length: 7 }, (_, index) => index < 5 ? [['08:00','20:00']] : index === 5 ? [['09:00','13:00']] : []);
  const matches = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  if (matches(db.settings.hours,legacyHours)) {
    db.settings.hours = standardHours();
    db.settings.lastStarts = lastStarts();
  }
  const oldTrainerHours = {
    trener: legacyHours.map((windows,i) => i < 5 ? [['08:00','12:00'],['13:00','17:00']] : windows),
    iva: legacyHours.map((windows,i) => i < 5 ? [['11:00','15:00'],['16:00','20:00']] : windows)
  };
  const shifts = trainers();
  for (const trainerId of Object.keys(oldTrainerHours)) {
    if (matches(db.availability[trainerId]?.weekly,oldTrainerHours[trainerId])) db.availability[trainerId].weekly = shifts[trainerId].weekly;
  }
  db.settings.scheduleVersion = 1;
  return true;
}

export function seed() {
  const now = localNow();
  const start = shift(now.day, -9);
  const week = monday(now.day);
  const hash = passwordHash('Forma123!');
  const person = (username, role, first, last, phone, extras = {}) => ({
    id: username, username, role, first, last, phone, email: username + '@primjer.hr',
    password: hash, blocked: false, ...extras
  });
  const staff = [
    person('admin', 'admin', 'Petra', 'Jurić', '091 555 0100'),
    person('trener', 'trainer', 'Marko', 'Barišić', '091 555 0101'),
    person('iva', 'trainer', 'Iva', 'Kovač', '091 555 0102')
  ];
  const clients = [
    person('ana', 'client', 'Ana', 'Horvat', '091 555 0123', { birth: '1977-04-15', plan: 3, recurring: true, initial: 78.4, goals: 'Ojačati leđa, poboljšati pokretljivost i redovito trenirati.', notes: 'Najviše mi odgovaraju jutarnji termini.' }),
    person('josip', 'client', 'Josip', 'Marić', '098 555 0124', { birth: '1962-07-21', plan: 2, recurring: false, initial: 91, goals: 'Bolja kondicija i ravnoteža.', notes: '' }),
    person('maja', 'client', 'Maja', 'Vuković', '092 555 0125', { birth: '1989-11-02', plan: 3, recurring: true, initial: 67.5, goals: 'Povećati snagu.', notes: '' }),
    person('tomislav', 'client', 'Tomislav', 'Babić', '095 555 0126', { birth: '1971-02-19', plan: 2, recurring: true, initial: 84.2, goals: 'Povratak redovitom vježbanju.', notes: '' })
  ];
  const settings = newStudioSettings();
  const { hours } = settings;
  const db = {
    users: [...staff, ...clients], settings, blocks: [],
    availability: trainers(), staffNotices: {},
    memberships: clients.map(c => ({ id: id(), clientId: c.id, start, end: monthEnd(start), plan: c.plan, paid: c.id !== 'tomislav' })),
    bookings: [], series: [], waitlist: [],
    weights: [78.4, 78.2, 77.9, 77.5, 77.2].map((kg, i) => ({ id: id(), clientId: 'ana', day: shift(now.day, -28 + i * 7), kg })),
    privateNotes: [{ id: id(), clientId: 'ana', author: 'trener', text: 'Postupno povećavati opterećenje u vježbama za leđa.', day: now.day }],
    feedback: [],
    notifications: [{ id: id(), clientId: 'ana', key: 'welcome', message: 'Dobro došli! Svoj prvi termin možete rezervirati u rasporedu.', read: false, created: new Date().toISOString() }]
  };
  db.bookings.push({ id: id(), clientId: 'ana', membershipId: db.memberships[0].id, day: shift(week, -3), time: '10:00', status: 'attended', seriesId: null });
  const upcoming = [];
  for (let i = 0; i < 10; i++) {
    const day = shift(now.day, i);
    const opening = hours[weekday(day)][0]?.[0];
    const morning = opening && opening < '09:00' ? '09:00' : opening;
    if (morning && (i > 0 || now.time < morning)) upcoming.push({ day, time: morning });
  }
  if (upcoming[0]) {
    const { day, time } = upcoming[0];
    const hour = String(Number(time.slice(0,2)) + 1).padStart(2,'0');
    book(db, clients[0], day, time, now);
    book(db, clients[1], day, time.slice(0,2) + ':30', now);
    book(db, clients[2], day, time.slice(0,2) + ':30', now);
    book(db, clients[3], day, hour + ':30', now);
  }
  if (upcoming[2]) book(db, clients[0], upcoming[2].day, upcoming[2].time, now);
  return db;
}
