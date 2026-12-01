/*
 * promemoria-rata.cjs — Netlify function (service key: solo lato server)
 *
 * Invia un promemoria email ai condòmini con una quota aperta su una rata.
 * Solo un admin puo' chiamarla.
 *   - destinatari: occupazioni ATTIVE con importo > 0 e non "pagata";
 *   - salta chi non ha email o è già stato avvisato (a meno di reinvia=true);
 *   - segna rate_occupazione.promemoria_inviato dopo l'invio.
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

function emailHtml(nome, nomeCond, numRata, scadenza, importo) {
  const d = scadenza ? new Date(scadenza).toLocaleDateString('it-IT') : '';
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto">
    <h2 style="color:#1f4e79">Promemoria rata condominiale</h2>
    <p>Gentile ${nome || 'condòmino'},</p>
    <p>le ricordiamo che è in scadenza${d ? ` il <strong>${d}</strong>` : ''} la rata n. <strong>${numRata}</strong>${nomeCond ? ` del condominio <strong>${nomeCond}</strong>` : ''}${importo != null ? ` di importo <strong>EUR ${eur(importo)}</strong>` : ''}.</p>
    <p>Cordiali saluti,<br>Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { cod_sta, cod_gestione, num_rata, reinvia } = JSON.parse(event.body || '{}');
    if (cod_sta == null || cod_gestione == null || num_rata == null)
      return { statusCode: 400, body: JSON.stringify({ error: 'Parametri rata mancanti.' }) };

    // admin?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };
    const aRes = await fetch(`${SB}/rest/v1/admin?user_id=eq.${u.id}&select=user_id`, { headers: H });
    const adm = await aRes.json().catch(() => []);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' inviare i promemoria.' }) };

    const S = Number(cod_sta), G = Number(cod_gestione), N = Number(num_rata);
    const q = `cod_sta=eq.${S}&cod_gestione=eq.${G}&num_rata=eq.${N}`;

    const [rataArr, condArr, quoteArr] = await Promise.all([
      fetch(`${SB}/rest/v1/rate?${q}&select=scadenza,descrizione`, { headers: H }).then(r => r.json()).catch(() => []),
      fetch(`${SB}/rest/v1/condominii?codice=eq.${S}&select=nome`, { headers: H }).then(r => r.json()).catch(() => []),
      fetch(`${SB}/rest/v1/rate_occupazione?${q}&select=cod_unita,c_cod,importo,stato_manuale,promemoria_inviato`, { headers: H }).then(r => r.json()).catch(() => []),
    ]);
    const rata = (Array.isArray(rataArr) && rataArr[0]) || {};
    const nomeCond = (Array.isArray(condArr) && condArr[0] && condArr[0].nome) || '';
    const dovute = (Array.isArray(quoteArr) ? quoteArr : []).filter(x => Number(x.importo) > 0 && String(x.stato_manuale || '') !== 'pagata');
    if (!dovute.length) return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 0, gia: 0, senza_email: 0 }) };

    // occupazioni attive -> ac_cod
    const occ = await fetch(`${SB}/rest/v1/occupazioni?cod_sta=eq.${S}&cod_gestione=eq.${G}&select=cod_unita,c_cod,ac_cod,attivo`, { headers: H }).then(r => r.json()).catch(() => []);
    const occMap = new Map((Array.isArray(occ) ? occ : []).map(o => [`${o.cod_unita}|${o.c_cod}`, o]));

    const acs = [...new Set(dovute.map(x => { const o = occMap.get(`${x.cod_unita}|${x.c_cod}`); return o && o.attivo ? o.ac_cod : null; }).filter(v => v != null))];
    let pMap = new Map();
    if (acs.length) {
      const pers = await fetch(`${SB}/rest/v1/persone?ac_cod=in.(${acs.join(',')})&select=ac_cod,cognome,nome,email`, { headers: H }).then(r => r.json()).catch(() => []);
      pMap = new Map((Array.isArray(pers) ? pers : []).map(p => [p.ac_cod, p]));
    }

    let sent = 0, gia = 0, senza = 0;
    for (const x of dovute) {
      const o = occMap.get(`${x.cod_unita}|${x.c_cod}`);
      if (!o || !o.attivo) continue;
      const p = pMap.get(o.ac_cod);
      const email = ((p && p.email) || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email) || /@noemail\.local$/i.test(email)) { senza++; continue; }
      if (x.promemoria_inviato && !reinvia) { gia++; continue; }
      const rr = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Portale Condominiale <portale@studiomazzinibo.com>', to: email,
          subject: `Promemoria rata ${N}${nomeCond ? ` — ${nomeCond}` : ''}`,
          html: emailHtml(`${p.cognome || ''} ${p.nome || ''}`.trim(), nomeCond, N, rata.scadenza, x.importo),
        }),
      });
      if (rr.ok) {
        sent++;
        await fetch(`${SB}/rest/v1/rate_occupazione?cod_sta=eq.${S}&cod_gestione=eq.${G}&cod_unita=eq.${x.cod_unita}&c_cod=eq.${x.c_cod}&num_rata=eq.${N}`,
          { method: 'PATCH', headers: H, body: JSON.stringify({ promemoria_inviato: new Date().toISOString() }) });
      }
    }
    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent, gia, senza_email: senza }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
