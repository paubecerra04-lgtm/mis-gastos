/* Mis gastos: entiende frases como
   "Oye, agrégame que compré un vuelo en Volaris con la BBVA Platinum por 725 pesos" */
(function (root) {
'use strict';

const BANKS = [
  { id: 'bbva', name: 'BBVA', color: '#004481', alias: ['bbva', 'bancomer', 'b b v a', 'bebeva', 'bbv'] },
  { id: 'santander', name: 'Santander', color: '#ec0000', alias: ['santander'] },
  { id: 'banamex', name: 'Banamex', color: '#002d72', alias: ['banamex', 'citibanamex', 'citi banamex'] },
  { id: 'banorte', name: 'Banorte', color: '#eb0029', alias: ['banorte'] },
  { id: 'hsbc', name: 'HSBC', color: '#db0011', alias: ['hsbc', 'h s b c', 'hsb'] },
  { id: 'scotiabank', name: 'Scotiabank', color: '#c4111a', alias: ['scotiabank', 'scotia bank', 'scotia'] },
  { id: 'inbursa', name: 'Inbursa', color: '#003b7a', alias: ['inbursa'] },
  { id: 'azteca', name: 'Banco Azteca', color: '#00843d', alias: ['azteca'] },
  { id: 'bancoppel', name: 'BanCoppel', color: '#d4b106', alias: ['bancoppel', 'ban coppel', 'coppel'] },
  { id: 'nu', name: 'Nu', color: '#820ad1', alias: ['nu', 'nubank', 'nu bank', 'nu mexico'] },
  { id: 'amex', name: 'American Express', color: '#2e77bb', alias: ['american express', 'amex', 'american'] },
  { id: 'liverpool', name: 'Liverpool', color: '#e10098', alias: ['liverpool'] },
  { id: 'palacio', name: 'Palacio de Hierro', color: '#5a5a5a', alias: ['palacio de hierro', 'palacio'] },
  { id: 'banbajio', name: 'BanBajío', color: '#6b2c91', alias: ['banbajio', 'bajio', 'ban bajio'] },
  { id: 'banregio', name: 'Banregio', color: '#ff6a13', alias: ['banregio', 'ban regio'] },
  { id: 'afirme', name: 'Afirme', color: '#00965e', alias: ['afirme'] },
  { id: 'hey', name: 'Hey Banco', color: '#111111', alias: ['hey banco'] },
  { id: 'mercadopago', name: 'Mercado Pago', color: '#00b1ea', alias: ['mercado pago'] },
  { id: 'stori', name: 'Stori', color: '#18a999', alias: ['stori'] },
  { id: 'klar', name: 'Klar', color: '#333333', alias: ['klar'] },
  { id: 'chase', name: 'Chase', color: '#117aca', us: true, alias: ['chase'] },
  { id: 'bofa', name: 'Bank of America', color: '#c41230', us: true, alias: ['bank of america', 'bofa', 'banco de america'] },
  { id: 'wells', name: 'Wells Fargo', color: '#b31b1b', us: true, alias: ['wells fargo', 'wells'] },
  { id: 'citius', name: 'Citi', color: '#056dae', us: true, alias: ['citibank', 'citi'] },
  { id: 'capone', name: 'Capital One', color: '#004977', us: true, alias: ['capital one', 'capital 1'] },
  { id: 'discover', name: 'Discover', color: '#e55c20', us: true, alias: ['discover'] },
  { id: 'usbank', name: 'U.S. Bank', color: '#0c2074', us: true, alias: ['us bank', 'u s bank'] },
  { id: 'otro', name: 'Otro banco', color: '#777777', alias: [] }
];

const CATS = [
  ['super', 'Comida y súper', ['super', 'supermercado', 'walmart', 'soriana', 'chedraui', 'la comer', 'comercial mexicana', 'bodega', 'aurrera', 'costco', 'sams', 'heb', 'oxxo', 'seven', '7 eleven', 'mercado', 'tienda', 'despensa', 'mandado', 'tortillas', 'pan', 'panaderia', 'fruta', 'frutas', 'verdura', 'verduras', 'carne', 'carniceria', 'pollo', 'abarrotes', 'leche', 'huevo']],
  ['salud', 'Farmacia y salud', ['farmacia', 'medicina', 'medicinas', 'medicamento', 'medicamentos', 'pastillas', 'doctor', 'doctora', 'medico', 'consulta', 'hospital', 'laboratorio', 'analisis', 'estudios', 'dentista', 'lentes', 'optica', 'similares', 'benavides', 'del ahorro', 'san pablo', 'guadalajara', 'terapia', 'seguro medico']],
  ['servicios', 'Luz, agua, gas, teléfono', ['luz', 'cfe', 'agua', 'gas', 'telefono', 'telmex', 'telcel', 'att', 'internet', 'izzi', 'totalplay', 'megacable', 'sky', 'netflix', 'spotify', 'predial', 'cable', 'recibo', 'celular', 'saldo', 'recarga']],
  ['transporte', 'Transporte y gasolina', ['gasolina', 'pemex', 'uber', 'didi', 'taxi', 'camion', 'metro', 'estacionamiento', 'caseta', 'casetas', 'mecanico', 'taller', 'llantas', 'carro', 'coche', 'auto']],
  ['viajes', 'Viajes', ['vuelo', 'vuelos', 'volaris', 'aeromexico', 'viva aerobus', 'vivaaerobus', 'viva', 'avion', 'hotel', 'autobus', 'ado', 'primera plus', 'boleto', 'boletos', 'viaje', 'airbnb', 'maleta']],
  ['restaurantes', 'Restaurantes y café', ['restaurante', 'restaurant', 'comida', 'comer', 'comimos', 'cena', 'cenar', 'desayuno', 'desayunar', 'cafe', 'cafeteria', 'starbucks', 'tacos', 'pizza', 'sanborns', 'vips', 'toks', 'fonda', 'antojitos']],
  ['casa', 'Casa', ['ferreteria', 'home depot', 'muebles', 'mueble', 'limpieza', 'reparacion', 'jardin', 'jardinero', 'plomero', 'electricista', 'renta', 'mantenimiento', 'lavanderia', 'tintoreria', 'colchon', 'refrigerador', 'refri', 'lavadora', 'secadora', 'estufa', 'pantalla', 'television', 'tele', 'microondas', 'licuadora', 'aire acondicionado', 'minisplit']],
  ['ropa', 'Ropa y zapatos', ['ropa', 'zapatos', 'zapateria', 'tenis', 'vestido', 'camisa', 'blusa', 'pantalon', 'sueter', 'chamarra', 'suburbia', 'c&a', 'zara']],
  ['regalos', 'Regalos', ['regalo', 'regalos', 'cumpleanos', 'navidad', 'posada', 'bautizo', 'boda']],
  ['otros', 'Otros', []]
];

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/* ---- números dichos con palabras ---- */
const UNITS = { cero: 0, uno: 1, una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUND = { cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
const isNumWord = w => w in UNITS || w in HUND || w === 'mil' || w === 'millon' || w === 'millones';

function wordsToDigits(text) {
  const toks = text.split(/(\s+)/);
  const words = [];
  for (let i = 0; i < toks.length; i++) if (!/^\s+$/.test(toks[i]) && toks[i] !== '') words.push(toks[i]);
  const out = [];
  let i = 0;
  while (i < words.length) {
    const w = norm(words[i]).replace(/[.,;:!?]+$/, '');
    const next = words[i + 1] ? norm(words[i + 1]).replace(/[.,;:!?]+$/, '') : '';
    const startsRun = isNumWord(w) && !((w === 'un' || w === 'una' || w === 'uno') && !(next === 'mil' || next === 'millon' || next === 'millones'));
    if (!startsRun && !(/^\d+$/.test(w) && (next === 'mil' || next === 'millones' || next === 'millon'))) { out.push(words[i]); i++; continue; }
    let total = 0, cur = 0, j = i, used = false, afterMil = false;
    while (j < words.length) {
      const x = norm(words[j]).replace(/[.,;:!?]+$/, '');
      if (/^\d+$/.test(x) && (j === i || (afterMil && Number(x) < 1000))) { cur += Number(x); used = true; afterMil = false; j++; continue; }
      afterMil = false;
      if (x === 'y' && used && words[j + 1] && isNumWord(norm(words[j + 1]).replace(/[.,;:!?]+$/, ''))) { j++; continue; }
      if (x in UNITS) { cur += UNITS[x]; used = true; j++; continue; }
      if (x in HUND) { cur += HUND[x]; used = true; j++; continue; }
      if (x === 'mil') { total += (cur || 1) * 1000; cur = 0; used = true; afterMil = true; j++; continue; }
      if (x === 'millon' || x === 'millones') { total += (cur || 1) * 1000000; cur = 0; used = true; j++; continue; }
      break;
    }
    out.push(String(total + cur));
    i = j;
  }
  return out.join(' ');
}

/* ---- cantidad ---- */
function findAmount(text) {
  // text ya con números en dígitos
  const re = /(\$\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:[.](\d{1,2}))?(?!\d)(\s*(?:pesos|peso|varos|mxn|mil|dolares|dólares|dolar|dólar|usd|dls))?/gi;
  const cands = [];
  let m;
  while ((m = re.exec(text))) {
    let v = Number(m[2].replace(/,/g, ''));
    if (m[3]) v += Number(m[3].padEnd(2, '0')) / 100;
    const before = norm(text.slice(Math.max(0, m.index - 22), m.index));
    let score = 0;
    if (m[1]) score += 3;
    if (m[4] && /peso|varo|mxn|d[oó]lar|usd|dls/i.test(m[4])) score += 3;
    if (/(total de|por|de|costo|costó|pague|fueron|son|gaste|monto)\s*$/.test(before)) score += 1;
    if (/(dia|el)\s*$/.test(before)) score -= 2;
    if (/^\s*(meses|mensualidades|quincenas|pagos)\b/.test(norm(text.slice(m.index + m[0].length, m.index + m[0].length + 16)))) score -= 4;
    cands.push({ v, score, index: m.index, len: m[0].length });
  }
  if (!cands.length) return null;
  // centavos: "725 pesos con 50 centavos"
  cands.sort((a, b) => b.score - a.score || b.v - a.v);
  const best = cands[0];
  const after = norm(text.slice(best.index + best.len, best.index + best.len + 30));
  const cm = after.match(/^\s*(?:con|y)\s+(\d{1,2})\s*centavos/);
  if (cm) best.v += Number(cm[1]) / 100;
  return best;
}

/* ---- tarjeta ---- */
function hasWord(hay, w) {
  if (!w) return -1;
  const re = new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^a-z0-9])');
  const m = re.exec(hay);
  return m ? m.index + m[1].length : -1;
}
function findCard(n, cards) {
  if (/efectivo|\bcash\b|billetes/.test(n) && /dolar|usd|\bdls\b/.test(n)) return { id: 'efectivo-usd', score: 9, at: n.search(/efectivo|cash|billetes/) };
  if (/(en|con|de|pague en)\s+efectivo|\bcash\b|en billetes|con dinero en efectivo/.test(n)) return { id: 'efectivo', score: 9, at: n.search(/efectivo|cash|billetes/) };
  const saidCredit = /\bcredito\b/.test(n), saidDebit = /\bdebito\b/.test(n);
  let best = null, tie = false;
  for (const c of cards) {
    const bank = BANKS.find(b => b.id === c.bank) || BANKS[BANKS.length - 1];
    let score = 0, at = -1;
    for (const a of bank.alias) { const p = hasWord(n, a); if (p >= 0) { score += 3; at = p; break; } }
    const nickWords = norm(c.nick).split(/[^a-z0-9]+/).filter(w => w.length >= 3 || /^\d+$/.test(w));
    for (const w of nickWords) { const p = hasWord(n, w); if (p >= 0) { score += 2; if (at < 0) at = p; } }
    if (c.bank === 'otro' && c.nick && hasWord(n, norm(c.nick)) >= 0) score += 2;
    if (score > 0) {
      if (saidCredit) score += c.type === 'credito' ? 1 : -2;
      if (saidDebit) score += c.type === 'debito' ? 1 : -2;
    }
    if (score <= 0) continue;
    if (!best || score > best.score) { best = { id: c.id, score, at }; tie = false; }
    else if (score === best.score) tie = true;
  }
  if (!best || tie) return null;
  return best;
}

/* ---- categoría ---- */
function guessCat(n) {
  let best = 'otros', bestAt = Infinity;
  for (const [id, , words] of CATS) for (const w of words) {
    const p = hasWord(n, w);
    if (p >= 0 && p < bestAt) { best = id; bestAt = p; }
  }
  return best;
}

/* ---- descripción ---- */
function cleanDesc(original, amount, cardAt) {
  let s = ' ' + original.replace(/\s+/g, ' ').trim() + ' ';
  // quitar el saludo y la orden
  s = s.replace(/^\s*((oye|hey|ey|oiga|hola|ok|okay|okey)[\s,.!]*)*((mis\s+gastos|app|aplicacion|aplicación)[\s,.!]*)?((agr[eé]ga(me)?|agr[eé]game|an[oó]ta(me)?|ap[uú]nta(me)?|registr[aá](me)?|gu[aá]rda(me)?|pon(me)?|añade|añádeme|anade|apunta)\s*(un\s+gasto\s*(de)?)?[\s,]*)?(que\s+)?((yo\s+)?(compr[eé]|pagu[eé]|gast[eé]|me\s+gast[eé]|fui\s+a\s+comprar|hice\s+una\s+compra\s+de|hice\s+un\s+pago\s+de)\s+)?(en\s+)?/i, ' ');
  const n = norm(s);
  const cuts = [];
  const markers = [/\s(a|en)\s+\d+\s+(meses|mensualidades)\b/i, /\s(a|en)\s+meses\b/i, /\s(con|usando|pagu[eé] con|pagado con)\s+(la|mi|el)?\s*(tarjeta|t\.)?\b/i, /\s(en|con)\s+efectivo\b/i, /\s(por\s+)?(un\s+)?(total|monto|importe)\s+de\b/i, /\s(por|de|fueron|son|costo|costó)\s+\$?\s*\d/i, /\s\$\s*\d/, /\s\d[\d,.]*\s*(pesos|peso|varos|mxn|d[oó]lares|d[oó]lar|usd|dls)\b/i];
  for (const re of markers) { const m = re.exec(s); if (m) cuts.push(m.index); }
  let d = s;
  if (cuts.length) {
    const c = Math.min(...cuts);
    const head = s.slice(0, c).trim();
    if (head.length >= 3) d = head;
    else {
      // la descripción venía al final: "con la BBVA de débito pagué 725 pesos de gasolina"
      const v = /\s(compr[eé]|pagu[eé]|gast[eé])\s/i.exec(s);
      let rest = v ? s.slice(v.index + v[0].length) : s.replace(/\s(con|usando)\s+(la|mi|el)?\s*(tarjeta\s*)?\S+(\s+de\s+(cr[eé]dito|d[eé]bito))?/i, ' ');
      rest = rest.replace(/\s(con|usando)\s+(la|mi|el)?\s*(tarjeta\s*)?\S+(\s+de\s+(cr[eé]dito|d[eé]bito))?.*$/i, ' ')
        .replace(/(por\s+|un\s+total\s+de\s+)?\$?\s*\d[\d,.]*(\s+\d+)*\s*(pesos|peso|varos|mxn|d[oó]lares|usd|dls)?/gi, ' ')
        .replace(/^\s*(de|en|para|por)\s+/i, ' ').trim();
      d = rest;
    }
  }
  d = d.replace(/[\s,.;:]+(y|de|por|con|en|un|una|el|la)\s*$/i, '').replace(/^[\s,.;:]+|[\s,.;:!]+$/g, '').trim();
  d = d.replace(/^(en\s+)?efectivo\s+(de|en|para)\s+/i, '');
  if (d.length > 80) d = d.slice(0, 80).trim();
  return d ? d[0].toUpperCase() + d.slice(1) : '';
}

function parse(text, cards) {
  const original = String(text || '').trim();
  const withDigits = wordsToDigits(original);
  const n = norm(withDigits);
  const amt = findAmount(withDigits);
  const card = findCard(n, cards || []);
  const desc = cleanDesc(withDigits, amt, card && card.at);
  const cat = guessCat(norm(desc) + ' ' + n);
  const mm = n.match(/\b(?:a|en)\s+(\d{1,2})\s+(?:meses|mensualidades)\b/);
  const meses = mm && +mm[1] >= 2 && +mm[1] <= 48 ? +mm[1] : (/\b(?:a|en)\s+meses\b|meses sin intereses/.test(n) ? -1 : 0);
  const abono = /\b(pagu[eé]|abon[eé]|hice\s+un\s+(pago|abono))\s+(a\s+|de\s+)?(la|mi)\s+tarjeta\b|\babono\s+a\s+(la|mi)\s+tarjeta\b|\bpago\s+de\s+(la|mi)\s+tarjeta\b/.test(n);
  const deposito = !abono && /\b(me\s+)?(depositaron|deposite|depositar|deposito|deposite|cayo|cayeron|llego|llegaron|entro|entraron|recibi|me\s+pagaron|me\s+dieron)\b/.test(n) && !/\b(compr[eé]|gast[eé])\b/.test(n);
  const src = /pension/.test(n) ? 'pension' : /sueldo|jubilacion|quincena|nomina/.test(n) ? 'sueldo' : /renta/.test(n) ? 'renta' : /transferencia/.test(n) ? 'transferencia' : /regalo|regalaron/.test(n) ? 'regalo' : /venta|vendi/.test(n) ? 'venta' : /interes/.test(n) ? 'intereses' : '';
  return { amount: amt ? Math.round(amt.v * 100) / 100 : null, cardId: card ? card.id : null, desc, cat, heard: original, cur: /d[oó]lar|\busd\b|\bdls\b/i.test(n) ? 'USD' : '', meses, abono, deposito, src };
}

const api = { BANKS, CATS, parse, norm, wordsToDigits };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MGParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
