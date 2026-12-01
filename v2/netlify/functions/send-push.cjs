/*
 * send-push.cjs — Netlify function: invia notifiche push (web-push + VAPID).
 * Solo admin. Destinatari: i condòmini di uno stabile (cod_sta) oppure tutti.
 *
 * ENV: SUPABASE_URL, SUPABASE_SERVICE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
 */
'use strict';
const webpush = require('web-push');

const SB = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_SERVICE_KEY || '';
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

async function get(p) { const r = await fetch(`${SB}${p}`, { headers: H }); return r.ok ? r.json() : []; }

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !process.env.VAPID_PRIVATE_KEY) return { statusCode: 500, body: JSON.stringify({ error: 'Config server incompleta (SUPABASE / VAPID).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const adm = await get(`/rest/v1/admin?user_id=eq.${u.id}&select=user_id`);
    if (!adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo admin.' }) };

    const { cod_sta, userIds, title, body, url } = JSON.parse(event.body || '{}');

    // destinatari -> insieme di login_id (= user_id delle subscription)
    let ids = Array.isArray(userIds) ? userIds.slice() : [];
    if (cod_sta != null) {
      const occ = await get(`/rest/v1/occupazioni?attivo=eq.true&cod_sta=eq.${Number(cod_sta)}&select=ac_cod`);
      const acs = [...new Set(occ.map(o => o.ac_cod))];
      for (let i = 0; i < acs.length; i += 200) {
        const per = await get(`/rest/v1/persone?ac_cod=in.(${acs.slice(i, i + 200).join(',')})&select=login_id`);
        ids = ids.concat(per.map(p => p.login_id).filter(Boolean));
      }
    }
    ids = [...new Set(ids.filter(Boolean))];

    // subscription: per gli id scelti, oppure TUTTE se avviso globale (cod_sta null e nessun id)
    let subs = [];
    if (ids.length) {
      for (let i = 0; i < ids.length; i += 100) {
        const inList = ids.slice(i, i + 100).map(x => `"${x}"`).join(',');
        subs = subs.concat(await get(`/rest/v1/push_subscriptions?user_id=in.(${inList})&select=*`));
      }
    } else if (cod_sta == null && !(Array.isArray(userIds) && userIds.length)) {
      subs = await get('/rest/v1/push_subscriptions?select=*');
    }
    if (!subs.length) return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 0, removed: 0 }) };

    webpush.setVapidDetails('mailto:studiomazzinibo@gmail.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const payload = JSON.stringify({ title: title || 'Portale Mazzini', body: body || '', url: url || '/' });

    let sent = 0; const gone = [];
    await Promise.all(subs.map(async (s) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); sent++; }
      catch (err) { if (err.statusCode === 404 || err.statusCode === 410) gone.push(s.endpoint); }
    }));
    for (const ep of gone) await fetch(`${SB}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(ep)}`, { method: 'DELETE', headers: H });

    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent, removed: gone.length }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
