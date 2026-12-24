const root = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
let data, day, view = 'schedule', person = '', historyTab = 'upcoming', staffFilter = 'all', weekGrid = false, monthCursor, toastTimer;
let clientSelectedDay = false;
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
const shift = (value, count) => new Date(date(value).getTime() + count * 86400000).toISOString().slice(0,10);
const endTime = value => String(Number(value.slice(0,2)) + 1).padStart(2,'0') + value.slice(2);
const monthEnd = (value,months = 1) => {
  const d = date(value);
  const number = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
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
const memberOn = (clientId, value) => data.memberships.filter(m => m.clientId === clientId && within(value,m.start,m.end)).reverse()
  .sort((a,b) => b.start.localeCompare(a.start))[0];
const membershipLabels = {standard:'Standardna mjesečna',pack10:'10 treninga / 6 mjeseci',single:'1 trening',trial:'1 probni trening'};
const membershipType = membership => membership?.membershipType || 'standard';
const membershipLabel = membership => membershipLabels[membershipType(membership)] || membershipLabels.standard;
const isStandard = membership => membershipType(membership) === 'standard';
const blockMatchesDay = (block,value) => block.weekly && block.time ? value >= block.day && date(value).getUTCDay() === date(block.day).getUTCDay() : block.day === value;

const firebaseHosted = ['osobni-trening-raspored.web.app','osobni-trening-raspored.firebaseapp.com'].includes(globalThis.location?.hostname);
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
  const query = new URLSearchParams();
  if (week) query.set('week',week);
  if (monthCursor) query.set('month',monthCursor);
  const state = await api('state?' + query);
  if (state.user.role === 'client' && !Array.isArray(state.calendarDays)) {
    const month = monthCursor || state.now.day.slice(0,7) + '-01';
    const first = shift(month,-((date(month).getUTCDay()+6)%7));
    const weeks = [];
    for (let week = first; week < monthEnd(month); week = shift(week,7)) {
      if (week !== state.week && shift(week,6) >= state.now.day) weeks.push(week);
    }
    const remaining = await Promise.all(weeks.map(week => api('state?week=' + encodeURIComponent(week))));
    state.calendarDays = [state,...remaining].flatMap(result => result.days)
      .filter(d => d.day.slice(0,7) === month.slice(0,7) && d.day >= state.now.day && d.slots.some(s => s.open && !s.past))
      .map(d => d.day);
  }
  data = state;
  if (!data.days.some(d => d.day === day)) {
    day = (staff() && data.days.find(d => d.day === data.now.day)?.day) ||
      data.days.find(d => d.day >= data.now.day && d.slots.some(s => s.open && !s.past))?.day ||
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
      <label>Korisničko ime<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Unesite korisničko ime" required></label>
      <label>Lozinka<span class="password"><input name="password" type="password" autocomplete="current-password" placeholder="Unesite lozinku" required>${iconButton('eye','Prikaži lozinku','password')}</span></label>
      ${check('Ostani prijavljen na ovom uređaju','remember',true)}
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
  const oldGrid = root.querySelector('.week-grid-scroll, .staff-table-scroll');
  const gridPosition = oldGrid ? [oldGrid.scrollLeft, oldGrid.scrollTop] : null;
  const links = staff() ? ['schedule','clients','availability',...(admin() ? ['trainers','stats','settings'] : [])] : ['schedule','profile'];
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
  const newGrid = root.querySelector('.week-grid-scroll, .staff-table-scroll');
  if (gridPosition && newGrid) newGrid.scrollTo(...gridPosition);
}
function pageTitle(title, detail = '', extra = '') {
  return `<div class="page-title"><div><h1>${escape(title)}</h1>${detail ? `<p>${escape(detail)}</p>` : ''}</div>${extra}</div>`;
}
function stat(label, value, note, symbol, tone = 'sand') {
  return `<div class="stat"><span class="stat-icon ${tone}">${icon(symbol,19)}</span><span class="stat-label">${escape(label)}</span><strong>${escape(value)}</strong><small>${escape(note)}</small></div>`;
}
function bookingCard(b, isStaff = false) {
  return `<div class="booking-summary"><div class="day-stamp">${icon('calendar',19)}</div><div class="summary-copy">
    <strong>${isStaff ? escape(name(findUser(b.clientId))) : 'Osobni trening'}</strong>
    <small>${fullDate(b.day)} · ${b.time} – ${endTime(b.time)} ${staff() && b.seriesId ? ' · Ponavljanje' : ''}</small>
    </div>${iconButton('right','Pojedinosti termina','booking',b.id)}</div>`;
}
const chronology = (a,b) => (a.day + a.time).localeCompare(b.day + b.time);
function calendar() {
  if (!staff()) return clientCalendar();
  const selected = data.days.find(d => d.day === day);
  const dayBlock = data.blocks.find(b => b.day === day && !b.time);
  const title = new Intl.DateTimeFormat('hr-HR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(date(day));
  const weekLabel = fullDate(data.week) + ' – ' + fullDate(shift(data.week,6));
  return `<div class="staff-schedule">
    ${pageTitle('Raspored','',action('Novi termin','manual-book','primary','','plus'))}
    <section class="panel staff-schedule-panel">
      <div class="staff-schedule-toolbar">
        <div class="row staff-date-nav">${iconButton('left','Prethodni ' + (weekGrid ? 'tjedan' : 'dan'),'staff-step','-1')}
          <div class="staff-date-title"><h2>${weekGrid ? weekLabel : title}</h2><input id="staff-date" type="date" value="${day}" aria-label="Odaberi datum"></div>
          ${iconButton('right','Sljedeći ' + (weekGrid ? 'tjedan' : 'dan'),'staff-step','1')}${action('Danas','today','secondary')}</div>
        <div class="row staff-schedule-controls"><button class="btn ${weekGrid ? 'secondary' : 'primary'}" data-cmd="staff-mode" data-id="day" aria-pressed="${!weekGrid}">Dan</button><button class="btn ${weekGrid ? 'primary' : 'secondary'}" data-cmd="staff-mode" data-id="week" aria-pressed="${weekGrid}">Tjedan</button>
          ${!admin() ? `<select id="staff-filter" aria-label="Prikaz rasporeda"><option value="all">Svi treneri</option><option value="mine" ${staffFilter === 'mine' ? 'selected' : ''}>Moj raspored</option></select>` : dayBlock ? action('Otvori dan','unblock','secondary',dayBlock.id) : action('Blokiraj dan','block-slot','secondary')}</div>
      </div>
      <div class="staff-week-days">${data.days.map((d,i) => `<button class="staff-week-day ${d.day === day ? 'active-day' : ''}" aria-pressed="${d.day === day}" data-cmd="day" data-id="${d.day}"><small>${shortDays[i]}</small><strong>${date(d.day).getUTCDate()}.</strong></button>`).join('')}</div>
      ${!weekGrid && selected.note ? `<div class="staff-day-note">${icon('bell',17)}<span>${escape(selected.note)}</span></div>` : ''}
      ${!weekGrid && selected.closed ? `<div class="staff-day-note">${escape(selected.closed)}</div>` : ''}
      ${staffScheduleTable(weekGrid ? data.days : [selected])}
    </section>
  </div>`;
}
function clientCalendar() {
  const month = monthCursor || data.now.day.slice(0,7) + '-01';
  const first = shift(month,-((date(month).getUTCDay()+6)%7));
  const selected = data.days.find(d => d.day === day);
  const membership = memberOn(data.user.id,day);
  const current = memberOn(data.user.id,data.now.day) ||
    data.memberships.filter(m => m.start > data.now.day).sort((a,b) => a.start.localeCompare(b.start))[0] ||
    data.memberships.slice().reverse().sort((a,b) => b.start.localeCompare(a.start))[0];
  const paused = membership?.pauses?.some(p => p.start <= day && day < p.end);
  const ownBookings = data.bookings.filter(b => b.day === day && b.status === 'booked');
  const canBook = membership?.paid && !paused;
  const slots = canBook ? selected?.slots.filter(s => s.open && !s.past && !s.full && !ownBookings.some(b => b.time === s.time)) || [] : [];
  const watches = data.waitlist.filter(w => w.day === day && (w.day > data.now.day || minutes(w.time) + (w.radius || 0) > minutes(data.now.time)));
  const times = [...slots.map(s => ({time:s.time})), ...ownBookings.map(b => ({time:b.time,booking:b}))].sort((a,b) => a.time.localeCompare(b.time));
  return `<div class="client-calendar">
    ${pageTitle(clientSelectedDay ? 'Odaberite vrijeme' : 'Rezervirajte trening')}
    ${!clientSelectedDay && current && !isStandard(current) ? `<div class="panel client-membership-balance"><div><small>${membershipLabel(current)}${current.end <= data.now.day ? ' · Istekla' : current.start > data.now.day ? ' · Od ' + fullDate(current.start) : ''}</small><strong>Preostali treninzi</strong></div><b>${current.end <= data.now.day ? 0 : current.remaining ?? 0}</b></div>` : ''}
    ${clientSelectedDay ? `<section class="panel client-month">
      <div class="row space">${iconButton('left','Natrag na kalendar','client-calendar')}<h2>${new Intl.DateTimeFormat('hr-HR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(date(day))}</h2><span></span></div>
      ${canBook && selected?.slots.some(s => !s.past) ? `<div class="client-watch"><button type="button" class="btn outline client-watch-button" data-cmd="watch-dialog">${icon('bell',17)} Obavijesti me o željenom terminu</button>
        ${watches.map(w => `<div class="client-watch-row"><span>${icon('bell',15)} ${w.time}${w.radius ? ' ± ' + w.radius + ' min' : ''}</span>${iconButton('close','Prekini praćenje termina u ' + w.time,'unwait-confirm',w.id)}</div>`).join('')}</div>` : ''}
      ${times.length ? ['Ujutro','Poslijepodne','Navečer'].map((label,i) => {
          const group = times.filter(s => i === 0 ? s.time < '12:00' : i === 1 ? s.time >= '12:00' && s.time < '17:00' : s.time >= '17:00');
          return group.length ? `<h3 class="time-group-heading">${label}</h3><div class="client-times">${group.map(s => s.booking ?
            `<button type="button" class="btn client-booked" data-cmd="booking" data-id="${escape(s.booking.id)}" aria-label="Moj termin u ${s.time}">${icon('check',16)}${s.time}</button>` :
            action(s.time,'slot','outline',s.time)).join('')}</div>` : '';
        }).join('') : !membership?.paid ? empty('Rezervacija nije dostupna',membership ? (membershipType(membership) === 'trial' ? 'Čekamo odobrenje probnog treninga.' : 'Čekamo potvrdu uplate članarine.') : 'Za taj datum nema aktivne članarine.') :
        paused ? empty('Najavljena pauza') : empty('Nema slobodnih termina','Odaberite drugi datum ili pratite željeno vrijeme.')}
      </section>` : `<section class="panel client-month"><div class="row space month-heading">
        ${iconButton('left','Prethodni mjesec','month','-1')}<h2>${new Intl.DateTimeFormat('hr-HR',{month:'long',year:'numeric',timeZone:'UTC'}).format(date(month))}</h2>${iconButton('right','Sljedeći mjesec','month','1')}</div>
        <div class="client-month-grid">${shortDays.map(d => `<small>${d}</small>`).join('')}${Array.from({length:Math.ceil((date(monthEnd(month))-date(first))/86400000/7)*7},(_,i) => {
          const value = shift(first,i);
          const inMonth = value.slice(0,7) === month.slice(0,7);
          const reserved = data.bookings.some(b => b.day === value && b.status === 'booked');
          const available = data.calendarDays.includes(value) || (reserved && value >= data.now.day);
          return `<button class="${value === data.now.day ? 'today-date' : ''} ${reserved ? 'reserved-date' : ''}" ${!inMonth || !available ? 'disabled' : ''} data-cmd="client-date" data-id="${value}" aria-label="${fullDate(value)}${reserved ? ', rezervirano' : ''}">${inMonth ? date(value).getUTCDate() : ''}${reserved && inMonth ? '<i></i>' : ''}</button>`;
        }).join('')}</div></section>`}
    </div>`;
}
const trainerTones = ['sage','sky','rose','gold','violet','mint','clay','slate'];
const activeTrainers = () => data.users.filter(u => u.role === 'trainer' && !u.blocked);
const toneOf = trainerId => trainerTones[Math.max(0,activeTrainers().findIndex(u => u.id === trainerId)) % trainerTones.length];
const slotForStaff = slot => staffFilter !== 'mine' || slot.trainers.includes(data.user.id) || slot.bookings.some(b => b.trainerId === data.user.id);
const staffShiftsAt = (d,time) => [...new Set(d.shifts.filter(s => s.from <= time && time < s.to &&
  (staffFilter !== 'mine' || s.trainerId === data.user.id)).map(s => s.trainerId))];
function staffScheduleTable(days) {
  const times = [...new Set(days.flatMap(d => d.slots.filter(s => slotForStaff(s) || staffShiftsAt(d,s.time).length).map(s => s.time)))].sort();
  if (!times.length) return empty('Nema termina za prikaz');
  const legend = [...new Set(days.flatMap(d => [...d.shifts.map(s => s.trainerId), ...d.slots.flatMap(s => s.bookings.map(b => b.trainerId))]))].filter(id => id && (staffFilter !== 'mine' || id === data.user.id));
  return `<div class="staff-legend">${legend.map(id => {
    const hours = days.length === 1 ? days[0].shifts.filter(s => s.trainerId === id).map(s => s.from + '–' + s.to).join(', ') : '';
    return `<span><i class="tone-${toneOf(id)}"></i>${escape(staffName(id))}${hours ? ` <small>${escape(hours)}</small>` : ''}</span>`;
  }).join('')}<span><i class="staff-hatch"></i>Zatvoreno</span></div>
    <div class="staff-table-scroll ${days.length > 1 ? 'staff-week-table' : ''}" role="region" aria-label="Raspored treninga" tabindex="0">
      <table class="staff-table"><thead><tr><th scope="col" rowspan="${days.length > 1 ? 2 : 1}">Vrijeme</th>
        ${days.length > 1 ? days.map((d,i) => `<th scope="colgroup" colspan="2"><button class="staff-table-date" data-cmd="day" data-id="${d.day}">${shortDays[i]} ${date(d.day).getUTCDate()}.</button>${d.note ? iconButton('bell','Obavijest za ' + fullDate(d.day),'view-staff-notice',d.day) : ''}</th>`).join('') : '<th scope="col">Mjesto 1</th><th scope="col">Mjesto 2</th>'}
      </tr>${days.length > 1 ? '<tr>' + days.map(() => '<th scope="col">1</th><th scope="col">2</th>').join('') + '</tr>' : ''}</thead>
      <tbody>${times.map(time => {
        const selected = days.length === 1 && days[0].slots.find(s => s.time === time);
        const editable = admin() && selected && !selected.past && !data.blocks.some(b => b.day === day && !b.time);
        return `<tr><th scope="row">${editable ? `<button class="staff-time-control" data-cmd="slot-capacity-dialog" data-id="${time}" data-day="${day}" aria-label="Uredi mjesta u ${time}">${time}${icon('settings',11)}</button>` : time}</th>${days.map(d => staffSlotCells(d,time)).join('')}</tr>`;
      }).join('')}</tbody></table>
    </div>`;
}
function staffSlotCells(d,time) {
  const slot = d.slots.find(s => s.time === time);
  const shifts = staffShiftsAt(d,time);
  const shiftLabel = shifts.length ? 'Smjena: ' + shifts.map(staffName).join(', ') : '';
  const shiftGradient = shifts.map((trainerId,index) => {
    const color = `color-mix(in srgb, var(--trainer-${toneOf(trainerId)}) 66%, white)`;
    return `${color} ${index / shifts.length * 100}%, ${color} ${(index + 1) / shifts.length * 100}%`;
  }).join(', ');
  const capacity = slot?.capacity ?? (slot?.blocked ? 0 : 2);
  return [0,1].map(index => {
    const cell = type => `<td class="${type}${shifts.length ? ' staff-shift' : ''}"${shifts.length ? ` style="--staff-shift:linear-gradient(90deg,${shiftGradient});--staff-shift-position:${index ? 'right' : 'left'}" title="${escape(shiftLabel)}"` : ''}>`;
    if (!slot || !slotForStaff(slot)) return cell('staff-unavailable') + '</td>';
    const booking = slot.bookings[index];
    if (booking) {
      const trainer = booking.trainerId;
      return `${cell(index >= capacity ? 'staff-hatch' : '')}<button class="staff-place staff-occupied ${trainer ? 'tone-' + toneOf(trainer) : ''}" data-cmd="booking" data-id="${escape(booking.id)}" data-day="${d.day}" title="${escape(trainer ? staffName(trainer) : 'Trener nije dodijeljen')}"><strong>${escape(name(findUser(booking.clientId)))}</strong>${trainer ? `<small>${escape(findUser(trainer)?.first || staffName(trainer))}</small>` : ''}${index >= capacity ? '<small>Zatvoreno za nove</small>' : ''}</button></td>`;
    }
    const closed = index >= capacity || !slot.open;
    const label = slot.past ? '—' : closed ? 'Zatvoreno' : 'Slobodno';
    const interactive = !slot.past && (!closed || admin());
    const command = closed && admin() && capacity < 2 ? 'slot-capacity-dialog' : 'slot';
    return `${cell(closed ? 'staff-hatch' : '')}${interactive ? `<button class="staff-place staff-${closed ? 'closed' : 'free'}" data-cmd="${command}" data-day="${d.day}" data-id="${time}" aria-label="${fullDate(d.day)} u ${time}, mjesto ${index+1}, ${label}${shiftLabel ? ', ' + escape(shiftLabel) : ''}">${closed ? label : icon('plus',15)}</button>` : `<span class="staff-place staff-inactive">${label}</span>`}</td>`;
  }).join('');
}
function myBookings() {
  if (!staff()) return `${pageTitle('Moji termini')}
  <section class="panel padded">${data.bookings.filter(b => b.status === 'booked' && !b.past).sort(chronology).map(b => bookingCard(b)).join('') || empty('Nema nadolazećih termina')}</section>`;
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
  if (staff()) info.push(['Stalni termini',user.recurring ? 'Omogućeni' : 'Onemogućeni']);
  return `<dl class="details">${info.map(([k,v]) => `<div><dt>${k}</dt><dd>${escape(v || '—')}</dd></div>`).join('')}</dl>`;
}
function memberList(user) {
  const memberships = data.memberships.filter(m => m.clientId === user.id).sort((a,b) => b.start.localeCompare(a.start));
  return `${memberships.length ? memberships.map(m => `<div class="list-row">
  <div><strong>${isStandard(m) ? m.plan + ' treninga tjedno' : membershipLabel(m)}</strong><p>${fullDate(m.start)} – ${fullDate(m.end)}</p><p>Preostalo ukupno: ${m.usage.total} od ${m.limit}${m.active && isStandard(m) ? ' · Preostalo ovaj tjedan: ' + m.usage.week : ''}</p>
  <div class="row wrap"><span class="pill ${m.active ? 'green' : 'neutral'}">${m.active ? !isStandard(m) && !m.usage.total ? 'Svi termini iskorišteni' : 'Aktivna' : m.start > data.now.day ? 'Buduća' : 'Istekla'}</span><span class="pill ${m.paid ? 'green' : 'peach'}">${membershipType(m) === 'trial' ? (m.paid ? 'Odobreno' : 'Čeka odobrenje') : (m.paid ? 'Plaćeno' : 'Neplaćeno')}</span>${m.discount ? `<span class="pill green">${m.discount}% popusta</span>` : ''}</div>
  ${(m.pauses || []).map(p => `<p>Pauza ${fullDate(p.start)} – ${fullDate(shift(p.end,-1))}</p>`).join('')}</div>
  ${admin() ? action(membershipType(m) === 'trial' ? (m.paid ? 'Povuci odobrenje' : 'Odobri probni trening') : (m.paid ? 'Označi neplaćeno' : 'Označi plaćeno'),'payment','secondary',m.id) : ''}</div>`).join('') : empty('Nema evidentiranih članarina')}`;
}
function profile() {
  if (!staff()) return `${pageTitle('Moj profil','',action('Odjava','logout','secondary','','exit'))}
  <section class="panel padded"><h2>${escape(name(data.user))}</h2></section>
  ${firebaseHosted ? '' : `<section class="panel padded profile-section"><h2>WhatsApp obavijesti</h2>
    <p>Obavijest o oslobođenom terminu koji pratite šalje se na broj iz vašeg profila (${escape(data.user.phone || 'nije upisan')}). Privolu možete povući u bilo kojem trenutku.</p>
    <form class="form-stack" data-action="whatsapp-preference">
      ${check('Želim primati obavijesti o oslobođenim terminima putem WhatsAppa.','enabled',data.user.whatsappOptedIn)}
      <p class="form-error" role="alert" hidden></p>
      <button type="submit" class="btn secondary">Spremi postavku</button>
    </form>
  </section>`}
  <section class="panel padded profile-section"><h2>Moji termini</h2>${data.bookings.filter(b => ['booked','attended','missed'].includes(b.status)).sort(chronology).map(b => b.past ? `<div class="compact-row horizontal"><span>${fullDate(b.day)} · ${b.time} – ${endTime(b.time)}</span>${iconButton('right','Pojedinosti termina','booking',b.id)}</div>` : bookingCard(b)).join('') || empty('Nema rezerviranih termina')}</section>
  ${data.waitlist.some(w => w.day >= data.now.day) ? `<details class="panel padded profile-section"><summary>Praćeni termini</summary>${data.waitlist.filter(w => w.day >= data.now.day).map(w => `<div class="list-row"><span>${fullDate(w.day)} · ${w.time}${w.radius ? ' ± ' + w.radius + ' min' : ''}</span>${action('Ukloni','unwait-confirm','secondary',w.id)}</div>`).join('')}</details>` : ''}
  <section class="panel padded profile-section"><h2>Članarina i pauza</h2>
    ${data.memberships.filter(m => m.active || m.start > data.now.day).map(m => `<p>${membershipLabel(m)} · ${fullDate(m.start)} – ${fullDate(m.end)} · ${membershipType(m) === 'trial' ? (m.paid ? 'Odobreno' : 'Čeka odobrenje') : (m.paid ? 'Plaćeno' : 'Čeka potvrdu uplate')}</p>`).join('')}
    ${data.memberships.flatMap(m => m.pauses || []).filter(p => p.end > data.now.day).map(p => `<div class="compact-row">Pauza ${fullDate(p.start)} – ${fullDate(shift(p.end,-1))}</div>`).join('')}
    ${data.memberships.some(m => isStandard(m) && m.paid && m.end > data.now.day) ? action('Najavi pauzu','pause-dialog','secondary') : ''}</section>`;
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
    <p>${fullDate(request.day)}${trainer ? ' · ' + escape(name(trainer)) : ''}. Račun je i dalje dostupan klijentu.</p>${request.reason ? `<p>Razlog odlaska: ${escape(request.reason)}${request.detail ? ' – ' + escape(request.detail) : ''}</p>` : ''}
    ${admin() ? `<div class="row wrap">${action('Odobri brisanje','approve-removal','danger-outline',user.id)}${action('Odbij zahtjev','reject-removal','secondary',user.id)}</div>` : ''}</div></div>`;
}
function archivedDirectory() {
  if (!admin() || !data.archivedClients?.length) return '';
  return `<details class="panel padded client-archive"><summary>Arhiva klijenata (${data.archivedClients.length})</summary>
    ${data.archivedClients.map(u => `<div class="list-row"><div><strong>${escape(name(u))}</strong><p>Uklonjen ${fullDate(u.deletedAt)} · ${escape(u.departureReason || 'Nepoznato')}${u.departureDetail ? ' – ' + escape(u.departureDetail) : ''}</p></div><div class="row wrap">${action('Uredi podatke','archived-client-details','secondary',u.id)}${action('Vrati klijenta','client-restore','secondary',u.id)}</div></div>`).join('')}</details>`;
}
function directory() {
  const trainerPage = view === 'trainers';
  const role = trainerPage ? 'trainer' : 'client';
  const user = findUser(person);
  if (user?.role === role) {
    return `${pageTitle(name(user),trainerPage ? 'Podaci trenera' : 'Profil klijenta',`<div class="row wrap">${action('Natrag','person','secondary')}${action('Uredi račun','edit','primary',user.id)}</div>`)}
      <div class="progress-layout"><section class="panel padded"><div class="section-title"><span class="avatar">${initials(user)}</span><h2>Osobni podaci</h2></div>
      ${trainerPage ? `<dl class="details"><div><dt>Korisničko ime</dt><dd>${escape(user.username)}</dd></div><div><dt>Telefon</dt><dd>${escape(user.phone)}</dd></div><div><dt>E-pošta</dt><dd>${escape(user.email)}</dd></div></dl>` : details(user)}
      ${!trainerPage ? `<p class="muted">Kako je saznao/la za nas: ${escape(user.referralSource || 'Nepoznato')}${user.referralDetail ? ' – ' + escape(user.referralDetail) : ''}</p>` : ''}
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
    ${admin() && !trainerPage ? `<section class="panel padded"><h2>Članarine za potvrdu</h2>${data.memberships.filter(m => !m.paid && m.end > data.now.day).map(m => `<div class="list-row"><div><strong>${escape(name(findUser(m.clientId)))}</strong><p>${membershipLabel(m)} · ${fullDate(m.start)} – ${fullDate(m.end)}${m.discount ? ' · ' + m.discount + '% popusta' : ''}</p></div>${action(membershipType(m) === 'trial' ? 'Odobri probni trening' : 'Potvrdi uplatu','payment','primary',m.id)}</div>`).join('') || '<p class="muted">Sve aktualne članarine su potvrđene.</p>'}</section>` : ''}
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
    ${admin() && data.missingNextWeek?.length ? `<section class="panel padded"><h2>Bez rezervacije za sljedeći tjedan</h2>${data.missingNextWeek.map(({id,reminded}) => `<div class="list-row"><strong>${escape(name(findUser(id)))}</strong>${reminded ? '<span class="pill green">Poslano</span>' : action('Pošalji podsjetnik','weekly-reminder','secondary',id)}</div>`).join('')}</section>` : ''}
    <section class="panel padded">${data.notifications.length ? data.notifications.map(n => `<div class="list-row"><span class="stat-icon ${n.read ? 'neutral' : 'sand'}">${icon('bell',18)}</span><div class="grow"><strong>${escape(n.message)}</strong><p>${fullDate(n.created.slice(0,10))}${!n.read ? ' · Novo' : ''}</p>${!staff() && n.kind === 'slot-available' && n.day >= data.now.day ? `<button type="button" class="btn secondary" data-cmd="notification-slot" data-day="${escape(n.day)}" data-id="${escape(n.time)}">Pogledaj termin</button>` : ''}</div></div>`).join('') : empty('Nemate novih obavijesti')}</section>`;
}
let trainerChoice = '', availabilityWeek;
const printWindows = windows => (windows || []).map(w => w.join('–')).join(', ');
const halfHour = value => String(Math.floor(value/60)).padStart(2,'0') + ':' + String(value%60).padStart(2,'0');
function availabilityTimeOptions(value,end = false) {
  return '<option value="">—</option>' + Array.from({length:48},(_,i) => {
    const time = halfHour((i + (end ? 1 : 0))*30);
    return `<option value="${time}" ${time === value ? 'selected' : ''}>${time}</option>`;
  }).join('');
}
function availabilityInterval(index,window = [],editable = true) {
  return `<div class="availability-interval">
    <label>Od<select name="from${index}" ${editable ? '' : 'disabled'}>${availabilityTimeOptions(window[0])}</select></label>
    <label>Do<select name="to${index}" ${editable ? '' : 'disabled'}>${availabilityTimeOptions(window[1],true)}</select></label>
    ${editable ? iconButton('close','Ukloni interval','remove-availability-interval') : ''}
  </div>`;
}
function availabilityRows(index,windows,editable) {
  return (windows?.length ? windows : [[]]).map(window => availabilityInterval(index,window,editable)).join('');
}
function availabilityInputs(schedule,week,editable) {
  return weekdays.map((label,i) => {
    const value = week ? shift(week,i) : '';
    const canEdit = editable && (!value || value >= data.now.day);
    const windows = (value && schedule[value]) || schedule.weekly?.[i] || [];
    const override = value && Object.hasOwn(schedule,value);
    return `<fieldset class="availability-day" data-day-index="${i}" data-date="${value}"><legend>${label}${value ? ' · ' + fullDate(value).slice(0,5) : ''}</legend>
      ${value ? `<small class="availability-source">${override ? 'Prilagođeno za ovaj dan' : 'Osnovni raspored'}</small>` : ''}
      <div class="availability-intervals">${availabilityRows(i,windows,canEdit)}</div>
      ${canEdit ? action('Dodaj interval','add-availability-interval','quiet',i,'plus') : ''}
    </fieldset>`;
  }).join('');
}
function availabilityPage() {
  const trainers = data.users.filter(p => p.role === 'trainer');
  const trainer = trainers.find(p => p.id === trainerChoice) || trainers.find(p => p.id === data.user.id) || trainers[0];
  if (!trainer) return pageTitle('Dostupnost trenera') + empty('Još nema trenera');
  trainerChoice = trainer.id;
  const schedule = data.availability[trainer.id] || { weekly:[] };
  const editable = admin() || trainer.id === data.user.id;
  const currentWeek = weekOf(data.now.day);
  const week = availabilityWeek && availabilityWeek >= currentWeek ? availabilityWeek : currentWeek;
  availabilityWeek = week;
  return `${pageTitle('Dostupnost trenera')}
    <div class="availability-layout">
    <section class="panel padded availability-week-panel">
      <label>Trener<select id="trainer-choice">${trainers.map(p => `<option value="${escape(p.id)}" ${trainer.id === p.id ? 'selected' : ''}>${escape(name(p))}</option>`).join('')}</select></label>
      <div class="availability-week-nav"><div><h2>Raspored za tjedan</h2><p class="muted">${fullDate(week)} – ${fullDate(shift(week,6))}</p></div><div class="row">${week > currentWeek ? iconButton('left','Prethodni tjedan','availability-week-step','-7') : ''}${action('Ovaj tjedan','availability-week-today','secondary')}${iconButton('right','Sljedeći tjedan','availability-week-step','7')}</div></div>
      <form class="form-stack" data-action="week-availability">${hidden('trainerId',trainer.id)}${hidden('week',week)}
        ${editable ? `<div class="row wrap availability-copy">${action('Kopiraj prethodni tjedan','copy-availability','secondary','previous')}${action('Vrati osnovni raspored','copy-availability','secondary','base')}</div>` : ''}
        <div class="availability-days">${availabilityInputs(schedule,week,editable)}</div>
        ${editable ? '<p class="muted">Prazan interval označava slobodan dan. Spremaju se promjene samo za ovaj tjedan.</p><p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi ovaj tjedan</button>' : ''}
      </form>
    </section>
    <details class="panel padded availability-base-panel"><summary>Osnovni tjedni raspored</summary><p class="muted">Vrijedi svaki tjedan kada nije spremljena pojedinačna izmjena.</p>
      <form class="form-stack" data-action="weekly-availability">${hidden('trainerId',trainer.id)}<div class="availability-days">${availabilityInputs(schedule,null,editable)}</div>
        ${editable ? '<p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi osnovni raspored</button>' : ''}</form>
    </details></div>`;
}
function settings() {
  const overrides = Object.entries(data.settings.dates || {}).filter(([key]) => key >= data.now.day).sort();
  const notices = Object.entries(data.staffNotices).filter(([key]) => key >= data.now.day).sort();
  const blocks = data.blocks.filter(b => b.weekly || b.day >= data.now.day).sort((a,b) => a.day.localeCompare(b.day) || (a.time || '').localeCompare(b.time || ''));
  const blockRow = b => `<div class="list-row"><div><strong>${b.weekly ? 'Tjedno · ' + weekdays[(date(b.day).getUTCDay()+6)%7] : fullDate(b.day)}${b.time ? ' · ' + b.time : ''}</strong><p>${escape(b.reason)}${b.weekly ? ' · od ' + fullDate(b.day) : ''}</p></div>${action('Ukloni','unblock','secondary',b.id)}</div>`;
  return `${pageTitle('Postavke centra','Radno vrijeme, blagdani i pravila rezervacije.')}
    <div class="progress-layout"><section class="panel padded"><h2>Redovno radno vrijeme</h2><p class="muted">Unesite intervale poput 07:00–12:00, 13:00–22:00. Prazan raspored označava zatvoren dan. Ako ne unesete zadnji početak, trening se može rezervirati do sat vremena prije zatvaranja.</p>
    <form class="form-stack" data-action="settings">${weekdays.map((label,i) => `<fieldset class="studio-day"><legend>${label}</legend><div class="form-grid">${field('Radno vrijeme','window'+i,printWindows(data.settings.hours[i]),'placeholder="Zatvoreno"')}${field('Zadnji početak','last'+i,data.settings.lastStarts?.[i],'type="time" step="1800"')}</div></fieldset>`).join('')}
      <label>Rok ručnog upisa osoblja (dana unaprijed)<input type="number" min="1" max="180" required name="advanceDays" value="${data.settings.advanceDays}"></label>
      <p class="muted">Klijenti rezerviraju tekući i sljedeći tjedan. Klijenti sa stalnim terminima mogu rezervirati za cijelu članarinu.</p>
      <p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi postavke</button></form></section>
    <div class="settings-stack"><section class="panel padded"><h2>Radno vrijeme za određeni datum</h2><p class="muted">Iznimka zamjenjuje redovno radno vrijeme. Postojeće rezervacije ostaju u rasporedu.</p>
    ${overrides.map(([key,item]) => `<div class="list-row"><div><strong>${fullDate(key)}</strong><p>${escape(printWindows(item.windows) || 'Zatvoreno')}${item.last ? ' · Zadnji početak ' + item.last : ''}</p></div>${action('Uredi','studio-date', 'secondary',key)}</div>`).join('') || empty('Nema budućih iznimaka')}
    ${action('Dodaj iznimku','studio-date','primary','','plus')}</section>
    <section class="panel padded"><h2>Obavijesti za trenere</h2><p class="muted">Obavijest se prikazuje uz odabrani datum u rasporedu osoblja.</p>
    ${notices.map(([key,note]) => `<div class="list-row"><div><strong>${fullDate(key)}</strong><p class="preserve">${escape(note)}</p></div>${action('Uredi','staff-notice','secondary',key)}</div>`).join('') || empty('Nema budućih obavijesti')}
    ${action('Dodaj obavijest','staff-notice','primary','','plus')}</section>
    <section class="panel padded"><h2>Dnevne blokade</h2>
    ${blocks.filter(b => !b.time).map(blockRow).join('') || empty('Nema dnevnih blokada')}
    ${action('Blokiraj dan','block-slot','primary','day','plus')}</section>
    <section class="panel padded"><h2>Terminske blokade</h2>
    ${blocks.filter(b => b.time).map(blockRow).join('') || empty('Nema terminskih blokada')}
    ${action('Blokiraj termin','block-slot','primary','time','plus')}</section></div></div>`;
}
function statisticsTrend(monthly) {
  const series = [{key:'paid',label:'Plaćene članarine',color:'#376d59'}, {key:'newClients',label:'Novi klijenti',color:'#ad7443'}, {key:'departures',label:'Odlasci',color:'#a85e56'}];
  const maximum = Math.max(4,...monthly.flatMap(m => series.map(s => m[s.key])));
  const step = Math.ceil(maximum / 4);
  const x = i => 34 + i * 36;
  const y = n => 136 - n / (step * 4) * 112;
  const monthLabel = m => new Intl.DateTimeFormat('hr-HR',{month:'short',timeZone:'UTC'}).format(date(m + '-01'));
  return `<div class="stats-chart"><svg viewBox="0 0 450 163" role="img" aria-label="Plaćene članarine, novi klijenti i odlasci, posljednjih 12 mjeseci">
    ${Array.from({length:5},(_,i) => `<line x1="34" x2="430" y1="${y(i*step)}" y2="${y(i*step)}" stroke="#e7ded0"/><text x="27" y="${y(i*step)+4}" text-anchor="end">${i*step}</text>`).join('')}
    ${monthly.map((m,i) => `<text x="${x(i)}" y="153" text-anchor="middle">${escape(monthLabel(m.month))}</text>`).join('')}
    ${series.map(s => `<polyline points="${monthly.map((m,i) => `${x(i)},${y(m[s.key])}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round"/>${monthly.map((m,i) => `<circle cx="${x(i)}" cy="${y(m[s.key])}" r="3" fill="${s.color}"><title>${m.month} · ${s.label}: ${m[s.key]}</title></circle>`).join('')}`).join('')}</svg>
    <div class="stats-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${s.label}</span>`).join('')}</div></div>`;
}
function statisticsDonut(items) {
  const total = items.reduce((sum,item) => sum + item[1],0);
  let start = 0;
  const segments = items.map(([,value,color]) => {
    const end = start + (total ? 100 * value / total : 0);
    const segment = `${color} ${start}% ${end}%`;
    start = end;
    return segment;
  });
  return `<div class="stats-donut-layout"><div class="stats-donut" style="background:${total ? `conic-gradient(${segments.join(',')})` : '#eee8df'}" aria-hidden="true"><div><strong>${total}</strong><small>Ukupno</small></div></div>
    <div class="stats-donut-legend">${items.map(([label,value,color]) => `<div><span><i style="background:${color}"></i>${label}</span><strong>${value}</strong></div>`).join('')}</div></div>`;
}
function statisticsBreakdown(title,items) {
  const total = items.reduce((sum,[,n]) => sum + n,0);
  return `<section class="panel padded"><h2>${title}</h2><p class="muted">Ukupno ${total}</p>${total ? `<div class="stats-metrics">${items.map(([label,n]) => `<div><span>${escape(label)}</span><strong>${n} <small>(${Math.round(100*n/total)} %)</small></strong></div>`).join('')}</div>` : empty('Nema evidentiranih podataka')}</section>`;
}
function retentionStatistics(retention) {
  const {profiles,sources,reasons,averagePaidDays,averageFormerDays,durationGroups} = retention;
  return `<div class="stats-retention"><h2>Dolazak, odlazak i zadržavanje klijenata</h2><div class="stat-grid stats-overview stats-week">${stat('Prosječno plaćeno članstvo',averagePaidDays+' dana',retention.payingClients+' klijenata s uplatom','clock','green')}${stat('Prosjek bivših članova',averageFormerDays+' dana',retention.formerPayingClients+' bivših članova s uplatom','clock','peach')}${stat('Evidentirani odlasci',data.statistics.total.departures,data.statistics.month.departures+' ovaj mjesec','users')}</div>
    <div class="progress-layout">${statisticsBreakdown('Kako su saznali za nas',sources)}${statisticsBreakdown('Razlozi odlaska',reasons)}</div>
    ${statisticsBreakdown('Trajanje plaćenog članstva',durationGroups)}
    <details class="panel padded stats-details"><summary>Statistika po klijentu (${profiles.length})</summary><p class="stats-note">Plaćeni dani zbrajaju trajanje potvrđenih članarina do danas ili arhiviranja. Uplate su broj potvrđenih članarina.</p><div class="stats-table-wrap"><table class="stats-table stats-member-table"><thead><tr><th>Klijent</th><th>Status</th><th>Upisan</th><th>Uplate</th><th>Plaćeni dani</th><th>Odjava</th><th>Izvor</th><th>Razlog odlaska</th></tr></thead><tbody>${profiles.slice().sort((a,b) => (a.last + a.first).localeCompare(b.last + b.first,'hr')).map(p => `<tr><th scope="row">${escape(p.first + ' ' + p.last)}</th><td>${escape(p.status)}</td><td>${fullDate(p.joinedAt)}</td><td>${p.paidMemberships}</td><td>${p.paidDays}</td><td>${fullDate(p.departedAt)}</td><td>${escape(p.referralSource)}</td><td>${escape(p.departureReason || '—')}</td></tr>`).join('')}</tbody></table></div></details></div>`;
}
function stats() {
  if (!admin()) return empty('Nemate pristup ovoj stranici');
  const {month,year,total,monthly,clients,retention,allMonths} = data.statistics;
  const rows = [['Članarine ukupno','memberships'],['Plaćene','paid'],['Neplaćene','unpaid'],['Novi klijenti','newClients'],['Odlasci','departures'],['Postojeći klijenti','returningClients'],['Obnove članarina','renewals'],['Uzastopne plaćene obnove','consecutive'],['Održani treninzi','attended'],['Propušteni treninzi','missed'],['Otkazani treninzi','cancelled'],['Kasno otkazani','late'],['Rezervirano / bez evidencije','booked']];
  const bookings = data.bookings.filter(b => b.day >= data.week && b.day < shift(data.week,7));
  const active = bookings.filter(b => ['booked','attended','missed'].includes(b.status));
  const attended = bookings.filter(b => b.status === 'attended').length;
  const missed = bookings.filter(b => b.status === 'missed').length;
  const expiry = data.memberships.filter(m => m.active && m.end <= shift(data.now.day,7)).sort((a,b) => a.end.localeCompare(b.end));
  const slots = data.days.flatMap(d => d.slots.filter(s => s.open));
  const occupied = slots.reduce((sum,s) => sum + s.count,0);
  const capacity = slots.reduce((sum,s) => sum + s.capacity,0);
  const exportControl = firebaseHosted ? action('Preuzmi Excel','export-statistics','primary','','card')
    : `<a class="btn primary stats-export" href="/api/statistics.xlsx" download>${icon('card',17)}Preuzmi Excel</a>`;
  return `${pageTitle('Statistika','Pregled poslovanja do ' + fullDate(data.now.day),exportControl)}
  <div class="stat-grid stats-overview">${stat('Aktivni klijenti',clients.active,'S plaćenom članarinom','users','green')}${stat('Članarine ovaj mjesec',month.memberships,month.paid+' plaćenih · '+month.unpaid+' neplaćenih','card')}${stat('Članarine ove godine',year.memberships,year.paid+' plaćenih','calendar')}${stat('Novi klijenti',month.newClients,year.newClients+' od početka godine','trend','green')}</div>
  <div class="progress-layout stats-charts"><section class="panel padded"><h2>Trend članarina, dolazaka i odlazaka</h2><p class="muted">Posljednjih 12 mjeseci</p>${statisticsTrend(monthly)}<details class="stats-details"><summary>Mjesečni podaci (sva razdoblja)</summary><div class="stats-table-wrap"><table class="stats-table"><thead><tr><th scope="col">Mjesec</th><th scope="col">Članarine</th><th scope="col">Plaćene</th><th scope="col">Novi</th><th scope="col">Odlasci</th><th scope="col">Novi još aktivni</th><th scope="col">Prosj. plaćenih dana novih</th></tr></thead><tbody>${allMonths.slice().reverse().map(m => `<tr><th scope="row">${m.month.slice(5)}/${m.month.slice(0,4)}</th><td>${m.memberships}</td><td>${m.paid}</td><td>${m.newClients}</td><td>${m.departures}</td><td>${m.newClientsActive}</td><td>${m.newClientsAvgDays}</td></tr>`).join('')}</tbody></table></div></details></section>
  <section class="panel padded"><h2>Status klijenata</h2><p class="muted">Trenutno stanje svih računa</p>${statisticsDonut([['Aktivni (plaćeno)',clients.active,'#376d59'],['Čeka uplatu',clients.unpaid,'#c38d51'],['Bez aktivne članarine',clients.inactive,'#c9b9a2'],['Blokirani',clients.blocked,'#a85e56'],['Arhivirani',clients.archived,'#77808a']])}</section></div>
  <div class="progress-layout"><section class="panel padded"><h2>Članarine i treninzi po razdoblju</h2><div class="stats-table-wrap"><table class="stats-table"><thead><tr><th scope="col">Pokazatelj</th><th scope="col">Mjesec</th><th scope="col">Godina</th><th scope="col">Ukupno</th></tr></thead><tbody>${rows.map(([label,key]) => `<tr><th scope="row">${label}</th><td>${month[key]}</td><td>${year[key]}</td><td>${total[key]}</td></tr>`).join('')}</tbody></table></div><p class="stats-note">Članarine se broje prema datumu početka. Novi klijenti broje se prema datumu upisa, a za stare zapise prema prvoj članarini. Odlasci se bilježe pri arhiviranju.</p></section>
  <section class="panel padded"><h2>Vjernost i članstvo</h2><p class="muted">Aktivni klijenti s plaćenom članarinom</p><div class="stats-metrics">${[['2+ uzastopne članarine',clients.streak2],['3+ uzastopne članarine',clients.streak3],['6+ uzastopnih članarina',clients.streak6],['Najdulji aktivni niz',clients.longest],['Plan 2 treninga tjedno',clients.plan2],['Plan 3 treninga tjedno',clients.plan3],['10 treninga / 6 mjeseci',clients.pack10 || 0],['1 trening',clients.single || 0],['Probni trening',clients.trial || 0],['Trenutno na pauzi',clients.paused],['Buduće članarine',clients.upcoming],['Aktualne i buduće uplate na čekanju',clients.pending]].map(([label,value]) => `<div><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><p class="stats-note">Plaćene standardne članarine bez prekida. Najdulji niz uključuje trenutnu članarinu.</p></section></div>
  ${retentionStatistics(retention)}
  <div class="stat-grid stats-overview stats-week">${stat('Rezervirani treninzi',active.length,'Odabrani tjedan','calendar')}${stat('Popunjenost',capacity ? Math.round(100*occupied/capacity)+' %' : '—','U dostupnim terminima','chart','green')}${stat('Evidentirani dolasci',attended,missed+' propuštenih treninga','check','peach')}</div>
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
const referralSources = ['Preporuka klijenta / prijatelja','Instagram','Facebook','Google / Google Maps','Web-stranica','Oglas','Prolaz / lokacija','Drugo','Nepoznato'];
const departureReasons = ['Nedostatak vremena','Cijena / financije','Zdravstveni razlozi','Preseljenje','Neodgovarajući termini','Ostvaren cilj','Drugi centar','Nezadovoljstvo uslugom','Privremena pauza','Drugo','Nepoznato'];
function categoryField(label,key,options,value = '') {
  const values = value && !options.includes(value) ? [...options,value] : options;
  return `<label>${label}<select name="${key}" required><option value="" ${!value ? 'selected' : ''} disabled>Odaberite</option>${values.map(option => `<option ${option === value ? 'selected' : ''}>${escape(option)}</option>`).join('')}</select></label>`;
}
function departureFields(reason = '',detail = '') {
  return categoryField('Razlog odlaska','departureReason',departureReasons,reason) + field('Dodatni detalji (opcionalno)','departureDetail',detail,'maxlength="500"');
}
function membershipFields(member = {},start) {
  const type = membershipType(member);
  const fixed = type === 'standard' || type === 'pack10';
  return `<label>Vrsta članarine<select name="membershipType">${Object.entries(membershipLabels).map(([key,label]) => `<option value="${key}" ${key === type ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    <label ${type !== 'standard' ? 'hidden' : ''}>Treninzi tjedno<select name="plan" ${type !== 'standard' ? 'disabled' : ''}><option value="2">2 treninga tjedno</option><option value="3" ${Number(member.plan) === 3 ? 'selected' : ''}>3 treninga tjedno</option></select></label>
    ${start ? `<div class="form-grid">${dateField('Početak članarine','start',start)}${dateField('Istek članarine','end',monthEnd(start,type === 'pack10' ? 6 : 1),fixed)}</div>` : ''}
    `;
}
const paymentCheck = member => check(membershipType(member) === 'trial' ? 'Probni trening odobren' : 'Članarina je plaćena','paid',member.paid);
function syncMembershipForm(form) {
  const type = form.elements.membershipType?.value || 'standard';
  const plan = form.elements.plan;
  if (plan) { plan.disabled = type !== 'standard'; plan.closest('label').hidden = plan.disabled; }
  const end = form.elements.end;
  if (end && form.elements.start) {
    const iso = isoDate(form.elements.start.value);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(iso) && Number.isFinite(+date(iso)) && date(iso).toISOString().slice(0,10) === iso;
    end.readOnly = type === 'standard' || type === 'pack10';
    end.value = valid ? fullDate(monthEnd(iso,type === 'pack10' ? 6 : 1)) : '';
  }
  const paid = form.elements.paid;
  if (paid?.type === 'checkbox' && !form.elements.paymentMembershipId) {
    const label = paid.closest('label');
    paid.disabled = type === 'trial' && !admin();
    label.hidden = paid.disabled;
    label.querySelector('span').textContent = type === 'trial' ? 'Probni trening odobren' : 'Članarina je plaćena';
  }
}
function show(title, content) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>${iconButton('close','Zatvori','close')}</div><div class="dialog-content">${content}</div>`;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('.dialog-head button').focus();
}
function formDialog(title, key, content, submit = 'Spremi', tone = 'primary') {
  show(title,`<form data-action="${key}" class="form-stack">${content}<p class="form-error" role="alert" hidden></p><div class="dialog-actions">${action('Natrag','close','secondary')}<button class="btn ${tone}">${submit}</button></div></form>`);
}
function offerWhatsAppConsent() {
  if (firebaseHosted || staff() || !data.user.whatsappConsentNeeded) return;
  show('WhatsApp obavijesti',`<form data-action="whatsapp-preference" class="form-stack">
    <p>Želite li primati WhatsApp obavijest kada se oslobodi mjesto na terminu koji pratite?</p>
    <p>Obavijesti se šalju na <strong>${escape(data.user.phone)}</strong>. Postavku možete promijeniti u profilu.</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions">
      <button type="submit" name="choice" value="decline" class="btn secondary">Ne, hvala</button>
      <button type="submit" name="choice" value="accept" class="btn primary">Prihvaćam</button>
    </div>
  </form>`);
}
function accountDialog(role, user) {
  const b = user || {};
  const membership = user && role === 'client' && (memberOn(user.id,data.now.day) || data.memberships
    .filter(m => m.clientId === user.id && m.start > data.now.day).sort((a,b) => a.start.localeCompare(b.start))[0]);
  const payment = membership && (membershipType(membership) !== 'trial' || admin())
    ? `${hidden('paymentMembershipId',membership.id)}<p class="muted">${membershipLabel(membership)} · ${fullDate(membership.start)} – ${fullDate(membership.end)}</p>${paymentCheck(membership)}${membership.paid ? '<p class="muted">Uklanjanjem oznake otkazuju se buduće rezervacije iz ove članarine.</p>' : ''}`
    : '';
  formDialog(user ? 'Uredi račun' : role === 'trainer' ? 'Novi trener' : 'Novi klijent','account',
    `${hidden('role',role)}${user ? hidden('id',user.id) : ''}
    <div class="form-grid">${field('Ime','first',b.first,'required maxlength="120"')}${field('Prezime','last',b.last,'required maxlength="120"')}
    ${field('Korisničko ime','username',b.username,'required minlength="3" maxlength="40" autocomplete="off"')}
    ${field(user ? 'Nova lozinka (opcionalno)' : 'Lozinka','password','','type="password" autocomplete="new-password" ' + (user ? '' : 'required'))}
    ${field('Telefon','phone',b.phone,'type="tel" required maxlength="40"')}${field('E-pošta','email',b.email,'type="email" required')}</div>
    ${role === 'client' ? `<div class="form-grid">${dateField('Datum rođenja','birth',b.birth)}${field('Početna težina (kg)','initial',b.initial,'type="number" step="0.1" min="15" max="500" required')}</div>
    ${categoryField('Kako je klijent saznao za nas?','referralSource',referralSources,b.referralSource || (user ? 'Nepoznato' : ''))}${field('Dodatni detalji izvora (opcionalno)','referralDetail',b.referralDetail,'maxlength="500"')}
    ${membershipFields(b,user ? undefined : data.now.day)}${user ? '<p class="muted">Odabrana vrsta vrijedi za sljedeću obnovu članarine.</p>' : ''}
    ${check('Stalni termini (rezervacije za cijelu članarinu)','recurring',b.recurring)}
    ${user ? payment : paymentCheck(b)}
    ${textField('Ciljevi treninga','goals',b.goals)}${textField('Dodatne napomene vidljive klijentu','notes',b.notes)}` : ''}`);
}
const weekOf = value => shift(value,-((date(value).getUTCDay()+6)%7));
const overlappingBookings = (value,time) => data.bookings.filter(b => b.day === value &&
  ['booked','attended','missed'].includes(b.status) && Math.abs(minutes(b.time)-minutes(time)) < 60);
function replacementCandidates(value,time) {
  const selected = data.days.find(d => d.day === value);
  const membership = memberOn(data.user.id,value);
  const conflicts = overlappingBookings(value,time);
  const weeklyLimited = selected?.weeklyReservationLimited ?? selected?.reservationLimited;
  return data.bookings.filter(b => b.status === 'booked' && !b.past &&
    (b.day === value || !b.late) && (b.day !== value || b.time !== time) &&
    (!weeklyLimited || weekOf(b.day) === weekOf(value)) &&
    (!selected?.membershipReservationLimited || b.membershipId === membership?.id) &&
    conflicts.every(other => other.id === b.id)).sort(chronology);
}
function switchBookingDialog(value,time) {
  const candidates = replacementCandidates(value,time);
  if (!candidates.length) return show('Promijeni termin',`<p>Trenutno nemate rezervaciju koju možete zamijeniti za taj termin.</p>`);
  return formDialog('Promijeni termin','reschedule',hidden('day',value) + hidden('time',time) +
    `<div class="notice sand">${icon('calendar')}<div><strong>Novi termin</strong><p>${fullDate(value)} · ${time} – ${endTime(time)}</p></div></div>
    <label>Koji termin želite zamijeniti?<select name="id" required><option value="">Odaberite postojeći termin</option>${candidates.map(b => `<option value="${escape(b.id)}">${fullDate(b.day)} · ${b.time}</option>`).join('')}</select></label>
    <p class="muted">Postojeći termin oslobađa se tek kad je novi uspješno rezerviran.</p>`,'Potvrdi promjenu');
}
function bookingForm(value, time, manual = false) {
  const slot = data.days.find(d => d.day === value)?.slots.find(s => s.time === time);
  if (!staff() && !manual && (data.days.find(d => d.day === value)?.reservationLimited || overlappingBookings(value,time).length)) {
    return switchBookingDialog(value,time);
  }
  const title = staff() && !manual ? 'Detalji termina' : 'Rezerviraj termin';
  const occupants = slot?.bookings || [];
  const capacityControl = admin() && !manual && slot && !slot.past && !data.blocks.some(b => b.day === value && !b.time)
    ? `<div class="row space"><small>Kapacitet: ${slot.capacity ?? (slot.blocked ? 0 : 2)} / 2</small>${action('Uredi mjesta','slot-capacity-dialog','secondary',time)}</div>` : '';
  const content = `${manual ? `<div class="form-grid">${dateField('Datum','day',value)}${field('Vrijeme početka','time',time || '09:00','type="time" step="1800" required')}</div>` :
    `<div class="notice sand">${icon('calendar')}<div><strong>${fullDate(value)}</strong><p>${time} – ${endTime(time)} · 60 minuta</p></div></div>${hidden('day',value)}${hidden('time',time)}`}
    ${staff() ? `${occupants.length ? occupants.map(b => bookingCard(b,true)).join('') : ''}
    ${slot?.trainers.length ? `<p class="muted">Dostupni treneri: ${slot.trainers.map(id => escape(name(findUser(id)))).join(', ')}.</p>` : slot?.open ? '<p class="muted">Za ovaj termin nema raspoređenih trenera.</p>' : ''}${capacityControl}` : ''}`;
  if (staff() && !manual && (slot?.past || slot?.full || !slot?.open)) {
    show(title,content.replace(/<input[^>]*>/g,''));
    return;
  }
  formDialog(title,'book',content + `${staff() ? `<label>Klijent<select name="clientId" required><option value="">Odaberite klijenta</option>${accountOptions(person)}</select></label>` : ''}
    ${staff() ? check('Ponavljaj svaki tjedan do isteka članarine','recurring') : ''}
    ${admin() ? check('Dopusti iznimku od pravila dostupnosti','override') : ''}
    ${!staff() && replacementCandidates(value,time).length ? action('Zamijeni postojeći termin','switch-dialog','secondary',time) : ''}`,'Potvrdi rezervaciju');
}
function bookingDetails(b) {
  if (!b) return;
  const wasHeld = b.status === 'attended' || (b.status === 'booked' && b.past && b.day + endTime(b.time) <= data.now.day + data.now.time);
  const feedback = data.feedback.find(item => item.bookingId === b.id);
  if (!staff()) return show('Osobni trening',`<div class="notice sand">${icon('calendar')}<div><strong>${fullDate(b.day)}</strong><p>${b.time} – ${endTime(b.time)}</p></div></div>
    ${!b.past && b.status === 'booked' ? `<div class="dialog-actions">${action('Promijeni vrijeme','reschedule-dialog','secondary',b.id)}${action('Otkaži termin','cancel-confirm','danger-outline',b.id)}</div>` : wasHeld && !feedback ? action('Kako je prošao trening?','feedback','secondary',b.id) : ''}
    ${feedback ? `<p class="preserve">${escape(feedback.text)}</p>` : ''}`);
  show(staff() ? name(findUser(b.clientId)) : 'Osobni trening',`<div class="notice sand">${icon('calendar')}<div><strong>${fullDate(b.day)}</strong><p>${b.time} – ${endTime(b.time)} · ${b.status === 'booked' && b.past ? 'Čeka evidenciju dolaska' : status[b.status]} ${staff() && b.seriesId ? ' · Ponavljanje' : ''}</p></div></div>
    ${staff() ? `<p class="side-copy muted">Trener: ${b.trainerId ? escape(staffName(b.trainerId)) : 'Nije dodijeljen'}</p>` : ''}
    ${staff() && b.past && ['attended','missed','booked'].includes(b.status) ? `<form data-action="attendance" class="form-stack">${hidden('id',b.id)}<label>Dolazak<select name="status">${[['booked','Nije evidentirano'],['attended','Prisutan'],['missed','Nije došao']].map(([key,label]) => `<option value="${key}" ${key === b.status ? 'selected' : ''}>${label}</option>`).join('')}</select></label><p class="form-error" role="alert" hidden></p><button class="btn primary">Spremi dolazak</button></form>` : ''}
    ${feedback ? `<div class="compact-row feedback-note"><strong>Doživljaj treninga</strong><p class="preserve">${escape(feedback.text)}</p></div>` : ''}
    <div class="dialog-actions">
    ${admin() && !b.past && !data.blocks.some(block => block.day === b.day && !block.time) ? `<button type="button" class="btn secondary" data-cmd="slot-capacity-dialog" data-day="${b.day}" data-id="${b.time}">Uredi mjesta</button>` : ''}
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
  if (['stats','settings','trainers'].includes(next) && !admin()) return;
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
    if (!staff() && key === 'book') {
      clientSelectedDay = false;
      monthCursor = body.day.slice(0,7) + '-01';
    }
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
    case 'export-statistics': {
      try {
        const {bytes,day} = await api('statistics.xlsx');
        const file = new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = `statistika-${day}.xlsx`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href),1000);
      } catch (error) {
        say(error.message,true);
      }
      return;
    }
    case 'view':
      person = '';
      if (value === 'stats' && !admin()) return;
      if (['clients','notifications','stats'].includes(value)) await refresh();
      if (value === 'schedule' && !staff()) clientSelectedDay = false;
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
      data = undefined; day = undefined; person = ''; view = 'schedule'; trainerChoice = ''; availabilityWeek = undefined; staffFilter = 'all'; weekGrid = false; monthCursor = undefined; clientSelectedDay = false;
      if (dialog.open) dialog.close();
      return login();
    case 'today':
      day = data.now.day;
      monthCursor = undefined;
      await refresh(data.now.day);
      render();
      return document.querySelector('[data-cmd="today"]')?.focus();
    case 'staff-mode':
      weekGrid = value === 'week';
      return render();
    case 'staff-step':
      day = shift(day,Number(value) * (weekGrid ? 7 : 1));
      await refresh(day);
      return render();
    case 'week':
      if (!admin()) return;
      await refresh(shift(data.week,Number(value)));
      return render();
    case 'month': {
      const month = date(monthCursor || (staff() ? day : data.now.day).slice(0,7) + '-01');
      month.setUTCMonth(month.getUTCMonth() + Number(value));
      monthCursor = month.toISOString().slice(0,10);
      if (!staff()) await refresh();
      render();
      return document.querySelector(`[data-cmd="month"][data-id="${value}"]`)?.focus();
    }
    case 'client-calendar':
      clientSelectedDay = false;
      return render();
    case 'client-date':
      day = value;
      monthCursor = day.slice(0,7) + '-01';
      await refresh(day);
      clientSelectedDay = true;
      return render();
    case 'notification-slot': {
      monthCursor = day.slice(0,7) + '-01';
      await refresh(day);
      clientSelectedDay = true;
      go('schedule');
      const membership = memberOn(data.user.id,day);
      const slot = data.days.find(d => d.day === day)?.slots.find(s => s.time === value);
      if (membership?.paid && !membership.pauses?.some(p => p.start <= day && day < p.end) && slot?.open && !slot.past && !slot.full) {
        const existing = data.bookings.find(b => b.day === day && b.time === value && b.status === 'booked');
        return existing ? bookingDetails(existing) : bookingForm(day,value);
      }
      return say('Termin trenutno nije dostupan. Pogledajte ostala vremena.',true);
    }
    case 'watch-dialog': {
      const selected = data.days.find(d => d.day === day);
      const own = data.bookings.filter(b => b.day === day && b.status === 'booked');
      const options = selected?.slots.filter(s => !s.past && !own.some(b => b.time === s.time)) || [];
      const preferred = options.find(s => s.full || !s.open)?.time || options[0]?.time;
      if (!preferred) return show('Prati termin','<p>Za ovaj dan više nema termina za praćenje.</p>');
      return formDialog('Obavijesti me o terminu','wait',hidden('day',day) +
        `<p>${fullDate(day)}</p><label>Željeno vrijeme<select name="time" required>${options.map(s => `<option value="${s.time}" ${s.time === preferred ? 'selected' : ''}>${s.time}${s.full || !s.open ? ' · nedostupno' : ' · slobodno'}</option>`).join('')}</select></label>
        <label>Kada želite obavijest?<select name="radius"><option value="0">Točno odabrano vrijeme</option><option value="30" selected>Do 30 min ranije ili kasnije</option><option value="60">Do 60 min ranije ili kasnije</option></select></label>
        <p class="muted">Ako se oslobodi mjesto u željenom rasponu, dobit ćete obavijest u aplikaciji. Moći ćete rezervirati ili zamijeniti postojeći termin.</p>`,'Prati termin');
    }
    case 'pause-dialog':
      return formDialog('Najavi pauzu','pause',field('Prvi dan pauze','start',shift(data.now.day,1),`type="date" min="${shift(data.now.day,1)}" required`) +
        '<label>Trajanje<select name="duration"><option value="7">7 dana</option><option value="14">14 dana</option></select></label><p class="muted">Članarina će se produljiti za vrijeme pauze. Rezervacije tijekom pauze bit će otkazane.</p>','Potvrdi pauzu');
    case 'weekly-reminder':
      return run('weekly-reminder',{clientId:value});
    case 'reschedule-dialog': {
      if (!currentBooking) return;
      day = currentBooking.day;
      await refresh(day);
      const slots = data.days.find(d => d.day === day)?.slots.filter(s => s.open && !s.past && !s.full && s.time !== currentBooking.time &&
        overlappingBookings(day,s.time).every(b => b.id === currentBooking.id)) || [];
      return formDialog('Promijeni vrijeme treninga','reschedule',hidden('id',value) +
        `<p>${fullDate(day)}</p><label>Novo vrijeme<select name="time" required><option value="">Odaberite vrijeme</option>${slots.map(s => `<option value="${s.time}">${s.time} – ${endTime(s.time)}</option>`).join('')}</select></label>`,'Potvrdi promjenu');
    }
    case 'view-staff-notice': return show('Obavijest za trenere', `<strong>${fullDate(value)}</strong><p class="preserve">${escape(data.days.find(d => d.day === value)?.note)}</p>`);
    case 'day':
      weekGrid = false;
      day = value;
      render();
      return document.querySelector(`[data-cmd="day"][data-id="${value}"]`)?.focus();
    case 'history': historyTab = value; return render();
    case 'slot': return bookingForm(day,value);
    case 'switch-dialog': return switchBookingDialog(day,value);
    case 'slot-capacity-dialog': {
      if (!admin()) return;
      if (!data.days.some(d => d.day === day)) await refresh(day);
      const dayBlock = data.blocks.find(b => b.day === day && !b.time);
      if (dayBlock) return formDialog('Otvori cijeli dan','unblock-slot',hidden('id',dayBlock.id) +
        `<p>${fullDate(day)} je zatvoren. Otvaranje dana ponovno omogućuje rezervacije prema radnom vremenu i terminskim blokadama.</p>`,'Otvori dan');
      const slot = data.days.find(d => d.day === day)?.slots.find(s => s.time === value);
      const capacity = slot?.capacity ?? (slot?.blocked ? 0 : 2);
      const weekly = data.blocks.some(b => b.time === value && b.weekly && blockMatchesDay(b,day));
      return formDialog('Uredi mjesta','slot-capacity',hidden('day',day) + hidden('time',value) +
        `<p><strong>${fullDate(day)} · ${value}</strong></p><label>Broj dostupnih mjesta<select name="capacity">${[2,1,0].map(n => `<option value="${n}" ${n === capacity ? 'selected' : ''}>${['Zatvoreno','1 klijent','2 klijenta'][n]}</option>`).join('')}</select></label>
        ${check('Ponavljaj svaki tjedan u isto vrijeme','weekly',weekly)}
        <p class="muted">Postojeće rezervacije ostaju. ${weekly ? 'Odabirom 2 mjesta ili isključivanjem ponavljanja ukida se postojeća tjedna blokada.' : 'Tjedna blokada vrijedi dok je ne uklonite.'}</p>
        ${capacity < 2 ? action(weekly ? 'Otvori termin svaki tjedan' : 'Otvori termin','clear-slot-block','secondary',value) : ''}`,'Spremi');
    }
    case 'clear-slot-block': return run('slot-capacity',{day,time:value,capacity:2});
    case 'manual-book': return bookingForm(day < data.now.day ? data.now.day : day,'',true);
    case 'booking': return bookingDetails(currentBooking);
    case 'cancel-confirm': return cancelDialog(currentBooking);
    case 'wait': return run('wait',{day,time:value});
    case 'wait-detail': {
      const waiter = data.waitlist.find(w => w.day === day && w.time === value);
      return show('Lista čekanja',`<p>Poslat ćemo vam obavijest ako se oslobodi mjesto ${fullDate(day)} u ${value}.</p>${waiter ? action('Ukloni s liste','unwait-confirm','secondary',waiter.id) : ''}`);
    }
    case 'unwait-confirm': return formDialog('Prekini praćenje termina','unwait',hidden('id',value) + '<p>Više nećete dobivati obavijesti za odabrano vrijeme.</p>','Prekini');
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
        `<p><strong>${escape(name(user))}</strong></p><p>${needsApproval ? 'Klijent ima članarinu koja još nije istekla. Administrator će odlučiti o zahtjevu. Klijent do tada ima pristup računu i terminima.' : 'Klijent će biti premješten u arhivu i više se neće moći prijaviti. Buduće rezervacije se otkazuju, a povijest ostaje u aplikaciji.'}</p>` + departureFields(),
        needsApproval ? 'Pošalji zahtjev' : 'Izbriši klijenta',needsApproval ? 'primary' : 'danger');
    }
    case 'approve-removal':
    case 'reject-removal': {
      const user = findUser(value);
      const approve = key === 'approve-removal';
      const title = approve ? 'Odobri brisanje' : 'Odbij zahtjev';
      return formDialog(title,'client-remove-decision',hidden('id',value) + hidden('requestId',user.deletionRequest.id) + hidden('decision',approve ? 'approve' : 'reject') +
        `<p><strong>${escape(name(user))}</strong></p><p>${approve ? 'Klijent će biti premješten u arhivu. Pristup računu se gasi, a buduće rezervacije se otkazuju.' : 'Klijent ostaje na popisu i zadržava postojeće rezervacije.'}</p>` + (approve ? departureFields(user.deletionRequest.reason || 'Nepoznato',user.deletionRequest.detail) : ''),title,approve ? 'danger' : 'primary');
    }
    case 'client-restore': return formDialog('Vrati klijenta','client-restore',hidden('id',value) +
      `<p><strong>${escape(name(findUser(value)))}</strong> vraća se na popis klijenata. Otkazane rezervacije može ponovno dogovoriti prema dostupnosti.</p>`,'Vrati klijenta');
    case 'archived-client-details': {
      if (!admin()) return;
      const user = findUser(value);
      return formDialog('Podaci arhiviranog klijenta','archived-client-details',hidden('id',value) + `<p><strong>${escape(name(user))}</strong></p>` +
        categoryField('Kako je klijent saznao za nas?','referralSource',referralSources,user.referralSource || 'Nepoznato') + field('Dodatni detalji izvora (opcionalno)','referralDetail',user.referralDetail,'maxlength="500"') + departureFields(user.departureReason || 'Nepoznato',user.departureDetail));
    }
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
      const latest = data.memberships.filter(m => m.clientId === value).reverse().sort((a,b) => b.start.localeCompare(a.start))[0];
      let start = latest?.end > data.now.day ? latest.end : data.now.day;
      if (latest && !isStandard(latest) && latest.usage.total === 0) {
        const charged = data.bookings.filter(b => b.membershipId === latest.id && ['booked','attended','missed','late'].includes(b.status));
        if (charged.every(b => b.past || b.status === 'late')) {
          const earliest = [latest.start,...charged.map(b => b.day)].sort().at(-1);
          start = earliest > data.now.day ? earliest : data.now.day;
        }
      }
      return formDialog('Obnovi članarinu','renew',hidden('clientId',value) + membershipFields(user,start) + (admin() ? paymentCheck(user) : ''));
    }
    case 'payment': {
      const membership = data.memberships.find(m => m.id === value);
      if (membership.paid) return formDialog(membershipType(membership) === 'trial' ? 'Povuci odobrenje probnog treninga' : 'Označi neplaćeno','payment',hidden('id',value) + hidden('paid','') +
        '<p>Članarina više neće omogućavati rezervacije. Budući treninzi iz te članarine bit će otkazani.</p>','Potvrdi','danger');
      return run('payment',{id:value,paid:true});
    }
    case 'weight': return formDialog('Dodaj mjerenje','weight',hidden('clientId',value) +
      dateField('Datum mjerenja','day',data.now.day) +
      field('Težina (kg)','kg','','type="number" step="0.1" min="15" max="500" required'));
    case 'private-note': return formDialog('Privatna bilješka','private-note',hidden('clientId',value) + textField('Bilješka','text','',true));
    case 'feedback': return formDialog('Doživljaj treninga','feedback',hidden('id',value) + textField('Kako ste se osjećali nakon treninga?','text','',true),'Spremi bilješku');
    case 'read': return run('read');
    case 'trainer-availability': trainerChoice = value; return go('availability');
    case 'availability-week-step':
      availabilityWeek = shift(availabilityWeek || weekOf(data.now.day),Number(value));
      return render();
    case 'availability-week-today':
      availabilityWeek = weekOf(data.now.day);
      return render();
    case 'add-availability-interval':
      button.closest('.availability-day').querySelector('.availability-intervals')
        .insertAdjacentHTML('beforeend',availabilityInterval(Number(value)));
      return;
    case 'remove-availability-interval':
      button.closest('.availability-interval').remove();
      return;
    case 'copy-availability': {
      const form = button.closest('form');
      const schedule = data.availability[form.elements.trainerId.value] || {weekly:[]};
      const previousWeek = shift(form.elements.week.value,-7);
      for (const fieldset of form.querySelectorAll('.availability-day')) {
        if (fieldset.dataset.date < data.now.day) continue;
        const index = Number(fieldset.dataset.dayIndex);
        const windows = (value === 'previous' && schedule[shift(previousWeek,index)]) || schedule.weekly?.[index] || [];
        fieldset.querySelector('.availability-intervals').innerHTML = availabilityRows(index,windows,true);
      }
      return;
    }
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
    case 'block-slot': return formDialog(value === 'time' ? 'Blokiraj termin' : 'Blokiraj dan','block-slot',
      dateField('Datum','day',day >= data.now.day ? day : data.now.day) +
      (value === 'time' ? field('Početak treninga','time','','type="time" step="1800" required') + check('Ponavljaj svaki tjedan u isto vrijeme','weekly') : '') +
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
  if (target.name === 'start' && target.form?.elements.end) syncMembershipForm(target.form);
  if (target.id === 'search') {
    const query = target.value.trim().toLocaleLowerCase('hr');
    const rows = [...document.querySelectorAll('[data-search]')];
    rows.forEach(row => row.hidden = !row.dataset.search.includes(query));
    document.querySelector('#no-results').hidden = !query || rows.some(row => !row.hidden);
  }
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.name === 'membershipType') syncMembershipForm(target.form);
  if (target.id === 'staff-date' && target.value) {
    day = target.value;
    refresh(day).then(render).catch(error => say(error.message,true));
  }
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
  const formData = new FormData(form);
  const body = Object.fromEntries(formData);
  for (const input of form.querySelectorAll('[data-date]')) body[input.name] = isoDate(input.value);
  if (form.id === 'login-form') {
    body.remember = form.elements.remember.checked;
    const submit = form.querySelector('.login-submit');
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await api('login',body);
      await refresh();
      go('schedule');
      offerWhatsAppConsent();
    } catch (error) {
      const errorBox = form.querySelector('.form-error');
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally { submit.disabled = false; }
    return;
  }
  let key = form.dataset.action;
  if (!key) return;
  if (key === 'whatsapp-preference' && form.elements.namedItem('choice')) {
    const choice = event.submitter?.value;
    if (choice) await run(key,{enabled:choice === 'accept'},form);
    return;
  }
  for (const input of form.querySelectorAll('input[type="checkbox"]:enabled')) body[input.name] = input.checked;
  if (key === 'account' && body.paymentMembershipId && form.elements.paid.checked === form.elements.paid.defaultChecked) delete body.paid;
  if ('confirmLate' in body) body.confirmLate = Boolean(body.confirmLate);
  if ('blocked' in body) body.blocked = Boolean(body.blocked);
  if ('paid' in body) body.paid = Boolean(body.paid);
  if ('requestOnly' in body) body.requestOnly = Boolean(body.requestOnly);
  if (key === 'slot-capacity') body.capacity = Number(body.capacity);
  if (key === 'wait' && 'radius' in body) body.radius = Number(body.radius);
  if (key === 'weekly-availability' || key === 'week-availability') {
    const windows = weekdays.map((_,i) => {
      const from = formData.getAll('from'+i);
      const to = formData.getAll('to'+i);
      delete body['from'+i];
      delete body['to'+i];
      return from.map((value,index) => [value,to[index]]).filter(([start,end]) => start || end);
    });
    if (key === 'weekly-availability') body.weekly = windows;
    else body.windows = windows;
    key = 'availability';
  } else if (key === 'settings') {
    const windows = weekdays.map((_,i) => parseWindows(body['window'+i]));
    for (let i=0;i<7;i++) delete body['window'+i];
    body.hours = windows;
    body.advanceDays = Number(body.advanceDays);
    body.lastStarts = weekdays.map((_,i) => body['last'+i]);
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
  offerWhatsAppConsent();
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
      if (admin()) await refresh();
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
