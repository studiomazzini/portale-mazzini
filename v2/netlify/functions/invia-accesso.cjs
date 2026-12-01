/*
 * invia-accesso.cjs — Netlify function (service key: solo lato server)
 *
 * Invia a un condòmino il link per impostare la password e accedere.
 * Solo un admin (riga in public.admin) puo' chiamarla.
 *   1) verifica che il chiamante sia admin (dal suo JWT);
 *   2) aggiorna l'email dell'account auth collegato alla persona (ac_cod -> login_id);
 *   3) genera un link di recupero (type recovery) verso imposta-password.html;
 *   4) lo invia via Resend; aggiorna persone.email.
 *
 * ENV richieste (Netlify / .env per `netlify dev`):
 *   SUPABASE_URL, SUPABASE_SERVICE_KEY, VITE_RESEND_KEY
 *   (facoltativa) PORTAL_RESET_URL  — usata se il client non passa redirectTo
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND = process.env.RESEND_KEY || process.env.VITE_RESEND_KEY || '';  // RESEND_KEY: nome corretto (non VITE_, resta lato server)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

function emailHtml(nome, link) {
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
    <h2 style="color:#1f4e79">Accesso al portale condomini</h2>
    <p>Gentile ${nome || 'condòmino'},</p>
    <p>lo Studio Mazzini le ha attivato l'accesso al portale. Per impostare la password e accedere:</p>
    <p style="text-align:center;margin:28px 0">
      <a href="${link}" style="background:#1f4e79;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">Imposta la password</a></p>
    <p style="font-size:12px;color:#8a95a1">Se il pulsante non funziona, copi questo indirizzo:<br>${link}</p>
    <p style="font-size:12px;color:#8a95a1">Studio Amministrazioni Immobiliari Mazzini</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / VITE_RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { ac_cod, email, redirectTo } = JSON.parse(event.body || '{}');

    // 1) chi chiama? (verifica il JWT tramite Supabase)
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };

    // 2) è admin?
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' inviare gli accessi.' }) };

    // 3) persona + account collegato
    const pRes = await fetch(`${SB}/rest/v1/persone?ac_cod=eq.${Number(ac_cod)}&select=ac_cod,cognome,nome,email,login_id`, { headers: H });
    const pArr = await pRes.json().catch(() => []);
    const persona = pArr && pArr[0];
    if (!persona) return { statusCode: 404, body: JSON.stringify({ error: 'Persona non trovata.' }) };
    if (!persona.login_id) return { statusCode: 400, body: JSON.stringify({ error: 'La persona non ha ancora un login (lancia v2-login).' }) };

    const target = (email || persona.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(target) || /@noemail\.local$/i.test(target))
      return { statusCode: 400, body: JSON.stringify({ error: 'Email di destinazione mancante o non valida. Inseriscine una.' }) };

    // 4) aggiorna l'email dell'account auth (puo' fallire se usata da un altro account)
    const upRes = await fetch(`${SB}/auth/v1/admin/users/${persona.login_id}`, { method: 'PUT', headers: H, body: JSON.stringify({ email: target, email_confirm: true }) });
    if (!upRes.ok) {
      const t = await upRes.text();
      if (/registered|already|duplicate/i.test(t)) return { statusCode: 409, body: JSON.stringify({ error: 'Questa email e\' gia\' usata da un altro account. Caso multi-posizione da gestire a mano.' }) };
      return { statusCode: 400, body: JSON.stringify({ error: 'Aggiornamento email account: ' + t.slice(0, 160) }) };
    }

    // 5) link di recupero / primo accesso
    const glRes = await fetch(`${SB}/auth/v1/admin/generate_link`, { method: 'POST', headers: H, body: JSON.stringify({ type: 'recovery', email: target, redirect_to: redirectTo || process.env.PORTAL_RESET_URL || '' }) });
    const gl = await glRes.json().catch(() => null);
    const link = gl && (gl.action_link || (gl.properties && gl.properties.action_link));
    if (!glRes.ok || !link) return { statusCode: 400, body: JSON.stringify({ error: 'Generazione link fallita: ' + JSON.stringify(gl).slice(0, 160) }) };

    // 6) aggiorna persone.email
    await fetch(`${SB}/rest/v1/persone?ac_cod=eq.${Number(ac_cod)}`, { method: 'PATCH', headers: H, body: JSON.stringify({ email: target }) });

    // 7) invia via Resend
    const rRes = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Portale Condominiale <portale@studiomazzinibo.com>', to: target, subject: 'Accesso al portale condomini — Studio Mazzini', html: emailHtml(`${persona.cognome || ''} ${persona.nome || ''}`.trim(), link) }),
    });
    if (!rRes.ok) {
      const t = await rRes.text();
      return { statusCode: 502, body: JSON.stringify({ error: 'Email non inviata (Resend): ' + t.slice(0, 160) + ' — link generato: ' + link }) };
    }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, email: target }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
