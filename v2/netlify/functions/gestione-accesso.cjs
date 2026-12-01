/*
 * gestione-accesso.cjs — Netlify function (service key: solo lato server)
 *
 * Attiva/disattiva l'accesso di una persona al portale.
 * Solo un admin (riga in public.admin) puo' chiamarla.
 *   1) verifica che il chiamante sia admin (dal suo JWT);
 *   2) banna/sbanna l'account auth collegato (login_id);
 *   3) aggiorna il flag public.login.attivo (per mostrarne lo stato).
 *
 * ENV richieste: SUPABASE_URL, SUPABASE_SERVICE_KEY
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { login_id, azione } = JSON.parse(event.body || '{}');
    if (!login_id || !['attiva', 'disattiva'].includes(azione))
      return { statusCode: 400, body: JSON.stringify({ error: 'Parametri non validi.' }) };

    // 1) chi chiama?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };

    // 2) è admin?
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' gestire gli accessi.' }) };

    const attiva = azione === 'attiva';

    // 3) ban/unban dell'account auth
    const upRes = await fetch(`${SB}/auth/v1/admin/users/${login_id}`, {
      method: 'PUT', headers: H, body: JSON.stringify({ ban_duration: attiva ? 'none' : '876000h' }),
    });
    if (!upRes.ok) { const t = await upRes.text(); return { statusCode: 400, body: JSON.stringify({ error: 'Cambio stato account: ' + t.slice(0, 160) }) }; }

    // 4) flag su login (best effort)
    await fetch(`${SB}/rest/v1/login?id=eq.${login_id}`, { method: 'PATCH', headers: H, body: JSON.stringify({ attivo: attiva }) });

    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, attivo: attiva }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
