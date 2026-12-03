/*
 * stato-accessi.cjs — Netlify function (service key: solo lato server)
 *
 * Restituisce lo stato REALE di accesso degli account auth indicati.
 * Serve perche' `persone.login_id` viene assegnato in massa (pre-provisioning):
 * la sola presenza di un login NON significa che la persona sia stata invitata
 * o abbia mai effettuato l'accesso. Il segnale vero e' `last_sign_in_at`.
 * Solo un admin (riga in public.admin) puo' chiamarla.
 *
 * Body: { login_ids: [uuid, ...] }  (max ~500 per chiamata)
 * Risposta: { stati: { <login_id>: { entrato: bool, invitato: bool } } }
 *   - entrato  = l'account ha almeno un accesso (last_sign_in_at valorizzato)
 *   - invitato = l'email dell'account e' reale (non @noemail.local placeholder)
 *
 * ENV richieste: SUPABASE_URL, SUPABASE_SERVICE_KEY
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };
const CONC = 10;

async function statoUtente(id) {
  try {
    const r = await fetch(`${SB}/auth/v1/admin/users/${id}`, { headers: H });
    if (!r.ok) return { entrato: false, invitato: false };
    const u = await r.json();
    const email = (u && u.email) || '';
    return {
      entrato: !!(u && u.last_sign_in_at),
      invitato: !!email && !/@noemail\.local$/i.test(email),
    };
  } catch { return { entrato: false, invitato: false }; }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { login_ids } = JSON.parse(event.body || '{}');
    const ids = Array.isArray(login_ids) ? [...new Set(login_ids.filter(Boolean))].slice(0, 500) : [];

    // 1) chi chiama?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };

    // 2) è admin?
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' leggere lo stato accessi.' }) };

    // 3) stato per ogni login_id (a blocchi)
    const stati = {};
    for (let i = 0; i < ids.length; i += CONC) {
      const blocco = ids.slice(i, i + CONC);
      const res = await Promise.all(blocco.map(statoUtente));
      blocco.forEach((id, j) => { stati[id] = res[j]; });
    }

    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stati }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
