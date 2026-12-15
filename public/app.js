const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
let data, day, view = 'schedule', person = '', historyTab = 'upcoming', filter = 'all', staffFilter = 'all', weekGrid = true, monthCursor, toastTimer;
const weekdays = ['Ponedjeljak','Utorak','Srijeda','Četvrtak','Petak','Subota','Nedjelja'];
const shortDays = ['Pon','Uto','Sri','Čet','Pet','Sub','Ned'];
const labels = { admin:'Administrator', trainer:'Trener', client:'Klijent' };
const status = { booked:'Rezervirano', attended:'Održano', missed:'Propušteno', cancelled:'Otkazano', late:'Kasno otkazano' };
const paths = {
  pulse:'<path d="M2 12h5l3-7 4 14 3-7h5"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 5h2m4 0h2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  trend:'<path d="m3 17 6-6 4 4 7-8m-5 0h5v5"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 1 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  left:'<path d="m14 6-6 6 6 6"/>', right:'<path d="m10 6 6 6-6 6"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', check:'<path d="m5 12 4 4L19 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  card:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>',
  exit:'<path d="M11 4H5v16h6m-1-8h11m-4-4 4 4-4 4"/>',
  repeat:'<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  chart:'<path d="M4 4v16h17M9 16v-4m5 4V8m5 8V5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>', eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2"/>'
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const date = value => new Date(value + 'T12:00:00Z');
const fullDate = value => value ? value.split('-').reverse().join('/') : '—';
const isoDate = value => value.split('/').reverse().join('-');
const minutes = time => Number(time.slice(0,2)) * 60 + Number(time.slice(3,5));
const timeAt = minute => String(Math.floor(minute/60)).padStart(2,'0') + ':' + String(minute%60).padStart(2,'0');
const shift = (value, count) => new Date(date(value).getTime() + count * 86400000).toISOString().slice(0,10);
const endTime = value => String(Number(value.slice(0,2)) + 1).padStart(2,'0') + value.slice(2);
const monthEnd = value => {
  const d = date(value);
  const number = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(number,last));
  return d.toISOString().slice(0,10);
};
const name = user => user ? user.first + ' ' + user.last : 'Fitness centar';
const initials = user => user ? escape(user.first.slice(0,1) + user.last.slice(0,1)) : 'F';
const findUser = id => id === data.user.id ? data.user : data.users.find(u => u.id === id) || data.archivedClients?.find(u => u.id === id);
const staffName = id => {
  const user = findUser(id);
  return user ? name(user) : 'Uklonjeni korisnik';
};
const staff = () => data.user.role !== 'client';
const admin = () => data.user.role === 'admin';
const accountOptions = selected => data.users.filter(p => p.role === 'client').map(p => `<option value="${escape(p.id)}" ${p.id === selected ? 'selected' : ''}>${escape(name(p))}${p.blocked ? ' (blokiran)' : ''}</option>`).join('');
const empty = (title, detail = '') => `<div class="empty">${icon('info',24)}<strong>${escape(title)}</strong>${detail ? `<p>${escape(detail)}</p>` : ''}</div>`;
const action = (label, cmd, style = 'secondary', id = '', symbol = '') => `<button type="button" class="btn ${style}" data-cmd="${cmd}" data-id="${escape(id)}">${symbol ? icon(symbol,17) : ''}${escape(label)}</button>`;
const iconButton = (symbol, label, cmd, id = '') => `<button type="button" class="icon-btn" data-cmd="${cmd}" data-id="${escape(id)}" aria-label="${escape(label)}" title="${escape(label)}">${icon(symbol)}</button>`;
const brand = () => '<span class="brand"><img src="/logo.png" width="500" height="223" alt="Osobni trening"></span>';
const studioLinks = '<a href="https://osobni-trening.hr/" target="_blank" rel="noopener">Web-stranica</a><a href="https://osobni-trening.hr/index.php/studio-za-osobne-treninge-zagreb/" target="_blank" rel="noopener">O studiju</a>';
const studioContact = () => `<section class="panel padded"><h2>Kontakt studija</h2><p class="side-copy">Shopping Centar Prečko<br>Slavenskog 1, 10000 Zagreb<br>+385 91 5022 995<br>info@osobni-trening.hr</p><div class="studio-links">${studioLinks}</div></section>`;
const within = (value, start, end) => value >= start && value < end;
const memberOn = (clientId, value) => data.memberships.find(m => m.clientId === clientId && within(value,m.start,m.end));

const firebaseHosted = ['osobni-trening-raspored.web.app','osobni-trening-raspored.firebaseapp.com'].includes(location.hostname);
let browserApi;

async function api(url, body) {
  if (firebaseHosted) {
    browserApi ||= import('./browser-api.js').then(({createBrowserApi}) => createBrowserApi());
    return (await browserApi)(url,body);
  }
  const response = await fetch('/api/' + url, body === undefined ? {} : {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status:response.status });
  return result;
}
async function refresh(week = data?.week) {
  data = await api('state' + (week ? '?week=' + encodeURIComponent(week) : ''));
  if (!data.days.some(d => d.day === day)) {
    day = data.days.find(d => d.day >= data.now.day && d.slots.some(s => s.open && !s.past))?.day ||
      data.days.find(d => d.day === data.now.day)?.day || data.week;
  }
}
function say(message, error = false) {
  clearTimeout(toastTimer);
  toast.className = error ? 'visible error-toast' : 'visible';
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.className = ''; }, 4500);
}
function login() {
  root.innerHTML = `<main id="main" class="login-layout">
    <section class="login-main"><div class="login-brand">${brand()}</div>
    <div class="login-content"><h1>Dobro došli.</h1><p class="muted">Prijavite se za pristup rasporedu i treninzima.</p>
    <form id="login-form" class="form-stack">
      <label>Korisničko ime<input name="username" autocomplete="username" placeholder="Unesite korisničko ime" required></label>
      <label>Lozinka<span class="password"><input name="password" type="password" autocomplete="current-password" placeholder="Unesite lozinku" required>${iconButton('eye','Prikaži lozinku','password')}</span></label>
      <p class="form-error" role="alert" hidden></p><button class="btn primary login-submit">Prijavi se ${icon('arrow',18)}</button>
    </form>
    </div><div class="login-foot studio-links">${studioLinks}</div></section>
    <aside class="login-image" aria-hidden="true"></aside>
    </main>`;
}
const screens = {
  schedule:['Raspored','calendar'], bookings:['Moji termini','clock'],
  profile:['Profil','user'], clients:['Klijenti','users'],
  trainers:['Treneri','users'], availability:['Dostupnost','clock'], stats:['Statistika','chart'],
  settings:['Postavke','settings'], notifications:['Obavijesti','bell']
};
function navEntry(key) {
  const [label, symbol] = screens[key];
  const pending = key === 'clients' && admin() ? data.users.filter(user => user.deletionRequest).length : 0;
  return `<button class="nav-link ${key === view ? 'selected' : ''}" ${key === view ? 'aria-current="page"' : ''} data-cmd="view" data-id="${key}">${icon(symbol,20)}<span>${label}</span>${pending ? `<small class="nav-count" aria-label="Zahtjevi za brisanje: ${pending}">${pending}</small>` : ''}</button>`;
}
function render() {
  if (!data) return login();
  const oldGrid = root.querySelector('.week-grid-scroll');
  const gridPosition = oldGrid ? [oldGrid.scrollLeft, oldGrid.scrollTop] : null;
  const links = staff() ? ['schedule','clients','availability',...(admin() ? ['trainers','stats','settings'] : [])] : ['schedule','bookings','profile'];
  const unread = data.notifications.filter(n => !n.read).length;
  const pages = { schedule:calendar, bookings:myBookings, profile, clients:directory, trainers:directory, availability:availabilityPage, stats, settings, notifications };
  const nav = links.map(navEntry).join('');
  root.innerHTML = `<div class="layout"><aside class="sidebar">
    <button class="brand-button" data-cmd="view" data-id="schedule" aria-label="Osobni trening, raspored">${brand()}</button>
    <nav aria-label="Glavna navigacija">${nav}</nav>
    <div class="sidebar-end"><div class="account"><span class="avatar">${initials(data.user)}</span><div><strong>${escape(name(data.user))}</strong><small>${labels[data.user.role]}</small></div></div>${action('Odjava','logout','quiet','','exit')}</div>
    </aside>
    <div class="workspace"><header class="topbar"><div class="only-mobile">${brand()}</div><span class="crumb">${screens[view][0]}</span><div class="top-actions">
       <button class="icon-btn bell" data-cmd="view" data-id="notifications" aria-label="Obavijesti${unread ? ', nepročitano: ' + unread : ''}">${icon('bell')}${unread ? '<i></i>' : ''}</button>
       <button class="avatar top-avatar" data-cmd="${staff() ? 'account-menu' : 'view'}" data-id="profile" aria-label="Moj račun">${initials(data.user)}</button></div></header>
    <main id="main" class="content" tabindex="-1">${pages[view]()}</main>
    </div>
    ${staff() ? `<nav class="mobile-nav" aria-label="Glavna navigacija">${links.slice(0,3).map(navEntry).join('')}<button class="nav-link" data-cmd="more">${icon('settings')}<span>Više</span></button></nav>` : `<nav class="mobile-nav" aria-label="Glavna navigacija">${nav}</nav>`}
    </div>`;
  const newGrid = root.querySelector('.week-grid-scroll');
  if (gridPosition && newGrid) newGrid.scrollTo(...gridPosition);
}
function pageTitle(title, detail = '', extra = '') {
  return `<div class="page-title"><div><h1>${escape(title)}</h1>${detail ? `<p>${escape(detail)}</p>` : ''}</div>${extra}</div>`;
}
function stat(label, value, note, symbol, tone = 'sand') {
  return `<div class="stat"><span class="stat-icon ${tone}">${icon(symbol,19)}</span><span class="stat-label">${escape(label)}</span><strong>${escape(value)}</strong><small>${escape(note)}</small></div>`;
}
function clientBanner() {
  const membership = memberOn(data.user.id, data.now.day);
  return `<section class="hero"><div class="hero-pattern" aria-hidden="true"></div><div class="hero-content">
    <div class="hero-label"><i></i><span>${fullDate(data.now.day)}</span></div>
    <h1>Bok, ${escape(data.user.first)}!</h1><p>Odaberite termin koji vam odgovara i rezervirajte trening.</p>
    </div><div class="hero-icon" aria-hidden="true">${icon('pulse',92)}</div></section>
    <section class="stat-grid" aria-label="Članarina">
    ${stat('Preostalo ovaj tjedan',membership ? `${membership.usage.week} od ${membership.plan}` : '—','Raspoloživi treninzi','calendar')}
    ${stat('Preostalo u članarini',membership ? `${membership.usage.total} od ${membership.limit}` : '—','Raspoloživi treninzi','pulse','green')}
    ${stat('Članarina istječe',membership ? fullDate(membership.end) : '—',membership ? 'Mjesečna članarina' : 'Nema aktivne članarine','card','peach')}
    </section>`;
}
function bookingCard(b, isStaff = false) {
  return `<div class="booking-summary"><div class="day-stamp">${icon('calendar',19)}</div><div class="summary-copy">
    <strong>${isStaff ? escape(name(findUser(b.clientId))) : 'Osobni trening'}</strong>
    <small>${fullDate(b.day)} · ${b.time} – ${endTime(b.time)} ${staff() && b.seriesId ? ' · Ponavljanje' : ''}</small>
    </div>${iconButton('right','Pojedinosti termina','booking',b.id)}</div>`;
}
const chronology = (a,b) => (a.day + a.time).localeCompare(b.day + b.time);
function calendar() {
  const selected = data.days.find(d => d.day === day);
  const dayIndex = data.days.indexOf(selected);
  const weekLabel = fullDate(data.week) + ' – ' + fullDate(shift(data.week,6));
  const options = ['all','morning','afternoon','evening'].map((key,i) => `<option value="${key}" ${filter === key ? 'selected' : ''}>${['Sva vremena','Ujutro','Poslijepodne','Navečer'][i]}</option>`).join('');
  const trainerList = staff() ? data.users.filter(u => u.role === 'trainer') : [];
  const own = data.bookings.filter(b => b.status === 'booked' && !b.past &&
    (!staff() || (b.day === day && (staffFilter !== 'mine' || b.trainerId === data.user.id)))).sort(chronology);
  const visible = selected.slots.filter(s => {
    if (!staff() && (!s.open || s.past) && !s.bookings.length) return false;
    if (staffFilter === 'mine' && !s.trainers.includes(data.user.id) && !s.bookings.some(b => b.trainerId === data.user.id)) return false;
    return filter === 'all' || (filter === 'morning' && s.time < '12:00') ||
      (filter === 'afternoon' && s.time >= '12:00' && s.time < '17:00') || (filter === 'evening' && s.time >= '17:00');
  });
  const reminder = data.notifications.find(n => !n.read);
  return `${staff() ? pageTitle('Raspored treninga','Pregled termina, rezervacija i dostupnosti trenera.', `<div class="row wrap">${action('Rezerviraj termin','manual-book','primary','','plus')}${admin() ? action('Blokiraj termin','block-slot') : ''}</div>`) : clientBanner()}
  <div class="calendar-layout"><section class="panel calendar-panel">
    <div class="calendar-head"><div class="section-title"><span class="stat-icon sand">${icon('calendar',19)}</span><div><h2>Tjedni raspored</h2><p>${weekLabel}</p></div></div>
     <div class="row week-controls">${iconButton('left','Prethodni tjedan','week','-7')}${action(weekGrid ? 'Ovaj tjedan' : 'Danas','today','secondary')}${iconButton('right','Sljedeći tjedan','week','7')}</div></div>
    <div class="week-days" aria-label="Dani u tjednu" ${weekGrid ? 'hidden' : ''}>${data.days.map((d,i) => `<button class="week-day ${d.day === day ? 'active-day' : ''}" aria-pressed="${d.day === day}" data-cmd="day" data-id="${d.day}" aria-label="${weekdays[i]}, ${fullDate(d.day)}"><strong>${shortDays[i]}</strong><span class="day-date">${fullDate(d.day)}</span><i class="${d.slots.some(s => s.open && !s.past && !s.full) ? 'available-dot' : ''}"></i></button>`).join('')}</div>
    <div class="slot-head"><div><h3>${weekGrid ? 'Tjedna mreža' : weekdays[dayIndex] + ', ' + fullDate(day)}</h3><p>${!weekGrid && selected.closed ? escape(selected.closed) : 'Trajanje treninga: 60 min'}</p></div><div class="row wrap">
      <button class="btn ${weekGrid ? 'outline' : 'secondary'}" data-cmd="week-grid" aria-pressed="${weekGrid}">${weekGrid ? 'Dnevni popis' : 'Tjedna mreža'}</button>
      ${staff() && !admin() ? `<select id="staff-filter" aria-label="Prikaz rasporeda"><option value="all">Svi treneri</option><option value="mine" ${staffFilter === 'mine' ? 'selected' : ''}>Moj raspored</option></select>` : ''}
      ${weekGrid ? '' : `<select id="time-filter" aria-label="Filtriraj termine">${options}</select>`}</div></div>
    ${weekGrid ? staff() ? staffTimeline() : calendarGrid() : visible.length ? `<div class="slots">${visible.map(s => slotRow(s)).join('')}</div>` : empty('Nema termina za prikaz',selected.closed ? '' : 'Odaberite drugi dan ili promijenite filtar.')}
  </section>
  <aside class="calendar-aside">
    ${staff() ? weeklyNotices() : ''}
    ${weekGrid ? monthCalendar() : ''}
    <section class="panel side-panel"><div class="section-title"><span class="stat-icon sand">${icon('clock',18)}</span><h2>${staff() ? 'Rezervacije za dan' : 'Sljedeći trening'}</h2></div>
    ${own.length ? own.slice(0,staff() ? own.length : 1).map(b => bookingCard(b,staff())).join('') : empty('Nema nadolazećih treninga',staff() ? '' : 'Odaberite slobodan termin u rasporedu.')}
    ${!staff() ? `<button class="text-btn" data-cmd="view" data-id="bookings">Svi moji termini ${icon('arrow',16)}</button>` : ''}</section>
    ${staff() ? `<section class="panel side-panel"><div class="section-title"><span class="stat-icon green">${icon('users',18)}</span><h2>Treneri tog dana</h2></div>${trainerList.filter(u => !u.blocked).map(u => {
      const windows = data.availability[u.id]?.[day] ?? data.availability[u.id]?.weekly?.[dayIndex] ?? [];
      return `<div class="compact-row"><strong>${escape(name(u))}</strong><small>${windows.length ? windows.map(w => w.join(' – ')).join(', ') : 'Slobodan dan'}</small></div>`;
    }).join('') || empty('Nema trenera')}</section>` :
    `<section class="panel side-panel"><div class="section-title"><span class="stat-icon green">${icon('info',18)}</span><h2>Otkazivanje termina</h2></div><p class="muted side-copy">Termin možete otkazati do 21:00 dan prije treninga bez gubitka treninga.</p></section>
     ${reminder ? `<section class="panel side-panel"><div class="section-title"><span class="stat-icon peach">${icon('bell',18)}</span><h2>Nova obavijest</h2></div><p class="muted side-copy">${escape(reminder.message)}</p><button class="text-btn" data-cmd="view" data-id="notifications">Sve obavijesti ${icon('arrow',16)}</button></section>` : ''}`}
  </aside></div>`;
}
function calendarGrid() {
  const times = [...new Set(data.days.flatMap(d => d.slots.map(slot => slot.time)))].sort();
  if (!times.length) return empty('Nema termina za prikaz');
  return `<div class="grid-legend"><span class="grid-free">Slobodan</span><span class="grid-full">Popunjen</span><span class="grid-booked">Moj termin</span></div><div class="week-grid-scroll" tabindex="0" role="region" aria-label="Tjedna mreža termina">
    <table class="week-grid"><thead><tr><th scope="col">Vrijeme</th>${data.days.map((d,i) => `<th scope="col" class="${d.day === day ? 'grid-selected' : ''}"><button data-cmd="day" data-id="${d.day}"><strong>${shortDays[i]}</strong><small>${fullDate(d.day)}</small></button></th>`).join('')}</tr></thead>
    <tbody>${times.map(time => `<tr><th scope="row">${time}</th>${data.days.map(d => {
      const slot = d.slots.find(s => s.time === time);
      if (!slot) return '<td></td>';
      const booking = slot.bookings[0];
      if (staffFilter === 'mine' && !slot.trainers.includes(data.user.id) && !slot.bookings.some(b => b.trainerId === data.user.id)) return '<td></td>';
      const active = slot.open && !slot.past;
      const label = !staff() && booking ? 'Moj termin' : staff() && booking ? (slot.count + '/2 rezervirano') : active ? (slot.full ? 'Popunjen' : 'Slobodan') : '';
      if (!label) return '<td></td>';
      const cmd = staff() ? 'slot' : booking ? 'booking' : slot.full ? (slot.waiting ? 'wait-detail' : 'wait') : 'slot';
      const tone = booking ? 'grid-booked' : slot.full ? 'grid-full' : 'grid-free';
      return `<td><button class="grid-slot ${tone}" data-cmd="${cmd}" data-day="${d.day}" data-id="${!staff() && booking ? booking.id : time}" aria-label="${fullDate(d.day)} u ${time}, ${label}" title="${time} · ${label}"><span>${label}</span></button></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const trainerTones = ['sage','sky','rose','gold','violet','mint','clay','slate'];
const activeTrainers = () => data.users.filter(u => u.role === 'trainer' && !u.blocked);
const toneOf = trainerId => trainerTones[Math.max(0,activeTrainers().findIndex(u => u.id === trainerId)) % trainerTones.length];
const slotForStaff = slot => staffFilter !== 'mine' || slot.trainers.includes(data.user.id) || slot.bookings.some(b => b.trainerId === data.user.id);
function timelineShifts(shifts, start) {
  const points = [...new Set(shifts.flatMap(shift => [shift.from,shift.to]))].sort();
  return points.slice(0,-1).map((from,i) => {
    const to = points[i+1];
    const active = shifts.filter(shift => shift.from <= from && shift.to >= to);
    return active.map((shift,lane) => {
      const trainer = findUser(shift.trainerId);
      const label = `${name(trainer)} · ${from} – ${to}`;
      return `<div class="shift-band ${active.length > 2 ? 'compact-shift' : ''} tone-${toneOf(shift.trainerId)}" style="--offset:${(minutes(from)-start)/30};--duration:${(minutes(to)-minutes(from))/30};--lane:${lane/active.length*100}%;--span:${100/active.length}%" role="img" aria-label="${escape(label)}" title="${escape(label)}"><span aria-hidden="true">${escape(trainer.first)}</span></div>`;
    }).join('');
  }).join('');
}
function timelineDay(day, start) {
  const shifts = day.shifts.filter(shift => staffFilter !== 'mine' || shift.trainerId === data.user.id);
  const slots = day.slots.filter(s => slotForStaff(s) && (s.bookings.length || (s.blocked && !day.closed) || (s.open && !s.past)));
  return `<div class="timeline-day${day.closed ? ' closed-day' : ''}">${timelineShifts(shifts,start)}${slots.map(s => {
    const label = s.bookings.length ? s.bookings.map(b => name(findUser(b.clientId))).join(' · ') : s.blocked ? 'Blokiran' : 'Slobodan';
    const type = s.bookings.length ? 'timeline-booked' : s.blocked ? 'timeline-blocked' : 'timeline-free';
    return `<button class="timeline-slot ${type}" ${s.blocked && !s.bookings.length ? 'disabled' : ''} style="--offset:${(minutes(s.time)-start)/30};--side:${s.time.endsWith(':30') ? '.5' : '0'}" data-cmd="slot" data-day="${day.day}" data-id="${s.time}" aria-label="${fullDate(day.day)} ${s.time} – ${endTime(s.time)}, ${escape(label)}" title="${s.time} – ${endTime(s.time)} · ${escape(label)}"><strong>${s.time}</strong>${s.bookings.length || s.blocked ? `<span>${escape(label)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
function staffTimeline() {
  const range = data.days.flatMap(d => [...d.hours.flatMap(([from,to]) => [minutes(from),minutes(to)]),
    ...d.slots.filter(s => s.bookings.length || (s.blocked && !d.closed)).flatMap(s => [minutes(s.time),minutes(s.time)+60])]);
  if (!range.length) return empty('Nema termina za prikaz');
  const start = Math.floor(Math.min(...range)/60)*60;
  const end = Math.ceil(Math.max(...range)/60)*60;
  const halfHours = (end-start)/30;
  const trainerIds = [...new Set(data.days.flatMap(d => d.shifts.filter(shift => staffFilter !== 'mine' || shift.trainerId === data.user.id).map(shift => shift.trainerId)))];
  return `<div class="trainer-legend">${trainerIds.map(id => `<span><i class="tone-${toneOf(id)}"></i>${escape(name(findUser(id)))}</span>`).join('')}</div>
  <div class="week-grid-scroll timeline-scroll" tabindex="0" role="region" aria-label="Tjedna mreža termina">
   <div class="timeline" style="--half-hours:${halfHours}">
    <div class="timeline-head"><span>Vrijeme</span>${data.days.map((d,i) => `<div class="${d.day === day ? 'grid-selected' : ''}"><button data-cmd="day" data-id="${d.day}"><strong>${shortDays[i]}</strong><small>${fullDate(d.day)}</small></button>${d.note ? iconButton('bell','Obavijest za ' + fullDate(d.day),'view-staff-notice',d.day) : ''}</div>`).join('')}</div>
    <div class="timeline-body"><div class="timeline-hours">${Array.from({ length:halfHours/2 },(_,i) => `<span>${timeAt(start + 60*i)}</span>`).join('')}</div>
      ${data.days.map(d => timelineDay(d,start)).join('')}</div></div></div>`;
}
function weeklyNotices() {
  const notices = data.days.filter(d => d.note);
  return notices.length ? `<section class="panel side-panel"><h2>Obavijesti za trenere</h2>${notices.map(d => `<div class="compact-row"><strong>${fullDate(d.day)}</strong><p class="preserve">${escape(d.note)}</p></div>`).join('')}</section>` : '';
}
function monthCalendar() {
  const month = monthCursor || day.slice(0,7) + '-01';
  const start = shift(month,-((date(month).getUTCDay()+6)%7));
  return `<section class="panel side-panel"><div class="section-title space">
    ${iconButton('left','Prethodni mjesec','month','-1')}<h2>${new Intl.DateTimeFormat('hr-HR',{month:'long',year:'numeric',timeZone:'UTC'}).format(date(month))}</h2>${iconButton('right','Sljedeći mjesec','month','1')}</div>
    <div class="mini-month" aria-label="Mjesečni kalendar">${shortDays.map(label => `<small>${label}</small>`).join('')}${Array.from({ length:42 },(_,i) => {
      const value = shift(start,i);
      const current = value === day;
      const inWeek = data.days.some(d => d.day === value);
      return `<button class="${value.slice(0,7) !== month.slice(0,7) ? 'off-month' : ''} ${inWeek ? 'in-week' : ''} ${current ? 'mini-selected' : ''}" data-cmd="calendar-date" data-id="${value}" aria-label="${fullDate(value)}" aria-pressed="${current}">${date(value).getUTCDate()}</button>`;
    }).join('')}</div></section>`;
}
function slotRow(slot) {
  const own = !staff() && slot.bookings[0];
  const full = slot.full;
  const disabled = !slot.open || slot.past;
  const state = own ? 'Moj termin' : slot.past ? 'Prošlo' : !slot.open ? (slot.blocked ? 'Blokirano' : 'Nedostupno') : full ? 'Popunjen' : staff() ? `${slot.count}/2 rezervirano` : 'Slobodan';
  return `<div class="slot-row ${own ? 'my-slot' : ''}">
    <div class="slot-time"><span class="time-icon">${icon('clock',17)}</span><div><strong>${slot.time}</strong><small>do ${endTime(slot.time)}</small></div></div>
    <div class="slot-details"><span class="pill ${own ? 'sand' : disabled ? 'neutral' : full ? 'peach' : 'green'}"><i></i>${state}</span>
    ${staff() && slot.bookings.length ? `<small class="slot-names">${slot.bookings.map(b => escape(name(findUser(b.clientId)))).join(' · ')}</small>` : ''}</div>
    <div class="slot-action">${staff() && (slot.bookings.length || !disabled) ? action('Detalji','slot','secondary',slot.time) :
      own ? action('Detalji','booking','outline',own.id) :
      disabled ? '' : full ? (slot.waiting ? action('Na listi','wait-detail','secondary',slot.time) : action('Obavijesti me','wait','secondary',slot.time)) :
      action('Rezerviraj','slot','primary',slot.time)}</div></div>`;
}
function myBookings() {
  const all = [...data.bookings].sort(chronology);
  const upcoming = all.filter(b => b.status === 'booked' && !b.past);
  const past = all.filter(b => !upcoming.includes(b)).reverse();
  const tabs = [['upcoming','Nadolazeći'],['past','Povijest'],['wait','Liste čekanja']];
  const lists = {
    upcoming:upcoming.map(b => bookingCard(b)).join(''),
    past:past.map(b => `<div class="history-row">${bookingCard(b)}<span class="pill neutral">${status[b.status]}</span></div>`).join(''),
    wait:data.waitlist.filter(w => w.day > data.now.day || (w.day === data.now.day && w.time > data.now.time)).map(w => `<div class="list-row"><div><strong>${fullDate(w.day)} u ${w.time}</strong><p>Obavijest kada se oslobodi mjesto</p></div>${action('Ukloni','unwait-confirm','secondary',w.id)}</div>`).join('')
  };
  return `${pageTitle('Moji termini','Pregled rezervacija i prethodnih treninga.',action('Pronađi termin','view','primary','schedule','plus'))}
    <section class="panel padded"><div class="tabs">${tabs.map(([key,label]) => action(label,'history',historyTab === key ? 'tab active-tab' : 'tab',key)).join('')}</div>
    ${lists[historyTab] || empty('Nema termina za prikaz')}</section>`;
}
const kg = value => new Intl.NumberFormat('hr-HR',{maximumFractionDigits:2}).format(value) + ' kg';
function chart(weights) {
  if (!weights.length) return empty('Nema evidentiranih mjerenja.');
  const values = weights.map(w => w.kg);
  const low = Math.min(...values) - 0.6;
  const high = Math.max(...values) + 0.6;
  const days = weights.map(w => +date(w.day));
  const span = days.at(-1) - days[0];
  const points = values.map((value,i) => [span ? 46 + (days[i] - days[0]) / span * 460 : 276, 130 - 105 * ((value-low)/(high-low))]);
  return `<svg class="weight-chart" viewBox="0 0 535 160" role="img" aria-label="Graf tjelesne težine. Početno mjerenje ${kg(values[0])}, zadnje mjerenje ${kg(values.at(-1))}.">
  ${[low, (high+low)/2, high].map((value,i) => `<line x1="46" y1="${130-52.5*i}" x2="506" y2="${130-52.5*i}" stroke="#e5d9c9" stroke-dasharray="4 4"/><text x="0" y="${134-52.5*i}">${Math.round(value*10)/10}</text>`).join('')}
  <polyline points="${points.map(p => p.join(',')).join(' ')}" fill="none" stroke="#805632" stroke-width="3" vector-effect="non-scaling-stroke"/>
  ${points.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#805632"/>`).join('')}
  <text x="46" y="153">${fullDate(weights[0].day)}</text>${span ? `<text x="506" y="153" text-anchor="end">${fullDate(weights.at(-1).day)}</text>` : ''}</svg>`;
}
function progress(user) {
  const weights = data.weights.filter(w => w.clientId === user.id).sort((a,b) => a.day.localeCompare(b.day));
  return `<div class="progress-layout">
    <section class="panel padded"><div class="section-title"><span class="stat-icon sand">${icon('trend',18)}</span><h2>Tjelesna težina</h2></div>
      <div class="weight-values"><div><small>Početna težina</small><strong>${user.initial ? kg(user.initial) : '—'}</strong></div><div><small>Trenutna težina</small><strong>${weights.length ? kg(weights.at(-1).kg) : user.initial ? kg(user.initial) : '—'}</strong></div></div>
      ${chart(weights)}${staff() ? action('Dodaj mjerenje','weight','primary',user.id,'plus') : ''}
    </section>
    <section class="panel padded"><div class="section-title"><span class="stat-icon green">${icon('pulse',18)}</span><h2>Ciljevi treninga</h2></div><p class="side-copy preserve">${escape(user.goals || 'Ciljevi još nisu uneseni.')}</p>
    <h3>Povijest mjerenja</h3>${weights.length ? weights.toReversed().map(w => `<div class="compact-row horizontal"><span>${fullDate(w.day)}</span><strong>${kg(w.kg)}</strong></div>`).join('') : empty('Nema mjerenja')}</section>
  </div>`;
}
function details(user) {
  const info = [['Ime i prezime',name(user)],['Korisničko ime',user.username],['Telefon',user.phone],['E-pošta',user.email],['Datum rođenja',user.birth ? fullDate(user.birth) : '']];
  if (staff()) info.push(['Ponavljajući termini',user.recurring ? 'Omogućeni' : 'Onemogućeni']);
  return `<dl class="details">${info.map(([k,v]) => `<div><dt>${k}</dt><dd>${escape(v || '—')}</dd></div>`).join('')}</dl>`;
}
function memberList(user) {
  const memberships = data.memberships.filter(m => m.clientId === user.id).sort((a,b) => b.start.localeCompare(a.start));
  return `${memberships.length ? memberships.map(m => `<div class="list-row">
  <div><strong>${m.plan} treninga tjedno</strong><p>${fullDate(m.start)} – ${fullDate(m.end)}</p><p>Preostalo ukupno: ${m.usage.total} od ${m.limit}${m.active ? ' · Preostalo ovaj tjedan: ' + m.usage.week : ''}</p>
  <div class="row wrap"><span class="pill ${m.active ? 'green' : 'neutral'}">${m.active ? 'Aktivna' : m.start > data.now.day ? 'Buduća' : 'Istekla'}</span><span class="pill ${m.paid ? 'green' : 'peach'}">${m.paid ? 'Plaćeno' : 'Neplaćeno'}</span></div></div>
  ${admin() ? action(m.paid ? 'Označi neplaćeno' : 'Označi plaćeno','payment','secondary',m.id) : ''}</div>`).join('') : empty('Nema evidentiranih članarina')}`;
}
function profile() {
  return `${pageTitle('Moj profil','Osobni podaci, članarina i napredak.',action('Odjava','logout','secondary','','exit'))}
  <div class="progress-layout"><section class="panel padded"><div class="section-title"><span class="avatar">${initials(data.user)}</span><h2>Osobni podaci</h2></div>${details(data.user)}${data.user.notes ? `<p class="preserve">${escape(data.user.notes)}</p>` : ''}</section>
  <section class="panel padded"><div class="section-title"><span class="stat-icon sand">${icon('card',18)}</span><h2>Članarine</h2></div>${memberList(data.user)}</section></div>
  <h2 class="profile-section">Moj napredak</h2>${progress(data.user)}${studioContact()}`;
}
function clientRemovalControls(user) {
  const request = user.deletionRequest;
  if (!request) return action('Izbriši klijenta','client-remove','danger-outline',user.id);
  const trainer = findUser(request.trainerId);
  return `<div class="notice peach deletion-notice">${icon('info')}<div><strong>Čeka odobrenje brisanja</strong>
    <p>${fullDate(request.day)}${trainer ? ' · ' + escape(name(trainer)) : ''}. Račun je i dalje dostupan klijentu.</p>
    ${admin() ? `<div class="row wrap">${action('Odobri brisanje','approve-removal','danger-outline',user.id)}${action('Odbij zahtjev','reject-removal','secondary',user.id)}</div>` : ''}</div></div>`;
}
function archivedDirectory() {
  if (!admin() || !data.archivedClients?.length) return '';
  return `<details class="panel padded client-archive"><summary>Arhiva klijenata (${data.archivedClients.length})</summary>
    ${data.archivedClients.map(u => `<div class="list-row"><div><strong>${escape(name(u))}</strong><p>Uklonjen ${fullDate(u.deletedAt)}</p></div>${action('Vrati klijenta','client-restore','secondary',u.id)}</div>`).join('')}</details>`;
}
function directory() {
  const trainerPage = view === 'trainers';
  const role = trainerPage ? 'trainer' : 'client';
  const user = findUser(person);
  if (user?.role === role) {
    return `${pageTitle(name(user),trainerPage ? 'Podaci trenera' : 'Profil klijenta',`<div class="row wrap">${action('Natrag','person','secondary')}${action('Uredi račun','edit','primary',user.id)}</div>`)}
      <div class="progress-layout"><section class="panel padded"><div class="section-title"><span class="avatar">${initials(user)}</span><h2>Osobni podaci</h2></div>
      ${trainerPage ? `<dl class="details"><div><dt>Korisničko ime</dt><dd>${escape(user.username)}</dd></div><div><dt>Telefon</dt><dd>${escape(user.phone)}</dd></div><div><dt>E-pošta</dt><dd>${escape(user.email)}</dd></div></dl>` : details(user)}
      ${user.notes ? `<h3>Napomene</h3><p class="preserve">${escape(user.notes)}</p>` : ''}
      <div class="row wrap">${admin() ? action(user.blocked ? 'Aktiviraj račun' : 'Blokiraj račun','block-account-confirm','secondary',user.id) : ''}${trainerPage ? action('Dostupnost','trainer-availability','secondary',user.id) + (admin() ? action('Izbriši trenera','trainer-remove','danger-outline',user.id) : '') : !user.deletionRequest ? clientRemovalControls(user) : ''}</div>
      ${!trainerPage && user.deletionRequest ? clientRemovalControls(user) : ''}</section>
      ${trainerPage ? '' : `<section class="panel padded"><div class="section-title"><span class="stat-icon sand">${icon('card')}</span><h2>Članarine</h2></div>${memberList(user)}${action('Obnovi članarinu','renew','primary',user.id,'plus')}</section>`}</div>
      ${trainerPage ? '' : `${progress(user)}${trainingFeedback(user.id)}<section class="panel padded"><div class="section-title"><span class="stat-icon peach">${icon('user')}</span><h2>Privatne bilješke</h2></div>
      <p class="muted">Vidljive samo trenerima i administratoru.</p>${data.privateNotes.filter(n => n.clientId === user.id).toReversed().map(n => `<div class="compact-row"><strong>${fullDate(n.day)} · ${escape(staffName(n.author))}</strong><p class="preserve">${escape(n.text)}</p></div>`).join('')}${action('Dodaj bilješku','private-note','secondary',user.id,'plus')}</section>`}`;
  }
  const trainerCount = trainerPage ? activeTrainers().length : 0;
  const people = data.users.filter(u => u.role === role).sort((a,b) => Number(Boolean(b.deletionRequest)) - Number(Boolean(a.deletionRequest)));
  return `${pageTitle(trainerPage ? 'Treneri' : 'Klijenti',trainerPage ? `${trainerCount} / ${data.trainerLimit} aktivnih trenera` : 'Računi, članarine i napredak klijenata.',trainerPage && trainerCount >= data.trainerLimit ? '' : action(trainerPage ? 'Novi trener' : 'Novi klijent','new-account','primary',role,'plus'))}
    <section class="panel padded"><label class="search">Pretraga<input id="search" type="search" placeholder="Pretraži po imenu ili korisničkom imenu"></label>
    <div id="directory">${people.map(u => `<div class="list-row${u.deletionRequest ? ' pending-client' : ''}" data-search="${escape((name(u)+' '+u.username).toLocaleLowerCase('hr'))}"><div class="account"><span class="avatar">${initials(u)}</span><div><strong>${escape(name(u))}</strong><small>${escape(u.email)}${u.blocked ? ' · Blokiran račun' : ''}</small>${u.deletionRequest ? '<span class="pill peach">Čeka odobrenje brisanja</span>' : ''}</div></div>${action(u.deletionRequest && admin() ? 'Pregledaj zahtjev' : 'Otvori profil','person','secondary',u.id)}</div>`).join('') || empty('Nema računa za prikaz')}<p id="no-results" class="muted" hidden>Nema rezultata pretrage.</p></div></section>${trainerPage ? '' : archivedDirectory()}`;
}
function trainingFeedback(clientId) {
  const entries = data.feedback.filter(item => item.clientId === clientId).toReversed();
  return `<section class="panel padded profile-section"><h2>Doživljaj treninga</h2>${entries.length ? entries.map(item => {
    const booking = data.bookings.find(b => b.id === item.bookingId);
    return `<div class="compact-row"><strong>${fullDate(booking?.day || item.day || item.created?.slice(0,10))}${booking ? ' · ' + booking.time : ''}</strong><p class="preserve">${escape(item.text)}</p></div>`;
  }).join('') : empty('Klijent još nije ostavio bilješku o treningu.')}</section>`;
}
function notifications() {
  return `${pageTitle('Obavijesti','Podsjetnici, poruke i slobodna mjesta na treningu.',data.notifications.some(n => !n.read) ? action('Označi sve kao pročitano','read','secondary','','check') : '')}
    <section class="panel padded">${data.notifications.length ? data.notifications.map(n => `<div class="list-row"><span class="stat-icon ${n.read ? 'neutral' : 'sand'}">${icon('bell',18)}</span><div class="grow"><strong>${escape(n.message)}</strong><p>${fullDate(n.created.slice(0,10))}${!n.read ? ' · Novo' : ''}</p></div></div>`).join('') : empty('Nemate novih obavijesti')}</section>`;
}
let trainerChoice = '';
const printWindows = windows => (windows || []).map(w => w.join('–')).join(', ');
function weekInputs(windows, readOnly = false) {
  return weekdays.map((label,i) => `<label class="window-row"><span>${label}</span><input name="window${i}" value="${escape(printWindows(windows[i]))}" placeholder="Slobodan dan" ${readOnly ? 'readonly' : ''}></label>`).join('');
}
function availabilityPage() {
  const trainers = data.users.filter(p => p.role === 'trainer');
  const trainer = trainers.find(p => p.id === trainerChoice) || trainers.find(p => p.id === data.user.id) || trainers[0];
  if (!trainer) return pageTitle('Dostupnost trenera') + empty('Još nema trenera');
  trainerChoice = trainer.id;
  const schedule = data.availability[trainer.id] || { weekly:[] };
  const editable = admin() || trainer.id === data.user.id;
  const overrides = Object.entries(schedule).filter(([key]) => key !== 'weekly' && key >= data.now.day).sort();
  return `${pageTitle('Dostupnost trenera','Radni dani, pauze i iznimke po datumima.')}
    <div class="progress-layout"><section class="panel padded"><label>Trener<select id="trainer-choice">${trainers.map(p => `<option value="${escape(p.id)}" ${trainer.id === p.id ? 'selected' : ''}>${escape(name(p))}</option>`).join('')}</select></label>
    <h2>Redovni tjedan</h2><p class="muted">Unesite intervale poput 08:00–12:00, 13:00–17:00. Prazno polje označava slobodan dan.</p>
    <form class="form-stack" data-action="weekly-availability"><input type="hidden" name="trainerId" value="${escape(trainer.id)}">${weekInputs(schedule.weekly,!editable)}
    ${editable ? '<p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi raspored</button>' : ''}</form></section>
    <section class="panel padded"><div class="section-title"><span class="stat-icon sand">${icon('calendar')}</span><h2>Iznimke po datumima</h2></div><p class="muted">Iznimka zamjenjuje redovni raspored odabranog dana.</p>
    ${overrides.map(([key,windows]) => `<div class="list-row"><div><strong>${fullDate(key)}</strong><p>${escape(printWindows(windows) || 'Slobodan dan')}</p></div>${editable ? action('Uredi','availability-date','secondary',key) : ''}</div>`).join('') || empty('Nema budućih iznimaka')}
    ${editable ? action('Dodaj iznimku','availability-date','primary','','plus') : ''}</section></div>`;
}
function settings() {
  const overrides = Object.entries(data.settings.dates || {}).filter(([key]) => key >= data.now.day).sort();
  const notices = Object.entries(data.staffNotices).filter(([key]) => key >= data.now.day).sort();
  return `${pageTitle('Postavke centra','Radno vrijeme, blagdani i pravila rezervacije.')}
    <div class="progress-layout"><section class="panel padded"><h2>Redovno radno vrijeme</h2><p class="muted">Unesite intervale poput 07:00–12:00, 13:00–22:00. Prazan raspored označava zatvoren dan. Ako ne unesete zadnji početak, trening se može rezervirati do sat vremena prije zatvaranja.</p>
    <form class="form-stack" data-action="settings">${weekdays.map((label,i) => `<fieldset class="studio-day"><legend>${label}</legend><div class="form-grid">${field('Radno vrijeme','window'+i,printWindows(data.settings.hours[i]),'placeholder="Zatvoreno"')}${field('Zadnji početak','last'+i,data.settings.lastStarts?.[i],'type="time" step="1800"')}</div></fieldset>`).join('')}
      <label>Koliko dana unaprijed se može rezervirati<input type="number" min="1" max="180" required name="advanceDays" value="${data.settings.advanceDays}"></label>
      <p class="muted">Termini traju 60 minuta. Svakih 30 minuta mogu početi najviše dva treninga. Rok za povrat treninga pri otkazivanju je 21:00 prethodnog dana.</p>
      <p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi postavke</button></form></section>
    <div class="settings-stack"><section class="panel padded"><h2>Radno vrijeme za određeni datum</h2><p class="muted">Iznimka zamjenjuje redovno radno vrijeme. Postojeće rezervacije ostaju u rasporedu.</p>
    ${overrides.map(([key,item]) => `<div class="list-row"><div><strong>${fullDate(key)}</strong><p>${escape(printWindows(item.windows) || 'Zatvoreno')}${item.last ? ' · Zadnji početak ' + item.last : ''}</p></div>${action('Uredi','studio-date', 'secondary',key)}</div>`).join('') || empty('Nema budućih iznimaka')}
    ${action('Dodaj iznimku','studio-date','primary','','plus')}</section>
    <section class="panel padded"><h2>Obavijesti za trenere</h2><p class="muted">Obavijest se prikazuje uz odabrani datum u rasporedu osoblja.</p>
    ${notices.map(([key,note]) => `<div class="list-row"><div><strong>${fullDate(key)}</strong><p class="preserve">${escape(note)}</p></div>${action('Uredi','staff-notice','secondary',key)}</div>`).join('') || empty('Nema budućih obavijesti')}
    ${action('Dodaj obavijest','staff-notice','primary','','plus')}</section>
    <section class="panel padded"><div class="section-title"><span class="stat-icon peach">${icon('calendar')}</span><h2>Blagdani i blokade</h2></div>
    ${data.blocks.filter(b => b.day >= data.now.day).sort((a,b) => a.day.localeCompare(b.day)).map(b => `<div class="list-row"><div><strong>${fullDate(b.day)} · ${b.time || 'Cijeli dan'}</strong><p>${escape(b.reason)}</p></div>${action('Ukloni','unblock','secondary',b.id)}</div>`).join('') || empty('Nema budućih blokada')}
    ${action('Dodaj blokadu','block-slot','primary','','plus')}</section></div></div>`;
}
function stats() {
  const bookings = data.bookings.filter(b => b.day >= data.week && b.day < shift(data.week,7));
  const active = bookings.filter(b => ['booked','attended','missed'].includes(b.status));
  const attended = bookings.filter(b => b.status === 'attended').length;
  const missed = bookings.filter(b => b.status === 'missed').length;
  const expiry = data.memberships.filter(m => m.active && m.end <= shift(data.now.day,7)).sort((a,b) => a.end.localeCompare(b.end));
  const slots = data.days.flatMap(d => d.slots.filter(s => s.open));
  const occupied = slots.reduce((sum,s) => sum + s.count,0);
  return `${pageTitle('Statistika','Pregled rezervacija, dolazaka i članarina.')}
  <div class="stat-grid">${stat('Rezervirani treninzi',active.length,'Odabrani tjedan','calendar')}${stat('Popunjenost',slots.length ? Math.round(100*occupied/(slots.length*2))+' %' : '—','U dostupnim terminima','chart','green')}${stat('Evidentirani dolasci',attended,missed+' propuštenih treninga','check','peach')}</div>
  <div class="progress-layout"><section class="panel padded"><div class="section-title space"><div><h2>Tjedni pregled</h2><p>${fullDate(data.week)} – ${fullDate(shift(data.week,6))}</p></div><div class="row">${iconButton('left','Prethodni tjedan','week','-7')}${iconButton('right','Sljedeći tjedan','week','7')}</div></div>
  ${data.days.map((d,i) => {const count = active.filter(b => b.day === d.day).length;return `<div class="bar-row"><span>${weekdays[i]}</span><progress max="${Math.max(1,...data.days.map(day => active.filter(b => b.day === day.day).length))}" value="${count}" aria-label="${weekdays[i]}, broj rezervacija"></progress><strong>${count}</strong></div>`;}).join('')}</section>
  <section class="panel padded"><div class="section-title"><span class="stat-icon peach">${icon('card')}</span><h2>Istječu u sljedećih 7 dana</h2></div>
  ${expiry.map(m => `<div class="list-row"><div><strong>${escape(name(findUser(m.clientId)))}</strong><p>${fullDate(m.end)} · ${m.paid ? 'Plaćeno' : 'Neplaćeno'}</p></div>${action('Profil','person', 'secondary',m.clientId)}</div>`).join('') || empty('Nema skorašnjih isteka')}</section></div>`;
}
const field = (label, key, value = '', options = '') => `<label>${label}<input name="${key}" value="${escape(value)}" ${options}></label>`;
const dateField = (label, key, value = '', readOnly = false) => field(label,key,value ? fullDate(value) : '',
  `data-date placeholder="dd/mm/yyyy" pattern="[0-9]{2}/[0-9]{2}/[0-9]{4}" maxlength="10" title="Upišite datum u obliku dd/mm/yyyy" ${readOnly ? 'readonly' : 'required'}`);
const hidden = (key,value) => `<input type="hidden" name="${key}" value="${escape(value)}">`;
const check = (label,key,selected = false) => `<label class="checkbox"><input type="checkbox" name="${key}" ${selected ? 'checked' : ''}><span>${label}</span></label>`;
const textField = (label,key,value = '',required = false) => `<label>${label}<textarea name="${key}" rows="3" maxlength="2000" ${required ? 'required' : ''}>${escape(value)}</textarea></label>`;
const plans = value => `<label>Treninzi tjedno<select name="plan"><option value="2">2 treninga · ukupno 9</option><option value="3" ${Number(value) === 3 ? 'selected' : ''}>3 treninga · ukupno 13</option></select></label>`;
const expiryFields = (start = data.now.day) => `<div class="form-grid">${dateField('Početak članarine','start',start)}${dateField('Istek članarine','end',monthEnd(start),true)}</div>`;
function show(title, content) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>${iconButton('close','Zatvori','close')}</div><div class="dialog-content">${content}</div>`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('.dialog-head button').focus();
}
function formDialog(title, key, content, submit = 'Spremi', tone = 'primary') {
  show(title,`<form data-action="${key}" class="form-stack">${content}<p class="form-error" role="alert" hidden></p><div class="dialog-actions">${action('Natrag','close','secondary')}<button class="btn ${tone}">${submit}</button></div></form>`);
}
function accountDialog(role, user) {
  const b = user || {};
  formDialog(user ? 'Uredi račun' : role === 'trainer' ? 'Novi trener' : 'Novi klijent','account',
    `${hidden('role',role)}${user ? hidden('id',user.id) : ''}
    <div class="form-grid">${field('Ime','first',b.first,'required maxlength="120"')}${field('Prezime','last',b.last,'required maxlength="120"')}
    ${field('Korisničko ime','username',b.username,'required minlength="3" maxlength="40" autocomplete="off"')}
    ${field(user ? 'Nova lozinka (opcionalno)' : 'Lozinka','password','','type="password" autocomplete="new-password" ' + (user ? '' : 'required'))}
    ${field('Telefon','phone',b.phone,'type="tel" required maxlength="40"')}${field('E-pošta','email',b.email,'type="email" required')}</div>
    ${role === 'client' ? `<div class="form-grid">${dateField('Datum rođenja','birth',b.birth)}${field('Početna težina (kg)','initial',b.initial,'type="number" step="0.1" min="15" max="500" required')}</div>
    ${plans(b.plan)}${user ? '<p class="muted">Odabrani plan vrijedi za sljedeću obnovu. Postojeće članarine možete vidjeti na profilu.</p>' : expiryFields()}
    ${check('Dopusti ponavljajuće termine','recurring',b.recurring)}
    ${!user ? check('Članarina je plaćena','paid') : ''}
    ${textField('Ciljevi treninga','goals',b.goals)}${textField('Dodatne napomene vidljive klijentu','notes',b.notes)}` : ''}`);
}
function bookingForm(value, time, manual = false) {
  const slot = data.days.find(d => d.day === value)?.slots.find(s => s.time === time);
  const title = staff() && !manual ? 'Detalji termina' : 'Rezerviraj termin';
  const occupants = slot?.bookings || [];
  const content = `${manual ? `<div class="form-grid">${dateField('Datum','day',value)}${field('Vrijeme početka','time',time || '09:00','type="time" step="1800" required')}</div>` :
    `<div class="notice sand">${icon('calendar')}<div><strong>${fullDate(value)}</strong><p>${time} – ${endTime(time)} · 60 minuta</p></div></div>${hidden('day',value)}${hidden('time',time)}`}
    ${staff() ? `${occupants.length ? occupants.map(b => bookingCard(b,true)).join('') : ''}
    ${slot?.trainers.length ? `<p class="muted">Dostupni treneri: ${slot.trainers.map(id => escape(name(findUser(id)))).join(', ')}.</p>` : slot?.open ? '<p class="muted">Za ovaj termin nema raspoređenih trenera.</p>' : ''}` : ''}`;
  if (staff() && !manual && (slot?.past || occupants.length >= 2)) {
    show(title,content.replace(/<input[^>]*>/g,''));
    return;
  }
  formDialog(title,'book',content + `${staff() ? `<label>Klijent<select name="clientId" required><option value="">Odaberite klijenta</option>${accountOptions(person)}</select></label>` : ''}
    ${staff() ? check('Ponavljaj svaki tjedan do isteka članarine','recurring') : ''}
    ${admin() ? check('Dopusti iznimku od pravila dostupnosti i članarine','override') : ''}`,'Potvrdi rezervaciju');
}
function bookingDetails(b) {
  if (!b) return;
  const wasHeld = b.status === 'attended' || (b.status === 'booked' && b.past && b.day + endTime(b.time) <= data.now.day + data.now.time);
  const feedback = data.feedback.find(item => item.bookingId === b.id);
  show(staff() ? name(findUser(b.clientId)) : 'Osobni trening',`<div class="notice sand">${icon('calendar')}<div><strong>${fullDate(b.day)}</strong><p>${b.time} – ${endTime(b.time)} · ${b.status === 'booked' && b.past ? 'Čeka evidenciju dolaska' : status[b.status]} ${staff() && b.seriesId ? ' · Ponavljanje' : ''}</p></div></div>
    ${staff() ? `<p class="side-copy muted">Trener: ${b.trainerId ? escape(staffName(b.trainerId)) : 'Nije dodijeljen'}</p>` : ''}
    ${staff() && b.past && ['attended','missed','booked'].includes(b.status) ? `<form data-action="attendance" class="form-stack">${hidden('id',b.id)}<label>Dolazak<select name="status">${[['booked','Nije evidentirano'],['attended','Prisutan'],['missed','Nije došao']].map(([key,label]) => `<option value="${key}" ${key === b.status ? 'selected' : ''}>${label}</option>`).join('')}</select></label><p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi dolazak</button></form>` : ''}
    ${feedback ? `<div class="compact-row feedback-note"><strong>Doživljaj treninga</strong><p class="preserve">${escape(feedback.text)}</p></div>` : ''}
    <div class="dialog-actions">
    ${!staff() && wasHeld && !feedback ? action('Kako je prošao trening?','feedback','primary',b.id) : ''}
    ${staff() && !b.past && b.status === 'booked' && b.seriesId ? action('Otkaži seriju','series','secondary',b.seriesId) : ''}
    ${!b.past && b.status === 'booked' ? action('Otkaži termin','cancel-confirm','danger-outline',b.id) : ''}</div>`);
}
function cancelDialog(b) {
  formDialog('Otkaži termin','cancel',
    hidden('id',b.id) + hidden('confirmLate',b.late ? 'yes' : '') +
    `<p>${fullDate(b.day)} u ${b.time}</p><p class="notice ${b.late ? 'peach' : 'sand'}">${icon('info')}${b.late ? 'Rok za otkazivanje je prošao. Otkazivanjem se trening neće vratiti u članarinu.' : 'Otkazujete na vrijeme. Trening će se vratiti u članarinu.'}</p>` +
    (admin() && b.late ? check('Vrati trening u članarinu','free') : ''),'Potvrdi otkazivanje','danger');
}
function go(next) {
  if (dialog.open) dialog.close();
  view = next;
  render();
  window.scrollTo(0,0);
  document.querySelector('#main')?.focus({preventScroll:true});
}
async function run(key, body = {}, form) {
  const submit = form?.querySelector('button[type="submit"],button:not([type])');
  if (submit?.disabled) return;
  if (submit) submit.disabled = true;
  try {
    const result = await api(key,body);
    if (dialog.open) dialog.close();
    await refresh();
    if (view === 'clients' && person && findUser(person)?.role !== 'client') person = '';
    if (key === 'trainer-remove' && person === body.id) person = '';
    render();
    say(result.message);
  } catch (error) {
    if (error.status === 401) {
      data = null;
      if (dialog.open) dialog.close();
      login();
    }
    const errorBox = form?.querySelector('.form-error');
    if (errorBox?.isConnected) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } else say(error.message,true);
  } finally {
    if (submit) submit.disabled = false;
  }
}
async function command(button) {
  const key = button.dataset.cmd;
  const value = button.dataset.id;
  if (button.dataset.day) day = button.dataset.day;
  const currentBooking = data?.bookings.find(b => b.id === value);
  switch (key) {
    case 'view':
      person = '';
      if (value === 'clients') await refresh();
      return go(value);
    case 'password': {
      const input = document.querySelector('[name=password]');
      input.type = input.type === 'password' ? 'text' : 'password';
      button.setAttribute('aria-label',input.type === 'password' ? 'Prikaži lozinku' : 'Sakrij lozinku');
      return;
    }
    case 'close': return dialog.close();
    case 'more': return show('Više', `<div class="form-stack">${admin() ? ['trainers','stats','settings'].map(navEntry).join('') : ''}${navEntry('notifications')}${action('Odjava','logout','secondary','','exit')}</div>`);
    case 'account-menu': return show('Moj račun', `<p>${escape(name(data.user))} · ${labels[data.user.role]}</p>${action('Odjava','logout','secondary','','exit')}`);
    case 'logout':
      await api('logout',{});
      data = undefined; day = undefined; person = ''; view = 'schedule'; filter = 'all'; trainerChoice = ''; staffFilter = 'all'; weekGrid = true; monthCursor = undefined;
      if (dialog.open) dialog.close();
      return login();
    case 'week': {
      const index = data.days.findIndex(d => d.day === day);
      const next = shift(data.week,Number(value));
      day = shift(next,Math.max(0,index));
      monthCursor = undefined;
      await refresh(next);
      render();
      return document.querySelector(`[data-cmd="week"][data-id="${value}"]`)?.focus();
    }
    case 'today':
      day = data.now.day;
      monthCursor = undefined;
      await refresh(data.now.day);
      render();
      return document.querySelector('[data-cmd="today"]')?.focus();
    case 'week-grid':
      weekGrid = !weekGrid;
      render();
      return document.querySelector('[data-cmd="week-grid"]')?.focus();
    case 'month': {
      const month = date(monthCursor || day.slice(0,7) + '-01');
      month.setUTCMonth(month.getUTCMonth() + Number(value));
      monthCursor = month.toISOString().slice(0,10);
      render();
      return document.querySelector(`[data-cmd="month"][data-id="${value}"]`)?.focus();
    }
    case 'view-staff-notice': return show('Obavijest za trenere', `<strong>${fullDate(value)}</strong><p class="preserve">${escape(data.days.find(d => d.day === value)?.note)}</p>`);
    case 'calendar-date':
      day = value;
      monthCursor = undefined;
      await refresh(day);
      render();
      return document.querySelector(`[data-cmd="calendar-date"][data-id="${day}"]`)?.focus();
    case 'day':
      weekGrid = false;
      day = value;
      render();
      return document.querySelector(`[data-cmd="day"][data-id="${value}"]`)?.focus();
    case 'history': historyTab = value; return render();
    case 'slot': return bookingForm(day,value);
    case 'manual-book': return bookingForm(day < data.now.day ? data.now.day : day,'',true);
    case 'booking': return bookingDetails(currentBooking);
    case 'cancel-confirm': return cancelDialog(currentBooking);
    case 'wait': return run('wait',{day,time:value});
    case 'wait-detail': {
      const waiter = data.waitlist.find(w => w.day === day && w.time === value);
      return show('Lista čekanja',`<p>Poslat ćemo vam obavijest ako se oslobodi mjesto ${fullDate(day)} u ${value}.</p>${waiter ? action('Ukloni s liste','unwait-confirm','secondary',waiter.id) : ''}`);
    }
    case 'unwait-confirm': return formDialog('Ukloni s liste čekanja','unwait',hidden('id',value) + '<p>Za ovaj termin više nećete dobivati obavijesti.</p>','Ukloni');
    case 'series': {
      const late = data.bookings.some(b => b.seriesId === value && b.status === 'booked' && !b.past && b.late);
      return formDialog('Otkaži ponavljajuće termine','cancel-series',hidden('id',value) + hidden('confirmLate',late ? 'yes' : '') +
        '<p>Otkazat ćete sve preostale termine iz ove serije.</p>' +
        (late ? '<p class="notice peach">Za termine nakon roka za otkazivanje trening se neće vratiti u članarinu.</p>' : ''),'Otkaži seriju','danger');
    }
    case 'person':
      person = value;
      return go(findUser(value)?.role === 'trainer' || (!value && view === 'trainers') ? 'trainers' : 'clients');
    case 'new-account': return accountDialog(value);
    case 'edit': return accountDialog(findUser(value).role,findUser(value));
    case 'client-remove': {
      const user = findUser(value);
      const needsApproval = !admin() && data.memberships.some(m => m.clientId === value && m.end > data.now.day);
      return formDialog(needsApproval ? 'Zatraži brisanje klijenta' : 'Izbriši klijenta','client-remove',hidden('id',value) + (needsApproval ? hidden('requestOnly','yes') : '') +
        `<p><strong>${escape(name(user))}</strong></p><p>${needsApproval ? 'Klijent ima članarinu koja još nije istekla. Administrator će odlučiti o zahtjevu. Klijent do tada ima pristup računu i terminima.' : 'Klijent će biti premješten u arhivu i više se neće moći prijaviti. Buduće rezervacije se otkazuju, a povijest ostaje u aplikaciji.'}</p>`,
        needsApproval ? 'Pošalji zahtjev' : 'Izbriši klijenta',needsApproval ? 'primary' : 'danger');
    }
    case 'approve-removal':
    case 'reject-removal': {
      const user = findUser(value);
      const approve = key === 'approve-removal';
      const title = approve ? 'Odobri brisanje' : 'Odbij zahtjev';
      return formDialog(title,'client-remove-decision',hidden('id',value) + hidden('requestId',user.deletionRequest.id) + hidden('decision',approve ? 'approve' : 'reject') +
        `<p><strong>${escape(name(user))}</strong></p><p>${approve ? 'Klijent će biti premješten u arhivu. Pristup računu se gasi, a buduće rezervacije se otkazuju.' : 'Klijent ostaje na popisu i zadržava postojeće rezervacije.'}</p>`,title,approve ? 'danger' : 'primary');
    }
    case 'client-restore': return formDialog('Vrati klijenta','client-restore',hidden('id',value) +
      `<p><strong>${escape(name(findUser(value)))}</strong> vraća se na popis klijenata. Otkazane rezervacije može ponovno dogovoriti prema dostupnosti.</p>`,'Vrati klijenta');
    case 'trainer-remove': return formDialog('Izbriši trenera','trainer-remove',hidden('id',value) +
      `<p><strong>${escape(name(findUser(value)))}</strong></p><p>Račun trenera i njegova dostupnost trajno će se izbrisati. Rezervacije klijenata ostaju u rasporedu i dodijelit će se drugom treneru ako je dostupan.</p>`,'Izbriši trenera','danger');
    case 'block-account-confirm': {
      const user = findUser(value);
      return formDialog(user.blocked ? 'Aktiviraj račun' : 'Blokiraj račun','block-account',hidden('id',value) + hidden('blocked',user.blocked ? '' : 'yes') +
        `<p>${escape(name(user))}${user.blocked ? ' ponovno će imati pristup aplikaciji.' : ' više neće imati pristup aplikaciji. Postojeće rezervacije i dalje možete pregledati u rasporedu.'}</p>`,
        user.blocked ? 'Aktiviraj' : 'Blokiraj',user.blocked ? 'primary' : 'danger');
    }
    case 'renew': {
      const user = findUser(value);
      const latest = data.memberships.filter(m => m.clientId === value).sort((a,b) => b.end.localeCompare(a.end))[0]?.end;
      return formDialog('Obnovi članarinu','renew',hidden('clientId',value) + expiryFields(latest > data.now.day ? latest : data.now.day) + plans(user.plan) + check('Članarina je plaćena','paid'));
    }
    case 'payment': return run('payment',{id:value,paid:!data.memberships.find(m => m.id === value).paid});
    case 'weight': return formDialog('Dodaj mjerenje','weight',hidden('clientId',value) +
      dateField('Datum mjerenja','day',data.now.day) +
      field('Težina (kg)','kg','','type="number" step="0.1" min="15" max="500" required'));
    case 'private-note': return formDialog('Privatna bilješka','private-note',hidden('clientId',value) + textField('Bilješka','text','',true));
    case 'feedback': return formDialog('Doživljaj treninga','feedback',hidden('id',value) + textField('Kako ste se osjećali nakon treninga?','text','',true),'Spremi bilješku');
    case 'read': return run('read');
    case 'trainer-availability': trainerChoice = value; return go('availability');
    case 'availability-date': {
      const windows = data.availability[trainerChoice]?.[value];
      return formDialog(value ? 'Uredi iznimku' : 'Dodaj iznimku','date-availability',hidden('trainerId',trainerChoice) +
        dateField('Datum','day',value || data.now.day,Boolean(value)) +
        field('Intervali dostupnosti','windows',printWindows(windows),'placeholder="08:00–12:00, 13:00–17:00"') +
        '<p class="muted">Prazno polje označava slobodan dan.</p>' + (value ? check('Ukloni iznimku i vrati redovni raspored','reset') : ''));
    }
    case 'studio-date': {
      const current = data.settings.dates?.[value];
      return formDialog('Radno vrijeme za određeni datum','studio-date',dateField('Datum','day',value || data.now.day,Boolean(value)) +
        field('Radno vrijeme','windows',printWindows(current?.windows),'placeholder="07:00–22:00"') +
        field('Zadnji početak','last',current?.last,'type="time" step="1800"') +
        '<p class="muted">Prazno radno vrijeme zatvara centar taj dan.</p>' + (value ? check('Ukloni iznimku i vrati redovno radno vrijeme','remove') : ''));
    }
    case 'staff-notice': return formDialog('Obavijest za trenere','staff-notice',dateField('Datum','day',value || data.now.day,Boolean(value)) +
      textField('Obavijest','text',data.staffNotices[value],true) + (value ? check('Ukloni obavijest','remove') : ''));
    case 'block-slot': return formDialog('Blokiraj termin ili cijeli dan','block-slot',
      dateField('Datum','day',day >= data.now.day ? day : data.now.day) +
      field('Početak treninga (prazno za cijeli dan)','time','','type="time" step="1800"') +
      field('Razlog','reason','','required maxlength="120" placeholder="Npr. blagdan"') +
      '<p class="muted">Postojeće rezervacije ostaju vidljive. Blokada sprječava nove rezervacije.</p>','Spremi blokadu');
    case 'unblock': return run('unblock-slot',{id:value});
  }
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-cmd]');
  if (button) command(button).catch(error => say(error.message,true));
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.name === 'start' && target.form.elements.end) {
    const iso = isoDate(target.value);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(+date(iso)) && date(iso).toISOString().slice(0,10) === iso;
    target.form.elements.end.value = valid ? fullDate(monthEnd(iso)) : '';
  }
  if (target.id === 'search') {
    const query = target.value.trim().toLocaleLowerCase('hr');
    const rows = [...document.querySelectorAll('[data-search]')];
    rows.forEach(row => row.hidden = !row.dataset.search.includes(query));
    document.querySelector('#no-results').hidden = !query || rows.some(row => !row.hidden);
  }
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.id === 'time-filter') { filter = target.value; render(); document.querySelector('#time-filter').focus(); }
  if (target.id === 'staff-filter') { staffFilter = target.value; render(); document.querySelector('#staff-filter').focus(); }
  if (target.id === 'trainer-choice') { trainerChoice = target.value; render(); document.querySelector('#trainer-choice').focus(); }
});
function parseWindows(text) {
  const windows = text.trim().split(',').map(p => p.trim()).filter(Boolean);
  return windows.map(window => window.split(/\s*[-–—]\s*/));
}
document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  const body = Object.fromEntries(new FormData(form));
  for (const input of form.querySelectorAll('[data-date]')) body[input.name] = isoDate(input.value);
  if (form.id === 'login-form') {
    const submit = form.querySelector('.login-submit');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await api('login',body);
      await refresh();
      go('schedule');
    } catch (error) {
      const errorBox = form.querySelector('.form-error');
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally { submit.disabled = false; }
    return;
  }
  let key = form.dataset.action;
  if (!key) return;
  for (const input of form.querySelectorAll('input[type="checkbox"]')) body[input.name] = input.checked;
  if ('confirmLate' in body) body.confirmLate = Boolean(body.confirmLate);
  if ('blocked' in body) body.blocked = Boolean(body.blocked);
  if ('requestOnly' in body) body.requestOnly = Boolean(body.requestOnly);
  if (key === 'weekly-availability' || key === 'settings') {
    const windows = weekdays.map((_,i) => parseWindows(body['window'+i]));
    for (let i=0;i<7;i++) delete body['window'+i];
    if (key === 'settings') {
      body.hours = windows;
      body.advanceDays = Number(body.advanceDays);
      body.lastStarts = weekdays.map((_,i) => body['last'+i]);
    } else {
      body.weekly = windows;
      key = 'availability';
    }
  } else if (key === 'date-availability') {
    body.windows = parseWindows(body.windows);
    key = 'availability';
  } else if (key === 'studio-date') {
    body.windows = parseWindows(body.windows);
  }
  await run(key,body,form);
});
try {
  await refresh();
  render();
} catch (error) {
  login();
  if (error.status !== 401) say('Veza s centrom nije dostupna.',true);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
setInterval(async () => {
  if (!data || document.hidden) return;
  const userId = data.user.id;
  try {
    const updated = await api('notifications');
    if (data?.user.id !== userId || !updated.some(n => !data.notifications.some(old => old.id === n.id))) return;
    data.notifications = updated;
    if (view === 'notifications' && !dialog.open) {
      document.querySelector('#main').innerHTML = notifications();
    }
    const unread = updated.filter(n => !n.read).length;
    const bell = document.querySelector('.bell');
    bell.setAttribute('aria-label','Obavijesti' + (unread ? ', nepročitano: ' + unread : ''));
    if (unread && !bell.querySelector('i')) bell.append(document.createElement('i'));
    if (unread && !dialog.open) say('Imate novu obavijest.');
  } catch {
    // A disconnected tab retries with the next check.
  }
}, 30000);
