/*
 * sollecito-pagamento.cjs — Netlify function (service key: solo lato server)
 *
 * Invia un sollecito di pagamento al condòmino moroso di una posizione.
 * Solo un admin puo' chiamarla. L'importo NON arriva dal client: viene
 * ricalcolato lato server dalla vista v_occupazione_saldo.
 *
 * ENV: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_KEY (o VITE_RESEND_KEY)
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND = process.env.RESEND_KEY || process.env.VITE_RESEND_KEY || '';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

const eur = n => Number(n).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function emailHtml(nome, nomeCond, importo) {
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
    <h2 style="color:#8a1538">Sollecito di pagamento</h2>
    <p>Gentile ${nome || 'condòmino'},</p>
    <p>dai nostri riscontri contabili risulta a Suo carico un importo scaduto di
       <strong>EUR ${eur(importo)}</strong>${nomeCond ? ` relativo al condominio <strong>${nomeCond}</strong>` : ''}.</p>
    <p>La invitiamo cortesemente a provvedere al saldo nel più breve tempo possibile.
       Qualora avesse già effettuato il pagamento, consideri questa comunicazione come non avvenuta.</p>
    <p>Per ogni chiarimento lo Studio resta a disposizione.</p>
    <p>Cordiali saluti,<br>Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { cod_sta, cod_gestione, cod_unita, c_cod } = JSON.parse(event.body || '{}');
    if ([cod_sta, cod_gestione, cod_unita, c_cod].some(v => v == null))
      return { statusCode: 400, body: JSON.stringify({ error: 'Parametri posizione mancanti.' }) };

    // admin?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' inviare i solleciti.' }) };

    const S = Number(cod_sta), G = Number(cod_gestione), Uq = Number(cod_unita), C = Number(c_cod);
    const flt = `cod_sta=eq.${S}&cod_gestione=eq.${G}&cod_unita=eq.${Uq}&c_cod=eq.${C}`;

    // saldo autorevole dalla vista
    const sRes = await fetch(`${SB}/rest/v1/v_occupazione_saldo?${flt}&select=ac_cod,dovuto,versato,saldo`, { headers: H });
    const sArr = await sRes.json().catch(() => []);
    const pos = Array.isArray(sArr) && sArr[0];
    if (!pos) return { statusCode: 404, body: JSON.stringify({ error: 'Posizione non trovata.' }) };
    const saldo = Number(pos.saldo) || 0;
    if (saldo <= 0.005) return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ skipped: true, msg: 'La posizione è in regola.' }) };

    // persona + email
    const pRes = await fetch(`${SB}/rest/v1/persone?ac_cod=eq.${Number(pos.ac_cod)}&select=cognome,nome,email`, { headers: H });
    const persona = (await pRes.json().catch(() => []))[0] || {};
    const email = (persona.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email) || /@noemail\.local$/i.test(email))
      return { statusCode: 400, body: JSON.stringify({ error: 'Nessuna email valida per questo condòmino.' }) };

    // nome condominio
    const cRes = await fetch(`${SB}/rest/v1/condominii?codice=eq.${S}&select=nome`, { headers: H });
    const nomeCond = ((await cRes.json().catch(() => []))[0] || {}).nome || '';

    // invio
    const rr = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Portale Condominiale <portale@studiomazzinibo.com>', to: email,
        subject: `Sollecito di pagamento${nomeCond ? ` — ${nomeCond}` : ''}`,
        html: emailHtml(`${persona.cognome || ''} ${persona.nome || ''}`.trim(), nomeCond, saldo),
      }),
    });
    if (!rr.ok) { const t = await rr.text(); return { statusCode: 502, body: JSON.stringify({ error: 'Email non inviata (Resend): ' + t.slice(0, 160) }) }; }

    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, email, importo: saldo }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
