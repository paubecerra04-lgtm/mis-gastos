/* Mis gastos · app para llevar los gastos del mes, pensada para personas mayores */
(function () {
'use strict';
const CFG = window.MISGASTOS_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase && window.supabase.createClient);
const { BANKS, CATS, parse } = window.MGParser;
const CAT_COLORS = { super: '#8E9E83', salud: '#c97b6e', servicios: '#5E7892', transporte: '#d8b46a', viajes: '#A7B7C6', restaurantes: '#BDCFAA', casa: '#9c7a5b', ropa: '#d9a5b3', regalos: '#7f6a93', otros: '#9a9a9a' };
const TILE = ['#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const SIZES = [16, 18, 20, 22, 25, 28, 32, 36];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, c) => { if (c === 'USD') return 'US' + money(n); try { n = +n || 0; const w = Math.round(n * 100) % 100 === 0; return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: w ? 0 : 2, maximumFractionDigits: w ? 0 : 2 }).format(n); } catch (e) { return '$' + Number(n || 0).toFixed(2); } };
const short$ = (n, c) => (c === 'USD' ? 'US' : '') + (n >= 1000 ? '$' + (Math.round(n / 100) / 10).toLocaleString('es-MX') + ' mil' : '$' + Math.round(n));
const pad2 = n => String(n).padStart(2, '0');
const isoD = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const today = () => isoD(new Date());
const pdate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const uid = () => { const a = new Uint8Array(9); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => a[i] = Math.random() * 256); return [...a].map(x => x.toString(16).padStart(2, '0')).join(''); };
const niceDate = s => { const d = pdate(s); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const okColor = c => /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#777777';
const bank = id => BANKS.find(b => b.id === id) || BANKS[BANKS.length - 1];
const catName = id => (CATS.find(c => c[0] === id) || CATS[CATS.length - 1])[1];

/* ===================== preferencias de este teléfono ===================== */
const PKEY = 'mg.prefs';
let P = { size: 20, pal: 'suave', font: 'normal', pinOn: false, pinHash: '', pinSalt: '', setup: false, fails: 0, lockUntil: 0 };
try { Object.assign(P, JSON.parse(localStorage.getItem(PKEY) || '{}')); } catch (e) {}
const saveP = () => { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch (e) {} };
function applyPrefs() {
  const r = document.documentElement;
  r.style.fontSize = (SIZES.includes(+P.size) ? +P.size : 20) + 'px';
  r.dataset.pal = P.pal === 'contraste' ? 'contraste' : 'suave';
  r.dataset.font = P.font === 'clara' ? 'clara' : 'normal';
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = r.dataset.pal === 'contraste' ? '#ffd400' : '#A7B7C6';
}
applyPrefs();

/* ===================== datos (nube + copia en el teléfono) ===================== */
let sb = null, user = null, ukey = 'local';
let D = { cards: [], items: [], perfil: { id: 'perfil', name: '', budget: 0 }, pending: {}, demo: false };
const dkey = () => 'mg.data.' + ukey;
function loadCache() { try { const x = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (x && Array.isArray(x.items)) D = Object.assign({ cards: [], items: [], perfil: { id: 'perfil', name: '', budget: 0 }, pending: {}, demo: false }, x); } catch (e) {} }
function saveCache() { try { localStorage.setItem(dkey(), JSON.stringify(D)); } catch (e) { toast('El teléfono no tiene espacio para guardar.'); } }
let syncState = CLOUD ? 'Conectando…' : 'Solo en este teléfono';

function put(tipo, obj) {
  if (tipo === 'perfil') D.perfil = obj;
  else { const arr = tipo === 'tarjeta' ? D.cards : D.items; const i = arr.findIndex(x => x.id === obj.id); i < 0 ? arr.push(obj) : (arr[i] = obj); }
  if (CLOUD) D.pending[obj.id] = { op: 'up', tipo, datos: obj };
  saveCache(); flush();
}
function remove(tipo, obj) {
  const arr = tipo === 'tarjeta' ? D.cards : D.items; const i = arr.findIndex(x => x.id === obj.id); if (i >= 0) arr.splice(i, 1);
  if (CLOUD) D.pending[obj.id] = { op: 'del', tipo };
  saveCache(); flush();
}
let flushing = false;
async function flush() {
  if (!CLOUD || !user || flushing) return;
  const ids = Object.keys(D.pending); if (!ids.length) { setSync('Guardado en tu cuenta ✓'); return; }
  if (!navigator.onLine) { setSync('Sin internet: se guardará en cuanto haya conexión'); return; }
  flushing = true; setSync('Guardando…');
  try {
    for (const id of ids) {
      const p = D.pending[id];
      const r = p.op === 'del'
        ? await sb.from('registros').delete().eq('user_id', user.id).eq('id', id)
        : await sb.from('registros').upsert({ user_id: user.id, id, tipo: p.tipo, datos: p.datos }, { onConflict: 'user_id,id' });
      if (r.error) throw r.error;
      if (D.pending[id] === p) delete D.pending[id];
    }
    saveCache(); setSync('Guardado en tu cuenta ✓');
  } catch (e) { setSync('No se pudo guardar en tu cuenta; quedó en el teléfono y se intentará de nuevo'); }
  flushing = false;
  if (Object.keys(D.pending).length && navigator.onLine) setTimeout(flush, 15000);
}
async function pull() {
  if (!CLOUD || !user) return;
  try {
    const { data, error } = await sb.from('registros').select('id,tipo,datos').limit(10000);
    if (error) throw error;
    const n = { cards: [], items: [], perfil: { id: 'perfil', name: '', budget: 0 } };
    for (const r of data || []) {
      const x = r.datos && typeof r.datos === 'object' ? { ...r.datos, id: r.id } : null; if (!x) continue;
      if (r.tipo === 'tarjeta') n.cards.push(x); else if (r.tipo === 'gasto') n.items.push(x); else if (r.tipo === 'perfil') n.perfil = x;
    }
    for (const [id, p] of Object.entries(D.pending)) {
      const arr = p.tipo === 'tarjeta' ? n.cards : p.tipo === 'gasto' ? n.items : null;
      if (p.tipo === 'perfil' && p.op === 'up') n.perfil = p.datos;
      if (!arr) continue;
      const i = arr.findIndex(x => x.id === id);
      if (p.op === 'del') { if (i >= 0) arr.splice(i, 1); } else { i < 0 ? arr.push(p.datos) : (arr[i] = p.datos); }
    }
    D.cards = n.cards; D.items = n.items; D.perfil = n.perfil; saveCache();
    if (!locked && view !== 'nuevo') render();
    flush();
  } catch (e) { setSync(navigator.onLine ? 'No se pudo leer tu cuenta; usando la copia del teléfono' : 'Sin internet: usando la copia del teléfono'); }
}
function setSync(t) { syncState = t; const el = $('sync'); if (el) el.textContent = t; }
window.addEventListener('online', () => { flush(); pull(); });
window.addEventListener('offline', () => setSync('Sin internet: lo que anotes se guarda en el teléfono'));

/* ===================== datos de ejemplo (solo vista previa sin cuenta) ===================== */
function seedDemo() {
  const c1 = { id: 'demo-c1', bank: 'bbva', type: 'credito', nick: 'Platinum', payDay: 15 };
  const c2 = { id: 'demo-c2', bank: 'banorte', type: 'debito', nick: '', payDay: '' };
  const c3 = { id: 'demo-c3', bank: 'liverpool', type: 'credito', nick: '', payDay: 5 };
  const c4 = { id: 'demo-c4', bank: 'chase', type: 'credito', currency: 'USD', nick: '', payDay: 20 };
  D.cards = [c1, c2, c3, c4];
  const base = [['Súper en Soriana', 'super', 'demo-c2', 1450], ['Medicinas en farmacia del Ahorro', 'salud', 'demo-c1', 620], ['Recibo de luz', 'servicios', 'efectivo', 480], ['Comida en Sanborns', 'restaurantes', 'demo-c1', 890], ['Gasolina', 'transporte', 'demo-c2', 700], ['Regalo para la nieta', 'regalos', 'demo-c3', 1200], ['Tortillas y pan', 'super', 'efectivo', 95], ['Consulta con el doctor', 'salud', 'demo-c2', 800], ['Un vuelo en Volaris', 'viajes', 'demo-c1', 725], ['Teléfono Telcel', 'servicios', 'demo-c1', 349]];
  const t = new Date(); const items = [];
  for (let m = 5; m >= 0; m--) {
    const y = new Date(t.getFullYear(), t.getMonth() - m, 1);
    const last = m === 0 ? t.getDate() : new Date(y.getFullYear(), y.getMonth() + 1, 0).getDate();
    base.forEach(([desc, cat, card, amt], i) => {
      if (m > 0 && (i + m) % 3 === 0) return;
      const day = Math.max(1, Math.min(last, 1 + ((i * 7 + m * 5) % last)));
      items.push({ id: 'demo-' + m + '-' + i, desc, cat, card, amount: Math.round(amt * (0.8 + ((i * 13 + m * 7) % 9) / 20)), date: isoD(new Date(y.getFullYear(), y.getMonth(), day)), ts: Date.now() - m * 1e9 - i, via: i % 2 ? 'voz' : 'mano' });
    });
  }
  [[0, 3, 'Zapatos en Macy\'s', 'ropa', 85], [0, 6, 'Comida en Olive Garden', 'restaurantes', 42], [1, 10, 'Súper en Walmart', 'super', 120], [2, 15, 'Gasolina', 'transporte', 55]].forEach(([m, d, desc, cat, amt], j) => {
    const y = new Date(t.getFullYear(), t.getMonth() - m, 1), day = m === 0 ? Math.min(d, t.getDate()) : d;
    items.push({ id: 'demo-us-' + j, desc, cat, card: 'demo-c4', cur: 'USD', amount: amt, date: isoD(new Date(y.getFullYear(), y.getMonth(), day)), ts: Date.now() - j, via: 'voz' });
  });
  D.items = items; D.perfil = { id: 'perfil', name: '', budget: 12000 }; D.demo = true; saveCache();
}

/* ===================== utilidades de tarjetas y meses ===================== */
const hasUSD = () => D.cards.some(c => c.currency === 'USD') || D.items.some(i => i.cur === 'USD');
const pays = () => [{ id: 'efectivo', bank: 'efectivo', type: '', nick: '' }, ...D.cards, ...(hasUSD() ? [{ id: 'efectivo-usd', bank: 'efectivo', type: '', nick: '', currency: 'USD' }] : [])];
function cardName(c) { if (!c || c.id === 'efectivo') return 'Efectivo'; if (c.id === 'efectivo-usd') return 'Efectivo en dólares'; const b = bank(c.bank); return c.bank === 'otro' ? (c.nick || 'Otra tarjeta') : b.name + (c.nick ? ' ' + c.nick : ''); }
const cardById = id => id === 'efectivo' ? { id: 'efectivo' } : id === 'efectivo-usd' ? { id: 'efectivo-usd', currency: 'USD' } : D.cards.find(c => c.id === id);
const payCur = id => ((cardById(id) || {}).currency === 'USD' ? 'USD' : 'MXN');
const curOf = i => i.cur || payCur(i.card);
const payName = id => { const c = cardById(id); return c ? cardName(c) : 'Tarjeta quitada'; };
const payColor = id => id === 'efectivo' ? '#5f7f1f' : id === 'efectivo-usd' ? '#3f6b4f' : okColor(bank((cardById(id) || {}).bank).color);
const typeLabel = c => (c && c.type === 'credito' ? 'Crédito' : c && c.type === 'debito' ? 'Débito' : '') + (c && c.type && c.currency === 'USD' ? ' · Dólares' : '');
let ym = today().slice(0, 7);
const monthOf = (k) => D.items.filter(i => (i.date || '').slice(0, 7) === k).sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
const sum = a => a.reduce((s, i) => s + (+i.amount || 0), 0);
const sumC = (a, c) => sum(a.filter(i => curOf(i) === c));
const both = a => { const m = sumC(a, 'MXN'), u = sumC(a, 'USD'); return u ? (m || !a.length ? money(m) + ' y ' : '') + money(u, 'USD') : money(m); };
function monthLabel(k) { const [y, m] = k.split('-').map(Number); return cap(MESES[m - 1]) + ' ' + y; }
function shiftYm(k, n) { let [y, m] = k.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + pad2(m); }
const monthBar = () => `<div class="month"><button type="button" data-mo="-1" aria-label="Mes anterior">‹</button><b>${esc(monthLabel(ym))}</b><button type="button" data-mo="1" aria-label="Mes siguiente">›</button></div>`;
function groupBy(items, key) { const m = {}; items.forEach(i => { m[i[key]] = (m[i[key]] || 0) + (+i.amount || 0); }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }
function dueSoon() {
  const d = new Date(), t = d.getDate(), out = [];
  D.cards.forEach(c => { const day = +c.payDay; if (!day || c.type !== 'credito') return; let diff = day - t; if (diff < 0) diff += new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); if (diff <= 5) out.push([c, diff]); });
  return out;
}
/* aplica anchos y colores sin estilos en línea (permitido por la política de seguridad) */
function paint(root) {
  root.querySelectorAll('[data-w]').forEach(e => { e.style.width = Math.max(0, Math.min(100, +e.dataset.w || 0)) + '%'; });
  root.querySelectorAll('[data-h]').forEach(e => { e.style.height = Math.max(0, Math.min(100, +e.dataset.h || 0)) + '%'; });
  root.querySelectorAll('[data-bg]').forEach(e => { e.style.background = okColor(e.dataset.bg); });
  root.querySelectorAll('[data-fg]').forEach(e => { e.style.color = okColor(e.dataset.fg); });
  root.querySelectorAll('[data-nl]').forEach(e => { e.style.setProperty('--nl', String(+e.dataset.nl || 7)); });
}
const ICON = {
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>'
};

/* ===================== PIN (opcional) ===================== */
async function hashPin(pin, salt) {
  try {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150000, hash: 'SHA-256' }, k, 256);
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch (e) { let h = 5381; for (const c of salt + ':' + pin) h = (h * 33 + c.charCodeAt(0)) >>> 0; return 'x' + h; }
}
let locked = true, pinMode = 'enter', entry = '', firstPin = '';
const PIN_TXT = {
  enter: ['Mis gastos', 'Escribe tu número secreto (PIN)'],
  new: ['Tu PIN', 'Elige un número secreto de 4 números. Lo usarás para abrir la app.'],
  confirm: ['Repítelo', 'Escribe otra vez el mismo número para confirmarlo.']
};
function showPin(mode) {
  pinMode = mode; entry = ''; locked = true; hideApp();
  const [t, p] = PIN_TXT[mode];
  const g = $('gate');
  g.innerHTML = `<h1>${esc(t)}</h1><p>${esc(p)}</p><div class="pins" id="pins"><i></i><i></i><i></i><i></i></div>
    <div class="pad" id="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" ${k === 'del' ? 'class="s" aria-label="Borrar"' : ''}>${k === 'del' ? 'Borrar' : k}</button>`).join('')}</div>
    <p class="err" id="pinE"></p>
    ${mode === 'enter' ? '<button class="link" type="button" id="forgot">Olvidé mi PIN</button>' : '<button class="link" type="button" id="noPin">Mejor no poner PIN</button>'}`;
  g.classList.remove('hide');
}
function pinKey(k) {
  if (k === 'del') entry = entry.slice(0, -1); else if (entry.length < 4) entry += k;
  [...($('pins') || { children: [] }).children].forEach((e, i) => e.classList.toggle('on', i < entry.length));
  if (entry.length === 4) setTimeout(pinDone, 120);
}
function pinBad(msg) { const e = $('pinE'); if (e) e.textContent = msg; const p = $('pins'); if (p) { p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); } entry = ''; [...(p || { children: [] }).children].forEach(e => e.classList.remove('on')); }
async function pinDone() {
  const e = entry;
  if (pinMode === 'new') { firstPin = e; showPin('confirm'); return; }
  if (pinMode === 'confirm') {
    if (e !== firstPin) { showPin('new'); pinBad('No coincidieron. Elige tu número otra vez.'); return; }
    P.pinSalt = uid(); P.pinHash = await hashPin(e, P.pinSalt); P.pinOn = true; P.setup = true; P.fails = 0; saveP();
    openApp(); toast('Listo. Tu PIN quedó guardado.'); return;
  }
  if (Date.now() < (P.lockUntil || 0)) { pinBad('Espera un momento y vuelve a intentarlo.'); return; }
  if (await hashPin(e, P.pinSalt) === P.pinHash) { P.fails = 0; P.lockUntil = 0; saveP(); openApp(); return; }
  P.fails = (P.fails || 0) + 1;
  if (P.fails >= 5) { P.lockUntil = Date.now() + Math.min(300000, 30000 * (P.fails - 4)); pinBad('Demasiados intentos. Espera ' + Math.round((P.lockUntil - Date.now()) / 1000) + ' segundos.'); }
  else pinBad('Ese número no es. Inténtalo otra vez.');
  saveP();
}
function forgotPin() {
  if (CLOUD && user) {
    dialog(`<h2>¿Olvidaste tu PIN?</h2><p>Escribe la contraseña de tu cuenta para quitar el PIN y elegir uno nuevo.</p>
      <label class="f" for="fpw">Contraseña</label><input class="in" id="fpw" type="password" autocomplete="current-password">
      <p class="err" id="fpE"></p><button class="btn pri" type="button" id="fpOk">Quitar el PIN</button><button class="btn" type="button" data-close>Cancelar</button>`, b => {
      b.querySelector('#fpOk').onclick = async () => {
        const pw = b.querySelector('#fpw').value; if (!pw) return;
        const r = await sb.auth.signInWithPassword({ email: user.email, password: pw });
        if (r.error) { b.querySelector('#fpE').textContent = 'La contraseña no es correcta.'; return; }
        P.pinOn = false; P.pinHash = ''; P.fails = 0; P.lockUntil = 0; saveP(); closeDlg(); openApp(); toast('Se quitó el PIN. Puedes poner uno nuevo en Ajustes.');
      };
    });
  } else {
    dialog(`<h2>¿Olvidaste tu PIN?</h2><p>Pide ayuda a quien te instaló la app. Sin cuenta, la única forma de quitar el PIN es borrar todo lo guardado en este teléfono.</p>
      <button class="btn danger" type="button" id="wipeAll">Borrar todo y empezar de nuevo</button><button class="btn" type="button" data-close>Cancelar</button>`, b => {
      b.querySelector('#wipeAll').onclick = () => { try { localStorage.removeItem(dkey()); localStorage.removeItem(PKEY); } catch (e) {} location.reload(); };
    });
  }
}
let idle;
function poke() { clearTimeout(idle); if (P.pinOn && !locked) idle = setTimeout(() => showPin('enter'), 5 * 60 * 1000); }
['click', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, poke, { passive: true }));
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else { if (P.pinOn && !locked && hiddenAt && Date.now() - hiddenAt > 60000) showPin('enter'); if (CLOUD && user) pull(); }
});

/* ===================== pantallas de entrada ===================== */
function hideApp() { ['top', 'view', 'nav'].forEach(i => $(i).classList.add('hide')); }
function showLogin(msg) {
  locked = true; hideApp(); const g = $('gate'); g.classList.remove('hide');
  g.innerHTML = `<h1>Mis gastos</h1><p>Entra con tu usuario y tu contraseña. Solo tienes que hacerlo una vez en este teléfono.</p>
   <form class="box" id="loginF" novalidate><label class="f" for="lem">Tu usuario</label><input class="in" id="lem" type="text" autocomplete="username" autocapitalize="none" spellcheck="false">
   <label class="f" for="lpw">Contraseña</label><input class="in" id="lpw" type="password" autocomplete="current-password">
   <p class="err" id="lE">${esc(msg || '')}</p><button class="btn pri" type="submit">Entrar</button></form>
   <p class="small">¿No tienes cuenta o se te olvidó la contraseña? Pide ayuda a quien te instaló la app.</p>`;
  $('loginF').onsubmit = async ev => {
    ev.preventDefault();
    let em = $('lem').value.trim().toLowerCase(), pw = $('lpw').value;
    if (em && !em.includes('@')) em = em.replace(/[^a-z0-9._-]/g, '') + '@' + (CFG.userDomain || 'misgastos.app');
    if (!em || !pw) { $('lE').textContent = 'Escribe tu usuario y tu contraseña.'; return; }
    $('lE').textContent = 'Entrando…';
    try {
      const r = await sb.auth.signInWithPassword({ email: em, password: pw });
      if (r.error) { $('lE').textContent = /invalid/i.test(r.error.message) ? 'El usuario o la contraseña no son correctos.' : /rate|many/i.test(r.error.message) ? 'Demasiados intentos. Espera unos minutos.' : 'No se pudo entrar. Revisa tu internet.'; return; }
      startUser(r.data.user);
    } catch (e) { $('lE').textContent = 'No hay internet. Inténtalo cuando tengas conexión.'; }
  };
}
let setupStep = 0;
function showSetup() {
  locked = true; hideApp(); const g = $('gate'); g.classList.remove('hide');
  if (setupStep === 0) {
    g.innerHTML = `<h1>¡Hola!</h1><p>Vamos a dejar la app a tu gusto. Son tres pasos cortitos.</p>
     <div class="box"><label class="f" for="nm">¿Cómo te llamas?</label><input class="in" id="nm" maxlength="30" autocomplete="given-name" value="${esc(D.perfil.name || '')}">
     <button class="btn pri" type="button" id="s0">Siguiente</button></div>`;
    $('s0').onclick = () => { const n = $('nm').value.trim().slice(0, 30); put('perfil', { ...D.perfil, name: n }); setupStep = 1; showSetup(); };
  } else if (setupStep === 1) {
    g.innerHTML = `<h1>Tamaño de letra</h1><p>Toca A+ o A− hasta que leas cómodo.</p><div class="box">${sizerHtml()}<button class="btn pri" type="button" id="s1">Así está bien</button></div>`;
    bindSizer(g); $('s1').onclick = () => { setupStep = 2; showSetup(); };
  } else {
    g.innerHTML = `<h1>¿Quieres un PIN?</h1><p>Un número secreto de 4 números para que nadie más abra tu app. Si prefieres, puedes entrar sin clave y ponerlo después en Ajustes.</p>
     <div class="box"><button class="btn pri" type="button" id="sY">Sí, poner PIN</button><button class="btn" type="button" id="sN">No, entrar sin PIN</button></div>`;
    $('sY').onclick = () => showPin('new');
    $('sN').onclick = () => { P.pinOn = false; P.setup = true; saveP(); openApp(); };
  }
}
function openApp() {
  locked = false; $('gate').classList.add('hide'); ['top', 'view', 'nav'].forEach(i => $(i).classList.remove('hide'));
  $('lockBtn').classList.toggle('hide', !P.pinOn); poke(); go(view === 'nuevo' && !W.d ? 'inicio' : view);
}
function startUser(u) {
  user = u; ukey = u ? u.id : 'local'; loadCache();
  if (!CLOUD && !/github\.io$/.test(location.hostname) && !D.items.length && !D.cards.length && !P.setup) seedDemo();
  if (!P.setup) { setupStep = 0; showSetup(); }
  else if (P.pinOn) showPin('enter');
  else openApp();
  if (CLOUD) pull();
}

/* ===================== vistas ===================== */
let view = 'inicio', listFilter = '';
const V = {};
function hello() {
  const h = new Date().getHours(), s = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  return `<div class="hello"><h1>${s}${D.perfil.name ? ', ' + esc(D.perfil.name) : ''}</h1><p class="hand">${esc(cap(niceDate(today())))}</p></div>`;
}
const demoNote = () => D.demo ? `<div class="demo"><b>Estás viendo datos de ejemplo.</b> Son para que veas cómo se ve la app. <button class="link" type="button" id="clearDemo">Quitar ejemplos y empezar</button></div>` : '';
V.inicio = () => {
  const it = monthOf(ym), tot = sumC(it, 'MXN'), usd = sumC(it, 'USD'), b = +D.perfil.budget || 0, isNow = ym === today().slice(0, 7);
  let h = hello() + demoNote();
  h += `<button class="mic" type="button" id="micBtn">${ICON.mic}Decir un gasto<small>Toca y di lo que compraste</small></button>
    <button class="btn" type="button" id="handBtn">${ICON.pen}Anotar a mano</button>`;
  if (isNow) dueSoon().forEach(([c, d]) => { h += `<div class="note">Recuerda pagar tu tarjeta ${esc(cardName(c))}: ${d === 0 ? '¡es hoy!' : d === 1 ? 'es mañana.' : 'faltan ' + d + ' días (día ' + esc(c.payDay) + ').'}</div>`; });
  h += monthBar();
  h += `<div class="tiles"><div class="tile sky wide"><p>${isNow ? 'Este mes llevas gastado' : 'En este mes gastaste'}</p><span class="num">${money(tot)}</span>`;
  if (b) h += `<div class="meter${tot > b ? ' over' : ''}"><i data-w="${(tot / b * 100).toFixed(1)}"></i></div><p class="left${tot > b ? ' over' : ''}">${tot <= b ? 'Te quedan ' + money(b - tot) + ' de ' + money(b) : 'Te pasaste por ' + money(tot - b) + ' (tu límite es ' + money(b) + ')'}</p>`;
  else h += `<p class="small">Si quieres, pon un límite para el mes en Ajustes.</p>`;
  const cards$ = sumC(it.filter(i => i.card !== 'efectivo'), 'MXN'), cash$ = sumC(it.filter(i => i.card === 'efectivo'), 'MXN');
  h += `</div><div class="tile sage"><p>Con tarjetas</p><span class="num">${money(cards$)}</span></div><div class="tile cream"><p>En efectivo</p><span class="num">${money(cash$)}</span></div>${usd || hasUSD() ? `<div class="tile olive wide"><p>En dólares (aparte)</p><span class="num">${money(usd, 'USD')}</span></div>` : ''}</div>`;
  h += `<h2>Por tarjeta</h2>`;
  if (!D.cards.length) h += `<p class="mut">Agrega tus tarjetas para ver cuánto llevas en cada una.</p><button class="btn pri" type="button" data-go="tarjetas">Agregar mis tarjetas</button>`;
  const by = Object.fromEntries(groupBy(it, 'card')); const mx = Math.max(1, ...Object.values(by));
  h += pays().filter(c => c.id !== 'efectivo' || by.efectivo).map(c => {
    const v = by[c.id] || 0, n = it.filter(i => i.card === c.id).length, cc = payCur(c.id);
    return `<button class="cardrow" type="button" data-card="${esc(c.id)}"><span class="strip" data-bg="${esc(payColor(c.id))}"></span><span class="nm">${esc(cardName(c))}${typeLabel(c) ? `<span class="pill">${typeLabel(c)}</span>` : ''}</span><b class="num">${money(v, cc)}</b><span class="t"><i data-w="${(v / mx * 100).toFixed(1)}"></i></span><small>${n} ${n === 1 ? 'gasto' : 'gastos'} · toca para ver el detalle</small></button>`;
  }).join('');
  if (it.length) h += `<h2>Lo último</h2><ul class="list">${it.slice(0, 3).map(i => mvRow(i)).join('')}</ul><button class="btn" type="button" data-list="">Ver todos los gastos del mes</button>`;
  else h += `<p class="mut mt1">Aún no hay gastos en ${esc(monthLabel(ym).toLowerCase())}.</p>`;
  return h;
};
function mvRow(i, acts) {
  return `<li class="mv"><span class="what">${esc(i.desc || catName(i.cat))}</span><b class="num">${money(i.amount, curOf(i))}</b><small>${esc(cap(niceDate(i.date)))} · ${esc(payName(i.card))} · ${esc(catName(i.cat))}</small>${acts ? `<span class="acts"><button type="button" data-edit="${esc(i.id)}">Cambiar</button><button type="button" class="d" data-del="${esc(i.id)}">Borrar</button></span>` : ''}</li>`;
}
V.gastos = () => {
  const all = monthOf(ym), it = listFilter ? all.filter(i => i.card === listFilter) : all;
  let h = monthBar() + `<div class="chips"><button type="button" data-filter="" aria-pressed="${!listFilter}">Todas</button>${pays().map(c => `<button type="button" data-filter="${esc(c.id)}" aria-pressed="${listFilter === c.id}">${esc(cardName(c))}</button>`).join('')}</div>`;
  h += `<div class="hero"><p class="mut"><b>${listFilter ? 'Con ' + esc(payName(listFilter)) : 'Total del mes'}</b></p><div class="big num">${both(it)}</div><p class="small">${it.length} ${it.length === 1 ? 'gasto' : 'gastos'}</p></div>`;
  if (!it.length) return h + `<p class="mut">No hay gastos aquí.</p>`;
  h += `<ul class="list">${it.map(i => mvRow(i, true)).join('')}</ul><button class="btn" type="button" id="copy">Copiar resumen (para mandarlo por WhatsApp)</button>`;
  return h;
};
let calMode = 'year', calYear = new Date().getFullYear();
const TCLS = ['t0', 't1', 't2', 't3', 't4', 't0', 't1', 't2', 't3', 't4', 't0', 't1'];
function bookTabs(curM) {
  return `<div class="spiral" aria-hidden="true">${'<i></i>'.repeat(14)}</div><nav class="tabs-r" aria-label="Meses">${MESES.map((mm, i) => `<button type="button" class="mt-tab" data-open-m="${calYear}-${pad2(i + 1)}" data-bg="${['#5E7892', '#A7B7C6', '#BDCFAA', '#8E9E83', '#F3EFDF'][i % 5]}" data-fg="${[0, 3].includes(i % 5) ? '#ffffff' : '#1f2d3a'}" aria-current="${i + 1 === curM}">${mm.slice(0, 3)}</button>`).join('')}</nav>`;
}
function monthTile(y, i) {
  const k = y + '-' + pad2(i + 1), f = new Date(y, i, 1), st = (f.getDay() + 6) % 7, n = new Date(y, i + 1, 0).getDate(), pn = new Date(y, i, 0).getDate(), t = today();
  const spent = {}; monthOf(k).forEach(x => { spent[x.date] = 1; }); const tot = sumC(monthOf(k), 'MXN'), tus = sumC(monthOf(k), 'USD');
  let mini = ''; for (let j = 0; j < st; j++) mini += `<span class="pv">${pn - st + 1 + j}</span>`;
  for (let d = 1; d <= n; d++) { const dk = k + '-' + pad2(d); mini += `<span class="${dk === t ? 'now' : spent[dk] ? 'g' : ''}">${d}</span>`; }
  return `<button type="button" class="mt ${TCLS[i]}" data-open-m="${k}" aria-label="Abrir ${MESES[i]} ${y}${tot || tus ? ', gastaste ' + both(monthOf(k)) : ''}"><span class="yr">${y}</span><span class="num">${pad2(i + 1)}</span><span class="nm" data-nl="${MESES[i].length}">${cap(MESES[i])}</span><span class="wk">${'LMXJVSD'.split('').map(x => `<b>${x}</b>`).join('')}</span><span class="mini">${mini}</span>${tot || tus ? `<span class="tot">${[tot ? short$(tot) : '', tus ? short$(tus, 'USD') : ''].filter(Boolean).join(' · ')}</span>` : ''}</button>`;
}
V.calendario = () => {
  if (calMode === 'year') {
    return `<div class="book">${bookTabs(0)}<div class="ybar"><button type="button" data-yr="-1" aria-label="Año anterior">‹</button><b>Mi año ${calYear}</b><button type="button" data-yr="1" aria-label="Año siguiente">›</button></div>
      <p class="ysub">Elige un mes para abrirlo</p><div class="months">${MESES.map((_, i) => monthTile(calYear, i)).join('')}</div>
      <p class="mlegend">Días resaltados: días en que anotaste gastos · abajo de cada mes, lo que gastaste</p></div>`;
  }
  const [y, m] = ym.split('-').map(Number), it = monthOf(ym), byDay = {};
  const usDay = {}; it.forEach(i => { if (curOf(i) === 'USD') usDay[i.date] = (usDay[i.date] || 0) + (+i.amount || 0); else byDay[i.date] = (byDay[i.date] || 0) + (+i.amount || 0); });
  const mx = Math.max(1, ...Object.values(byDay)), first = new Date(y, m - 1, 1), off = (first.getDay() + 6) % 7, n = new Date(y, m, 0).getDate(), t = today();
  let h = `<div class="book">${bookTabs(m)}<button type="button" class="back" id="toYear">‹ Ver todo el año</button>
    <div class="ybar"><button type="button" data-mo="-1" aria-label="Mes anterior">‹</button><b>${esc(cap(MESES[m - 1]))} ${y}</b><button type="button" data-mo="1" aria-label="Mes siguiente">›</button></div>
    <p class="ysub">Toca un día para ver qué compraste</p><div class="cal">${'LMXJVSD'.split('').map(d => `<div class="h">${d}</div>`).join('')}`;
  for (let i = 0; i < off; i++) h += `<button class="out" type="button" tabindex="-1" aria-hidden="true"></button>`;
  for (let d = 1; d <= n; d++) {
    const k = ym + '-' + pad2(d), v = byDay[k] || 0, u = usDay[k] || 0, lv = v ? (v / mx > .66 ? 3 : v / mx > .33 ? 2 : 1) : u ? 1 : 0;
    h += `<button type="button" class="${lv ? 'l' + lv : ''} ${k === t ? 'now' : ''}" data-day="${k}" aria-label="${esc(niceDate(k))}${v || u ? ', ' + esc(both(it.filter(x => x.date === k))) : ', sin gastos'}"><span class="n">${d}</span>${v ? `<span class="a">${short$(v)}</span>` : ''}${u ? `<span class="a">${short$(u, 'USD')}</span>` : ''}</button>`;
  }
  h += `</div><div class="legend"><span><i class="l1"></i>poco</span><span><i class="l2"></i>medio</span><span><i class="l3"></i>mucho</span></div>`;
  [...new Set(Object.keys(usDay))].forEach(k => { if (!byDay[k]) byDay[k] = 0; });
  const dl = Object.entries(byDay).sort((a, b) => b[0].localeCompare(a[0]));
  if (dl.length) h += `<h2>Días con gastos</h2><ul class="daylist">${dl.map(([k, v]) => `<li><button type="button" data-day="${esc(k)}"><span>${esc(cap(niceDate(k)))}</span><b class="num">${both(it.filter(x => x.date === k))}</b></button></li>`).join('')}</ul>`;
  h += `</div>`;
  const days = Object.keys(byDay).length, top = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  h += `<div class="card acc"><h2 class="mt0">Resumen de ${esc(MESES[m - 1])}</h2><p>Gastaste <b class="num">${both(it)}</b> en <b>${days}</b> ${days === 1 ? 'día' : 'días'}.</p>${top && top[1] ? `<p>El día que más gastaste en pesos fue el <b>${esc(niceDate(top[0]))}</b>: <b class="num">${money(top[1])}</b>.</p>` : ''}</div>`;
  return h;
};
function donut(parts, total, c) {
  const r = 15.915; let acc = 0;
  const segs = parts.filter(p => p.v > 0).map(p => { const l = p.v / (total || 1) * 100; const s = `<circle cx="21" cy="21" r="${r}" fill="none" stroke="${okColor(p.c)}" stroke-width="7" stroke-dasharray="${l.toFixed(2)} ${(100 - l).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`; acc += l; return s; }).join('');
  return `<svg viewBox="0 0 42 42" role="img" aria-label="Total ${esc(money(total, c))}"><circle cx="21" cy="21" r="${r}" fill="none" stroke="#eee" stroke-width="7"/>${segs}<text x="21" y="20" text-anchor="middle" font-size="3.4" font-weight="700" fill="currentColor">Total</text><text x="21" y="25.5" text-anchor="middle" font-size="4.6" font-weight="800" fill="currentColor" font-family="Fraunces,Georgia,serif">${esc(short$(total, c))}</text></svg>`;
}
let gcur = 'MXN';
V.graficas = () => {
  const it = monthOf(ym).filter(i => curOf(i) === gcur), tot = sum(it);
  let h = monthBar() + (hasUSD() ? `<div class="seg"><button class="btn" type="button" data-gcur="MXN" aria-pressed="${gcur === 'MXN'}">En pesos</button><button class="btn" type="button" data-gcur="USD" aria-pressed="${gcur === 'USD'}">En dólares</button></div>` : '');
  if (!it.length) h += `<p class="mut">No hay gastos en este mes para dibujar.</p>`;
  else {
    const cats = groupBy(it, 'cat');
    h += `<div class="card"><h2 class="mt0">¿En qué se fue el dinero?</h2><div class="donutwrap">${donut(cats.map(([k, v]) => ({ v, c: CAT_COLORS[k] })), tot, gcur)}<ul class="leg">${cats.map(([k, v]) => `<li><i class="dot" data-bg="${CAT_COLORS[k] || '#888'}"></i><span>${esc(catName(k))}</span><b>${Math.round(v / tot * 100)}%</b></li>`).join('')}</ul></div></div>`;
    const byC = groupBy(it, 'card'), mx = Math.max(1, ...byC.map(x => x[1]));
    h += `<div class="card"><h2 class="mt0">¿Con qué pagaste?</h2>${byC.map(([k, v]) => `<div class="hbar"><div class="top"><span>${esc(payName(k))}</span><b class="num">${money(v, gcur)}</b></div><div class="t"><i data-w="${(v / mx * 100).toFixed(1)}" data-bg="${esc(payColor(k))}"></i></div></div>`).join('')}</div>`;
  }
  const six = [...Array(6)].map((_, i) => { const k = shiftYm(ym, i - 5); return [k, sumC(monthOf(k), gcur)]; }), m6 = Math.max(1, ...six.map(s => s[1]));
  h += `<div class="card"><h2 class="mt0">Últimos 6 meses</h2><div class="vbars">${six.map(([k, v]) => `<div class="vb ${k === ym ? 'cur' : ''}"><span>${v ? short$(v, gcur) : ''}</span><i data-h="${(v / m6 * 100).toFixed(1)}"></i></div>`).join('')}</div><div class="vlab">${six.map(([k]) => `<span>${esc(MESES[+k.slice(5) - 1].slice(0, 3))}</span>`).join('')}</div>`;
  const prev = six[4][1], cur = six[5][1];
  if (prev && cur) h += `<p class="mt1">${cur > prev ? 'Este mes llevas <b>' + money(cur - prev, gcur) + ' más</b>' : 'Este mes llevas <b>' + money(prev - cur, gcur) + ' menos</b>'} que el mes anterior.</p>`;
  h += `</div>`;
  if (it.length) { const n = ym === today().slice(0, 7) ? new Date().getDate() : new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(); h += `<div class="card acc"><p>En promedio gastas <b class="num">${money(tot / n, gcur)}</b> al día este mes.</p></div>`; }
  return h;
};
V.tarjetas = () => {
  const k = today().slice(0, 7);
  let h = `<p>Aquí pones las tarjetas con las que pagas. <b>Nunca escribas el número de la tarjeta</b>, solo el banco y un nombre para reconocerla.</p>`;
  h += D.cards.map(c => { const v = sum(monthOf(k).filter(i => i.card === c.id)), n = monthOf(k).filter(i => i.card === c.id).length;
    return `<div class="plastic" data-bg="${esc(okColor(bank(c.bank).color))}"><div class="rw"><span class="bk">${esc(cardName(c))}</span><span class="chip"></span></div><span class="tp">${typeLabel(c)}</span><div class="rw"><span><small>Este mes · ${n} ${n === 1 ? 'gasto' : 'gastos'}</small><br><span class="amt">${money(v, c.currency)}</span></span>${c.type === 'credito' && c.payDay ? `<small>Se paga el día ${esc(c.payDay)}</small>` : ''}</div></div>
    <div class="row2"><button class="btn" type="button" data-card="${esc(c.id)}">Ver gastos</button><button class="btn" type="button" data-cedit="${esc(c.id)}">Cambiar</button></div><button class="btn danger" type="button" data-crm="${esc(c.id)}">Quitar esta tarjeta</button>`; }).join('');
  if (!D.cards.length) h += `<p class="mut">Todavía no hay tarjetas. El efectivo ya viene incluido.</p>`;
  return h + `<button class="btn pri" type="button" id="addCard">+ Agregar tarjeta</button>`;
};
function sizerHtml() {
  return `<div class="sizer"><button type="button" data-sz="-1" aria-label="Letra más chica">A−</button><input type="range" id="szR" min="0" max="${SIZES.length - 1}" step="1" value="${Math.max(0, SIZES.indexOf(+P.size))}" aria-label="Tamaño de letra"><button type="button" data-sz="1" aria-label="Letra más grande">A+</button></div>
   <div class="preview"><b>Así se ve la letra.</b> Compré medicinas por <span class="num">$620</span>.</div>`;
}
function bindSizer(root) {
  const r = root.querySelector('#szR'); if (!r) return;
  const set = i => { i = Math.max(0, Math.min(SIZES.length - 1, i)); P.size = SIZES[i]; r.value = i; saveP(); applyPrefs(); };
  r.oninput = () => set(+r.value);
  root.querySelectorAll('[data-sz]').forEach(b => b.onclick = () => set(SIZES.indexOf(+P.size) + +b.dataset.sz));
}
V.ajustes = () => {
  const pal = [['suave', 'Colores suaves'], ['contraste', 'Alto contraste']];
  return `<h2>Tu nombre</h2><input class="in" id="nmIn" maxlength="30" value="${esc(D.perfil.name || '')}" aria-label="Tu nombre"><button class="btn" type="button" id="saveNm">Guardar nombre</button>
  <h2>Tamaño de letra</h2>${sizerHtml()}
  <div class="seg"><button class="btn" type="button" data-font="normal" aria-pressed="${P.font !== 'clara'}">Letra normal</button><button class="btn" type="button" data-font="clara" aria-pressed="${P.font === 'clara'}">Letra muy clara</button></div>
  <h2>Colores</h2><div class="seg">${pal.map(([k, l]) => `<button class="btn" type="button" data-pal="${k}" aria-pressed="${(P.pal === 'contraste' ? 'contraste' : 'suave') === k}">${l}</button>`).join('')}</div>
  <h2>Límite del mes</h2><p class="mut small">Cuánto quieres gastar al mes. Déjalo en 0 si no quieres límite.</p>
  <input class="in amount" id="budget" inputmode="decimal" value="${D.perfil.budget ? esc(D.perfil.budget) : ''}" placeholder="$0" aria-label="Límite mensual en pesos"><button class="btn pri" type="button" id="saveB">Guardar límite</button>
  <h2>Seguridad</h2>
  ${P.pinOn ? `<p>Tu app se abre con PIN y se cierra sola después de 5 minutos sin usarla.</p><button class="btn" type="button" id="chPin">Cambiar mi PIN</button><button class="btn danger" type="button" id="offPin">Quitar el PIN</button>` : `<p>Tu app se abre sin clave.</p><button class="btn pri" type="button" id="onPin">Poner un PIN</button>`}
  <details><summary>Poner la app en la pantalla de inicio</summary>
   <p><b>iPhone:</b></p><ol><li>Abre esta página en <b>Safari</b>.</li><li>Toca el botón de compartir (el cuadrito con la flecha hacia arriba).</li><li>Toca <b>Agregar a pantalla de inicio</b> y luego <b>Agregar</b>.</li></ol>
   <p><b>Android:</b></p><ol><li>Abre esta página en <b>Chrome</b>.</li><li>Toca los tres puntitos de arriba a la derecha.</li><li>Toca <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</li></ol></details>
  <details><summary>El micrófono no funciona</summary>
   <p><b>iPhone:</b> abre Ajustes → Safari → Micrófono → Permitir. También revisa Ajustes → Siri → que el dictado esté activado.</p>
   <p><b>Android:</b> en Chrome toca el candadito junto a la dirección → Permisos → Micrófono → Permitir.</p>
   <p>Si aun así no funciona, en la pantalla de dictar toca <b>"Prefiero escribirlo"</b> y usa el micrófono de tu teclado.</p></details>
  <h2>Tu cuenta</h2>
  ${CLOUD && user ? `<p>Entraste como <b>${esc((user.email || '').replace(/@misgastos\.app$/, ''))}</b>.</p><p class="status" id="sync">${esc(syncState)}</p><button class="btn" type="button" id="logout">Cerrar sesión en este teléfono</button>` : `<p class="status" id="sync">${esc(syncState)}</p><p class="small mut">Esta es una vista de prueba: lo que anotes se guarda solo en este teléfono.</p>`}
  <h2>Borrar</h2><button class="btn danger" type="button" id="wipe">Borrar todos mis gastos</button>`;
};

/* ===================== anotar / confirmar un gasto ===================== */
const W = { d: null, from: 'inicio' };
function startEntry(pre) {
  W.d = Object.assign({ id: '', desc: '', amount: '', card: '', cat: '', date: today(), heard: '', via: 'mano' }, pre || {});
  W.from = view === 'nuevo' ? W.from : view; go('nuevo');
}
V.nuevo = () => {
  const d = W.d; if (!d) return V.inicio();
  const fromVoice = d.via === 'voz' && !d.id;
  let h = `<h2 class="mt0">${d.id ? 'Cambiar este gasto' : fromVoice ? '¿Está bien así?' : 'Anotar un gasto'}</h2>`;
  if (fromVoice && d.heard) h += `<p class="small mut">Escuché:</p><p class="heard">“${esc(d.heard)}”</p><p class="small">Revisa y corrige si algo no quedó bien.</p>`;
  h += `<label class="f" for="fDesc">¿Qué compraste?</label><input class="in" id="fDesc" maxlength="80" value="${esc(d.desc)}" placeholder="Por ejemplo: medicinas">
   <label class="f" for="fAmt">¿Cuánto fue?</label><input class="in amount${fromVoice && !d.amount ? ' bad' : ''}" id="fAmt" inputmode="decimal" value="${d.amount === '' || d.amount == null ? '' : esc(d.amount)}" placeholder="$0">
   ${fromVoice && !d.amount ? '<p class="err">No escuché la cantidad. Escríbela aquí.</p>' : ''}
   <label class="f">¿Con qué pagaste?</label>${fromVoice && !d.card ? '<p class="err">No supe con qué tarjeta. Tócala aquí abajo.</p>' : ''}${fromVoice && d.saidCur === 'USD' && d.card && payCur(d.card) !== 'USD' ? '<p class="err">Dijiste dólares, pero esa tarjeta está en pesos. Revisa con qué pagaste.</p>' : ''}<p class="small mut">Los gastos con tarjetas en dólares se cuentan aparte, en dólares.</p>
   <div class="grid" id="fCard">${pays().map(c => `<button class="btn" type="button" data-pick-card="${esc(c.id)}" aria-pressed="${d.card === c.id}"><i class="dot" data-bg="${esc(payColor(c.id))}"></i>${esc(cardName(c))}${typeLabel(c) ? ' · ' + typeLabel(c) : ''}</button>`).join('')}</div>
   ${D.cards.length ? '' : '<p class="small mut">¿Pagaste con tarjeta? Primero agrégala en “Tarjetas”.</p>'}
   <label class="f">¿Qué tipo de gasto es?</label><div class="grid" id="fCat">${CATS.map(([k, l]) => `<button class="btn" type="button" data-pick-cat="${k}" aria-pressed="${d.cat === k}">${esc(l)}</button>`).join('')}</div>
   <label class="f" for="fDate">¿Qué día?</label><div class="row2"><button class="btn" type="button" id="fToday" aria-pressed="${d.date === today()}">Hoy</button><input class="in" type="date" id="fDate" value="${esc(d.date)}" max="${today()}"></div>
   <p class="err" id="fErr"></p>
   <button class="btn ok" type="button" id="fSave">${ICON.check}${d.id ? 'Guardar cambios' : 'Sí, guardar'}</button>
   ${fromVoice ? `<button class="btn" type="button" id="fAgain">${ICON.mic}Volver a decirlo</button>` : ''}
   <button class="btn" type="button" id="fCancel">Cancelar</button>`;
  return h;
};
function readForm() { const d = W.d; d.desc = $('fDesc').value.trim().slice(0, 80); d.amount = $('fAmt').value; d.date = $('fDate').value || today(); }
function parseAmt(s) { const n = Number(String(s).replace(/[$\s,]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function saveEntry() {
  readForm(); const d = W.d, n = parseAmt(d.amount), e = $('fErr');
  if (!(n > 0)) { e.textContent = 'Escribe cuánto fue, por ejemplo 250.'; $('fAmt').classList.add('bad'); $('fAmt').focus(); return; }
  if (n > 1000000) { e.textContent = 'Esa cantidad parece muy grande. Revísala.'; return; }
  if (!d.card) { e.textContent = 'Toca con qué pagaste.'; $('fCard').scrollIntoView({ block: 'center' }); return; }
  if (!d.cat) d.cat = 'otros';
  if (d.date > today()) d.date = today();
  const item = { id: d.id || uid(), desc: d.desc, amount: n, card: d.card, cur: payCur(d.card), cat: d.cat, date: d.date, ts: d.ts || Date.now(), via: d.via };
  put('gasto', item); W.last = item; W.d = null; ym = item.date.slice(0, 7); go('listo');
}
V.listo = () => {
  const i = W.last; if (!i) return V.inicio();
  const k = i.date.slice(0, 7), onCard = sum(monthOf(k).filter(x => x.card === i.card)), all = both(monthOf(k));
  return `<div class="done"><div class="ck">${ICON.check}</div><h2>¡Listo! Ya quedó guardado</h2>
   <p class="lg"><b class="num">${money(i.amount, curOf(i))}</b> · ${esc(i.desc || catName(i.cat))}<br>con ${esc(payName(i.card))}</p></div>
   <div class="card acc"><p>En ${esc(MESES[+k.slice(5) - 1])} llevas con <b>${esc(payName(i.card))}</b>:</p><p class="num bignum">${money(onCard, curOf(i))}</p><p class="small">Y en total, contando todo: <b class="num">${all}</b></p></div>
   <button class="mic" type="button" id="micBtn">${ICON.mic}Decir otro gasto</button>
   <button class="btn" type="button" data-go="inicio">Ir al inicio</button>`;
};

/* ===================== dictar con la voz ===================== */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, heardFinal = '', heardLive = '';
function openListen() {
  const L = $('listen'); L.classList.remove('hide');
  L.innerHTML = `<div><h2>Te escucho</h2>
   <div class="wave" id="wave">${ICON.mic}</div>
   <p class="said" id="said" aria-live="polite">${SR ? 'Habla ahora…' : ''}</p>
   <p class="mut small ctr">Di por ejemplo: «Compré un vuelo en Volaris con la BBVA Platinum por 725 pesos»</p>
   <p class="err ctr" id="lErr"></p>
   ${SR ? `<button class="btn ok" type="button" id="lStop">${ICON.check}Ya terminé</button><button class="btn hide" type="button" id="lRetry">${ICON.mic}Intentar otra vez</button>` : ''}
   <details id="lType" ${SR ? '' : 'open'}><summary>Prefiero escribirlo</summary>
    <p class="small">${SR ? '' : 'Este teléfono no deja que la app use el micrófono directamente. '}Escribe lo que compraste. También puedes tocar el micrófono de tu teclado y decirlo.</p>
    <textarea class="in" id="lText" rows="3" placeholder="Compré medicinas con la Banorte por 620 pesos"></textarea>
    <button class="btn pri" type="button" id="lUse">Listo</button></details>
   <button class="btn" type="button" id="lCancel">Cancelar</button></div>`;
  $('lCancel').onclick = closeListen;
  $('lUse').onclick = () => { const t = $('lText').value.trim(); if (t) useHeard(t); };
  if (SR) { $('lStop').onclick = () => { try { rec && rec.stop(); } catch (e) {} }; $('lRetry').onclick = startRec; startRec(); }
}
function startRec() {
  heardFinal = ''; heardLive = '';
  $('lErr').textContent = ''; $('said').textContent = 'Habla ahora…'; $('lRetry').classList.add('hide'); $('lStop').classList.remove('hide');
  try {
    rec = new SR(); rec.lang = 'es-MX'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onstart = () => $('wave').classList.add('on');
    rec.onresult = ev => {
      let fin = '', live = '';
      for (let i = 0; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript + ' '; else live += r[0].transcript; }
      heardFinal = fin.trim(); heardLive = live.trim(); $('said').textContent = (heardFinal + ' ' + heardLive).trim() || 'Habla ahora…';
    };
    rec.onerror = ev => {
      const m = { 'not-allowed': 'La app no tiene permiso para usar el micrófono. Mira en Ajustes → "El micrófono no funciona", o escribe tu gasto abajo.', 'service-not-allowed': 'Este teléfono no deja usar el micrófono aquí. Escribe tu gasto abajo o usa el micrófono del teclado.', 'no-speech': 'No te escuché. Toca "Intentar otra vez" y habla un poco más fuerte.', 'audio-capture': 'No encontré el micrófono del teléfono.', 'network': 'Para entender la voz se necesita internet. Escribe tu gasto abajo.' }[ev.error];
      if (m) $('lErr').textContent = m;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'network') $('lType').open = true;
    };
    rec.onend = () => {
      const w = $('wave'); if (w) w.classList.remove('on');
      const t = (heardFinal + ' ' + heardLive).trim();
      if (t && !$('listen').classList.contains('hide')) useHeard(t);
      else if (!$('listen').classList.contains('hide')) { $('lRetry').classList.remove('hide'); $('lStop').classList.add('hide'); if (!$('lErr').textContent) $('lErr').textContent = 'No te escuché. Toca "Intentar otra vez".'; }
    };
    rec.start();
  } catch (e) { $('lErr').textContent = 'No se pudo abrir el micrófono. Escribe tu gasto abajo.'; $('lType').open = true; }
}
function closeListen() { try { rec && rec.abort(); } catch (e) {} rec = null; $('listen').classList.add('hide'); $('listen').innerHTML = ''; }
function useHeard(text) {
  try { if (rec) { rec.onend = null; rec.abort(); } } catch (e) {}
  rec = null; $('listen').classList.add('hide'); $('listen').innerHTML = '';
  const r = parse(text, D.cards);
  startEntry({ desc: r.desc, amount: r.amount == null ? '' : r.amount, card: r.cardId || '', cat: r.cat, heard: text, via: 'voz', saidCur: r.cur });
}

/* ===================== tarjetas ===================== */
function cardForm(c) {
  const isNew = !c; c = c ? { ...c, curSet: true } : { id: uid(), bank: '', type: '', nick: '', payDay: '', currency: 'MXN' };
  const bBtn = b => `<button class="btn" type="button" data-b="${b.id}" aria-pressed="${c.bank === b.id}"><i class="dot" data-bg="${b.color}"></i>${esc(b.name)}</button>`;
  const draw = () => `<h2 class="mt0">${isNew ? 'Nueva tarjeta' : 'Cambiar tarjeta'}</h2>
    <label class="f">1. ¿De qué banco es?</label><div id="cBank"><p class="small mut">Bancos de México</p><div class="grid">${BANKS.filter(b => !b.us && b.id !== 'otro').map(bBtn).join('')}</div><p class="small mut mt1">Bancos de Estados Unidos</p><div class="grid">${BANKS.filter(b => b.us || b.id === 'otro').map(bBtn).join('')}</div></div>
    <label class="f">2. ¿Es de crédito o de débito?</label><div class="seg" id="cType"><button class="btn" type="button" data-t="credito" aria-pressed="${c.type === 'credito'}">Crédito</button><button class="btn" type="button" data-t="debito" aria-pressed="${c.type === 'debito'}">Débito</button></div>
    <label class="f">3. ¿En qué moneda se cobra?</label><div class="seg" id="cCur"><button class="btn" type="button" data-cur="MXN" aria-pressed="${c.currency !== 'USD'}">Pesos</button><button class="btn" type="button" data-cur="USD" aria-pressed="${c.currency === 'USD'}">Dólares</button></div>
    <label class="f" for="cNick">4. ${c.bank === 'otro' ? 'Nombre de la tarjeta' : 'Nombre o color para reconocerla (si quieres)'}</label><input class="in" id="cNick" maxlength="25" placeholder="Por ejemplo: Platinum, Oro, Azul" value="${esc(c.nick)}">
    <p class="small mut">Esto también sirve para la voz: si dices “con la ${esc(c.bank && c.bank !== 'otro' ? bank(c.bank).name : 'BBVA')} ${esc(c.nick || 'Platinum')}”, la app la reconoce.</p>
    <div id="cPayW" class="${c.type === 'credito' ? '' : 'hide'}"><label class="f" for="cPay">5. ¿Qué día del mes se paga? (para recordártelo)</label><input class="in" id="cPay" inputmode="numeric" maxlength="2" placeholder="Por ejemplo: 15" value="${esc(c.payDay)}"></div>
    <p class="err" id="cErr"></p><button class="btn pri" type="button" id="cSave">Guardar tarjeta</button><button class="btn" type="button" data-close>Cancelar</button>`;
  const bind = b => {
    paint(b);
    b.querySelector('#cBank').onclick = e => { const x = e.target.closest('[data-b]'); if (!x) return; c.nick = b.querySelector('#cNick').value; c.payDay = b.querySelector('#cPay').value; if (!c.curSet) c.currency = bank(x.dataset.b).us ? 'USD' : 'MXN'; c.bank = x.dataset.b; b.innerHTML = draw(); bind(b); };
    b.querySelector('#cCur').onclick = e => { const x = e.target.closest('[data-cur]'); if (!x) return; c.currency = x.dataset.cur; c.curSet = true; b.querySelectorAll('#cCur [data-cur]').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    b.querySelector('#cType').onclick = e => { const x = e.target.closest('[data-t]'); if (!x) return; c.type = x.dataset.t; b.querySelectorAll('#cType [data-t]').forEach(y => y.setAttribute('aria-pressed', y === x)); b.querySelector('#cPayW').classList.toggle('hide', c.type !== 'credito'); };
    b.querySelector('#cSave').onclick = () => {
      const nick = b.querySelector('#cNick').value.trim(), pd = b.querySelector('#cPay').value.trim(), er = b.querySelector('#cErr');
      if (!c.bank) { er.textContent = 'Toca el banco de la tarjeta.'; return; }
      if (!c.type) { er.textContent = 'Toca si es de crédito o de débito.'; return; }
      if (c.bank === 'otro' && !nick) { er.textContent = 'Escribe un nombre para la tarjeta.'; return; }
      if (/\d{6,}/.test(nick.replace(/[\s-]/g, ''))) { er.textContent = 'Por seguridad no escribas el número de la tarjeta, solo un nombre.'; return; }
      const day = c.type === 'credito' && pd ? +pd : '';
      if (c.type === 'credito' && pd && !(day >= 1 && day <= 31)) { er.textContent = 'El día debe ser un número del 1 al 31.'; return; }
      put('tarjeta', { id: c.id, bank: c.bank, type: c.type, currency: c.currency === 'USD' ? 'USD' : 'MXN', nick, payDay: day }); closeDlg(); render(); toast('Tarjeta guardada.');
    };
  };
  dialog(draw(), bind);
}

/* ===================== diálogo y avisos ===================== */
let lastFocus = null;
function dialog(html, onReady) { lastFocus = document.activeElement; $('dlgB').innerHTML = html; $('dlg').classList.remove('hide'); paint($('dlgB')); onReady && onReady($('dlgB')); const f = $('dlgB').querySelector('button,input'); if (f) setTimeout(() => f.focus(), 30); }
function closeDlg() { $('dlg').classList.add('hide'); $('dlgB').innerHTML = ''; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') || e.target.closest('[data-close]')) closeDlg(); });
let toastT, undoFn;
function toast(msg, undo) { $('toastT').textContent = msg; undoFn = undo; $('toastU').classList.toggle('hide', !undo); $('toast').classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.add('hide'), 6000); }
$('toastU').onclick = () => { undoFn && undoFn(); $('toast').classList.add('hide'); render(); };

/* ===================== dibujar ===================== */
const TITLES = { inicio: 'Mis gastos', gastos: 'Mis gastos del mes', calendario: 'Calendario', graficas: 'Gráficas', tarjetas: 'Mis tarjetas', ajustes: 'Ajustes', nuevo: 'Anotar gasto', listo: 'Guardado' };
function render() {
  if (locked) return;
  $('ttl').textContent = TITLES[view] || 'Mis gastos';
  const v = $('view'); v.innerHTML = (V[view] || V.inicio)(); paint(v); bindSizer(v);
  const navKey = { gastos: 'inicio', nuevo: 'inicio', listo: 'inicio' }[view] || view;
  document.querySelectorAll('#nav button').forEach(b => b.dataset.go === navKey ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
}
function go(v) { view = v; render(); window.scrollTo(0, 0); }

/* ===================== eventos ===================== */
document.addEventListener('click', async e => {
  const g = $('gate');
  if (!g.classList.contains('hide')) {
    const k = e.target.closest('#pad [data-k]'); if (k) { pinKey(k.dataset.k); return; }
    if (e.target.closest('#forgot')) { forgotPin(); return; }
    if (e.target.closest('#noPin')) { P.pinOn = false; P.setup = true; saveP(); openApp(); return; }
    return;
  }
  if (locked) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.closest('#dlgB') && !t.dataset.go) return;
  if (t.dataset.go) { closeDlg(); if (t.dataset.go === 'calendario' && view !== 'calendario') { calMode = 'year'; calYear = +ym.slice(0, 4); } go(t.dataset.go); return; }
  if (t.dataset.gcur) { gcur = t.dataset.gcur === 'USD' ? 'USD' : 'MXN'; render(); return; }
  if (t.dataset.mo) { ym = shiftYm(ym, +t.dataset.mo); calYear = +ym.slice(0, 4); render(); return; }
  if (t.dataset.openM) { ym = t.dataset.openM; calYear = +ym.slice(0, 4); calMode = 'month'; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.yr) { calYear += +t.dataset.yr; render(); return; }
  if (t.id === 'toYear') { calYear = +ym.slice(0, 4); calMode = 'year'; render(); window.scrollTo(0, 0); return; }
  if (t.id === 'micBtn') { openListen(); return; }
  if (t.id === 'handBtn') { startEntry(); return; }
  if (t.dataset.card !== undefined) { listFilter = t.dataset.card; go('gastos'); return; }
  if (t.dataset.list !== undefined) { listFilter = ''; go('gastos'); return; }
  if (t.dataset.filter !== undefined) { listFilter = t.dataset.filter; render(); return; }
  if (t.id === 'clearDemo') { D.items = []; D.cards = []; D.demo = false; D.perfil = { id: 'perfil', name: D.perfil.name, budget: 0 }; saveCache(); render(); toast('Listo. Ya puedes anotar tus gastos.'); return; }
  if (t.dataset.day) {
    const k = t.dataset.day, it = D.items.filter(i => i.date === k).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    dialog(`<h2 class="mt0">${esc(cap(niceDate(k)))}</h2>${it.length ? `<p>Ese día gastaste <b class="num">${both(it)}</b>.</p><ul class="list">${it.map(i => mvRow(i)).join('')}</ul>` : '<p>No anotaste gastos este día.</p>'}
      <button class="btn pri" type="button" id="dayAdd">Anotar un gasto en este día</button><button class="btn" type="button" data-close>Cerrar</button>`, b => { b.querySelector('#dayAdd').onclick = () => { closeDlg(); startEntry({ date: k }); }; });
    return;
  }
  // formulario de gasto
  if (t.dataset.pickCard) { W.d.card = t.dataset.pickCard; document.querySelectorAll('[data-pick-card]').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  if (t.dataset.pickCat) { W.d.cat = t.dataset.pickCat; document.querySelectorAll('[data-pick-cat]').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  if (t.id === 'fToday') { $('fDate').value = today(); t.setAttribute('aria-pressed', 'true'); return; }
  if (t.id === 'fSave') { saveEntry(); return; }
  if (t.id === 'fAgain') { readForm(); openListen(); return; }
  if (t.id === 'fCancel') { W.d = null; go(W.from === 'nuevo' || W.from === 'listo' ? 'inicio' : W.from); return; }
  if (t.dataset.edit) { const i = D.items.find(x => x.id === t.dataset.edit); if (i) startEntry({ ...i, via: i.via || 'mano' }); return; }
  if (t.dataset.del) {
    const i = D.items.find(x => x.id === t.dataset.del); if (!i) return;
    dialog(`<h2 class="mt0">¿Borrar este gasto?</h2><p class="lg"><b class="num">${money(i.amount, curOf(i))}</b> · ${esc(i.desc || catName(i.cat))}<br>${esc(cap(niceDate(i.date)))}</p><button class="btn danger" type="button" id="yes">Sí, borrarlo</button><button class="btn" type="button" data-close>No, dejarlo</button>`,
      b => { b.querySelector('#yes').onclick = () => { remove('gasto', i); closeDlg(); render(); toast('Gasto borrado.', () => put('gasto', i)); }; });
    return;
  }
  if (t.id === 'copy') {
    const all = monthOf(ym), it = listFilter ? all.filter(i => i.card === listFilter) : all;
    const byCur = (rows, key, nameFn) => { const m = {}; rows.forEach(i => { const kk = key(i) + '|' + curOf(i); m[kk] = (m[kk] || 0) + (+i.amount || 0); }); return Object.entries(m).sort((x, y) => y[1] - x[1]).map(([kk, v]) => '- ' + nameFn(kk.split('|')[0]) + ': ' + money(v, kk.split('|')[1])).join('\n'); };
    const txt = `Mis gastos de ${monthLabel(ym)}${listFilter ? ' con ' + payName(listFilter) : ''}: ${both(it)}\n\n` + (listFilter ? it.map(i => '- ' + i.date.slice(8) + '/' + i.date.slice(5, 7) + ' ' + (i.desc || catName(i.cat)) + ': ' + money(i.amount, curOf(i))).join('\n') : 'Por forma de pago:\n' + byCur(it, i => i.card, payName) + '\n\nPor tipo:\n' + byCur(it, i => i.cat, catName));
    try { await navigator.clipboard.writeText(txt); toast('Copiado. Ahora pégalo en WhatsApp.'); }
    catch (err) { dialog(`<h2 class="mt0">Resumen</h2><p class="small">Mantén el dedo sobre el texto para copiarlo.</p><textarea class="in" rows="10" readonly>${esc(txt)}</textarea><button class="btn" type="button" data-close>Cerrar</button>`); }
    return;
  }
  // tarjetas
  if (t.id === 'addCard') { cardForm(); return; }
  if (t.dataset.cedit) { cardForm(D.cards.find(c => c.id === t.dataset.cedit)); return; }
  if (t.dataset.crm) {
    const c = D.cards.find(x => x.id === t.dataset.crm); if (!c) return;
    dialog(`<h2 class="mt0">¿Quitar ${esc(cardName(c))}?</h2><p>Los gastos que ya anotaste con ella se quedan guardados.</p><button class="btn danger" type="button" id="yes">Sí, quitarla</button><button class="btn" type="button" data-close>No</button>`,
      b => { b.querySelector('#yes').onclick = () => { remove('tarjeta', c); closeDlg(); render(); toast('Tarjeta quitada.', () => put('tarjeta', c)); }; });
    return;
  }
  // ajustes
  if (t.dataset.font) { P.font = t.dataset.font; saveP(); applyPrefs(); render(); return; }
  if (t.dataset.pal) { P.pal = t.dataset.pal; saveP(); applyPrefs(); render(); return; }
  if (t.id === 'saveNm') { put('perfil', { ...D.perfil, name: $('nmIn').value.trim().slice(0, 30) }); toast('Nombre guardado.'); return; }
  if (t.id === 'saveB') { const n = parseAmt($('budget').value || '0'); if (!(n >= 0)) { toast('Escribe solo números, por ejemplo 8000.'); return; } put('perfil', { ...D.perfil, budget: n }); toast(n ? 'Tu límite es ' + money(n) + ' al mes.' : 'Listo, sin límite.'); return; }
  if (t.id === 'onPin' || t.id === 'chPin') { showPin('new'); return; }
  if (t.id === 'offPin') { dialog(`<h2 class="mt0">¿Quitar el PIN?</h2><p>La app se abrirá sin clave en este teléfono.</p><button class="btn danger" type="button" id="yes">Sí, quitarlo</button><button class="btn" type="button" data-close>No</button>`, b => { b.querySelector('#yes').onclick = () => { P.pinOn = false; P.pinHash = ''; saveP(); closeDlg(); $('lockBtn').classList.add('hide'); render(); toast('Se quitó el PIN.'); }; }); return; }
  if (t.id === 'logout') { dialog(`<h2 class="mt0">¿Cerrar sesión?</h2><p>Para volver a entrar necesitarás tu usuario y contraseña.</p><button class="btn danger" type="button" id="yes">Sí, cerrar sesión</button><button class="btn" type="button" data-close>No</button>`, b => { b.querySelector('#yes').onclick = async () => { try { await sb.auth.signOut(); } catch (e) {} try { localStorage.removeItem(dkey()); } catch (e) {} P.pinOn = false; P.pinHash = ''; P.setup = false; saveP(); location.reload(); }; }); return; }
  if (t.id === 'wipe') { dialog(`<h2 class="mt0">¿Borrar todos tus gastos?</h2><p>Esto no se puede deshacer. Tus tarjetas se quedan.</p><button class="btn danger" type="button" id="yes">Sí, borrar todo</button><button class="btn" type="button" data-close>No, cancelar</button>`, b => { b.querySelector('#yes').onclick = () => { [...D.items].forEach(i => remove('gasto', i)); D.demo = false; saveCache(); closeDlg(); go('inicio'); toast('Se borraron todos los gastos.'); }; }); return; }
});
$('lockBtn').onclick = () => showPin('enter');
document.addEventListener('keydown', e => {
  if (!$('gate').classList.contains('hide') && $('pad')) { if (/^\d$/.test(e.key)) pinKey(e.key); else if (e.key === 'Backspace') pinKey('del'); return; }
  if (e.key === 'Escape') { if (!$('dlg').classList.contains('hide')) closeDlg(); else if (!$('listen').classList.contains('hide')) closeListen(); }
  if (e.key === 'Enter' && e.target.id === 'fAmt') { e.preventDefault(); saveEntry(); }
});
document.addEventListener('change', e => { if (e.target.id === 'fDate') { const b = $('fToday'); if (b) b.setAttribute('aria-pressed', e.target.value === today()); } });

/* ===================== arranque ===================== */
if ('serviceWorker' in navigator && location.protocol === 'https:') { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }
(async function boot() {
  if (!CLOUD) { startUser(null); return; }
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mg-auth' } });
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && user) { user = null; showLogin('Tu sesión se cerró. Vuelve a entrar.'); } });
  try {
    const { data } = await sb.auth.getSession();
    if (data && data.session) startUser(data.session.user);
    else showLogin();
  } catch (e) { showLogin('No hay internet. Inténtalo cuando tengas conexión.'); }
})();
})();
