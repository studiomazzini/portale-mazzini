/*
 * apri-intervento.cjs — Netlify function (service key: solo lato server)
 *
 * Invia al fornitore l'email di apertura intervento. Il fornitore NON accede al
 * portale: riceve condominio, referente, descrizione e allegati, e risponde via
 * email (reply-to = studio). Chiamata dall'admin con { id }.
 *   1) verifica che il chiamante sia admin;
 *   2) legge intervento + fornitore + condominio + referente + allegati;
 *   3) scarica gli allegati dallo Storage e li allega (fino a un limite), oltre
 *      il limite inserisce un link di download firmato;
 *   4) invia via Resend; aggiorna email_inviata_il.
 *
 * ENV: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_KEY (o VITE_RESEND_KEY)
 */
'use strict';

const SB = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SRV = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND = process.env.RESEND_KEY || process.env.VITE_RESEND_KEY || '';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK = 'studiomazzinibo@gmail.com';
const H = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };
const MAX_ATTACH = 20 * 1024 * 1024;   // ~20 MB complessivi come allegati; oltre -> link

const escapeHtml = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const okEmail = e => EMAIL_RE.test(e) && !/@noemail\.local$/i.test(e);
const sb = (p) => fetch(`${SB}/rest/v1/${p}`, { headers: H }).then(r => r.json()).catch(() => []);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  if (!SB || !SRV || !RESEND) return { statusCode: 500, body: JSON.stringify({ error: 'Configurazione server incompleta (SUPABASE_URL / SUPABASE_SERVICE_KEY / RESEND_KEY).' }) };
  try {
    const jwt = (event.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!jwt) return { statusCode: 401, body: JSON.stringify({ error: 'Non autenticato.' }) };
    const { id } = JSON.parse(event.body || '{}');
    if (id == null) return { statusCode: 400, body: JSON.stringify({ error: 'ID intervento mancante.' }) };

    // admin?
    const uRes = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRV, Authorization: `Bearer ${jwt}` } });
    const u = await uRes.json().catch(() => null);
    if (!uRes.ok || !u || !u.id) return { statusCode: 401, body: JSON.stringify({ error: 'Sessione non valida.' }) };
    const adm = await sb(`admin?user_id=eq.${u.id}&select=user_id`);
    if (!Array.isArray(adm) || !adm.length) return { statusCode: 403, body: JSON.stringify({ error: 'Solo un amministratore puo\' aprire gli interventi.' }) };

    const I = Number(id);
    const iArr = await sb(`interventi?id=eq.${I}&select=id,fornitore_id,cod_sta,referente_ac_cod,oggetto,descrizione`);
    const it = Array.isArray(iArr) && iArr[0];
    if (!it) return { statusCode: 404, body: JSON.stringify({ error: 'Intervento non trovato.' }) };

    // fornitore
    let forn = null;
    if (it.fornitore_id != null) {
      const fArr = await sb(`fornitori?id=eq.${Number(it.fornitore_id)}&select=nome,categoria,email`);
      forn = Array.isArray(fArr) && fArr[0];
    }
    const to = (forn && (forn.email || '').trim().toLowerCase()) || '';
    if (!okEmail(to)) return { statusCode: 400, body: JSON.stringify({ error: 'Il fornitore non ha un indirizzo email valido.' }) };

    // condominio (condominii.codice è testo = cod_sta)
    let cond = null;
    const cArr = await sb(`condominii?codice=eq.${encodeURIComponent(String(it.cod_sta))}&select=nome,via,cap,localita,citta`);
    cond = Array.isArray(cArr) && cArr[0] || null;
    const indirizzo = cond ? [cond.via, [cond.cap, cond.localita || cond.citta].filter(Boolean).join(' ')].filter(Boolean).join(' - ') : '';

    // referente
    let refNome = '', refTel = '', refMail = '';
    if (it.referente_ac_cod != null) {
      const pArr = await sb(`persone?ac_cod=eq.${Number(it.referente_ac_cod)}&select=cognome,nome,email,cell,tel`);
      const p = Array.isArray(pArr) && pArr[0];
      if (p) { refNome = `${p.cognome || ''} ${p.nome || ''}`.trim(); refTel = (p.cell || p.tel || '').trim(); refMail = (p.email || '').trim(); }
    }

    // destinatario studio per reply-to
    let studio = '';
    const cfg = await sb(`contatti_studio?id=eq.1&select=email`);
    const cfgEmail = (Array.isArray(cfg) && cfg[0] && cfg[0].email || '').trim().toLowerCase();
    studio = okEmail(cfgEmail) ? cfgEmail : FALLBACK;

    // allegati
    const aArr = await sb(`interventi_allegati?intervento_id=eq.${I}&select=path,nome`);
    const allegati = Array.isArray(aArr) ? aArr : [];
    const attachments = [];
    const linkHtml = [];
    let tot = 0;
    for (const a of allegati) {
      // prova a scaricare per allegare; se troppo grande o fallisce, metti un link firmato
      let attached = false;
      try {
        const r = await fetch(`${SB}/storage/v1/object/interventi/${a.path.split('/').map(encodeURIComponent).join('/')}`, { headers: { apikey: SRV, Authorization: `Bearer ${SRV}` } });
        if (r.ok) {
          const ab = await r.arrayBuffer();
          if (tot + ab.byteLength <= MAX_ATTACH) {
            attachments.push({ filename: a.nome || a.path.split('/').pop(), content: Buffer.from(ab).toString('base64') });
            tot += ab.byteLength; attached = true;
          }
        }
      } catch { /* vai al link */ }
      if (!attached) {
        try {
          const sr = await fetch(`${SB}/storage/v1/object/sign/interventi/${a.path.split('/').map(encodeURIComponent).join('/')}`, {
            method: 'POST', headers: H, body: JSON.stringify({ expiresIn: 1209600 }),
          });
          const sj = await sr.json().catch(() => null);
          if (sj && sj.signedURL) linkHtml.push(`<li><a href="${SB}/storage/v1${sj.signedURL}">${escapeHtml(a.nome || 'allegato')}</a></li>`);
        } catch { /* ignora */ }
      }
    }

    const descr = String(it.descrizione || '').split(/\n+/).filter(Boolean).map(r => `<p>${escapeHtml(r)}</p>`).join('');
    const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto">
      <h2 style="color:#1f4e79">Richiesta di intervento${forn && forn.categoria ? ` — ${escapeHtml(forn.categoria)}` : ''}</h2>
      <table style="font-size:14px;color:#333;border-collapse:collapse">
        ${cond && cond.nome ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Condominio</td><td><strong>${escapeHtml(cond.nome)}</strong></td></tr>` : ''}
        ${indirizzo ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Indirizzo</td><td>${escapeHtml(indirizzo)}</td></tr>` : ''}
        ${it.oggetto ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Oggetto</td><td><strong>${escapeHtml(it.oggetto)}</strong></td></tr>` : ''}
        ${refNome ? `<tr><td style="color:#8a95a1;padding:2px 10px 2px 0">Referente</td><td>${escapeHtml(refNome)}${refTel ? ` — ${escapeHtml(refTel)}` : ''}${refMail ? ` — ${escapeHtml(refMail)}` : ''}</td></tr>` : ''}
      </table>
      <div style="margin-top:12px">${descr || '<p style="color:#8a95a1">(nessuna descrizione)</p>'}</div>
      ${linkHtml.length ? `<p style="font-size:13px;margin-top:12px">Allegati (link):</p><ul style="font-size:13px">${linkHtml.join('')}</ul>` : ''}
      <p style="font-size:12px;color:#8a95a1;margin-top:18px">Per rispondere, risponda pure a questa email: arriverà direttamente allo Studio.</p>
      <p style="font-size:12px;color:#8a95a1">Studio Amministrazioni Immobiliari Mazzini &amp; C.</p></div>`;

    const subject = `Richiesta intervento${cond && cond.nome ? ` — ${cond.nome}` : ''}${it.oggetto ? `: ${it.oggetto}` : ''}`.slice(0, 180);
    const payload = { from: 'Portale Condominiale <portale@studiomazzinibo.com>', to, reply_to: studio, subject, html };
    if (attachments.length) payload.attachments = attachments;

    const rr = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!rr.ok) { const t = await rr.text(); return { statusCode: 502, body: JSON.stringify({ error: 'Email non inviata (Resend): ' + t.slice(0, 180) }) }; }

    await fetch(`${SB}/rest/v1/interventi?id=eq.${I}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ email_inviata_il: new Date().toISOString() }) }).catch(() => {});

    return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sent: 1, to, allegati: attachments.length, link: linkHtml.length }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message || String(e) }) };
  }
};
