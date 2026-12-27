import { change, code, sample, view, MINUTE } from './queue.js';
import { icon, waves, illustration } from './icons.js';
import { words } from './language.js';

const offlineDemo = location.protocol === 'file:' || document.documentElement.hasAttribute('data-demo');
const $ = selector => document.querySelector(selector);
const modal = $('#modal');
const escapeText = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const pad = n => String(n).padStart(2, '0');
const actor = {staff:true, owner:'demo-guest'};
let memory = offlineDemo ? sample() : null;
let data, offset = 0, busy = false, serial = 0, toastId, connected = true;
let lang = 'en', w = words.en, choice = 0, another = false, query = '';
let screen = location.pathname.split('/').pop();
if (offlineDemo || !['desk','join','display'].includes(screen)) screen = 'desk';
try { lang = localStorage.getItem('turnbell-language') || 'en'; } catch {}
if (!Object.hasOwn(words,lang)) lang = 'en';
const clock = () => Date.now() + offset;
const eta = n => n ? '~' + n + ' ' + w.min : w.now;
const service = i => escapeText(words.en.names[i] === data.services[i]?.name ? w.names[i] : (data.services[i]?.name || ''));
const serviceIcon = i => icon(words.en.names[i] === data.services[i].name ? ['print','bind','copy'][i] : 'ticket',17);
const button = (action, label, glyph, style = 'secondary', extra = '') =>
  `<button type="button" class="btn ${style}" data-action="${action}" ${extra}>${glyph ? icon(glyph) : ''}${label}</button>`;
const tiny = (action, label, glyph, extra='') =>
  `<button type="button" class="tiny" title="${label}" aria-label="${label}" data-action="${action}" ${extra}>${icon(glyph,20)}</button>`;

function notify(message) {
  clearTimeout(toastId);
  $('#notice').textContent = message;
  toastId = setTimeout(() => { $('#notice').textContent = ''; }, 3700);
}

function header() {
  const tabs = [['desk','Desk','desk'],['join','Visitor view','phone'],['display','Display board','display']];
  const nav = data.staff ? '<nav aria-label="Views">' + tabs.map(([id,label,glyph]) =>
    `<button data-action="nav" data-page="${id}" ${screen===id?'aria-current="page"':''}>${icon(glyph)}${label}</button>`).join('') + '</nav>' : '';
  const language = `<select id="language" aria-label="Language">${[['en','English'],['mr','मराठी'],['hi','हिन्दी']].map(([k,v]) =>
    `<option value="${k}" ${lang===k?'selected':''}>${v}</option>`).join('')}</select>`;
  return `<div class="wrap top">
    <div class="wordmark"><img src="mark.svg" width="37" height="37" alt="">Turnbell</div>
    ${nav}
    <div class="tools">
      ${screen==='desk' ? `<span class="mode"><i></i>${data.hosted?'Online':data.demo?'Demo mode':data.lan?'Wi-Fi mode':'Local mode'}</span>${tiny('settings','Desk settings','gear')}` : language}
      ${screen==='display'? tiny('expand','Toggle full screen','expand'):''}
    </div>
  </div>`;
}

function hero() {
  const live = data.serving;
  const advance = live ? (data.count ? 'Finish &amp; call next' : 'Finish service') : 'Call next';
  return `<section class="hero card">${waves()}
    <div class="eyebrow">${icon('audio',20)} Now serving</div>
    <div class="current">
      <strong class="${live?.id > 999 ? 'long-code' : ''}">${live ? code(live.id) : '—'}</strong>
      <div class="details">${live ? `<b>${service(live.service)}</b><span>${icon('timer',16)} <span id="elapsed"></span> elapsed</span>`
        : `<b>${data.count?'Ready for the next visitor':'Desk is clear'}</b><span>${data.count?'Next ticket · '+code(data.upcoming[0]):'No tickets waiting'}</span>`}</div>
    </div>
    <div class="actions">
      ${button(live?'advance':'call',advance,live?'check':'bell','lime',(!live&&!data.count)?'disabled':'')}
      ${live ? button('absent','No-show','skip','ghost') : ''}
      ${live && data.count ? '<button class="ghost icon-only" data-action="finish" aria-label="Finish without calling next" title="Finish without calling next">'+icon('menu')+'</button>':''}
    </div>
  </section>`;
}

function overview() {
  const metrics = [
    ['people','Waiting now',data.count,'mint'],['clock','Avg. wait today',data.average ?? '—','peach'],
    ['done','Served today',data.done,'lilac']
  ];
  return `<section class="card summary"><h2>Queue overview</h2>
    ${metrics.map(([glyph,name,value,color])=>`<div class="metric"><span class="badge ${color}">${icon(glyph,20)}</span>
    <span>${name}</span><strong>${value}${glyph==='clock' && value!=='—'?'<small> min</small>':''}</strong></div>`).join('')}</section>`;
}

function rows() {
  const filtered = data.waiting.filter(t => (code(t.id) + ' ' + data.services[t.service].name).toLowerCase().includes(query.trim().toLowerCase()));
  return filtered.map(t => `<tr>
    <td><strong>${code(t.id)}</strong>${t.yielded?'<span class="yielded" title="Moved back one place">'+icon('swap',14)+'</span>':''}</td>
    <td><span class="service"><span class="service-icon c${t.service}">${serviceIcon(t.service)}</span>${service(t.service)}</span></td>
    <td class="waited" data-start="${t.joined}"></td><td class="eta">${eta(t.eta)}</td>
    <td>${tiny('ticket','Manage '+code(t.id),'menu','data-id="'+t.id+'"')}</td></tr>`).join('') ||
    `<tr><td colspan="5" class="empty">${data.count?'No matching tickets.':'No one waiting. Add a walk-in or open the visitor view.'}</td></tr>`;
}

function list() {
  return `<section class="card list">
    <div class="list-top"><h2>Waiting list <span class="count">${data.count}</span></h2>
    <label class="search">${icon('search',16)}<input type="search" id="search" placeholder="Find a ticket" aria-label="Find a ticket or service" value="${escapeText(query)}"></label></div>
    <table><thead><tr><th>Ticket</th><th>Service</th><th class="waited">Waited</th><th>Est. wait</th><th aria-label="Actions"></th></tr></thead>
    <tbody>${rows()}</tbody></table>
  </section>`;
}

function joinCard() {
  if (offlineDemo || (!data.lan && !data.hosted)) return `<section class="card self">
    <div class="art">${illustration()}</div>
    <h2>Visitor check-in</h2>
    <p>${offlineDemo?'Join as a visitor, then switch back to the desk to call your ticket.':'Try a check-in here. Start in Wi-Fi mode to share a QR code with visitors.'}</p>
    ${button('nav','Open visitor view '+icon('arrow',17),'','secondary','data-page="join"')}
  </section>`;
  return `<section class="card self"><h2>Visitor check-in</h2>
    <img class="qr" src="qr.svg" width="172" height="172" alt="Scan to join the queue">
    <p>${data.hosted?'Scan to join on your phone.':'Scan on the same Wi-Fi to join.'}</p>
    <div class="actions">${button('poster','Show QR','qr')}${button('copy','Copy link','link')}</div></section>`;
}

function desk() {
  const today = new Date(clock()).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return `<div class="wrap desk"><div class="titlebar">
    <div><div class="title"><h1>${escapeText(data.name)}</h1>
      <span class="status ${data.paused?'paused':''}"><i></i>${data.paused?'Paused':'Open'}</span></div>
      <div class="date">${icon('calendar',15)}${today}</div></div>
    <div class="actions">
      ${button('pause', data.paused?'Resume entry':'Pause entry',data.paused?'play':'pause')}
      ${button('walkin','Add walk-in','plus','primary', data.paused?'disabled':'')}
    </div></div>
    <div class="grid">${hero()}${overview()}${list()}<aside>${joinCard()}
      <div class="tip">${icon('swap',19)}<div><b>One-place swap</b><p>Visitors can let one person go ahead without rejoining at the back.</p></div></div>
    </aside></div>
  </div>`;
}

function choices(selected) {
  return data.services.map((s,i) => `<label class="option"><span class="service-icon c${i}">${serviceIcon(i)}</span>${service(i)}
    <input type="radio" name="service" value="${i}" ${selected===i?'checked':''}></label>`).join('');
}

function visitor() {
  const mine = data.mine;
  const waiting = mine?.status === 'waiting';
  const ready = mine?.status === 'serving';
  const venue = escapeText(data.name);
  const stats = (name, value, time) => `<div class="stats"><div>${name}<b>${value}</b></div><div>${w.eta}<b>${eta(time)}</b></div></div>`;
  let content;
  if (!mine || (another && !waiting && !ready)) {
    content = `<h1>${w.join}</h1>${stats(w.waiting,data.count,data.eta)}
      <fieldset><legend>${w.select}</legend>${choices(choice)}</fieldset>
      ${data.paused ? '<p class="warn">'+w.paused+'</p>':button('join',w.get,'ticket','primary')}
      <p class="note">${w.reminder}</p>`;
  } else if (ready || waiting) {
    content = `<div class="stub ${ready?'ready':''}">${waves()}<span>${ready?w.ready:w.wait}</span>
        <h1>${code(mine.id)}</h1><span>${service(mine.service)}</span></div>
      ${ready?'<h2>'+w.go+'</h2>':`${stats(w.ahead,mine.ahead,mine.eta)}
        <p class="note">${w.nearby}</p><div class="give">
        ${mine.next ? button('yield',w.swap,'swap') : ''}
        <p class="note">${mine.yielded?w.used:mine.next?w.swapNote:w.last}</p></div>
        ${button('leave',w.leave,null,'plain')}`}`;
  } else {
    content = `<h1>${code(mine.id)}</h1><p>${w[mine.status]}</p>${button('again',w.again,'plus','primary')}`;
  }
  return `<div class="guest"><h2>${venue}</h2><section class="card pass">${content}</section>
    <div class="serving-line" aria-live="polite">${icon('audio')} ${w.serving} <b>${data.serving ? code(data.serving.id):'—'}</b></div></div>`;
}

function board() {
  return `<div class="wrap board">
    <h1>${escapeText(data.name)}</h1>
    <section class="hero card" aria-live="polite">${waves()}<div class="eyebrow">${icon('audio',28)}${w.serving}</div>
    <strong>${data.serving ? code(data.serving.id) : '—'}</strong></section>
    <div class="next"><h2>${w.next}</h2>${data.upcoming.length ? data.upcoming.map(id => '<b>'+code(id)+'</b>').join(''):'—'}</div>
    ${data.paused?'<p>'+w.paused+'</p>':(data.lan || data.hosted)?'<div class="scan"><img src="qr.svg" alt="QR" width="120" height="120">'+w.join+'</div>':''}
  </div>`;
}

function tick() {
  const now = clock();
  if ($('#elapsed') && data.serving) {
    const seconds = Math.max(0, Math.floor((now-data.serving.started)/1000));
    $('#elapsed').textContent = pad(Math.floor(seconds/60)) + ':' + pad(seconds%60);
  }
  document.querySelectorAll('td.waited').forEach(cell => {
    const n = Math.floor((now-Number(cell.dataset.start))/MINUTE);
    cell.textContent = n < 1 ? '<1 min' : n+' min';
  });
}

function signIn() {
  return '<div class="guest"><section class="card pass login"><h1>Staff desk</h1>' +
    '<p>Enter the desk key to manage the queue.</p>' +
    '<form id="desk-login"><label class="field">Desk key<input required type="password" name="key" autocomplete="current-password" maxlength="200"></label>' +
    '<button type="submit" class="btn primary">Open desk</button></form>' +
    '<p class="note"><a href="/join">Join as a visitor</a></p></section></div>';
}

function render() {
  if (data.hosted && !data.staff && location.pathname === '/desk') {
    screen = 'desk';
    document.title = 'Turnbell · Staff sign-in';
    document.documentElement.lang = 'en';
    $('#header').innerHTML = '<div class="wrap top"><div class="wordmark"><img src="mark.svg" width="37" height="37" alt="">Turnbell</div></div>';
    if (!$('#desk-login')) $('#main').innerHTML = signIn();
    return;
  }
  if (!data.staff && screen === 'desk') screen = 'join';
  const focus = document.activeElement;
  const radioFocus = !modal.open && focus?.name === "service" ? focus.value : null;
  const searchFocus = focus?.id === 'search';
  const index = searchFocus ? focus.selectionStart : 0;
  const focusSelector = focus?.dataset.action && !modal.open ? [focus.dataset.action,focus.dataset.page,focus.dataset.id] : null;
  w = screen === 'desk' ? words.en : words[lang];
  document.documentElement.lang = screen === 'desk' ? 'en' : lang;
  document.title = 'Turnbell · ' + (screen==='desk'?data.name:screen==='join'?w.join:w.serving);
  $('#header').innerHTML = header();
  $('#main').innerHTML = screen === 'desk' ? desk() : screen === 'display' ? board() : visitor();
  if (data.hosted && !data.staff && screen === 'join') {
    $('#main').insertAdjacentHTML('beforeend','<footer class="public-links"><a href="/display">Display board</a><a href="/desk">Staff sign-in</a></footer>');
  }
  if (searchFocus && $('#search')) {
    $('#search').focus({preventScroll:true});
    $('#search').setSelectionRange(index,index);
  } else if (radioFocus !== null) {
    document.querySelectorAll('.pass input[type=radio]').forEach(input => {
      if (input.value === radioFocus) input.focus({preventScroll:true});
    });
  } else if (focusSelector) {
    const [action,page,id] = focusSelector;
    Array.from(document.querySelectorAll('button')).find(b => b.dataset.action===action && b.dataset.page===page && b.dataset.id===id)?.focus({preventScroll:true});
  }
  tick();
}

function connection(ok) {
  connected = ok;
  $('#connection').textContent = ok ? '' : w.offline;
  $('#connection').hidden = ok;
}

async function sync(command) {
  if (busy) return;
  if (command) busy = true;
  const request = ++serial;
  try {
    let next;
    if (offlineDemo) {
      if (command) memory = change(memory, command, actor);
      next = {...view(memory, actor),demo:true,lan:false};
    } else {
      const response = await fetch(command ? '/api/action' : '/api/state', {
        ...(command ? {method:'POST', headers:{'Content-Type':'application/json','X-Turnbell':'1'}, body:JSON.stringify(command)} : {}),
        signal:AbortSignal.timeout(14000)
      });
      const payload = await response.json();
      if (request !== serial) return;
      if (!response.ok) throw new Error(payload.error);
      next = payload;
    }
    // Skip DOM replacement on unchanged periodic refreshes. The elapsed
    // clock ticks independently, so keyboard focus and open menus stay put.
    const same = data && connected && !command &&
      JSON.stringify({...data,now:0}) === JSON.stringify({...next,now:0}) &&
      new Date(data.now).toDateString() === new Date(next.now).toDateString();
    const called = data?.mine?.status === 'waiting' && next.mine?.status === 'serving';
    data = next;
    offset = data.now - Date.now();
    if (command && modal.open) modal.close();
    if (command?.type==='join') another = false;
    connection(true);
    if (!same) render();
    if (called && screen==='join') {
      notify(w.ready);
      navigator.vibrate?.([180,90,180]);
    }
    return true;
  } catch (error) {
    if (request !== serial) return;
    if (!command || error.name === 'TimeoutError' || error instanceof TypeError) connection(false);
    if (!data) $('#main').innerHTML = '<p class="loading">Unable to open the queue. Retrying…</p>';
    if (command) {
      if (modal.open) modal.close();
      notify(screen==='join' && lang!=='en' ? w.change : error.message);
      setTimeout(() => sync(), 80);
    }
    return false;
  } finally {
    if (command) busy = false;
  }
}

let pending;
function dialog(title, content, submit, command, danger = false) {
  pending = command;
  modal.innerHTML = `<form id="form"><div class="dialog-top"><h2 id="dialog-title">${title}</h2>
    ${tiny('close',w.no,'x')}</div>
    ${content}
    ${submit ? `<div class="actions">${button('close',w.no)}<button class="btn ${danger?'danger':'primary'}" type="submit">${submit}</button></div>`:''}
    </form>`;
  modal.showModal();
}

function settings() {
  dialog('Desk settings', `<label class="field">Desk name<input name="name" maxlength="40" required value="${escapeText(data.name)}"></label>
    <div class="config"><b>Services</b><b>Minutes</b>
    ${data.services.map((s,i) => `<input name="s${i}" maxlength="30" aria-label="Service ${i+1}" required value="${escapeText(s.name)}">
      <input name="m${i}" type="number" aria-label="Minutes for service ${i+1}" min="1" max="60" required value="${s.minutes}">`).join('')}</div>
    <p>After three completed jobs of a service, estimates use recent service times. Finish active tickets before renaming a service.</p>
    ${data.hosted?button('logout','Sign out of desk',null,'secondary'):''}
    ${offlineDemo?button('reset','Reset sample queue',null,'secondary'):''}`,'Save changes',{type:'settings',revision:data.revision});
}

function ticket(id) {
  const t = data.waiting.find(row => row.id === id);
  if (!t) return;
  dialog('Ticket '+code(id),`<p>${service(t.service)} · Estimated wait ${eta(t.eta)}</p>
    <p>Remove this visitor from the waiting list? This cannot be undone.</p>`,'Remove ticket',
    {type:'remove',id,revision:data.revision},true);
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target?.id === 'desk-login') {
    if (busy) return;
    const key = new FormData(e.target).get('key').trim();
    e.target.reset();
    await sync({type:'login',key});
    return;
  }
  if (!pending || busy) return;
  const form = new FormData(e.target);
  const command = {...pending};
  if (command.type === 'settings') {
    command.name = form.get('name');
    command.services = [0,1,2].map(i => ({name:form.get('s'+i), minutes:Number(form.get('m'+i))}));
  }
  if (command.type === 'walkin') {
    command.service = Number(form.get('service'));
    command.label = data.services[command.service].name;
  }
  if (await sync(command)) {
    if (command.type==='walkin') notify('Added ticket '+code(data.waiting.at(-1).id));
    if (command.type==='settings') notify('Desk settings saved');
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'language') {
    lang = e.target.value;
    try { localStorage.setItem('turnbell-language',lang); } catch {}
    render();
  }
  if (e.target.name === 'service' && !modal.open) choice = Number(e.target.value);
});
document.addEventListener('input', e => {
  if (e.target.id==='search') {
    query = e.target.value;
    $('tbody').innerHTML = rows();
    tick();
  }
});

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el || busy) return;
  const action = el.dataset.action;
  const live = data.serving;
  const staff = {revision:data.revision, id:live?.id};
  switch (action) {
    case 'nav':
      screen = el.dataset.page;
      if (!offlineDemo) history.pushState({},'', '/'+screen);
      render();
      window.scrollTo(0,0);
      break;
    case 'settings': settings(); break;
    case 'logout': await sync({type:'logout'}); break;
    case 'ticket': ticket(Number(el.dataset.id)); break;
    case 'walkin':
      dialog('Add a walk-in','<fieldset><legend>Choose a service</legend>'+choices(0)+'</fieldset>',
        'Add to queue',{type:'walkin',revision:data.revision});
      break;
    case 'call':
    case 'advance':
      await sync({type:action,...staff});
      break;
    case 'finish':
      dialog('Finish '+code(live.id)+'?', '<p>Complete this ticket and wait until you are ready to call the next person.</p>',
        'Finish only',{type:action,...staff});
      break;
    case 'absent':
      dialog('Mark '+code(live.id)+' as absent?', '<p>This will close the current ticket without counting it as served.'+
        (data.count?' The next visitor will be called.':'')+'</p>', 'Mark no-show',{type:action,...staff},true);
      break;
    case 'pause':
      if (await sync({type:'pause',paused:!data.paused,...staff})) notify(data.paused?'Entry paused. Existing tickets stay in line.':'Entry reopened.');
      break;
    case 'poster':
      dialog('Scan to join',`<div class="poster"><h2>${escapeText(data.name)}</h2>
        <img class="qr" src="qr.svg" alt="Scan to join" width="290" height="290">
        <p>${data.hosted?'Scan to get a ticket.':'Connect to the same Wi-Fi, then scan to get a ticket.'}</p><b>${escapeText(data.joinUrl)}</b>
        ${button('print','Print poster','print','primary')}</div>`);
      break;
    case 'print': window.print(); break;
    case 'copy':
      try {
        await navigator.clipboard.writeText(data.joinUrl);
        notify('Visitor link copied');
      } catch { dialog('Copy this visitor link', '<input readonly value="'+escapeText(data.joinUrl)+'">'); $('dialog input').select(); }
      break;
    case 'join':
      await sync({type:'join',service:choice,label:data.services[choice].name});
      break;
    case 'again': another = true; render(); break;
    case 'leave':
      dialog(w.confirm, '<p>'+code(data.mine.id)+'</p>', w.leave, {type:'leave', id:data.mine.id},true);
      break;
    case 'yield':
      if (await sync({type:'yield',id:data.mine.id,next:data.mine.next})) notify(w.saved);
      break;
    case 'expand':
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { notify('Full screen is unavailable in this viewer.'); }
      break;
    case 'reset':
      modal.close();
      query = ''; another = false; choice = 0;
      memory = sample(); data = undefined; await sync(); notify('Sample queue restored');
      break;
    case 'close': modal.close(); break;
  }
});

window.addEventListener('popstate', () => {
  screen = location.pathname==='/display'?'display':location.pathname==='/join'?'join':'desk';
  if (modal.open) modal.close();
  if (data) render();
});
async function boot() {
  await sync();
  if (!offlineDemo && data && !data.hosted && window.EventSource) {
    const events = new EventSource('/api/events');
    events.onmessage = () => sync();
  }
  setInterval(tick,1000);
  // On Vercel the tabs can be connected to different function instances.
  // Refresh active tickets and staff screens sooner than idle visitor forms.
  let reading = false;
  setInterval(async () => {
    if (document.hidden || reading || busy || $('#desk-login')) return;
    if (data && clock() - data.now < (data.hosted &&
        (data.staff || screen === 'display' || ['waiting','serving'].includes(data.mine?.status))
        ? 4500 : 14500)) return;
    reading = true;
    try { await sync(); } finally { reading = false; }
  },5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
}
boot();
