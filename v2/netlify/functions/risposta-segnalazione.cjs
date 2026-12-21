/*
 * risposta-segnalazione.cjs — Netlify function (service key: solo lato server)
 *
 * Invia al condòmino la risposta dello studio a una sua segnalazione.
 * Chiamata dall'admin dal portale dopo aver salvato la risposta, con { id }.
 *   1) verifica che il chiamante sia admin;
 *   2) legge la segnalazione (service key);
 *   3) ricava l'email del condòmino (ac_cod -> persone.email, altrimenti
 *      l'email dell'account auth che l'ha creata);
 *   4) invia l'email con la risposta via Resend.
 *
 * ENV: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_KEY (o VITE_RESEND_KEY)
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND = process.env.RESEND_KEY || process.env.VITE_RESEND_KEY || '';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

const escapeHtml = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const okEmail = e => EMAIL_RE.test(e) && !/@noemail\.local$/i.test(e);

function emailHtml({ oggetto, testo, risposta, nomeCond, nome }) {
  const rsp = String(risposta || '').split(/\n+/).filter(Boolean).map(r => `<p>${escapeHtml(r)}</p>`).join('');
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto">
    <h2 style="color:#1f4e79">Risposta dello studio${nomeCond ? ` — ${escapeHtml(nomeCond)}` : ''}</h2>
    <p>Gentile ${escapeHtml(nome || 'condòmino')},</p>
    <p>in merito alla sua segnalazione${oggetto ? ` «${escapeHtml(oggetto)}»` : ''}, lo Studio Mazzini le comunica:</p>
    <div style="background:#f4f6f8;border-radius:10px;padding:12px 14px;margin:12px 0">${rsp || '<p>(nessun testo)</p>'}</div>
    ${testo ? `<p style="font-size:12px;color:#8a95a1">La sua segnalazione: ${escapeHtml(String(testo).slice(0, 300))}</p>` : ''}
    <p style="font-size:12px;color:#8a95a1;margin-top:18px">Può consultare la segnalazione nel portale: https://studiomazzinibo.com</p>
    <p style="font-size:12px;color:#8a95a1">Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { id, testo } = JSON.parse(event.body || '{}');
    if (!id) return { statusCode: 400, body: JSON.stringify({ error: 'ID segnalazione mancante.' }) };

    // 1) admin?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' inviare le risposte.' }) };

    // 2) segnalazione
    const sArr = await fetch(`${SB}/rest/v1/segnalazioni_v2?id=eq.${encodeURIComponent(id)}&select=id,oggetto,testo,risposta,cod_sta,ac_cod,creato_da`, { headers: H }).then(r => r.json()).catch(() => []);
    const seg = Array.isArray(sArr) && sArr[0];
    if (!seg) return { statusCode: 404, body: JSON.stringify({ error: 'Segnalazione non trovata.' }) };
    // corpo della risposta: il messaggio appena scritto (se passato), altrimenti il campo legacy
    const corpo = (testo != null && String(testo).trim()) ? String(testo) : String(seg.risposta || '');
    if (!corpo.trim()) return { statusCode: 400, body: JSON.stringify({ error: 'Nessuna risposta da inviare.' }) };

    // 3) destinatario (condòmino) + nome + condominio
    let to = '', nome = '';
    if (seg.ac_cod != null) {
      const pArr = await fetch(`${SB}/rest/v1/persone?ac_cod=eq.${Number(seg.ac_cod)}&select=cognome,nome,email`, { headers: H }).then(r => r.json()).catch(() => []);
      const p = Array.isArray(pArr) && pArr[0];
      if (p) { nome = `${p.cognome || ''} ${p.nome || ''}`.trim(); const e = (p.email || '').trim().toLowerCase(); if (okEmail(e)) to = e; }
    }
    if (!to && seg.creato_da) {
      const au = await fetch(`${SB}/auth/v1/admin/users/${seg.creato_da}`, { headers: H }).then(r => r.json()).catch(() => null);
      const e = (au && au.email || '').trim().toLowerCase();
      if (okEmail(e)) to = e;
    }
    if (!to) return { statusCode: 400, body: JSON.stringify({ error: 'Il condòmino non ha un\'email valida: impossibile inviare la risposta.' }) };

    let nomeCond = '';
    if (seg.cod_sta != null) {
      const cArr = await fetch(`${SB}/rest/v1/condominii?codice=eq.${Number(seg.cod_sta)}&select=nome`, { headers: H }).then(r => r.json()).catch(() => []);
      nomeCond = (Array.isArray(cArr) && cArr[0] && cArr[0].nome) || '';
    }

    const subject = `Risposta alla tua segnalazione${seg.oggetto ? `: ${seg.oggetto}` : ''}`.slice(0, 180);
    const html = emailHtml({ oggetto: seg.oggetto, testo: seg.testo, risposta: corpo, nomeCond, nome });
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
