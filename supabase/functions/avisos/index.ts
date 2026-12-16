// Mis gastos · función "avisos"
// GET  → devuelve la llave pública para que el teléfono se suscriba a los avisos.
// POST → (la llama el Cron una vez al día) manda los avisos de pagos que vencen pronto.
//        Es seguro llamarla de más: cada aviso se manda una sola vez por día.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

function llaveServicio(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try { const m = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); return m.default || Object.values(m)[0] as string; } catch { return ''; }
}
const sb = createClient(Deno.env.get('SUPABASE_URL')!, llaveServicio(), { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function nuevasLlaves() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { pub: b64u(pub), priv: String(jwk.d) };
}
async function llaves() {
  const q = await sb.from('avisos_config').select('pub, priv').eq('id', 1).maybeSingle();
  if (q.error) throw q.error;
  if (q.data) return q.data;
  const k = await nuevasLlaves();
  const u = await sb.from('avisos_config').upsert({ id: 1, ...k }, { onConflict: 'id', ignoreDuplicates: true });
  if (u.error) throw u.error;
  const r = await sb.from('avisos_config').select('pub, priv').eq('id', 1).single();
  if (r.error) throw r.error;
  return r.data;
}

const hoyMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const dias = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const p2 = (n: number) => String(n).padStart(2, '0');
const enMes = (y: number, m: number, d: number) => { const n = new Date(Date.UTC(y, m, 0)).getUTCDate(); return `${y}-${p2(m)}-${p2(Math.min(d, n))}`; };
const pesos = (n: number, c: string) => (c === 'USD' ? 'US' : '') + '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 });

async function enviar() {
  const hoy = hoyMx(), [y, m, d] = hoy.split('-').map(Number);
  const { data: subs } = await sb.from('avisos_disp').select('user_id, endpoint, p256dh, auth');
  if (!subs?.length) return { enviados: 0 };
  const users = [...new Set(subs.map(s => s.user_id))];
  const { data: regs } = await sb.from('registros').select('user_id, id, tipo, datos').in('tipo', ['pendiente', 'tarjeta']).in('user_id', users);
  const k = await llaves();
  webpush.setVapidDetails('mailto:avisos@misgastos.app', k.pub, k.priv);
  let enviados = 0;
  for (const r of regs || []) {
    const x = r.datos || {};
    let fecha = '', nombre = '', monto = 0, cur = 'MXN', avisar = 3;
    if (r.tipo === 'pendiente') { if (x.done || !x.next) continue; fecha = String(x.next); nombre = String(x.name || 'un pago').slice(0, 40); monto = +x.amount || 0; cur = x.cur === 'USD' ? 'USD' : 'MXN'; avisar = Math.min(7, Math.max(1, +x.avisar || 3)); }
    else { if (x.type !== 'credito' || !+x.payDay) continue; fecha = enMes(y, m, +x.payDay); if (fecha < hoy) fecha = enMes(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, +x.payDay); nombre = 'tu tarjeta ' + String(x.nick || x.bank || '').slice(0, 25); }
    const f = dias(hoy, fecha);
    if (!(f === avisar || f === 1 || f === 0)) continue;
    const ref = r.id + ':' + fecha;
    const ins = await sb.from('avisos_enviados').upsert({ user_id: r.user_id, ref, dia: hoy }, { onConflict: 'user_id,ref,dia', ignoreDuplicates: true }).select();
    if (!ins.data?.length) continue; // ya se mandó hoy
    const cuando = f === 0 ? 'Hoy vence' : f === 1 ? 'Mañana vence' : `En ${f} días vence`;
    const body = `${cuando} ${r.tipo === 'pendiente' ? nombre : 'el pago de ' + nombre}${monto ? ' (' + pesos(monto, cur) + ')' : ''}. ¡Que no se te olvide!`;
    for (const s of subs.filter(s => s.user_id === r.user_id)) {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: 'Mis gastos', body, tag: ref }), { TTL: 86400 }); enviados++; }
      catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await sb.from('avisos_disp').delete().eq('endpoint', s.endpoint); }
    }
  }
  await sb.from('avisos_enviados').delete().lt('dia', enMes(y, m, 1)); // limpia registros viejos
  return { enviados };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    if (req.method === 'GET') return json({ key: (await llaves()).pub });
    if (req.method === 'POST') return json(await enviar());
    return json({ error: 'método no permitido' }, 405);
  } catch (e) { console.error('avisos', e); return json({ error: 'no se pudo' }, 500); }
});
