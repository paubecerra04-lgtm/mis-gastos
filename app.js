/* Mis gastos · app para llevar los gastos del mes, pensada para personas mayores */
(function () {
'use strict';
const CFG = window.MISGASTOS_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase && window.supabase.createClient);
const { BANKS, CATS, parse, norm } = window.MGParser;
const CAT_COLORS = { super: '#8E9E83', salud: '#c97b6e', servicios: '#5E7892', transporte: '#d8b46a', viajes: '#A7B7C6', restaurantes: '#BDCFAA', casa: '#9c7a5b', ropa: '#d9a5b3', regalos: '#7f6a93', otros: '#9a9a9a' };
const TILE = ['#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF', '#A7B7C6', '#BDCFAA', '#F3EFDF'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const SIZES = [16, 18, 20, 22, 25, 28, 32, 36];
const APP_VERSION = '2026.12.22d';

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
  if (m) m.content = r.dataset.pal === 'contraste' ? '#ffd400' : '#5E7892';
}
applyPrefs();

/* ===================== datos (nube + copia en el teléfono) ===================== */
let sb = null, user = null, ukey = 'local';
let D = { cards: [], items: [], bills: [], perfil: { id: 'perfil', name: '', budget: 0 }, pending: {}, demo: false };
const dkey = () => 'mg.data.' + ukey;
function loadCache() { try { const x = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (x && Array.isArray(x.items)) D = Object.assign({ cards: [], items: [], bills: [], perfil: { id: 'perfil', name: '', budget: 0 }, pending: {}, demo: false }, x); } catch (e) {} }
function saveCache() { try { localStorage.setItem(dkey(), JSON.stringify(D)); } catch (e) { toast('El teléfono no tiene espacio para guardar.'); } }
let syncState = CLOUD ? 'Conectando…' : 'Solo en este teléfono';

const arrOf = tipo => tipo === 'tarjeta' ? D.cards : tipo === 'pendiente' ? D.bills : D.items;
function put(tipo, obj) {
  if (tipo === 'perfil') D.perfil = obj;
  else { const arr = arrOf(tipo); const i = arr.findIndex(x => x.id === obj.id); i < 0 ? arr.push(obj) : (arr[i] = obj); }
  if (CLOUD) D.pending[obj.id] = { op: 'up', tipo, datos: obj };
  saveCache(); flush();
}
function putMany(list) {
  for (const [tipo, obj] of list) {
    if (tipo === 'perfil') D.perfil = obj; else { const arr = arrOf(tipo), i = arr.findIndex(x => x.id === obj.id); i < 0 ? arr.push(obj) : (arr[i] = obj); }
    if (CLOUD) D.pending[obj.id] = { op: 'up', tipo, datos: obj };
  }
  saveCache(); flush();
}
function remove(tipo, obj) {
  const arr = arrOf(tipo); const i = arr.findIndex(x => x.id === obj.id); if (i >= 0) arr.splice(i, 1);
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
    const n = { cards: [], items: [], bills: [], perfil: { id: 'perfil', name: '', budget: 0 } };
    for (const r of data || []) {
      const x = r.datos && typeof r.datos === 'object' ? { ...r.datos, id: r.id } : null; if (!x) continue;
      if (r.tipo === 'tarjeta') n.cards.push(x); else if (r.tipo === 'gasto') n.items.push(x); else if (r.tipo === 'pendiente') n.bills.push(x); else if (r.tipo === 'perfil') n.perfil = x;
    }
    for (const [id, p] of Object.entries(D.pending)) {
      const arr = p.tipo === 'tarjeta' ? n.cards : p.tipo === 'gasto' ? n.items : p.tipo === 'pendiente' ? n.bills : null;
      if (p.tipo === 'perfil' && p.op === 'up') n.perfil = p.datos;
      if (!arr) continue;
      const i = arr.findIndex(x => x.id === id);
      if (p.op === 'del') { if (i >= 0) arr.splice(i, 1); } else { i < 0 ? arr.push(p.datos) : (arr[i] = p.datos); }
    }
    D.cards = n.cards; D.items = n.items; D.bills = n.bills; D.perfil = n.perfil; saveCache();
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
  const ago = n => shiftYm(today().slice(0, 7), -n), dIn = n => isoD(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n));
  items.push({ id: 'demo-msi1', desc: 'Refrigerador', cat: 'casa', card: 'demo-c3', amount: 14388, meses: 12, first: ago(2), date: ago(3) + '-18', ts: 1, via: 'voz' });
  items.push({ id: 'demo-msi2', desc: 'Pantalla para la sala', cat: 'casa', card: 'demo-c1', amount: 8994, meses: 6, first: ago(0), date: dIn(-2) > today() ? today() : dIn(-2), ts: 2, via: 'mano' });
  items.push({ id: 'demo-ab1', kind: 'abono', card: 'demo-c1', amount: 4500, cur: 'MXN', cat: 'otros', desc: 'Pago a la tarjeta', date: ago(1) + '-14', ts: 3, via: 'mano' });
  c1.saldoIni = 3200; c1.limite = 60000; c3.saldoIni = 0; c3.limite = 30000;
  D.bills = [
    { id: 'demo-b1', kind: 'luz', name: 'Luz (CFE)', amount: 480, cur: 'MXN', next: dIn(2), day: +dIn(2).slice(8), freq: 'bimestral', avisar: 3, cat: 'servicios', card: '', done: false },
    { id: 'demo-b2', kind: 'agua', name: 'Agua', amount: 260, cur: 'MXN', next: dIn(9), day: +dIn(9).slice(8), freq: 'mensual', avisar: 3, cat: 'servicios', card: '', done: false },
    { id: 'demo-b3', kind: 'tel', name: 'Teléfono e internet', amount: 589, cur: 'MXN', next: dIn(-1), day: +dIn(-1).slice(8), freq: 'mensual', avisar: 3, cat: 'servicios', card: 'demo-c1', done: false },
    { id: 'demo-b4', kind: 'predial', name: 'Predial', amount: 3150, cur: 'MXN', next: (t.getFullYear() + 1) + '-01-31', day: 31, freq: 'anual', avisar: 7, cat: 'casa', card: '', done: false },
    { id: 'demo-b5', kind: 'gas', name: 'Gas', amount: 650, cur: 'MXN', next: dIn(20), day: +dIn(20).slice(8), freq: 'mensual', avisar: 3, cat: 'servicios', card: '', done: false }
  ];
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
/* compras a meses: cada mes aparece solo su mensualidad ("pago 3 de 12") */
const r2 = n => Math.round(n * 100) / 100;
const daysIn = k => new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate();
const ymDiff = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
const isAbono = i => i.kind === 'abono';
const isDep = i => i.kind === 'deposito';
const isMeses = i => +i.meses >= 2 && !isAbono(i) && !isDep(i);
const firstYm = i => /^\d{4}-\d{2}$/.test(i.first || '') ? i.first : (i.date || '').slice(0, 7);
const cuota = (i, n) => { const N = +i.meses, base = Math.floor(i.amount / N * 100) / 100; return n === N ? r2(i.amount - base * (N - 1)) : base; };
const pagoN = (i, k) => { const n = ymDiff(firstYm(i), k) + 1; return n >= 1 && n <= +i.meses ? n : 0; };
const restante = (i, k) => { const done = Math.max(0, Math.min(+i.meses, ymDiff(firstYm(i), k) + 1)); let s = 0; for (let n = done + 1; n <= +i.meses; n++) s += cuota(i, n); return r2(s); };
function monthOf(k) {
  const out = [];
  for (const i of D.items) {
    if (isAbono(i) || isDep(i)) continue;
    if (isMeses(i)) {
      const n = pagoN(i, k); if (!n) continue;
      const day = Math.min(+(i.date || '').slice(8) || 1, daysIn(k));
      out.push({ ...i, id: i.id + '#' + n, parent: i.id, amount: cuota(i, n), n, N: +i.meses, total: i.amount, date: k + '-' + pad2(day) });
    } else if ((i.date || '').slice(0, 7) === k) out.push(i);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
}
const abonosOf = id => D.items.filter(i => isAbono(i) && i.card === id).sort((a, b) => b.date.localeCompare(a.date));
/* saldo de una tarjeta de crédito: lo que debía al agregarla + cargos hasta este mes − pagos hechos */
function saldo(c) {
  const k = today().slice(0, 7); let cargos = 0, futuro = 0; const activos = [];
  for (const i of D.items) {
    if (i.card !== c.id || isAbono(i) || isDep(i)) continue;
    if (isMeses(i)) {
      for (let n = 1; n <= +i.meses; n++) { const mk = ymDiff(firstYm(i), k) + 1; if (n <= mk) cargos += cuota(i, n); else futuro += cuota(i, n); }
      const n = pagoN(i, k); if (n || ymDiff(k, firstYm(i)) > 0) activos.push({ i, n, rest: restante(i, k) });
    } else if (i.date <= today()) cargos += +i.amount || 0;
  }
  const pagos = sum(abonosOf(c.id)), debe = r2((+c.saldoIni || 0) + cargos - pagos), mes = sum(monthOf(k).filter(i => i.card === c.id));
  return { debe, futuro: r2(futuro), mes: r2(mes), pagos, activos, disp: +c.limite ? r2(+c.limite - Math.max(0, debe) - futuro) : null };
}
const sum = a => a.reduce((s, i) => s + (+i.amount || 0), 0);
const sumC = (a, c) => sum(a.filter(i => curOf(i) === c));
const both = a => { const m = sumC(a, 'MXN'), u = sumC(a, 'USD'); return u ? (m || !a.length ? money(m) + ' y ' : '') + money(u, 'USD') : money(m); };
function monthLabel(k) { const [y, m] = k.split('-').map(Number); return cap(MESES[m - 1]) + ' ' + y; }
function shiftYm(k, n) { let [y, m] = k.split('-').map(Number); m += n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + pad2(m); }
const monthBar = () => `<div class="month"><button type="button" data-mo="-1" aria-label="Mes anterior">‹</button><b>${esc(monthLabel(ym))}</b><button type="button" data-mo="1" aria-label="Mes siguiente">›</button></div>`;
function groupBy(items, key) { const m = {}; items.forEach(i => { m[i[key]] = (m[i[key]] || 0) + (+i.amount || 0); }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }
/* ===================== pendientes a pagar (luz, agua, predial…) ===================== */
const FREQ = { mensual: ['Cada mes', 1], bimestral: ['Cada 2 meses', 2], trimestral: ['Cada 3 meses', 3], semestral: ['Cada 6 meses', 6], anual: ['Cada año', 12], unica: ['Solo una vez', 0] };
const PRESETS = [['luz', 'Luz (CFE)', 'bimestral', 'servicios'], ['agua', 'Agua', 'mensual', 'servicios'], ['predial', 'Predial', 'anual', 'casa'], ['gas', 'Gas', 'mensual', 'servicios'], ['tel', 'Teléfono e internet', 'mensual', 'servicios'], ['cel', 'Celular', 'mensual', 'servicios'], ['tv', 'Televisión o streaming', 'mensual', 'servicios'], ['renta', 'Renta', 'mensual', 'casa'], ['mant', 'Mantenimiento', 'mensual', 'casa'], ['seguro', 'Seguro', 'anual', 'salud'], ['tenencia', 'Tenencia o refrendo', 'anual', 'transporte'], ['otro', 'Otro pago', 'mensual', 'otros']];
const BILL_ICON = { luz: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>', agua: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', predial: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"/>', gas: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>', tel: '<path d="M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', cel: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>', renta: '<path d="M3 11l9-7 9 7v9H3z"/><circle cx="12" cy="14" r="2"/>', mant: '<path d="M14 6l4 4-9 9H5v-4z"/>', seguro: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>', tenencia: '<path d="M5 16l2-6h10l2 6M4 16h16v3H4zM7 19v2M17 19v2"/>', otro: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', tarjeta: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>' };
const billIcon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${BILL_ICON[k] || BILL_ICON.otro}</svg>`;
const dateIn = (k, day) => k + '-' + pad2(Math.min(+day || 1, daysIn(k)));
const daysTo = iso => Math.round((pdate(iso) - pdate(today())) / 864e5);
function nextOf(b) { const n = FREQ[b.freq] ? FREQ[b.freq][1] : 1; return n ? dateIn(shiftYm(b.next.slice(0, 7), n), b.day || +b.next.slice(8)) : ''; }
/* fecha de pago de una tarjeta de crédito: el día que tiene, este mes o el siguiente si ya pagó */
function cardDue(c) {
  const t = today(), k = t.slice(0, 7); let d = dateIn(k, c.payDay);
  if (d < t) d = dateIn(shiftYm(k, 1), c.payDay);
  const from = isoD(new Date(pdate(d).getTime() - 20 * 864e5));
  if (abonosOf(c.id).some(a => a.date >= from && a.date <= d)) d = dateIn(shiftYm(d.slice(0, 7), 1), c.payDay);
  return d;
}
function dueAll() {
  const out = [];
  D.bills.forEach(b => { if (b.done || !b.next) return; out.push({ kind: 'bill', id: b.id, ref: b, icon: b.kind, name: b.name, amount: +b.amount || 0, cur: b.cur === 'USD' ? 'USD' : 'MXN', date: b.next, days: daysTo(b.next), avisar: +b.avisar || 3 }); });
  D.cards.forEach(c => { if (c.type !== 'credito' || !+c.payDay) return; const s = saldo(c), d = cardDue(c); out.push({ kind: 'card', id: 'card-' + c.id, ref: c, icon: 'tarjeta', name: 'Pagar tarjeta ' + cardName(c), amount: Math.max(0, s.debe), cur: c.currency === 'USD' ? 'USD' : 'MXN', date: d, days: daysTo(d), avisar: 3 }); });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const whenTxt = d => d < 0 ? (d === -1 ? 'Venció ayer' : 'Venció hace ' + -d + ' días') : d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : 'Vence en ' + d + ' días';
const dueCls = d => d < 0 ? 'late' : d <= 3 ? 'soon' : d <= 7 ? 'week' : '';
function dueMsg(x) { return (x.days < 0 ? 'Ya venció: ' : x.days === 0 ? 'Hoy vence: ' : x.days === 1 ? 'Mañana vence: ' : 'En ' + x.days + ' días vence: ') + x.name + (x.amount ? ' (' + money(x.amount, x.cur) + ')' : ''); }

/* ---- alarmas en el calendario del teléfono (suenan aunque la app esté cerrada) ---- */
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function rruleOf(x) { if (x.kind === 'card') return 'FREQ=MONTHLY'; const f = FREQ[x.ref.freq]; if (!f || !f[1]) return ''; return f[1] === 12 ? 'FREQ=YEARLY' : 'FREQ=MONTHLY' + (f[1] > 1 ? ';INTERVAL=' + f[1] : ''); }
const icsEsc = s => String(s).replace(/[\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
function icsFor(x) {
  const d = x.date.replace(/-/g, ''), e = isoD(new Date(pdate(x.date).getTime() + 864e5)).replace(/-/g, ''), rr = rruleOf(x), av = Math.max(1, x.avisar || 3);
  const title = 'Pagar ' + x.name.replace(/^Pagar /, '') + (x.amount ? ' ' + money(x.amount, x.cur) : '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mis gastos//ES', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + x.id + '@misgastos', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + e, ...(rr ? ['RRULE:' + rr] : []), 'SUMMARY:' + icsEsc(title), 'DESCRIPTION:' + icsEsc('Recordatorio de Mis gastos'),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(title), 'TRIGGER:-P' + (av - 1) + 'DT15H', 'END:VALARM', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(title), 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function gcalUrl(x) {
  const d = x.date.replace(/-/g, ''), e = isoD(new Date(pdate(x.date).getTime() + 864e5)).replace(/-/g, ''), rr = rruleOf(x);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: 'Pagar ' + x.name.replace(/^Pagar /, '') + (x.amount ? ' ' + money(x.amount, x.cur) : ''), dates: d + '/' + e, details: 'Recordatorio de Mis gastos' });
  if (rr) q.set('recur', 'RRULE:' + rr);
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function alarmDialog(x) {
  const ios = isIOS();
  dialog(`<h2 class="mt0">Alarma en tu calendario</h2><p>Se pone <b>${esc(x.name)}</b> en el calendario de tu teléfono${rruleOf(x) ? ', repetido ' + esc((x.kind === 'card' ? 'cada mes' : FREQ[x.ref.freq][0].toLowerCase())) : ''}. Te sonará ${x.avisar > 1 ? x.avisar + ' días antes y ' : ''}el mismo día a las 9 de la mañana, aunque no abras la app.</p>
    <button class="btn ${ios ? 'pri' : ''}" type="button" id="alIos">Tengo iPhone</button><button class="btn ${ios ? '' : 'pri'}" type="button" id="alAnd">Tengo Android (Google Calendar)</button>
    <p class="small mut">En iPhone se abre una ventana: toca <b>Agregar todo</b>. En Android se abre Google Calendar: toca <b>Guardar</b>.</p><button class="btn" type="button" data-close>Cancelar</button>`, b => {
    b.querySelector('#alIos').onclick = () => { saveFile('pago-' + x.name.replace(/[^\wáéíóúñ]+/gi, '-').toLowerCase() + '.ics', icsFor(x), 'text/calendar'); closeDlg(); };
    b.querySelector('#alAnd').onclick = () => { window.open(gcalUrl(x), '_blank', 'noopener'); closeDlg(); };
  });
}

/* ---- avisos (notificaciones) ---- */
const canNotify = () => 'Notification' in window && 'serviceWorker' in navigator;
async function localAlerts() {
  if (!canNotify() || Notification.permission !== 'granted') return;
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('mg.notif.' + ukey) || '{}'); } catch (e) {}
  const t = today(), reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  for (const x of dueAll()) {
    if (x.days > x.avisar || x.days < -3 || seen[x.id + x.date] === t) continue;
    try { reg ? await reg.showNotification('Mis gastos', { body: dueMsg(x), tag: x.id, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#pendientes' } }) : new Notification('Mis gastos', { body: dueMsg(x), tag: x.id }); seen[x.id + x.date] = t; } catch (e) {}
  }
  try { localStorage.setItem('mg.notif.' + ukey, JSON.stringify(seen)); } catch (e) {}
}
const b64u = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function enableAlerts() {
  if (!canNotify()) { toast(isIOS() ? 'Primero pon la app en tu pantalla de inicio (mira las instrucciones abajo) y ábrela desde ahí.' : 'Este teléfono no permite avisos aquí. Usa la alarma en el calendario.'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('No diste permiso. Puedes activarlo en los ajustes del teléfono.'); return; }
  P.alerts = true; saveP();
  if (CLOUD && user) {
    try {
      const reg = await navigator.serviceWorker.ready, url = CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/avisos';
      const r = await fetch(url, { headers: { apikey: CFG.supabaseAnonKey } }); const { key } = await r.json();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
      const j = sub.toJSON();
      const { error } = await sb.from('avisos_disp').upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
      if (error) throw error;
      P.push = true; saveP(); toast('Listo. Te llegarán avisos aunque la app esté cerrada.');
    } catch (e) { toast('Los avisos funcionan cuando abres la app. Para que lleguen con la app cerrada, pon también la alarma en el calendario.'); }
  } else toast('Listo. Te avisaré de tus pagos cada vez que abras la app.');
  localAlerts(); render();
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
  dep: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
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
        const pw = b.querySelector('#fpw').value, er = b.querySelector('#fpE'); if (!pw) { er.textContent = 'Escribe la contraseña de tu cuenta.'; return; }
        if (!navigator.onLine) { er.textContent = 'Necesitas internet para esto. Conéctate y vuelve a intentarlo.'; return; }
        er.textContent = 'Revisando…'; let r; try { r = await sb.auth.signInWithPassword({ email: user.email, password: pw }); } catch (x) { r = { error: { status: 0 } }; }
        if (r.error) { er.textContent = r.error.status === 400 ? 'La contraseña no es correcta.' : 'No se pudo revisar. Revisa tu internet y vuelve a intentarlo.'; return; }
        P.pinOn = false; P.pinHash = ''; P.fails = 0; P.lockUntil = 0; saveP(); closeDlg(); openApp(); toast('Se quitó el PIN. Puedes poner uno nuevo en Ajustes.');
      };
    });
  } else if (CLOUD) {
    dialog(`<h2>¿Olvidaste tu PIN?</h2><p>Conéctate a internet, cierra la app por completo y vuelve a abrirla. Después toca otra vez “Olvidé mi PIN”.</p><button class="btn" type="button" data-close>Entendido</button>`);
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
  else { if (P.pinOn && !locked && hiddenAt && Date.now() - hiddenAt > 60000) showPin('enter'); if (CLOUD && user) pull(); if (!locked) localAlerts(); }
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
  $('lockBtn').classList.toggle('hide', !P.pinOn); poke();
  if (location.hash === '#pendientes') { view = 'pendientes'; history.replaceState(null, '', location.pathname); }
  go(view === 'nuevo' && !W.d ? 'inicio' : view); setTimeout(localAlerts, 1500);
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
  h += `<button class="mic" type="button" id="micBtn">${ICON.mic}<span>Decir un gasto</span><small>Toca y di lo que compraste</small></button>
    <div class="row2"><button class="btn" type="button" id="handBtn">${ICON.pen}Anotar a mano</button><button class="btn" type="button" id="addDep">${ICON.dep}Anotar depósito</button></div>`;
  const soon = dueAll().filter(x => x.days <= 7);
  if (soon.length) h += `<section class="panel"><div class="ph"><h2>Próximos pagos</h2><button class="link" type="button" data-go="pendientes">Ver todos</button></div>${soon.slice(0, 4).map(x => dueRow(x, true)).join('')}</section>`;
  if (backupDue()) h += `<div class="note info"><b>Haz un respaldo.</b> Hace tiempo que no guardas una copia de tu información. <button class="link" type="button" data-go="ajustes">Ir a Respaldo</button></div>`;
  h += monthBar();
  h += `<section class="hero2"><p>${isNow ? 'Este mes llevas gastado' : 'En este mes gastaste'}</p><span class="num big">${money(tot)}</span>`;
  if (b) h += `<div class="meter${tot > b ? ' over' : ''}"><i data-w="${(tot / b * 100).toFixed(1)}"></i></div><p class="left${tot > b ? ' over' : ''}">${tot <= b ? 'Te quedan ' + money(b - tot) + ' de tu límite de ' + money(b) : 'Te pasaste por ' + money(tot - b) + ' (tu límite es ' + money(b) + ')'}</p>`;
  else h += `<p class="small">Puedes poner un límite para el mes en Ajustes.</p>`;
  const cards$ = sumC(it.filter(i => i.card !== 'efectivo'), 'MXN'), cash$ = sumC(it.filter(i => i.card === 'efectivo'), 'MXN'), mesesC = sumC(it.filter(i => i.n), 'MXN');
  h += `<div class="kpis"><div><small>Con tarjetas</small><b class="num">${money(cards$)}</b></div><div><small>En efectivo</small><b class="num">${money(cash$)}</b></div>${sumC(depsOf(ym), 'MXN') ? `<div><small>Te depositaron</small><b class="num">${money(sumC(depsOf(ym), 'MXN'))}</b></div>` : ''}${mesesC ? `<div><small>Mensualidades</small><b class="num">${money(mesesC)}</b></div>` : ''}${usd || hasUSD() ? `<div><small>En dólares (aparte)</small><b class="num">${money(usd, 'USD')}</b></div>` : ''}</div></section>`;
  h += `<h2>Por tarjeta</h2>`;
  if (!D.cards.length) h += `<p class="mut">Agrega tus tarjetas para ver cuánto llevas en cada una.</p><button class="btn pri" type="button" data-go="tarjetas">Agregar mis tarjetas</button>`;
  const by = Object.fromEntries(groupBy(it, 'card')); const mx = Math.max(1, ...Object.values(by));
  h += pays().filter(c => c.id !== 'efectivo' || by.efectivo).map(c => {
    const v = by[c.id] || 0, n = it.filter(i => i.card === c.id).length, cc = payCur(c.id);
    return `<button class="cardrow" type="button" data-card="${esc(c.id)}"><span class="strip" data-bg="${esc(payColor(c.id))}"></span><span class="nm">${esc(cardName(c))}${typeLabel(c) ? `<span class="pill">${typeLabel(c)}</span>` : ''}</span><b class="num">${money(v, cc)}</b><span class="t"><i data-w="${(v / mx * 100).toFixed(1)}"></i></span><small>${n} ${n === 1 ? 'cargo' : 'cargos'} este mes · toca para ver el detalle</small></button>`;
  }).join('');
  if (it.length) h += `<h2>Lo último</h2><ul class="list">${it.slice(0, 3).map(i => mvRow(i)).join('')}</ul><button class="btn" type="button" data-list="">Ver todos los gastos del mes</button>`;
  else h += `<p class="mut mt1">Aún no hay gastos en ${esc(monthLabel(ym).toLowerCase())}.</p>`;
  return h;
};
function dueRow(x, compact) {
  const d = pdate(x.date);
  if (compact) return `<button type="button" class="due mini2 ${dueCls(x.days)}" data-go="pendientes"><span class="dd"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></span><span class="dn"><b>${esc(x.name)}</b><small>${esc(whenTxt(x.days))}</small></span><b class="num da">${x.amount ? money(x.amount, x.cur) : '—'}</b></button>`;
  return `<div class="due ${dueCls(x.days)}"><span class="dd"><b>${d.getDate()}</b><small>${MESES[d.getMonth()].slice(0, 3)}</small></span><span class="di">${billIcon(x.icon)}</span><span class="dn"><b>${esc(x.name)}</b><small>${esc(whenTxt(x.days))}${x.kind === 'bill' && x.ref.freq ? ' · ' + esc(FREQ[x.ref.freq][0].toLowerCase()) : ''}</small></span><b class="num da">${x.amount ? money(x.amount, x.cur) : '—'}</b>
   <span class="dact"><button type="button" class="pri" data-pay="${esc(x.id)}">${x.kind === 'card' ? 'Anotar pago' : 'Ya lo pagué'}</button><button type="button" data-alarm="${esc(x.id)}">Alarma</button>${x.kind === 'bill' ? `<button type="button" data-bedit="${esc(x.id)}">Cambiar</button>` : ''}</span></div>`;
}
function mvRow(i, acts) {
  const what = isAbono(i) ? 'Pago a ' + payName(i.card) : (i.desc || catName(i.cat));
  const extra = i.n ? `<span class="pill meses">Pago ${i.n} de ${i.N}</span>` : '';
  return `<li class="mv"><span class="what">${esc(what)}${extra}</span><b class="num">${money(i.amount, curOf(i))}</b><small>${esc(cap(niceDate(i.date)))} · ${esc(payName(i.card))} · ${esc(catName(i.cat))}${i.n ? ' · compra de ' + esc(money(i.total, curOf(i))) + ' a ' + i.N + ' meses' : ''}</small>${acts ? `<span class="acts"><button type="button" data-edit="${esc(i.parent || i.id)}">Cambiar</button><button type="button" class="d" data-del="${esc(i.parent || i.id)}">Borrar</button></span>` : ''}</li>`;
}
/* ===================== depósitos (dinero que entra) ===================== */
const ORIGENES = [['pension', 'Pensión'], ['sueldo', 'Sueldo o jubilación'], ['renta', 'Renta que me pagan'], ['transferencia', 'Transferencia'], ['regalo', 'Regalo'], ['venta', 'Venta'], ['intereses', 'Intereses'], ['otro', 'Otro']];
const srcName = id => (ORIGENES.find(o => o[0] === id) || ORIGENES[ORIGENES.length - 1])[1];
const isDepAny = i => isDep(i) || (isAbono(i) && i.dep);
const depsAll = () => D.items.filter(isDepAny).sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
const depsOf = k => D.items.filter(i => isDepAny(i) && (i.date || '').slice(0, 7) === k).sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
function depRow(i, acts) {
  return `<li class="mv dep"><span class="what"><span class="tag-in">${isAbono(i) && !i.dep ? 'Pago' : 'Depósito'}</span>${esc(i.desc || (isAbono(i) && !i.dep ? 'Pago a la tarjeta' : srcName(i.src)))}</span><b class="num">+${money(i.amount, curOf(i))}</b><small>${esc(cap(niceDate(i.date)))} · entró a ${esc(payName(i.card))}${typeLabel(cardById(i.card)) ? ' (' + esc(typeLabel(cardById(i.card)).toLowerCase()) + ')' : ''} ${isAbono(i) && !i.dep ? '' : ' · ' + esc(srcName(i.src))}${isAbono(i) && i.dep ? ' · se tomó como pago a la tarjeta' : ''}</small>${acts ? `<span class="acts"><button type="button" data-dedit="${esc(i.id)}">Cambiar</button><button type="button" class="d" data-ddel="${esc(i.id)}">Borrar</button></span>` : ''}</li>`;
}
V.depositos = () => {
  const k = today().slice(0, 7), it = depsOf(k), all = depsAll();
  let h = `<section class="hero2 green"><p>Este mes te han depositado</p><span class="num big">${money(sumC(it, 'MXN'))}</span>${sumC(it, 'USD') ? `<p class="small">Y en dólares: <b class="num">${money(sumC(it, 'USD'), 'USD')}</b></p>` : ''}<p class="small">${it.length} ${it.length === 1 ? 'depósito' : 'depósitos'} en ${esc(monthLabel(k).toLowerCase())}</p></section>
   <button class="btn pri" type="button" id="addDep">+ Anotar un depósito</button>
   <p class="small mut">También lo puedes decir con el micrófono: «Me depositaron la pensión, 8 mil pesos en la Banorte».</p>`;
  if (!all.length) return h + `<p class="mut mt1">Todavía no hay depósitos anotados.</p>`;
  h += `<h2>Todos los depósitos</h2>`;
  const months = [...new Set(all.map(i => i.date.slice(0, 7)))];
  months.forEach(m => {
    const v = all.filter(i => i.date.slice(0, 7) === m), tot = [sumC(v, 'MXN') ? money(sumC(v, 'MXN')) : '', sumC(v, 'USD') ? money(sumC(v, 'USD'), 'USD') : ''].filter(Boolean).join(' y ');
    h += `<div class="mhead"><b>${esc(cap(monthLabel(m)))}</b><span class="num">+${tot}</span></div><ul class="list">${v.map(i => depRow(i, true)).join('')}</ul>`;
  });
  return h;
};
/* anotar o cambiar un depósito: igual que un gasto, eligiendo a qué tarjeta o cuenta entró.
   Si se elige una tarjeta de crédito, cuenta como pago a la tarjeta (baja lo que se debe). */
function depForm(d0, heard) {
  const d = Object.assign({ id: '', src: '', desc: '', amount: '', card: '', date: today() }, d0 || {});
  const tipoOf = id => { const c = cardById(id) || {}; return !c.type ? 'efectivo' : c.type; };
  let tipo = d.card ? tipoOf(d.card) : '';
  const TIPOS = [['debito', 'Débito'], ['credito', 'Crédito'], ['efectivo', 'Efectivo']];
  const cardsOf = t => pays().filter(c => tipoOf(c.id) === t);
  const grid = () => !tipo ? '<p class="small mut">Primero toca si fue a débito, crédito o efectivo.</p>' : cardsOf(tipo).length ? cardsOf(tipo).map(c => `<button class="btn" type="button" data-dc="${esc(c.id)}" aria-pressed="${d.card === c.id}"><i class="dot" data-bg="${esc(payColor(c.id))}"></i>${esc(cardName(c))}${c.currency === 'USD' ? ' · Dólares' : ''}</button>`).join('') : `<p class="small mut">No tienes tarjetas de ${tipo === 'debito' ? 'débito' : 'crédito'}. Agrégala en “Tarjetas”.</p>`;
  const note = () => tipo === 'credito' ? 'Es tarjeta de crédito: se guardará como pago a la tarjeta y bajará lo que debes.' : '';
  const draw = () => `<h2 class="mt0">${d.id ? 'Cambiar depósito' : 'Anotar un depósito'}</h2>${heard ? `<p class="small mut">Escuché:</p><p class="heard">“${esc(heard)}”</p>` : ''}
    <label class="f">¿De qué es?</label><div class="grid" id="dSrc">${ORIGENES.map(([k, l]) => `<button class="btn" type="button" data-ds="${k}" aria-pressed="${d.src === k}">${esc(l)}</button>`).join('')}</div>
    <label class="f" for="dDesc">Nota (si quieres)</label><input class="in" id="dDesc" maxlength="80" value="${esc(d.desc)}" placeholder="Por ejemplo: pensión de diciembre">
    <label class="f" for="dAmt">¿Cuánto fue?</label><input class="in amount" id="dAmt" inputmode="decimal" placeholder="$0" value="${d.amount === '' || d.amount == null ? '' : esc(d.amount)}">
    <label class="f">¿Entró a débito, crédito o efectivo?</label><div class="seg seg3" id="dTipo">${TIPOS.map(([k, l]) => `<button class="btn" type="button" data-dt="${k}" aria-pressed="${tipo === k}">${l}</button>`).join('')}</div>
    <label class="f">¿A cuál entró?</label><div class="grid" id="dCard">${grid()}</div>
    <p class="small mut" id="dNote">${note()}</p>
    <label class="f" for="dDate">¿Qué día?</label><input class="in" type="date" id="dDate" value="${esc(d.date)}" max="${today()}">
    <p class="err" id="dErr"></p><button class="btn ok" type="button" id="dSave">${ICON.check}Guardar depósito</button><button class="btn" type="button" data-close>Cancelar</button>`;
  const keep = r => { d.desc = r.querySelector('#dDesc').value; d.amount = r.querySelector('#dAmt').value; d.date = r.querySelector('#dDate').value || today(); };
  const bind = r => {
    paint(r);
    r.querySelector('#dSrc').onclick = e => { const x = e.target.closest('[data-ds]'); if (!x) return; d.src = x.dataset.ds; r.querySelectorAll('[data-ds]').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    r.querySelector('#dTipo').onclick = e => { const x = e.target.closest('[data-dt]'); if (!x) return; tipo = x.dataset.dt; r.querySelectorAll('[data-dt]').forEach(y => y.setAttribute('aria-pressed', y === x)); const cs = cardsOf(tipo); d.card = cs.length === 1 ? cs[0].id : (cs.some(c => c.id === d.card) ? d.card : ''); const g = r.querySelector('#dCard'); g.innerHTML = grid(); paint(g); r.querySelector('#dNote').textContent = note(); };
    r.querySelector('#dCard').onclick = e => { const x = e.target.closest('[data-dc]'); if (!x) return; d.card = x.dataset.dc; r.querySelectorAll('[data-dc]').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    r.querySelector('#dSave').onclick = () => {
      keep(r); const n = parseAmt(d.amount), er = r.querySelector('#dErr');
      if (!(n > 0) || n > 1e7) { er.textContent = 'Escribe cuánto fue, por ejemplo 8000.'; return; }
      if (!tipo) { er.textContent = 'Toca si entró a débito, crédito o efectivo.'; return; }
      if (!d.card) { er.textContent = 'Toca a qué tarjeta entró.'; return; }
      const credit = (cardById(d.card) || {}).type === 'credito';
      const it = { id: d.id || uid(), kind: credit ? 'abono' : 'deposito', ...(credit ? { dep: 1 } : {}), src: d.src || 'otro', desc: d.desc.trim().slice(0, 80) || (credit ? 'Pago a la tarjeta' : ''), amount: n, card: d.card, cur: payCur(d.card), cat: 'otros', date: d.date > today() ? today() : d.date, ts: d.ts || Date.now(), via: heard ? 'voz' : 'mano' };
      put('gasto', it); closeDlg(); ym = it.date.slice(0, 7); go('depositos');
      toast(credit ? 'Depósito guardado como pago a ' + payName(d.card) + '.' : 'Depósito guardado: ' + money(n, it.cur) + ' en ' + payName(d.card) + '.', d.id ? null : () => remove('gasto', it));
    };
  };
  dialog(draw(), bind);
}
V.gastos = () => {
  const all = monthOf(ym), it = listFilter ? all.filter(i => i.card === listFilter) : all;
  let h = monthBar() + `<div class="chips"><button type="button" data-filter="" aria-pressed="${!listFilter}">Todas</button>${pays().map(c => `<button type="button" data-filter="${esc(c.id)}" aria-pressed="${listFilter === c.id}">${esc(cardName(c))}</button>`).join('')}</div>`;
  const ins = listFilter ? D.items.filter(i => i.card === listFilter && (isDep(i) || isAbono(i)) && (i.date || '').slice(0, 7) === ym) : [];
  const inTot = [sumC(ins, 'MXN') ? money(sumC(ins, 'MXN')) : '', sumC(ins, 'USD') ? money(sumC(ins, 'USD'), 'USD') : ''].filter(Boolean).join(' y ');
  h += `<div class="hero"><p class="mut"><b>${listFilter ? 'Con ' + esc(payName(listFilter)) : 'Total del mes'}</b></p><div class="big num">${both(it)}</div><p class="small">${it.length} ${it.length === 1 ? 'gasto' : 'gastos'}</p>${ins.length ? `<p class="inline-dep"><i class="dot green"></i>Entró a esta tarjeta: <b class="num">+${inTot}</b></p>` : ''}</div>`;
  if (!it.length && !ins.length) return h + `<p class="mut">No hay gastos aquí.</p>`;
  if (ins.length) h += `<p class="small mut">Lo que está <b class="okt">en verde</b> es dinero que entró (depósitos y pagos). Lo demás son gastos.</p>`;
  const rows = [...it.map(i => ({ i, out: true })), ...ins.map(i => ({ i, out: false }))].sort((a, b) => b.i.date.localeCompare(a.i.date) || (b.i.ts || 0) - (a.i.ts || 0));
  h += `<ul class="list">${rows.map(({ i, out }) => out ? mvRow(i, true) : depRow(i, isDepAny(i))).join('')}</ul><button class="btn" type="button" id="copy">Copiar resumen (para mandarlo por WhatsApp)</button>`;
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
  let h = `<p class="mut">Aquí ves cuánto debes en cada tarjeta y lo que te falta de tus compras a meses. <b>Nunca escribas el número de la tarjeta</b>, solo el banco y un nombre.</p>`;
  h += D.cards.map(c => {
    const s = saldo(c), cr = c.type === 'credito', cu = c.currency === 'USD' ? 'USD' : 'MXN';
    let x = `<article class="cardbox"><div class="plastic" data-bg="${esc(okColor(bank(c.bank).color))}"><div class="rw"><span class="bk">${esc(cardName(c))}</span><span class="chip"></span></div><span class="tp">${typeLabel(c)}</span><div class="rw"><span><small>${cr ? 'Debes hoy' : 'Gastado este mes'}</small><br><span class="amt">${money(cr ? s.debe : s.mes, cu)}</span></span>${cr && c.payDay ? `<small>Fecha de pago: día ${esc(c.payDay)}</small>` : ''}</div></div>`;
    if (cr) {
      x += `<dl class="facts"><div><dt>Cargos de este mes</dt><dd class="num">${money(s.mes, cu)}</dd></div><div><dt>Falta por cobrar a meses</dt><dd class="num">${money(s.futuro, cu)}</dd></div>${s.disp !== null ? `<div><dt>Te queda disponible</dt><dd class="num">${money(s.disp, cu)}</dd></div>` : ''}<div><dt>Pagos que has hecho</dt><dd class="num">${money(s.pagos, cu)}</dd></div></dl>`;
      if (s.activos.length) x += `<h3>Compras a meses</h3><ul class="msi">${s.activos.map(({ i, n, rest }) => `<li><span><b>${esc(i.desc || catName(i.cat))}</b><small>${n ? 'Este mes: pago ' + n + ' de ' + i.meses : 'Empieza en ' + esc(monthLabel(firstYm(i)).toLowerCase())} · ${esc(money(cuota(i, 1), cu))} al mes</small></span><span class="bar"><i data-w="${((n || 0) / i.meses * 100).toFixed(1)}"></i></span><small>${rest ? 'Te faltan ' + esc(money(rest, cu)) + ' (' + (i.meses - (n || 0)) + ' pagos)' : 'Es el último pago'}</small></li>`).join('')}</ul>`;
      x += `<button class="btn pri" type="button" data-abono="${esc(c.id)}">Anotar un pago a esta tarjeta</button>`;
    }
    x += `<div class="row2"><button class="btn" type="button" data-card="${esc(c.id)}">Ver movimientos</button><button class="btn" type="button" data-cedit="${esc(c.id)}">Cambiar</button></div><button class="btn danger" type="button" data-crm="${esc(c.id)}">Quitar esta tarjeta</button></article>`;
    return x;
  }).join('');
  if (!D.cards.length) h += `<p class="mut">Todavía no hay tarjetas. El efectivo ya viene incluido.</p>`;
  return h + `<button class="btn pri" type="button" id="addCard">+ Agregar tarjeta</button>`;
};
V.pendientes = () => {
  const all = dueAll(), mx = all.filter(x => x.days <= 30), tm = sumC(mx.map(x => ({ amount: x.amount, cur: x.cur })), 'MXN'), tu = sumC(mx.map(x => ({ amount: x.amount, cur: x.cur })), 'USD');
  let h = `<section class="hero2"><p>Por pagar en los próximos 30 días</p><span class="num big">${money(tm)}</span>${tu ? `<p class="small">Y en dólares: <b class="num">${money(tu, 'USD')}</b></p>` : ''}<p class="small">${mx.length} ${mx.length === 1 ? 'pago' : 'pagos'} · ${all.filter(x => x.days < 0).length ? '<b>tienes pagos vencidos</b>' : 'vas al corriente'}</p></section>
   <button class="btn pri" type="button" id="addBill">+ Agregar un pago (luz, agua, predial…)</button>`;
  if (!P.alerts) h += (`<div class="note info"><b>¿Quieres que te avise?</b> Activa los avisos y te llegará una notificación antes de cada pago. <button class="btn" type="button" id="onAlerts">Activar avisos</button></div>`);
  const groups = [['Vencidos', x => x.days < 0], ['Esta semana', x => x.days >= 0 && x.days <= 7], ['Este mes', x => x.days > 7 && x.days <= 31], ['Más adelante', x => x.days > 31]];
  groups.forEach(([t, f]) => { const g = all.filter(f); if (g.length) h += `<h2>${t}</h2>${g.map(x => dueRow(x)).join('')}`; });
  if (!all.length) h += `<p class="mut mt1">Todavía no hay pagos pendientes. Agrega la luz, el agua, el predial o lo que pagues seguido y la app te lo recordará.</p>`;
  const paid = D.items.filter(i => i.bill && daysTo(i.date) >= -60).sort((a, b) => b.date.localeCompare(a.date));
  if (paid.length) h += `<h2>Pagados hace poco</h2><ul class="list">${paid.map(i => mvRow(i)).join('')}</ul>`;
  return h;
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
/* ===================== respaldo en archivo ===================== */
const backupDue = () => !D.demo && (D.items.length > 5) && (!P.lastBackup || daysTo(P.lastBackup) < -30) && !(CLOUD && user);
function backupDown() {
  const data = { app: 'mis-gastos', version: 3, fecha: new Date().toISOString(), perfil: D.perfil, tarjetas: D.cards, gastos: D.items, pendientes: D.bills };
  saveFile('mis-gastos-respaldo-' + today() + '.json', JSON.stringify(data, null, 1), 'application/json');
  P.lastBackup = today(); saveP(); render(); toast('Listo. La copia quedó en Descargas (o Archivos en iPhone).');
}
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const numv = (v, max) => { const x = +v; return isFinite(x) && x >= 0 && x <= max ? r2(x) : 0; };
const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : today();
const idOk = v => /^[\w.#-]{1,64}$/.test(v || '') ? String(v) : uid();
function cleanCard(c) { return { id: idOk(c.id), bank: BANKS.some(b => b.id === c.bank) ? c.bank : 'otro', type: c.type === 'debito' ? 'debito' : 'credito', currency: c.currency === 'USD' ? 'USD' : 'MXN', nick: str(c.nick, 25), payDay: +c.payDay >= 1 && +c.payDay <= 31 ? +c.payDay : '', saldoIni: numv(c.saldoIni, 1e8), limite: numv(c.limite, 1e8) }; }
function cleanItem(i) { const o = { id: idOk(i.id), desc: str(i.desc, 80), amount: numv(i.amount, 1e7), card: idOk(i.card), cur: i.cur === 'USD' ? 'USD' : 'MXN', cat: CATS.some(c => c[0] === i.cat) ? i.cat : 'otros', date: isoOk(i.date), ts: +i.ts || Date.now(), via: i.via === 'voz' ? 'voz' : 'mano' };
  if (i.kind === 'abono' || i.kind === 'deposito') o.kind = i.kind; if (i.kind === 'abono' && i.dep) o.dep = 1; if (i.src) o.src = ORIGENES.some(x => x[0] === i.src) ? i.src : 'otro'; if (+i.meses >= 2 && +i.meses <= 48) { o.meses = Math.round(+i.meses); o.first = /^\d{4}-\d{2}$/.test(i.first || '') ? i.first : o.date.slice(0, 7); } if (i.bill) o.bill = idOk(i.bill); return o; }
function cleanBill(b) { return { id: idOk(b.id), kind: BILL_ICON[b.kind] ? b.kind : 'otro', name: str(b.name, 40) || 'Pago', amount: numv(b.amount, 1e7), cur: b.cur === 'USD' ? 'USD' : 'MXN', next: isoOk(b.next), day: +b.day >= 1 && +b.day <= 31 ? +b.day : +isoOk(b.next).slice(8), freq: FREQ[b.freq] ? b.freq : 'mensual', avisar: [1, 2, 3, 5, 7].includes(+b.avisar) ? +b.avisar : 3, cat: CATS.some(c => c[0] === b.cat) ? b.cat : 'servicios', card: b.card ? idOk(b.card) : '', done: !!b.done }; }
function backupLoad(file) {
  if (!file) return;
  if (file.size > 5e6) { toast('Ese archivo es demasiado grande.'); return; }
  const rd = new FileReader();
  rd.onload = () => {
    let x; try { x = JSON.parse(rd.result); } catch (e) { toast('Ese archivo no es una copia de Mis gastos.'); return; }
    if (!x || x.app !== 'mis-gastos' || !Array.isArray(x.gastos)) { toast('Ese archivo no es una copia de Mis gastos.'); return; }
    const cs = (x.tarjetas || []).slice(0, 200).map(cleanCard), is = x.gastos.slice(0, 15000).map(cleanItem), bs = (x.pendientes || []).slice(0, 300).map(cleanBill);
    dialog(`<h2 class="mt0">¿Recuperar esta copia?</h2><p>Tiene <b>${is.length}</b> gastos, <b>${cs.length}</b> tarjetas y <b>${bs.length}</b> pendientes${x.fecha ? ', del ' + esc(niceDate(String(x.fecha).slice(0, 10))) : ''}.</p><p class="small mut">Se agregan a lo que ya tienes; lo repetido se actualiza. No se borra nada.</p><button class="btn pri" type="button" id="yes">Sí, recuperar</button><button class="btn" type="button" data-close>Cancelar</button>`, b => {
      b.querySelector('#yes').onclick = () => { if (D.demo) { D.items = []; D.cards = []; D.bills = []; D.demo = false; } putMany([...cs.map(c => ['tarjeta', c]), ...is.map(i => ['gasto', i]), ...bs.map(v => ['pendiente', v]), ...(x.perfil && typeof x.perfil === 'object' ? [['perfil', { id: 'perfil', name: str(x.perfil.name, 30), budget: numv(x.perfil.budget, 1e8) }]] : [])]); closeDlg(); go('inicio'); toast('Listo. Se recuperó tu información.'); };
    });
  };
  rd.readAsText(file);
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
  <h2>Avisos de pagos</h2>
  ${P.alerts && canNotify() && Notification.permission === 'granted' ? `<p>Los avisos están activados en este teléfono${P.push ? ', también con la app cerrada' : ''}.</p><button class="btn" type="button" id="testAlert">Mandarme un aviso de prueba</button>` : `<p>Te avisamos unos días antes de cada pago pendiente.</p><button class="btn pri" type="button" id="onAlerts">Activar avisos</button>`}
  <p class="small mut">Para que nunca se te pase, en cada pago de “Pendientes” puedes tocar <b>Alarma</b> y quedará también en el calendario de tu teléfono.</p>
  <h2>Respaldo</h2>
  <p>${CLOUD && user ? 'Todo se guarda en tu cuenta en internet. Si pierdes o cambias de teléfono, solo vuelve a entrar con tu usuario.' : 'Tu información está guardada en este teléfono.'}</p>
  <p class="small mut">Además, puedes descargar una copia y guardarla donde quieras (por ejemplo, mandártela por WhatsApp o correo). ${P.lastBackup ? 'Última copia: ' + esc(niceDate(P.lastBackup)) + '.' : 'Todavía no has descargado ninguna copia.'}</p>
  <button class="btn pri" type="button" id="bkDown">Descargar una copia de respaldo</button>
  <label class="btn" for="bkFile">Recuperar desde una copia</label><input type="file" id="bkFile" accept=".json,application/json" class="vh">
  <h2>Tu cuenta</h2>
  ${CLOUD && user ? `<p>Entraste como <b>${esc((user.email || '').replace(/@misgastos\.app$/, ''))}</b>.</p><p class="status" id="sync">${esc(syncState)}</p><button class="btn" type="button" id="logout">Cerrar sesión en este teléfono</button>` : `<p class="status" id="sync">${esc(syncState)}</p><p class="small mut">Esta es una vista de prueba: lo que anotes se guarda solo en este teléfono.</p>`}
  <p class="small mut">Versión de la app: ${APP_VERSION}</p>
  <h2>Borrar</h2><button class="btn danger" type="button" id="wipe">Borrar todos mis gastos</button>`;
};

/* ===================== anotar / confirmar un gasto ===================== */
const W = { d: null, from: 'inicio' };
function startEntry(pre) {
  W.d = Object.assign({ id: '', desc: '', amount: '', card: '', cat: '', date: today(), heard: '', via: 'mano', meses: 0, firstNext: false, bill: '' }, pre || {});
  if (W.d.first && W.d.date) W.d.firstNext = W.d.first > W.d.date.slice(0, 7);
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
   <div id="fMesesW" class="${(cardById(d.card) || {}).type === 'credito' ? '' : 'hide'}"><label class="f">¿Fue a meses?</label>
    <div class="grid g6" id="fMeses">${[0, 3, 6, 9, 12, 18, 24].map(n => `<button class="btn" type="button" data-meses="${n}" aria-pressed="${(+d.meses || 0) === n || (n === 0 && !(+d.meses >= 2))}">${n ? n + ' meses' : 'No, de contado'}</button>`).join('')}</div>
    <div id="fFirstW" class="${+d.meses >= 2 ? '' : 'hide'}"><label class="f">¿Cuándo te cobran el primer pago?</label><div class="seg"><button class="btn" type="button" data-first="0" aria-pressed="${!d.firstNext}">Este mes</button><button class="btn" type="button" data-first="1" aria-pressed="${!!d.firstNext}">El mes que sigue</button></div>
    <p class="small mut" id="fCuota"></p></div>
    ${fromVoice && d.meses === -1 ? '<p class="err">Dijiste “a meses”. Toca cuántos meses fueron.</p>' : ''}</div>
   <label class="f">¿Qué tipo de gasto es?</label><div class="grid" id="fCat">${CATS.map(([k, l]) => `<button class="btn" type="button" data-pick-cat="${k}" aria-pressed="${d.cat === k}">${esc(l)}</button>`).join('')}</div>
   <div id="fBillW">${billBox(d)}</div>
   <label class="f" for="fDate">¿Qué día?</label><div class="row2"><button class="btn" type="button" id="fToday" aria-pressed="${d.date === today()}">Hoy</button><input class="in" type="date" id="fDate" value="${esc(d.date)}" max="${today()}"></div>
   <p class="err" id="fErr"></p>
   <button class="btn ok" type="button" id="fSave">${ICON.check}${d.id ? 'Guardar cambios' : 'Sí, guardar'}</button>
   ${fromVoice ? `<button class="btn" type="button" id="fAgain">${ICON.mic}Volver a decirlo</button>` : ''}
   <button class="btn" type="button" id="fCancel">Cancelar</button>`;
  return h;
};
/* si lo que anota parece un pago pendiente (luz, agua…) que vence pronto, ofrece marcarlo como pagado */
function billMatch(d) {
  if (!d || d.id || d.bill) return null; const t = norm(d.desc || '');
  if (!t) return null;
  return D.bills.find(b => !b.done && b.next && daysTo(b.next) <= 20 && daysTo(b.next) >= -40 && norm(b.name).split(/[^a-z0-9]+/).some(w => w.length >= 3 && new RegExp('\\b' + w + '\\b').test(t))) || null;
}
const billBox = d => { const b = billMatch(d); return b ? `<label class="chk"><input type="checkbox" id="fBill" checked> Con esto queda pagado tu pendiente <b>${esc(b.name)}</b> (${esc(whenTxt(daysTo(b.next)).toLowerCase())})</label>` : ''; };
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
  const cc = cardById(d.card) || {};
  if (cc.type === 'credito' && +d.meses >= 2) { item.meses = +d.meses; item.first = d.firstNext ? shiftYm(d.date.slice(0, 7), 1) : d.date.slice(0, 7); }
  else if (+d.meses === -1 && cc.type === 'credito') { e.textContent = 'Toca a cuántos meses fue la compra.'; $('fMeses').scrollIntoView({ block: 'center' }); return; }
  const bm = billMatch(d), fb = $('fBill');
  if (d.bill) item.bill = d.bill;
  else if (bm && fb && fb.checked) { item.bill = bm.id; const nx = nextOf(bm); put('pendiente', nx ? { ...bm, next: nx } : { ...bm, done: true }); }
  put('gasto', item); W.last = item; W.d = null; ym = (item.first || item.date).slice(0, 7); go('listo');
}
V.listo = () => {
  const i = W.last; if (!i) return V.inicio();
  const k = (i.first || i.date).slice(0, 7), onCard = sum(monthOf(k).filter(x => x.card === i.card)), all = both(monthOf(k));
  const ms = isMeses(i) ? `<div class="note info"><b>Compra a ${i.meses} meses.</b> Cada mes se cobrarán <b class="num">${money(cuota(i, 1), curOf(i))}</b>. ${i.first > i.date.slice(0, 7) ? 'El pago 1 llega en ' + esc(monthLabel(i.first).toLowerCase()) + '.' : 'Este mes va el pago 1 de ' + i.meses + '.'} La app los irá contando sola.</div>` : '';
  return `<div class="done"><div class="ck">${ICON.check}</div><h2>¡Listo! Ya quedó guardado</h2>
   <p class="lg"><b class="num">${money(i.amount, curOf(i))}</b> · ${esc(i.desc || catName(i.cat))}<br>con ${esc(payName(i.card))}</p></div>${ms}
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
  if (r.deposito) { depForm({ amount: r.amount == null ? '' : r.amount, card: r.cardId || '', src: r.src || '', desc: '' }, text); return; }
  if (r.abono) { const c = D.cards.find(x => x.id === r.cardId && x.type === 'credito'); abonoForm(c, r.amount, text); return; }
  startEntry({ desc: r.desc, amount: r.amount == null ? '' : r.amount, card: r.cardId || '', cat: r.cat, heard: text, via: 'voz', saidCur: r.cur, meses: r.meses });
}

function cuotaHint() {
  const el = $('fCuota'); if (!el || !W.d) return;
  const n = parseAmt(($('fAmt') || {}).value || ''), m = +W.d.meses;
  el.textContent = n > 0 && m >= 2 ? 'Serán ' + m + ' pagos de ' + money(Math.floor(n / m * 100) / 100, payCur(W.d.card)) + ' al mes. La app los irá contando sola.' : '';
}
/* pago (abono) a una tarjeta de crédito */
function abonoForm(c, amt, heard) {
  const creds = D.cards.filter(x => x.type === 'credito');
  if (!creds.length) { toast('Primero agrega tu tarjeta de crédito en “Tarjetas”.'); return; }
  let sel = c ? c.id : creds.length === 1 ? creds[0].id : '';
  const draw = () => { const cc = D.cards.find(x => x.id === sel), s = cc ? saldo(cc) : null; return `<h2 class="mt0">Pago a tu tarjeta</h2>${heard ? `<p class="small mut">Escuché:</p><p class="heard">“${esc(heard)}”</p>` : ''}
    <label class="f">¿A qué tarjeta?</label><div class="grid" id="aCard">${creds.map(x => `<button class="btn" type="button" data-ac="${esc(x.id)}" aria-pressed="${x.id === sel}"><i class="dot" data-bg="${esc(payColor(x.id))}"></i>${esc(cardName(x))}</button>`).join('')}</div>
    ${s ? `<p class="small">Debes hoy <b class="num">${money(s.debe, cc.currency)}</b>.</p>` : ''}
    <label class="f" for="aAmt">¿Cuánto pagaste?</label><input class="in amount" id="aAmt" inputmode="decimal" placeholder="$0" value="${amt ? esc(amt) : ''}">
    ${s && s.debe > 0 ? `<button class="btn" type="button" id="aAll">Pagué todo: ${money(s.debe, cc.currency)}</button>` : ''}
    <label class="f" for="aDate">¿Qué día?</label><input class="in" type="date" id="aDate" value="${today()}" max="${today()}">
    <p class="small mut">Este pago no cuenta como gasto: solo baja lo que debes en la tarjeta.</p>
    <p class="err" id="aErr"></p><button class="btn ok" type="button" id="aSave">${ICON.check}Guardar pago</button><button class="btn" type="button" data-close>Cancelar</button>`; };
  const bind = b => {
    paint(b);
    b.querySelector('#aCard').onclick = e => { const x = e.target.closest('[data-ac]'); if (!x) return; amt = b.querySelector('#aAmt').value; sel = x.dataset.ac; b.innerHTML = draw(); bind(b); };
    const all = b.querySelector('#aAll'); if (all) all.onclick = () => { b.querySelector('#aAmt').value = saldo(D.cards.find(x => x.id === sel)).debe; };
    b.querySelector('#aSave').onclick = () => {
      const n = parseAmt(b.querySelector('#aAmt').value), er = b.querySelector('#aErr');
      if (!sel) { er.textContent = 'Toca la tarjeta que pagaste.'; return; }
      if (!(n > 0) || n > 1e7) { er.textContent = 'Escribe cuánto pagaste, por ejemplo 5000.'; return; }
      const it = { id: uid(), kind: 'abono', card: sel, amount: n, cur: payCur(sel), cat: 'otros', desc: 'Pago a la tarjeta', date: b.querySelector('#aDate').value || today(), ts: Date.now(), via: heard ? 'voz' : 'mano' };
      put('gasto', it); closeDlg(); render(); toast('Pago guardado. Ahora debes ' + money(saldo(D.cards.find(x => x.id === sel)).debe, payCur(sel)) + '.', () => remove('gasto', it));
    };
  };
  dialog(draw(), bind);
}
/* agregar o cambiar un pago pendiente */
function billForm(b0) {
  const isNew = !b0; const b = b0 ? { ...b0 } : { id: uid(), kind: '', name: '', amount: '', cur: 'MXN', next: '', day: '', freq: 'mensual', avisar: 3, cat: 'servicios', card: '', done: false };
  const draw = () => `<h2 class="mt0">${isNew ? 'Nuevo pago pendiente' : 'Cambiar pago'}</h2>
    <label class="f">1. ¿Qué pagas?</label><div class="grid" id="bKind">${PRESETS.map(([k, l]) => `<button class="btn ico" type="button" data-bk="${k}" aria-pressed="${b.kind === k}">${billIcon(k)}${esc(l)}</button>`).join('')}</div>
    <label class="f" for="bName">2. Nombre</label><input class="in" id="bName" maxlength="40" value="${esc(b.name)}" placeholder="Por ejemplo: Luz de la casa">
    <label class="f" for="bAmt">3. ¿Cuánto es, más o menos?</label><input class="in amount" id="bAmt" inputmode="decimal" placeholder="$0" value="${b.amount ? esc(b.amount) : ''}"><p class="small mut">Si cambia cada vez, pon lo de la última vez. Al pagarlo podrás corregirlo.</p>
    <label class="f" for="bNext">4. ¿Cuándo vence el próximo pago?</label><input class="in" type="date" id="bNext" value="${esc(b.next)}">
    <label class="f">5. ¿Cada cuánto se paga?</label><div class="grid" id="bFreq">${Object.entries(FREQ).map(([k, [l]]) => `<button class="btn" type="button" data-bf="${k}" aria-pressed="${b.freq === k}">${l}</button>`).join('')}</div>
    <label class="f">6. ¿Con cuántos días de anticipación te aviso?</label><div class="grid g5" id="bAv">${[1, 2, 3, 5, 7].map(n => `<button class="btn" type="button" data-bav="${n}" aria-pressed="${+b.avisar === n}">${n === 1 ? '1 día' : n + ' días'}</button>`).join('')}</div>
    <p class="err" id="bErr"></p><button class="btn pri" type="button" id="bSave">Guardar pago</button>
    ${isNew ? '' : '<button class="btn danger" type="button" id="bDel">Quitar este pago</button>'}<button class="btn" type="button" data-close>Cancelar</button>`;
  const keep = r => { b.name = r.querySelector('#bName').value; b.amount = r.querySelector('#bAmt').value; b.next = r.querySelector('#bNext').value; };
  const bind = r => {
    r.querySelector('#bKind').onclick = e => { const x = e.target.closest('[data-bk]'); if (!x) return; keep(r); const p = PRESETS.find(q => q[0] === x.dataset.bk), wasPreset = !b.name || PRESETS.some(q => q[1] === b.name); b.kind = p[0]; if (wasPreset) b.name = p[0] === 'otro' ? '' : p[1]; if (isNew) b.freq = p[2]; b.cat = p[3]; r.innerHTML = draw(); bind(r); };
    r.querySelector('#bFreq').onclick = e => { const x = e.target.closest('[data-bf]'); if (!x) return; b.freq = x.dataset.bf; r.querySelectorAll('[data-bf]').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    r.querySelector('#bAv').onclick = e => { const x = e.target.closest('[data-bav]'); if (!x) return; b.avisar = +x.dataset.bav; r.querySelectorAll('[data-bav]').forEach(y => y.setAttribute('aria-pressed', y === x)); };
    const del = r.querySelector('#bDel'); if (del) del.onclick = () => { remove('pendiente', b0); closeDlg(); render(); toast('Se quitó el pago.', () => put('pendiente', b0)); };
    r.querySelector('#bSave').onclick = () => {
      keep(r); const er = r.querySelector('#bErr'), n = b.amount === '' ? 0 : parseAmt(b.amount);
      if (!b.kind) { er.textContent = 'Toca qué pagas (luz, agua…).'; return; }
      if (!b.name.trim()) { er.textContent = 'Escribe un nombre.'; return; }
      if (!(n >= 0) || n > 1e7) { er.textContent = 'Escribe la cantidad solo con números, por ejemplo 480.'; return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.next)) { er.textContent = 'Elige la fecha del próximo pago.'; return; }
      put('pendiente', cleanBill({ ...b, name: b.name.trim(), amount: n, day: +b.next.slice(8), done: false })); closeDlg(); go('pendientes'); toast('Pago guardado. Te lo recordaré.');
    };
  };
  dialog(draw(), bind);
}
/* marcar un pendiente como pagado: se anota como gasto y pasa al siguiente periodo */
function payBill(x) {
  if (x.kind === 'card') { abonoForm(x.ref, x.amount || ''); return; }
  const b = x.ref; let card = b.card && cardById(b.card) ? b.card : 'efectivo';
  const draw = () => `<h2 class="mt0">Pagar ${esc(b.name)}</h2><label class="f" for="pAmt">¿Cuánto pagaste?</label><input class="in amount" id="pAmt" inputmode="decimal" value="${b.amount ? esc(b.amount) : ''}" placeholder="$0">
    <label class="f">¿Con qué pagaste?</label><div class="grid" id="pCard">${pays().map(c => `<button class="btn" type="button" data-pc="${esc(c.id)}" aria-pressed="${c.id === card}"><i class="dot" data-bg="${esc(payColor(c.id))}"></i>${esc(cardName(c))}</button>`).join('')}</div>
    <label class="f" for="pDate">¿Qué día?</label><input class="in" type="date" id="pDate" value="${today()}" max="${today()}">
    ${nextOf(b) ? `<p class="small mut">El siguiente aviso quedará para el <b>${esc(niceDate(nextOf(b)))}</b>.</p>` : ''}
    <p class="err" id="pErr"></p><button class="btn ok" type="button" id="pSave">${ICON.check}Sí, ya lo pagué</button><button class="btn" type="button" data-close>Cancelar</button>`;
  const bind = r => {
    paint(r);
    r.querySelector('#pCard').onclick = e => { const y = e.target.closest('[data-pc]'); if (!y) return; card = y.dataset.pc; r.querySelectorAll('[data-pc]').forEach(z => z.setAttribute('aria-pressed', z === y)); };
    r.querySelector('#pSave').onclick = () => {
      const n = parseAmt(r.querySelector('#pAmt').value); if (!(n > 0) || n > 1e7) { r.querySelector('#pErr').textContent = 'Escribe cuánto pagaste.'; return; }
      const it = { id: uid(), desc: b.name, amount: n, card, cur: payCur(card), cat: b.cat || 'servicios', date: r.querySelector('#pDate').value || today(), ts: Date.now(), via: 'mano', bill: b.id };
      const nx = nextOf(b), nb = nx ? { ...b, next: nx, amount: n, card } : { ...b, done: true, amount: n, card };
      put('gasto', it); put('pendiente', nb); closeDlg(); render();
      toast(nx ? 'Pagado. Te aviso del siguiente el ' + niceDate(nx) + '.' : 'Pagado.', () => { remove('gasto', it); put('pendiente', b); });
    };
  };
  dialog(draw(), bind);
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
    <div id="cPayW" class="${c.type === 'credito' ? '' : 'hide'}"><label class="f" for="cPay">5. ¿Qué día del mes se paga? (para recordártelo)</label><input class="in" id="cPay" inputmode="numeric" maxlength="2" placeholder="Por ejemplo: 15" value="${esc(c.payDay)}">
      <label class="f" for="cSaldo">6. ¿Cuánto debes hoy en esta tarjeta? (si quieres)</label><input class="in" id="cSaldo" inputmode="decimal" placeholder="$0" value="${+c.saldoIni ? esc(c.saldoIni) : ''}"><p class="small mut">Sin contar compras a meses que vayas a anotar aquí. Así la app lleva bien tu saldo.</p>
      <label class="f" for="cLim">7. Límite de crédito (si quieres)</label><input class="in" id="cLim" inputmode="decimal" placeholder="$0" value="${+c.limite ? esc(c.limite) : ''}"></div>
    <p class="err" id="cErr"></p><button class="btn pri" type="button" id="cSave">Guardar tarjeta</button><button class="btn" type="button" data-close>Cancelar</button>`;
  const bind = b => {
    paint(b);
    b.querySelector('#cBank').onclick = e => { const x = e.target.closest('[data-b]'); if (!x) return; c.nick = b.querySelector('#cNick').value; c.payDay = b.querySelector('#cPay').value; c.saldoIni = b.querySelector('#cSaldo').value; c.limite = b.querySelector('#cLim').value; if (!c.curSet) c.currency = bank(x.dataset.b).us ? 'USD' : 'MXN'; c.bank = x.dataset.b; b.innerHTML = draw(); bind(b); };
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
      const si = parseAmt(b.querySelector('#cSaldo').value || '0'), li = parseAmt(b.querySelector('#cLim').value || '0');
      if (!(si >= 0) || !(li >= 0)) { er.textContent = 'Escribe el saldo y el límite solo con números.'; return; }
      put('tarjeta', { id: c.id, bank: c.bank, type: c.type, currency: c.currency === 'USD' ? 'USD' : 'MXN', nick, payDay: day, saldoIni: c.type === 'credito' ? si : 0, limite: c.type === 'credito' ? li : 0 }); closeDlg(); render(); toast('Tarjeta guardada.');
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
const TITLES = { inicio: 'Mis gastos', gastos: 'Gastos del mes', calendario: 'Calendario', graficas: 'Gráficas', tarjetas: 'Mis tarjetas', pendientes: 'Pendientes', depositos: 'Depósitos', ajustes: 'Ajustes', nuevo: 'Anotar gasto', listo: 'Guardado' };
function render() {
  if (locked) return;
  $('ttl').textContent = TITLES[view] || 'Mis gastos';
  const v = $('view'); v.innerHTML = (V[view] || V.inicio)(); paint(v); bindSizer(v);
  const navKey = { gastos: 'inicio', nuevo: 'inicio', listo: 'inicio' }[view] || view;
  const late = dueAll().filter(x => x.days <= 3).length, bd = $('navBadge'); if (bd) { bd.textContent = late; bd.classList.toggle('hide', !late); }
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
  if (t.id === 'clearDemo') { D.items = []; D.cards = []; D.bills = []; D.demo = false; D.perfil = { id: 'perfil', name: D.perfil.name, budget: 0 }; saveCache(); render(); toast('Listo. Ya puedes anotar tus gastos.'); return; }
  if (t.dataset.day) {
    const k = t.dataset.day, it = D.items.filter(i => i.date === k).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    dialog(`<h2 class="mt0">${esc(cap(niceDate(k)))}</h2>${it.length ? `<p>Ese día gastaste <b class="num">${both(it)}</b>.</p><ul class="list">${it.map(i => mvRow(i)).join('')}</ul>` : '<p>No anotaste gastos este día.</p>'}
      <button class="btn pri" type="button" id="dayAdd">Anotar un gasto en este día</button><button class="btn" type="button" data-close>Cerrar</button>`, b => { b.querySelector('#dayAdd').onclick = () => { closeDlg(); startEntry({ date: k }); }; });
    return;
  }
  // formulario de gasto
  if (t.dataset.pickCard) { W.d.card = t.dataset.pickCard; document.querySelectorAll('[data-pick-card]').forEach(b => b.setAttribute('aria-pressed', b === t)); const w = $('fMesesW'); if (w) w.classList.toggle('hide', (cardById(W.d.card) || {}).type !== 'credito'); return; }
  if (t.dataset.meses !== undefined) { W.d.meses = +t.dataset.meses; document.querySelectorAll('[data-meses]').forEach(b => b.setAttribute('aria-pressed', b === t)); $('fFirstW').classList.toggle('hide', !(W.d.meses >= 2)); cuotaHint(); return; }
  if (t.dataset.first !== undefined) { W.d.firstNext = t.dataset.first === '1'; document.querySelectorAll('[data-first]').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  // pendientes y pagos
  if (t.dataset.pay) { const x = dueAll().find(y => y.id === t.dataset.pay); if (x) payBill(x); return; }
  if (t.dataset.alarm) { const x = dueAll().find(y => y.id === t.dataset.alarm); if (x) alarmDialog(x); return; }
  if (t.dataset.bedit) { const b = D.bills.find(y => y.id === t.dataset.bedit); if (b) billForm(b); return; }
  if (t.dataset.abono) { abonoForm(D.cards.find(c => c.id === t.dataset.abono)); return; }
  if (t.id === 'addBill') { billForm(); return; }
  if (t.id === 'addDep') { depForm(); return; }
  if (t.dataset.dedit) { const i = D.items.find(x => x.id === t.dataset.dedit); if (i) depForm(i); return; }
  if (t.dataset.ddel) { const i = D.items.find(x => x.id === t.dataset.ddel); if (!i) return; dialog(`<h2 class="mt0">¿Borrar este depósito?</h2><p class="lg"><b class="num">${money(i.amount, curOf(i))}</b> · ${esc(i.desc || srcName(i.src))}<br>${esc(cap(niceDate(i.date)))}</p><button class="btn danger" type="button" id="yes">Sí, borrarlo</button><button class="btn" type="button" data-close>No, dejarlo</button>`, b => { b.querySelector('#yes').onclick = () => { remove('gasto', i); closeDlg(); render(); toast('Depósito borrado.', () => put('gasto', i)); }; }); return; }
  if (t.id === 'onAlerts') { enableAlerts(); return; }
  if (t.id === 'testAlert') { (async () => { const reg = await navigator.serviceWorker.getRegistration(); const o = { body: 'Así te llegarán los avisos de tus pagos.', icon: 'icons/icon-192.png' }; reg ? reg.showNotification('Mis gastos', o) : new Notification('Mis gastos', o); })().catch(() => toast('No se pudo mandar el aviso.')); return; }
  if (t.id === 'bkDown') { backupDown(); return; }
  if (t.dataset.pickCat) { W.d.cat = t.dataset.pickCat; document.querySelectorAll('[data-pick-cat]').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  if (t.id === 'fToday') { $('fDate').value = today(); t.setAttribute('aria-pressed', 'true'); return; }
  if (t.id === 'fSave') { saveEntry(); return; }
  if (t.id === 'fAgain') { readForm(); openListen(); return; }
  if (t.id === 'fCancel') { W.d = null; go(W.from === 'nuevo' || W.from === 'listo' ? 'inicio' : W.from); return; }
  if (t.dataset.edit) { const i = D.items.find(x => x.id === t.dataset.edit); if (i) startEntry({ ...i, via: i.via || 'mano' }); return; }
  if (t.dataset.del) {
    const i = D.items.find(x => x.id === t.dataset.del); if (!i) return;
    dialog(`<h2 class="mt0">¿Borrar este gasto?</h2><p class="lg"><b class="num">${money(i.amount, curOf(i))}</b> · ${esc(i.desc || catName(i.cat))}<br>${esc(cap(niceDate(i.date)))}</p>${isMeses(i) ? `<p class="note">Es una compra a ${i.meses} meses: se borran todas sus mensualidades.</p>` : ''}<button class="btn danger" type="button" id="yes">Sí, borrarlo</button><button class="btn" type="button" data-close>No, dejarlo</button>`,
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
document.addEventListener('input', e => {
  if (e.target.id === 'fDesc' && W.d) { W.d.desc = e.target.value; const w = $('fBillW'), m = billMatch(W.d); if (w && (w.dataset.b || '') !== (m ? m.id : '')) { w.dataset.b = m ? m.id : ''; w.innerHTML = billBox(W.d); } }
  if (e.target.id === 'fAmt') cuotaHint();
});
document.addEventListener('change', e => { if (e.target.id === 'bkFile') { backupLoad(e.target.files[0]); e.target.value = ''; return; } if (e.target.id === 'fDate') { const b = $('fToday'); if (b) b.setAttribute('aria-pressed', e.target.value === today()); } });

/* ===================== arranque ===================== */
/* actualizaciones: cuando hay una versión nueva se avisa con una barra y se instala al tocar "Actualizar".
   Los gastos, tarjetas y ajustes están guardados aparte y no se tocan. */
let updating = false;
function showUpdate(w) {
  const b = $('upd'); if (!b || !w) return;
  b.classList.remove('hide');
  $('updBtn').onclick = () => { updating = true; $('updBtn').textContent = 'Actualizando…'; w.postMessage('SKIP_WAITING'); setTimeout(() => location.reload(), 4000); };
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  try {
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      const had = !!navigator.serviceWorker.controller;
      if (reg.waiting && had) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => {});
  } catch (e) {}
}
(function () { try { const prev = localStorage.getItem('mg.ver'); localStorage.setItem('mg.ver', APP_VERSION); if (prev && prev !== APP_VERSION) setTimeout(() => toast('Listo, ya tienes la versión nueva de la app.'), 1200); } catch (e) {} })();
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
