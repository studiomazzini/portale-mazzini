/*
 * notifica-segnalazione.cjs — Netlify function (service key: solo lato server)
 *
 * Avvisa lo studio via email quando un condòmino crea una nuova segnalazione.
 * Chiamata dal client subito dopo l'inserimento, passando { id }.
 *   1) verifica che il chiamante sia autenticato;
 *   2) legge la segnalazione (service key) e controlla che l'abbia creata lui;
 *   3) compone e invia l'email allo studio (destinatario: contatti_studio.email,
 *      altrimenti ENV SEGNALAZIONI_EMAIL / NOTIFY_EMAIL, altrimenti l'admin).
 *
 * ENV: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_KEY (o VITE_RESEND_KEY)
 *      (facoltativa) SEGNALAZIONI_EMAIL / NOTIFY_EMAIL — destinatario override
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND = process.env.RESEND_KEY || process.env.VITE_RESEND_KEY || '';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK = 'studiomazzinibo@gmail.com';
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

const escapeHtml = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const okEmail = e => EMAIL_RE.test(e) && !/@noemail\.local$/i.test(e);

function emailHtml({ oggetto, testo, nomeCond, nomePersona, unita, messaggio }) {
  const isFollow = messaggio != null && String(messaggio).trim();
  const corpo = String(isFollow ? messaggio : testo || '').split(/\n+/).filter(Boolean).map(r => `<p>${escapeHtml(r)}</p>`).join('');
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto">
    <h2 style="color:#1f4e79">${isFollow ? 'Nuovo messaggio su una segnalazione' : 'Nuova segnalazione'}</h2>
    <table style="font-size:14px;color:#333;border-collapse:collapse">
      ${nomeCond ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Condominio</td><td><strong>${escapeHtml(nomeCond)}</strong></td></tr>` : ''}
      ${unita != null ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Unità</td><td>${escapeHtml(unita)}</td></tr>` : ''}
      ${nomePersona ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Da</td><td>${escapeHtml(nomePersona)}</td></tr>` : ''}
      ${oggetto ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Oggetto</td><td><strong>${escapeHtml(oggetto)}</strong></td></tr>` : ''}
    </table>
    <div style="margin-top:12px">${corpo || '<p style="color:#8a95a1">(nessun testo)</p>'}</div>
    <p style="font-size:12px;color:#8a95a1;margin-top:18px">Apri il portale per rispondere: https://studiomazzinibo.com</p>
    <p style="font-size:12px;color:#8a95a1">Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { id, messaggio } = JSON.parse(event.body || '{}');
    if (!id) return { statusCode: 400, body: JSON.stringify({ error: 'ID segnalazione mancante.' }) };

    // 1) chi chiama?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };

    // 2) leggi la segnalazione e verifica che l'abbia creata lui
    const sArr = await fetch(`${SB}/rest/v1/segnalazioni_v2?id=eq.${encodeURIComponent(id)}&select=id,oggetto,testo,cod_sta,cod_unita,ac_cod,creato_da`, { headers: H }).then(r => r.json()).catch(() => []);
    const seg = Array.isArray(sArr) && sArr[0];
    if (!seg) return { statusCode: 404, body: JSON.stringify({ error: 'Segnalazione non trovata.' }) };
    if (seg.creato_da && seg.creato_da !== u.id) return { statusCode: 403, body: JSON.stringify({ error: 'Non autorizzato.' }) };

    // 3) arricchimento: nome condominio + nominativo
    let nomeCond = '';
    if (seg.cod_sta != null) {
      const cArr = await fetch(`${SB}/rest/v1/condominii?codice=eq.${Number(seg.cod_sta)}&select=nome`, { headers: H }).then(r => r.json()).catch(() => []);
      nomeCond = (Array.isArray(cArr) && cArr[0] && cArr[0].nome) || '';
    }
    let nomePersona = '';
    if (seg.ac_cod != null) {
      const pArr = await fetch(`${SB}/rest/v1/persone?ac_cod=eq.${Number(seg.ac_cod)}&select=cognome,nome`, { headers: H }).then(r => r.json()).catch(() => []);
      const p = Array.isArray(pArr) && pArr[0];
      if (p) nomePersona = `${p.cognome || ''} ${p.nome || ''}`.trim();
    }

    // destinatario: contatti_studio.email -> ENV -> fallback admin
    let to = '';
    const cfg = await fetch(`${SB}/rest/v1/contatti_studio?id=eq.1&select=email`, { headers: H }).then(r => r.json()).catch(() => []);
    const cfgEmail = (Array.isArray(cfg) && cfg[0] && cfg[0].email || '').trim().toLowerCase();
    for (const cand of [cfgEmail, (process.env.SEGNALAZIONI_EMAIL || '').trim().toLowerCase(), (process.env.NOTIFY_EMAIL || '').trim().toLowerCase(), FALLBACK]) {
      if (okEmail(cand)) { to = cand; break; }
    }
    if (!to) return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 0, note: 'Nessun destinatario configurato.' }) };

    const isFollow = messaggio != null && String(messaggio).trim();
    const subject = `${isFollow ? 'Nuovo messaggio' : 'Nuova segnalazione'}${nomeCond ? ` — ${nomeCond}` : ''}${seg.oggetto ? `: ${seg.oggetto}` : ''}`.slice(0, 180);
    const html = emailHtml({ oggetto: seg.oggetto, testo: seg.testo, nomeCond, nomePersona, unita: seg.cod_unita, messaggio });

    const rr = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Portale Condominiale <portale@studiomazzinibo.com>', to, subject, html }),
    });
    if (!rr.ok) { const t = await rr.text(); return { statusCode: 502, body: JSON.stringify({ error: 'Email non inviata (Resend): ' + t.slice(0, 160) }) }; }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 1, to }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
