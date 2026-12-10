/*
 * notifica-gruppo.cjs — Netlify function (service key: solo lato server)
 *
 * Invio MANUALE di una email ai membri di un gruppo di documenti riservati.
 * Nessun automatismo: parte solo quando l'admin la chiama (con { gruppo_id }).
 * Solo un admin puo' usarla.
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

function emailHtml(nomeGruppo, messaggio) {
  const corpo = String(messaggio || '').split(/\n+/).filter(Boolean).map(r => `<p>${escapeHtml(r)}</p>`).join('');
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
    <h2 style="color:#1f4e79">Studio Mazzini${nomeGruppo ? ` — ${escapeHtml(nomeGruppo)}` : ''}</h2>
    ${corpo}
    <p style="font-size:12px;color:#8a95a1">Portale condominiale: https://studiomazzinibo.com</p>
    <p style="font-size:12px;color:#8a95a1">Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { gruppo_id, oggetto, messaggio } = JSON.parse(event.body || '{}');
    if (gruppo_id == null || !String(messaggio || '').trim())
      return { statusCode: 400, body: JSON.stringify({ error: 'Gruppo o messaggio mancante.' }) };

    // admin?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' inviare le notifiche.' }) };

    const G = Number(gruppo_id);

    // nome gruppo
    const gArr = await fetch(`${SB}/rest/v1/documenti_gruppi?id=eq.${G}&select=nome`, { headers: H }).then(r => r.json()).catch(() => []);
    const nomeGruppo = (Array.isArray(gArr) && gArr[0] && gArr[0].nome) || '';

    // membri -> ac_cod
    const membri = await fetch(`${SB}/rest/v1/documenti_gruppi_membri?gruppo_id=eq.${G}&select=ac_cod`, { headers: H }).then(r => r.json()).catch(() => []);
    const acs = [...new Set((Array.isArray(membri) ? membri : []).map(m => m.ac_cod).filter(x => x != null))];
    if (!acs.length) return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 0, destinatari: 0, falliti: 0 }) };

    // email uniche e valide
    const emails = new Set();
    for (let i = 0; i < acs.length; i += 200) {
      const chunk = acs.slice(i, i + 200);
      const pers = await fetch(`${SB}/rest/v1/persone?ac_cod=in.(${chunk.join(',')})&select=email`, { headers: H }).then(r => r.json()).catch(() => []);
      for (const p of (Array.isArray(pers) ? pers : [])) {
        const e = (p.email || '').trim().toLowerCase();
        if (okEmail(e)) emails.add(e);
      }
    }

    const lista = [...emails];
    const html = emailHtml(nomeGruppo, messaggio);
    const subject = (oggetto && String(oggetto).trim()) || `Comunicazione — ${nomeGruppo || 'Studio Mazzini'}`;
    let sent = 0, fail = 0;
    for (const to of lista) {
      const rr = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Portale Condominiale <portale@studiomazzinibo.com>', to, subject, html }),
      });
      if (rr.ok) sent++; else fail++;
    }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent, falliti: fail, destinatari: lista.length }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
