import { supabase } from './supabase.js'
import { keyOcc } from './util.js'

function must({ data, error }) { if (error) throw new Error(error.message); return data || [] }

// Scarica TUTTE le righe aggirando il limite di 1000 righe di PostgREST.
// `build` deve restituire una NUOVA query Supabase a ogni chiamata.
async function selectAllQ(build) {
  const PAGE = 1000
  let out = [], from = 0
  for (;;) {
    const rows = must(await build().range(from, from + PAGE - 1))
    out = out.concat(rows)
    if (rows.length < PAGE) break
    from += PAGE
  }
  return out
}

// Mappa codice stabile -> nome condominio. Con `stas` carica SOLO quei stabili:
// così il condòmino riceve i nomi dei propri stabili, mai l'anagrafica completa.
async function mappaCondominii(stas) {
  let q = supabase.from('condominii').select('codice, nome')
  if (stas && stas.length) q = q.in('codice', stas)
  const rows = must(await q)
  const m = new Map()
  for (const c of rows) m.set(String(c.codice), c.nome)
  return m
}

// Arricchisce le righe-saldo con unità, nome condominio e nominativo persona.
// Carica SOLO le persone e le unità referenziate da `saldi` (evita il limite di
// 1000 righe di default di Supabase, che lasciava alcuni nominativi vuoti).
async function arricchisci(saldi) {
  const acs = [...new Set(saldi.map(s => s.ac_cod).filter(x => x != null))]
  const stas = [...new Set(saldi.map(s => s.cod_sta).filter(x => x != null))]
  const [unita, persone, condMap] = await Promise.all([
    stas.length ? must(await supabase.from('unita').select('cod_sta, cod_gestione, cod_unita, interno, descrizione').in('cod_sta', stas)) : [],
    acs.length ? must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs)) : [],
    mappaCondominii(stas),
  ])
  const uMap = new Map(unita.map(u => [`${u.cod_sta}|${u.cod_gestione}|${u.cod_unita}`, u]))
  const pMap = new Map(persone.map(p => [p.ac_cod, p]))
  return saldi.map(s => ({
    ...s,
    key: keyOcc(s),
    condominio: condMap.get(String(s.cod_sta)) || `Stabile ${s.cod_sta}`,
    unita: uMap.get(`${s.cod_sta}|${s.cod_gestione}|${s.cod_unita}`) || null,
    persona: pMap.get(s.ac_cod) || null,
  }))
}

// Le posizioni del condòmino loggato (la RLS restituisce già solo le sue,
// più — opzione B — gli inquilini delle sue unità).
// Non usiamo la vista globale v_occupazione_saldo: aggrega TUTTE le rate e i
// versamenti del DB applicando la RLS riga-per-riga, lentissimo per il condòmino.
// Interroghiamo solo le righe dei suoi stabili/unità e aggreghiamo qui.
export async function fetchMiePosizioni() {
  await supabase.auth.getSession()   // assicura che il token sia pronto (evita vuoto al primo accesso)
  const occ = must(await supabase.from('occupazioni')
    .select('cod_sta, cod_gestione, cod_unita, c_cod, ac_cod, ruolo')
    .eq('attivo', true))   // niente posizioni ex (storiche) lato condòmino
  if (!occ.length) return []
  const stas = [...new Set(occ.map(o => o.cod_sta))]
  const unitas = [...new Set(occ.map(o => o.cod_unita))]
  const keyset = new Set(occ.map(o => `${o.cod_sta}|${o.cod_gestione}|${o.cod_unita}|${o.c_cod}`))
  const [ro, ve] = await Promise.all([
    must(await supabase.from('rate_occupazione').select('cod_sta,cod_gestione,cod_unita,c_cod,importo').in('cod_sta', stas).in('cod_unita', unitas)),
    must(await supabase.from('versamenti').select('cod_sta,cod_gestione,cod_unita,c_cod,importo').in('cod_sta', stas).in('cod_unita', unitas)),
  ])
  const dov = new Map(), ver = new Map()
  for (const r of ro) { const k = `${r.cod_sta}|${r.cod_gestione}|${r.cod_unita}|${r.c_cod}`; if (keyset.has(k)) dov.set(k, (dov.get(k) || 0) + (Number(r.importo) || 0)) }
  for (const r of ve) { const k = `${r.cod_sta}|${r.cod_gestione}|${r.cod_unita}|${r.c_cod}`; if (keyset.has(k)) ver.set(k, (ver.get(k) || 0) + (Number(r.importo) || 0)) }
  const saldi = occ.map(o => {
    const k = `${o.cod_sta}|${o.cod_gestione}|${o.cod_unita}|${o.c_cod}`
    const d = dov.get(k) || 0, v = ver.get(k) || 0
    return { ...o, dovuto: d, versato: v, saldo: d - v }
  })
  const righe = await arricchisci(saldi)
  righe.sort((a, b) => a.condominio.localeCompare(b.condominio) || (a.cod_unita - b.cod_unita))
  return righe
}

// Dettaglio di una scheda: rate (scadenzario) + quota dovuta + versamenti.
export async function fetchDettaglioScheda(o) {
  const [scad, quote, versamenti] = await Promise.all([
    must(await supabase.from('rate').select('num_rata, scadenza, descrizione')
      .eq('cod_sta', o.cod_sta).eq('cod_gestione', o.cod_gestione).order('num_rata')),
    must(await supabase.from('rate_occupazione').select('num_rata, importo, stato_manuale')
      .eq('cod_sta', o.cod_sta).eq('cod_gestione', o.cod_gestione).eq('cod_unita', o.cod_unita).eq('c_cod', o.c_cod)),
    must(await supabase.from('versamenti').select('data, importo, num_rata, descrizione')
      .eq('cod_sta', o.cod_sta).eq('cod_gestione', o.cod_gestione).eq('cod_unita', o.cod_unita).eq('c_cod', o.c_cod)
      .order('data')),
  ])
  const qMap = new Map(quote.map(q => [q.num_rata, q]))
  const rate = scad.map(r => ({ ...r, importo: qMap.get(r.num_rata)?.importo ?? null, stato_manuale: qMap.get(r.num_rata)?.stato_manuale ?? null }))
  return { rate, versamenti }
}

// Dati dei condomìni del condòmino loggato (sola lettura): codice fiscale,
// indirizzo e coordinate bancarie. La RLS (condominii_sel) restituisce già
// solo gli stabili dove la persona è presente. I dati arrivano da YStabili.
export async function fetchMieiStabili() {
  const rows = must(await supabase.from('condominii')
    .select('codice, nome, cod_fiscale, via, cap, localita, citta, istituto, iban, sia, intestazione')
    .order('nome'))
  return rows
}

// Data dell'ultimo aggiornamento REALE dei versamenti (impostata dal sync solo
// quando i versamenti variano). Null finché il sync non l'ha ancora scritta.
export async function fetchVersamentiAggiornati() {
  const rows = must(await supabase.from('sync_meta').select('versamenti_aggiornati_il').eq('id', 1))
  return rows[0]?.versamenti_aggiornati_il || null
}

// Data di aggiornamento dei versamenti PER STABILE (una per cod_sta). Restituisce
// un oggetto { [cod_sta]: data }. Aggiornata dal sync solo su variazioni reali.
export async function fetchVersamentiAggiornatiStabili(stas) {
  const lista = [...new Set((stas || []).map(Number).filter(x => !Number.isNaN(x)))]
  if (!lista.length) return {}
  const rows = must(await supabase.from('sync_meta_stabile').select('cod_sta, versamenti_aggiornati_il').in('cod_sta', lista))
  const out = {}
  for (const r of rows) out[r.cod_sta] = r.versamenti_aggiornati_il || null
  return out
}

// --- Admin -----------------------------------------------------------------
export async function fetchCondominii() {
  return must(await supabase.from('condominii').select('codice, nome').order('nome'))
}

// Invia a una persona il link di accesso (via Netlify function, service key lato server).
export async function inviaAccesso(acCod, email) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/invia-accesso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ ac_cod: acCod, email, redirectTo: location.origin + '/imposta-password.html' }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

export async function fetchElencoCondominio(codSta) {
  const saldi = must(await supabase.from('v_occupazione_saldo').select('*').eq('cod_sta', Number(codSta)))
  const righe = await arricchisci(saldi)
  righe.sort((a, b) => (a.cod_unita - b.cod_unita) || String(a.c_cod).localeCompare(String(b.c_cod)))
  return righe
}

// --- Avvisi -----------------------------------------------------------------
export async function fetchAvvisi() {
  return must(await supabase.from('avvisi_v2').select('*, avvisi_allegati_v2(*)').order('creato_il', { ascending: false }))
}
export async function creaAvviso({ cod_sta, titolo, testo, files }) {
  const ins = must(await supabase.from('avvisi_v2').insert({ cod_sta: cod_sta || null, titolo, testo }).select('id'))
  const id = ins[0].id
  for (const f of (files || [])) {
    const path = `${id}/${Date.now()}_${f.name.replace(/[^\w.\-]+/g, '_')}`
    const up = await supabase.storage.from('avvisi').upload(path, f)
    if (up.error) throw new Error('Allegato: ' + up.error.message)
    const a = await supabase.from('avvisi_allegati_v2').insert({ avviso_id: id, path, nome: f.name })
    if (a.error) throw new Error('Allegato: ' + a.error.message)
  }
  // Notifica push ai condòmini dello stabile (best effort: non blocca l'avviso)
  try {
    const { data: { session } } = await supabase.auth.getSession()
    await fetch('/.netlify/functions/send-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ cod_sta: cod_sta || null, title: 'Nuovo avviso', body: titolo, url: '/' }),
    })
  } catch { /* ignora */ }
}
export async function urlAllegatoAvviso(path) {
  const { data, error } = await supabase.storage.from('avvisi').createSignedUrl(path, 3600)
  if (error) throw new Error(error.message)
  return data.signedUrl
}
export async function eliminaAvviso(avviso) {
  const paths = (avviso.avvisi_allegati_v2 || []).map(a => a.path)
  if (paths.length) { try { await supabase.storage.from('avvisi').remove(paths) } catch {} }  // best effort
  const { error } = await supabase.from('avvisi_v2').delete().eq('id', avviso.id)   // cascade sugli allegati
  if (error) throw new Error(error.message)
}

// --- Segnalazioni -----------------------------------------------------------
export async function fetchSegnalazioni() {
  const segs = must(await supabase.from('segnalazioni_v2')
    .select('*, segnalazioni_allegati_v2(*), segnalazioni_messaggi_v2(*, segnalazioni_msg_allegati_v2(*))')
    .order('creato_il', { ascending: false }))
  const acs = [...new Set(segs.map(s => s.ac_cod).filter(x => x != null))]
  const stas = [...new Set(segs.map(s => s.cod_sta).filter(x => x != null))]
  const [persone, condMap] = await Promise.all([
    acs.length ? must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs)) : [],
    mappaCondominii(stas),
  ])
  const pMap = new Map(persone.map(p => [p.ac_cod, p]))
  const norm = a => ({ id: a.id, path: a.path, nome: a.nome })
  return segs.map(s => {
    const thread = []
    // messaggio di apertura = la segnalazione stessa
    thread.push({ key: 'op', da_studio: false, testo: s.testo, creato_il: s.creato_il, allegati: (s.segnalazioni_allegati_v2 || []).map(norm) })
    // eventuale risposta "storica" salvata prima della chat
    if (s.risposta && String(s.risposta).trim())
      thread.push({ key: 'legacy', da_studio: true, testo: s.risposta, creato_il: s.aggiornato_il, allegati: [] })
    // messaggi del thread
    for (const m of (s.segnalazioni_messaggi_v2 || []))
      thread.push({ key: m.id, da_studio: !!m.da_studio, testo: m.testo, creato_il: m.creato_il, allegati: (m.segnalazioni_msg_allegati_v2 || []).map(norm) })
    thread.sort((a, b) => new Date(a.creato_il) - new Date(b.creato_il))
    return {
      ...s,
      persona: s.ac_cod != null ? (pMap.get(s.ac_cod) || null) : null,
      condominio: s.cod_sta != null ? (condMap.get(String(s.cod_sta)) || `Stabile ${s.cod_sta}`) : null,
      thread,
    }
  })
}

// Elimina una segnalazione (SOLO admin, enforce via RLS). Rimuove prima i file
// allegati dallo storage, poi la riga: messaggi e righe allegati vanno a cascata.
export async function eliminaSegnalazione(id) {
  const rows = must(await supabase.from('segnalazioni_v2')
    .select('segnalazioni_allegati_v2(path), segnalazioni_messaggi_v2(segnalazioni_msg_allegati_v2(path))')
    .eq('id', id))
  const seg = rows[0] || {}
  const paths = []
  for (const a of (seg.segnalazioni_allegati_v2 || [])) if (a.path) paths.push(a.path)
  for (const m of (seg.segnalazioni_messaggi_v2 || []))
    for (const a of (m.segnalazioni_msg_allegati_v2 || [])) if (a.path) paths.push(a.path)
  if (paths.length) { try { await supabase.storage.from('segnalazioni').remove(paths) } catch { /* best effort */ } }
  const del = await supabase.from('segnalazioni_v2').delete().eq('id', id)
  if (del.error) throw new Error(del.error.message)
}

// Nuovo messaggio nel thread di una segnalazione (condòmino o studio), con allegati.
export async function inviaMessaggioSegnalazione({ segnalazione_id, testo, files, daStudio }) {
  const { data: { user } } = await supabase.auth.getUser()
  const t = (testo || '').trim()
  if (!t && !(files && files.length)) throw new Error('Scrivi un messaggio o allega un file.')
  const ins = must(await supabase.from('segnalazioni_messaggi_v2')
    .insert({ segnalazione_id, testo: t, da_studio: !!daStudio, autore: user.id }).select('id'))
  const mid = ins[0].id
  for (const f of (files || [])) {
    const path = `${user.id}/${segnalazione_id}/${mid}/${Date.now()}_${f.name}`
    const up = await supabase.storage.from('segnalazioni').upload(path, f)
    if (up.error) throw new Error('Allegato: ' + up.error.message)
    const a = await supabase.from('segnalazioni_msg_allegati_v2').insert({ messaggio_id: mid, path, nome: f.name })
    if (a.error) throw new Error('Allegato: ' + a.error.message)
  }
  // notifica email (best effort): condòmino -> studio, studio -> condòmino
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const fn = daStudio ? 'risposta-segnalazione' : 'notifica-segnalazione'
    const body = daStudio ? { id: segnalazione_id, testo: t } : { id: segnalazione_id, messaggio: t }
    await fetch(`/.netlify/functions/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify(body),
    })
  } catch { /* ignora */ }
  return mid
}

export async function creaSegnalazione({ cod_sta, cod_unita, ac_cod, oggetto, testo, files }) {
  const { data: { user } } = await supabase.auth.getUser()
  const ins = must(await supabase.from('segnalazioni_v2')
    .insert({ cod_sta: cod_sta || null, cod_unita: cod_unita || null, ac_cod: ac_cod || null, oggetto, testo, creato_da: user.id })
    .select('id'))
  const id = ins[0].id
  for (const f of (files || [])) {
    const path = `${user.id}/${id}/${Date.now()}_${f.name}`
    const up = await supabase.storage.from('segnalazioni').upload(path, f)
    if (up.error) throw new Error('Allegato: ' + up.error.message)
    const a = await supabase.from('segnalazioni_allegati_v2').insert({ segnalazione_id: id, path, nome: f.name })
    if (a.error) throw new Error('Allegato: ' + a.error.message)
  }
  // Avvisa lo studio via email (best effort: non blocca la segnalazione).
  try {
    const { data: { session } } = await supabase.auth.getSession()
    await fetch('/.netlify/functions/notifica-segnalazione', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify({ id }),
    })
  } catch { /* ignora */ }
  return id
}

export async function aggiornaSegnalazione(id, patch) {
  const { error } = await supabase.from('segnalazioni_v2')
    .update({ ...patch, aggiornato_il: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

// Invia al condòmino, via email, la risposta dello studio alla segnalazione.
export async function inviaRispostaSegnalazione(id) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/risposta-segnalazione', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ id }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

export async function urlAllegato(path) {
  const { data, error } = await supabase.storage.from('segnalazioni').createSignedUrl(path, 120)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

// Condomìni del condòmino loggato (per il selettore nella nuova segnalazione).
export async function fetchMieiCondominii() {
  const righe = await fetchMiePosizioni()
  const mieAc = new Set((must(await supabase.from('persone').select('ac_cod'))).map(p => p.ac_cod))
  const map = new Map()
  for (const r of righe) if (mieAc.has(r.ac_cod) && !map.has(r.cod_sta))
    map.set(r.cod_sta, { cod_sta: r.cod_sta, cod_unita: r.cod_unita, ac_cod: r.ac_cod, nome: r.condominio })
  return [...map.values()]
}

// --- Documenti (riusa le tabelle e i bucket del vecchio portale) ------------
// docs -> bucket docs-condominiali · general_docs -> bucket docs-generali.
// La RLS esistente filtra per condominio/ruolo: i download usano il JWT utente.
async function condominiiFull() {
  return must(await supabase.from('condominii').select('id, codice, nome').order('nome'))
}
export async function fetchCondominiiFull() { return condominiiFull() }

const TABELLE_DOC = [
  { tabella: 'docs', bucket: 'docs-condominiali', etichetta: 'Documenti' },
  { tabella: 'general_docs', bucket: 'docs-generali', etichetta: 'Documenti generali' },
]

// Condòmino: i propri documenti (la RLS restituisce solo i suoi), per condominio.
export async function fetchMieiDocumenti() {
  const conds = await condominiiFull()
  const nomeById = new Map(conds.map(c => [c.id, c.nome]))
  const parti = await Promise.all(TABELLE_DOC.map(async t => {
    const rows = must(await supabase.from(t.tabella).select('*').order('uploaded_at', { ascending: false }))
    return rows.map(d => ({ ...d, bucket: t.bucket, tipo: t.etichetta, condominio: nomeById.get(d.cond_id) || `Cond. ${d.cond_id}` }))
  }))
  return parti.flat()
}

// Admin: documenti di un condominio scelto (per id condominii).
export async function fetchDocumentiCondominio(condId) {
  const out = {}
  for (const t of TABELLE_DOC) {
    out[t.tabella] = (must(await supabase.from(t.tabella).select('*').eq('cond_id', condId).order('uploaded_at', { ascending: false })))
      .map(d => ({ ...d, bucket: t.bucket, tipo: t.etichetta }))
  }
  return out
}

export async function urlDocumento(bucket, storagePath) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 3600)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

export async function caricaDocumento({ tabella, bucket, condId, nome, cat, anno, file }) {
  const path = `${condId}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
  const up = await supabase.storage.from(bucket).upload(path, file)
  if (up.error) throw new Error('Upload: ' + up.error.message)
  const row = { cond_id: condId, name: nome || file.name, cat, year: anno, size: `${(file.size / 1024).toFixed(0)} KB`, storage_path: path, uploaded_at: new Date().toISOString() }
  const ins = await supabase.from(tabella).insert(row)
  if (ins.error) throw new Error(ins.error.message)
}

// Elimina un documento (admin): rimuove il file dallo storage e la riga dalla tabella.
export async function eliminaDocumento({ tabella, bucket, storage_path }) {
  if (bucket && storage_path) {
    const rm = await supabase.storage.from(bucket).remove([storage_path])
    if (rm.error) throw new Error('Storage: ' + rm.error.message)
  }
  const del = await supabase.from(tabella).delete().eq('storage_path', storage_path).select('storage_path')
  if (del.error) throw new Error(del.error.message)
  if (!del.data || del.data.length === 0) throw new Error('Nessuna riga eliminata (permessi mancanti).')
}

// --- Documenti riservati a gruppi di condòmini (admin) ---------------------
const nomePers = p => [p?.cognome, p?.nome].filter(Boolean).join(' ').trim() || '—'

// Utenti dello stabile tra cui scegliere i membri di un gruppo.
export async function fetchPersoneStabile(codSta) {
  const S = Number(codSta)
  const occ = must(await supabase.from('v_occupazione_saldo').select('ac_cod, cod_unita').eq('cod_sta', S))
  const unitaPerAc = new Map(); const acs = []
  for (const o of occ) {
    if (o.ac_cod == null) continue
    if (!unitaPerAc.has(o.ac_cod)) { unitaPerAc.set(o.ac_cod, new Set()); acs.push(o.ac_cod) }
    if (o.cod_unita != null) unitaPerAc.get(o.ac_cod).add(o.cod_unita)
  }
  if (!acs.length) return []
  const persone = must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs))
  const pMap = new Map(persone.map(p => [p.ac_cod, p]))
  return acs.map(ac => ({ ac_cod: ac, nome: nomePers(pMap.get(ac)), unita: [...unitaPerAc.get(ac)].sort((a, b) => a - b) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
}

// Gruppi di uno stabile, con i membri (ac_cod) e il numero di documenti.
export async function fetchGruppiStabile(codSta) {
  const S = Number(codSta)
  const gruppi = must(await supabase.from('documenti_gruppi').select('*').eq('cod_sta', S).order('nome'))
  if (!gruppi.length) return []
  const ids = gruppi.map(g => g.id)
  const [membri, docs] = await Promise.all([
    must(await supabase.from('documenti_gruppi_membri').select('gruppo_id, ac_cod').in('gruppo_id', ids)),
    must(await supabase.from('documenti_riservati').select('gruppo_id').in('gruppo_id', ids)),
  ])
  const mMap = new Map(); for (const m of membri) { const a = mMap.get(m.gruppo_id) || []; a.push(m.ac_cod); mMap.set(m.gruppo_id, a) }
  const dCount = new Map(); for (const d of docs) dCount.set(d.gruppo_id, (dCount.get(d.gruppo_id) || 0) + 1)
  return gruppi.map(g => ({ ...g, membri: mMap.get(g.id) || [], n_doc: dCount.get(g.id) || 0 }))
}

export async function creaGruppo(codSta, nome, acCods) {
  const ins = must(await supabase.from('documenti_gruppi').insert({ cod_sta: Number(codSta), nome }).select('id'))
  const id = ins[0].id
  const membri = [...new Set(acCods)].map(ac => ({ gruppo_id: id, ac_cod: ac }))
  if (membri.length) { const e = await supabase.from('documenti_gruppi_membri').insert(membri); if (e.error) throw new Error(e.error.message) }
  return id
}

export async function aggiornaGruppo(gruppoId, nome, acCods) {
  const up = await supabase.from('documenti_gruppi').update({ nome }).eq('id', gruppoId)
  if (up.error) throw new Error(up.error.message)
  const del = await supabase.from('documenti_gruppi_membri').delete().eq('gruppo_id', gruppoId)
  if (del.error) throw new Error(del.error.message)
  const membri = [...new Set(acCods)].map(ac => ({ gruppo_id: gruppoId, ac_cod: ac }))
  if (membri.length) { const e = await supabase.from('documenti_gruppi_membri').insert(membri); if (e.error) throw new Error(e.error.message) }
}

export async function eliminaGruppo(gruppoId) {
  const e = await supabase.from('documenti_gruppi').delete().eq('id', gruppoId)
  if (e.error) throw new Error(e.error.message)
}

export async function fetchDocumentiRiservatiGruppo(gruppoId) {
  const rows = must(await supabase.from('documenti_riservati').select('*').eq('gruppo_id', gruppoId).order('uploaded_at', { ascending: false }))
  return rows.map(d => ({ ...d, bucket: 'docs-riservati' }))
}

export async function caricaDocumentoRiservato({ gruppoId, codSta, nome, cat, anno, file }) {
  const path = `${gruppoId}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
  const up = await supabase.storage.from('docs-riservati').upload(path, file)
  if (up.error) throw new Error('Upload: ' + up.error.message)
  const row = { gruppo_id: gruppoId, cod_sta: Number(codSta), name: nome || file.name, cat, year: anno, size: `${(file.size / 1024).toFixed(0)} KB`, storage_path: path, uploaded_at: new Date().toISOString() }
  const ins = await supabase.from('documenti_riservati').insert(row)
  if (ins.error) throw new Error(ins.error.message)
}

export async function eliminaDocumentoRiservato(id, storagePath) {
  if (storagePath) await supabase.storage.from('docs-riservati').remove([storagePath])
  const e = await supabase.from('documenti_riservati').delete().eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

// Notifica email ai membri di un gruppo (via Netlify function, service key).
export async function notificaGruppo({ gruppoId, oggetto, messaggio }) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/notifica-gruppo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ gruppo_id: gruppoId, oggetto, messaggio }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// Condòmino: i documenti riservati che può vedere (la RLS filtra per appartenenza al gruppo).
export async function fetchMieiDocumentiRiservati() {
  const rows = must(await supabase.from('documenti_riservati').select('*').order('uploaded_at', { ascending: false }))
  if (!rows.length) return []
  const stas = [...new Set(rows.map(r => r.cod_sta))]
  const condMap = await mappaCondominii(stas)
  return rows.map(d => ({ ...d, bucket: 'docs-riservati', tipo: 'Riservato', riservato: true, condominio: condMap.get(String(d.cod_sta)) || `Stabile ${d.cod_sta}` }))
}

// --- Documenti personali (destinatari scelti persona per persona) -----------
// Admin: elenco dei documenti personali di uno stabile, con i nomi dei destinatari.
export async function fetchDocumentiPersonaliStabile(codSta) {
  const S = Number(codSta)
  const docs = must(await supabase.from('documenti_personali').select('*').eq('cod_sta', S).order('uploaded_at', { ascending: false }))
  if (!docs.length) return []
  const ids = docs.map(d => d.id)
  const dest = must(await supabase.from('documenti_personali_dest').select('doc_id, ac_cod').in('doc_id', ids))
  const acs = [...new Set(dest.map(d => d.ac_cod))]
  const persone = acs.length ? must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs)) : []
  const pMap = new Map(persone.map(p => [p.ac_cod, nomePers(p)]))
  const destMap = new Map()
  for (const d of dest) { const a = destMap.get(d.doc_id) || []; a.push(pMap.get(d.ac_cod) || `#${d.ac_cod}`); destMap.set(d.doc_id, a) }
  return docs.map(d => ({ ...d, bucket: 'docs-riservati', destinatari: destMap.get(d.id) || [] }))
}

export async function caricaDocumentoPersonale({ codSta, acCods, nome, cat, anno, file }) {
  if (!acCods || !acCods.length) throw new Error('Seleziona almeno un destinatario.')
  const path = `personali/${Number(codSta)}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
  const up = await supabase.storage.from('docs-riservati').upload(path, file)
  if (up.error) throw new Error('Upload: ' + up.error.message)
  const ins = must(await supabase.from('documenti_personali')
    .insert({ cod_sta: Number(codSta), name: nome || file.name, cat, year: anno, size: `${(file.size / 1024).toFixed(0)} KB`, storage_path: path, uploaded_at: new Date().toISOString() })
    .select('id'))
  const id = ins[0].id
  const d = await supabase.from('documenti_personali_dest').insert(acCods.map(ac => ({ doc_id: id, ac_cod: ac })))
  if (d.error) throw new Error(d.error.message)
  return id
}

export async function eliminaDocumentoPersonale(id, storagePath) {
  if (storagePath) { try { await supabase.storage.from('docs-riservati').remove([storagePath]) } catch { /* best effort */ } }
  const e = await supabase.from('documenti_personali').delete().eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

// Condòmino: i documenti personali a me destinati (anche come delegato).
export async function fetchMieiDocumentiPersonali() {
  const rows = must(await supabase.from('documenti_personali').select('*').order('uploaded_at', { ascending: false }))
  if (!rows.length) return []
  const stas = [...new Set(rows.map(r => r.cod_sta))]
  const condMap = await mappaCondominii(stas)
  return rows.map(d => ({ ...d, bucket: 'docs-riservati', tipo: 'Personale', personale: true, condominio: condMap.get(String(d.cod_sta)) || `Stabile ${d.cod_sta}` }))
}

// ======================= FORNITORI & INTERVENTI (admin) =====================
export async function fetchFornitoriStabile(codSta) {
  const S = Number(codSta)
  const links = must(await supabase.from('fornitori_condominii').select('fornitore_id').eq('cod_sta', S))
  const ids = [...new Set(links.map(l => l.fornitore_id))]
  if (!ids.length) return []
  return must(await supabase.from('fornitori').select('*').in('id', ids).order('categoria').order('nome'))
}

export async function cercaFornitori(q) {
  const term = (q || '').trim()
  let query = supabase.from('fornitori').select('*').order('nome').limit(40)
  if (term.length >= 1) query = supabase.from('fornitori').select('*').or(`nome.ilike.*${term}*,categoria.ilike.*${term}*`).order('nome').limit(40)
  return must(await query)
}

export async function creaFornitore({ nome, categoria, email, telefono, note, codSta }) {
  const ins = must(await supabase.from('fornitori').insert({ nome, categoria: categoria || null, email: email || null, telefono: telefono || null, note: note || null }).select('id'))
  const id = ins[0].id
  if (codSta != null) await collegaFornitore(id, codSta)
  return id
}

export async function aggiornaFornitore(id, patch) {
  const e = await supabase.from('fornitori').update(patch).eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

export async function eliminaFornitore(id) {
  const e = await supabase.from('fornitori').delete().eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

export async function collegaFornitore(fornitoreId, codSta) {
  const e = await supabase.from('fornitori_condominii').insert({ fornitore_id: fornitoreId, cod_sta: Number(codSta) })
  if (e.error && !/duplicate|unique/i.test(e.error.message)) throw new Error(e.error.message)
}

export async function scollegaFornitore(fornitoreId, codSta) {
  const e = await supabase.from('fornitori_condominii').delete().eq('fornitore_id', fornitoreId).eq('cod_sta', Number(codSta))
  if (e.error) throw new Error(e.error.message)
}

export async function fetchInterventiStabile(codSta) {
  const S = Number(codSta)
  const rows = must(await supabase.from('interventi')
    .select('*, interventi_allegati(id, path, nome)').eq('cod_sta', S).order('creato_il', { ascending: false }))
  if (!rows.length) return []
  const fids = [...new Set(rows.map(r => r.fornitore_id).filter(x => x != null))]
  const acs = [...new Set(rows.map(r => r.referente_ac_cod).filter(x => x != null))]
  const [forn, pers] = await Promise.all([
    fids.length ? must(await supabase.from('fornitori').select('id, nome, categoria').in('id', fids)) : [],
    acs.length ? must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs)) : [],
  ])
  const fMap = new Map(forn.map(f => [f.id, f]))
  const pMap = new Map(pers.map(p => [p.ac_cod, nomePers(p)]))
  return rows.map(r => ({
    ...r,
    fornitore: r.fornitore_id != null ? (fMap.get(r.fornitore_id) || null) : null,
    referente: r.referente_ac_cod != null ? (pMap.get(r.referente_ac_cod) || null) : null,
    allegati: (r.interventi_allegati || []).map(a => ({ id: a.id, path: a.path, nome: a.nome })),
  }))
}

export async function creaIntervento({ fornitoreId, codSta, referenteAcCod, oggetto, descrizione, files, invia }) {
  const ins = must(await supabase.from('interventi').insert({
    fornitore_id: fornitoreId, cod_sta: Number(codSta), referente_ac_cod: referenteAcCod || null,
    oggetto, descrizione: descrizione || '', stato: 'aperto',
  }).select('id'))
  const id = ins[0].id
  for (const f of (files || [])) {
    const path = `${id}/${Date.now()}_${f.name.replace(/[^\w.\-]+/g, '_')}`
    const up = await supabase.storage.from('interventi').upload(path, f)
    if (up.error) throw new Error('Allegato: ' + up.error.message)
    const a = await supabase.from('interventi_allegati').insert({ intervento_id: id, path, nome: f.name })
    if (a.error) throw new Error(a.error.message)
  }
  let esito = null
  if (invia !== false) esito = await apriInterventoEmail(id)
  return { id, esito }
}

export async function apriInterventoEmail(id) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/apri-intervento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ id }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

export async function aggiornaStatoIntervento(id, stato) {
  const e = await supabase.from('interventi').update({ stato, aggiornato_il: new Date().toISOString() }).eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

export async function eliminaIntervento(id) {
  const all = must(await supabase.from('interventi_allegati').select('path').eq('intervento_id', id))
  const paths = all.map(a => a.path).filter(Boolean)
  if (paths.length) { try { await supabase.storage.from('interventi').remove(paths) } catch { /* best effort */ } }
  const e = await supabase.from('interventi').delete().eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

export async function urlAllegatoIntervento(path) {
  const { data, error } = await supabase.storage.from('interventi').createSignedUrl(path, 120)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

export async function notificaPersonale({ docId, oggetto, messaggio }) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/notifica-personale', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ doc_id: docId, oggetto, messaggio }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// --- Rate in scadenza (admin) ----------------------------------------------
export async function fetchRateInScadenza(giorni = 15) {
  const oggi = new Date().toISOString().slice(0, 10)
  const lim = new Date(Date.now() + giorni * 86400000).toISOString().slice(0, 10)
  const rate = must(await supabase.from('rate')
    .select('cod_sta, cod_gestione, num_rata, scadenza, descrizione')
    .gte('scadenza', oggi).lte('scadenza', lim).order('scadenza'))
  if (!rate.length) return []
  const stas = [...new Set(rate.map(r => r.cod_sta))]
  const nums = [...new Set(rate.map(r => r.num_rata))]
  const [occ, condMap] = await Promise.all([
    selectAllQ(() => supabase.from('rate_occupazione')
      .select('cod_sta, cod_gestione, num_rata, importo')
      .in('cod_sta', stas).in('num_rata', nums)),
    mappaCondominii(stas),
  ])
  const agg = new Map()   // cod_sta|cod_gestione|num_rata -> { tot, n }
  for (const o of occ) {
    const k = `${o.cod_sta}|${o.cod_gestione}|${o.num_rata}`
    const a = agg.get(k) || { tot: 0, n: 0 }
    a.tot += Number(o.importo) || 0; a.n += 1; agg.set(k, a)
  }
  return rate.map(r => {
    const a = agg.get(`${r.cod_sta}|${r.cod_gestione}|${r.num_rata}`) || { tot: 0, n: 0 }
    return { ...r, condominio: condMap.get(String(r.cod_sta)) || `Stabile ${r.cod_sta}`, totale: a.tot, n_quote: a.n }
  })
}

// --- Contatti studio --------------------------------------------------------
export async function fetchContatti() {
  const { data, error } = await supabase.from('contatti_studio').select('*').eq('id', 1).maybeSingle()
  if (error) throw new Error(error.message)
  return data || { id: 1, nome: '', telefono: '', email: '', indirizzo: '', orari: '' }
}
export async function salvaContatti(f) {
  const row = { id: 1, nome: f.nome || null, telefono: f.telefono || null, email: f.email || null, indirizzo: f.indirizzo || null, orari: f.orari || null, aggiornato_il: new Date().toISOString() }
  const { error } = await supabase.from('contatti_studio').upsert(row)
  if (error) throw new Error(error.message)
}

// --- Gestione utenti / accessi (admin) -------------------------------------
export async function fetchUtentiAccessi() {
  const [persone, logins] = await Promise.all([
    selectAllQ(() => supabase.from('persone').select('ac_cod, cognome, nome, email, login_id')),
    selectAllQ(() => supabase.from('login').select('id, email, attivo')),
  ])
  const lMap = new Map(logins.map(l => [l.id, l]))
  return persone.map(p => {
    const l = p.login_id ? lMap.get(p.login_id) : null
    return {
      ac_cod: p.ac_cod, cognome: p.cognome, nome: p.nome,
      email: p.email || (l && l.email) || '',
      login_id: p.login_id || null,
      ha_accesso: !!p.login_id,
      attivo: l ? l.attivo !== false : false,
    }
  }).sort((a, b) =>
    String(a.cognome || '').localeCompare(String(b.cognome || ''), 'it') ||
    String(a.nome || '').localeCompare(String(b.nome || ''), 'it'))
}

// Utenti (accessi) di un singolo stabile, con n° unità YStabili e stato accesso.
export async function fetchUtentiStabile(codSta) {
  const S = Number(codSta)
  const occ = must(await supabase.from('v_occupazione_saldo').select('ac_cod, cod_unita').eq('cod_sta', S))
  const unitaPerAc = new Map(); const acs = []
  for (const o of occ) {
    if (o.ac_cod == null) continue
    if (!unitaPerAc.has(o.ac_cod)) { unitaPerAc.set(o.ac_cod, new Set()); acs.push(o.ac_cod) }
    if (o.cod_unita != null) unitaPerAc.get(o.ac_cod).add(o.cod_unita)
  }
  if (!acs.length) return []
  const persone = must(await supabase.from('persone').select('ac_cod, cognome, nome, email, login_id').in('ac_cod', acs))
  const loginIds = [...new Set(persone.map(p => p.login_id).filter(Boolean))]
  const logins = loginIds.length ? must(await supabase.from('login').select('id, email, attivo').in('id', loginIds)) : []
  const lMap = new Map(logins.map(l => [l.id, l]))

  // Stato REALE di accesso (last_sign_in_at) letto lato server: la presenza di un
  // login_id NON basta, perché è assegnato in massa (pre-provisioning).
  let stati = {}, incerto = false
  try { stati = await fetchStatoAccessi(loginIds) } catch { incerto = true }

  return persone.map(p => {
    const l = p.login_id ? lMap.get(p.login_id) : null
    const s = p.login_id ? stati[p.login_id] : null
    const entrato = s ? !!s.entrato : false
    return {
      ac_cod: p.ac_cod, cognome: p.cognome, nome: p.nome,
      email: p.email || (l && l.email) || '',
      login_id: p.login_id || null,
      entrato,                                  // ha effettuato almeno un accesso
      invitato: s ? !!s.invitato : false,       // email reale impostata (probabile invito)
      ha_accesso: entrato,                       // "con accesso" = è davvero entrato
      bannato: l ? l.attivo === false : false,   // accesso disabilitato dall'admin
      statoIncerto: incerto && !!p.login_id,     // stato server non verificabile ora
      unita: [...(unitaPerAc.get(p.ac_cod) || [])].sort((a, b) => a - b),
    }
  }).sort((a, b) =>
    String(a.cognome || '').localeCompare(String(b.cognome || ''), 'it') ||
    String(a.nome || '').localeCompare(String(b.nome || ''), 'it'))
}

// Stato di accesso reale degli account auth (via Netlify function, service key).
export async function fetchStatoAccessi(loginIds) {
  const ids = [...new Set((loginIds || []).filter(Boolean))]
  if (!ids.length) return {}
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/stato-accessi', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ login_ids: ids }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Errore ${res.status}`)
  const d = await res.json()
  return d.stati || {}
}

export async function cambiaStatoAccesso(login_id, azione) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/gestione-accesso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ login_id, azione }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// Collega la posizione di una persona (ac_cod) all'account che possiede già
// questa email: imposta persone.login_id = login_id di quell'account. Così la
// persona, entrando con quell'email, vede anche questa posizione (senza nuovo
// invito). Il login_id è preservato dal sync, quindi il collegamento resta.
export async function collegaAccessoEsistente(acCod, email) {
  const E = String(email || '').trim()
  if (!E) throw new Error('Email mancante.')
  // login_id dell'account auth che usa davvero questa email (RPC solo-admin)
  const { data: loginId, error } = await supabase.rpc('login_id_by_email', { p_email: E })
  if (error) throw new Error(error.message)
  if (!loginId) throw new Error('Nessun accesso esistente con questa email. Se la persona non ha ancora un accesso, usa "Invia accesso".')
  const up = await supabase.from('persone').update({ login_id: loginId, email: E }).eq('ac_cod', acCod)
  if (up.error) throw new Error(up.error.message)
  return { loginId }
}

// --- Deleghe di visibilità (un accesso vede anche le posizioni di un altro) --
const nomePersDL = p => [p?.cognome, p?.nome].filter(Boolean).join(' ').trim() || '—'

// Admin: cerca persone per cognome/nome, dedup per account (login_id).
export async function cercaPersoneConLogin(q) {
  const term = (q || '').trim()
  if (term.length < 2) return []
  const persone = must(await supabase.from('persone')
    .select('ac_cod, cognome, nome, login_id')
    .or(`cognome.ilike.*${term}*,nome.ilike.*${term}*`).limit(40))
  const seen = new Set(); const out = []
  for (const p of persone) {
    if (!p.login_id || seen.has(p.login_id)) continue
    seen.add(p.login_id); out.push({ login_id: p.login_id, nome: nomePersDL(p), ac_cod: p.ac_cod })
  }
  return out.sort((a, b) => a.nome.localeCompare(b.nome, 'it'))
}

// Admin: deleghe di cui un account è DELEGATO (chi può vedere in più).
export async function fetchDeleghe(delegatoLoginId) {
  const del = must(await supabase.from('deleghe_visibilita')
    .select('id, delegante_login_id, cod_sta').eq('delegato_login_id', delegatoLoginId))
  if (!del.length) return []
  const logins = [...new Set(del.map(d => d.delegante_login_id))]
  const persone = must(await supabase.from('persone').select('cognome, nome, login_id').in('login_id', logins))
  const nameByLogin = new Map()
  for (const p of persone) if (!nameByLogin.has(p.login_id)) nameByLogin.set(p.login_id, nomePersDL(p))
  return del.map(d => ({ id: d.id, delegante_login_id: d.delegante_login_id, nome: nameByLogin.get(d.delegante_login_id) || '—', cod_sta: d.cod_sta }))
}

export async function aggiungiDelega(delegatoLoginId, deleganteLoginId) {
  if (!delegatoLoginId || !deleganteLoginId) throw new Error('Dati mancanti.')
  if (delegatoLoginId === deleganteLoginId) throw new Error('Non puoi delegare un utente a se stesso.')
  const ins = await supabase.from('deleghe_visibilita')
    .insert({ delegato_login_id: delegatoLoginId, delegante_login_id: deleganteLoginId, cod_sta: null })
  if (ins.error) {
    if (/duplicate|unique/i.test(ins.error.message)) throw new Error('Delega già presente.')
    throw new Error(ins.error.message)
  }
}

export async function rimuoviDelega(id) {
  const e = await supabase.from('deleghe_visibilita').delete().eq('id', id)
  if (e.error) throw new Error(e.error.message)
}

// Condòmino: le persone che posso consultare per delega (per etichettare le posizioni).
export async function fetchMieiDeleganti() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const del = must(await supabase.from('deleghe_visibilita').select('delegante_login_id, cod_sta').eq('delegato_login_id', user.id))
  if (!del.length) return []
  const logins = [...new Set(del.map(d => d.delegante_login_id))]
  const persone = must(await supabase.from('persone').select('ac_cod, cognome, nome, login_id').in('login_id', logins))
  const perLogin = new Map()
  for (const p of persone) {
    const g = perLogin.get(p.login_id) || { login_id: p.login_id, nome: nomePersDL(p), acCods: [] }
    g.acCods.push(p.ac_cod); if (g.nome === '—') g.nome = nomePersDL(p)
    perLogin.set(p.login_id, g)
  }
  return [...perLogin.values()]
}

// Invio promemoria email per una rata in scadenza (via Netlify function).
export async function inviaPromemoriaRata({ cod_sta, cod_gestione, num_rata, reinvia = false }) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/promemoria-rata', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ cod_sta, cod_gestione, num_rata, reinvia }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// --- Morosi (admin): posizioni con saldo a debito, per stabile --------------
export async function fetchMorosiCondominio(codSta) {
  const S = Number(codSta)
  const [righe, saldiStr] = await Promise.all([
    fetchElencoCondominio(codSta),
    must(await supabase.from('v_straord_occ_saldo').select('ac_cod, saldo').eq('cod_sta', S)),
  ])
  const strPerAc = new Map()
  for (const s of saldiStr) strPerAc.set(s.ac_cod, (strPerAc.get(s.ac_cod) || 0) + (Number(s.saldo) || 0))
  return righe
    .filter(r => !String(r.ruolo || '').startsWith('ex_'))
    .map(r => ({ ...r, saldo_straord: strPerAc.get(r.ac_cod) || 0 }))
    .filter(r => Number(r.saldo) > 0.005 || Number(r.saldo_straord) > 0.005)
    .sort((a, b) => (Number(b.saldo) + Number(b.saldo_straord)) - (Number(a.saldo) + Number(a.saldo_straord)))
}

export async function inviaSollecito(o) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/sollecito-pagamento', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ cod_sta: o.cod_sta, cod_gestione: o.cod_gestione, cod_unita: o.cod_unita, c_cod: o.c_cod }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// Ricerca condòmini per cognome/nome (admin): restituisce le posizioni (saldo)
// delle persone che corrispondono, con nominativo, unità e condominio.
export async function cercaCondomini(q) {
  const term = (q || '').trim().replace(/[(),*%]/g, ' ').trim()
  if (term.length < 2) return []
  const persone = must(await supabase.from('persone').select('ac_cod')
    .or(`cognome.ilike.*${term}*,nome.ilike.*${term}*`).limit(80))
  const acs = [...new Set(persone.map(p => p.ac_cod))]
  if (!acs.length) return []
  const saldi = must(await supabase.from('v_occupazione_saldo').select('*').in('ac_cod', acs))
  const righe = await arricchisci(saldi)
  righe.sort((a, b) =>
    String(a.persona?.cognome || '').localeCompare(String(b.persona?.cognome || ''), 'it') ||
    String(a.condominio || '').localeCompare(String(b.condominio || ''), 'it'))
  return righe
}

// Anagrafica completa di una persona (sola lettura). Admin: chiunque; condòmino:
// solo la propria (RLS persone_sel). I dati arrivano da YStabili via sync.
export async function fetchAnagrafica(acCod) {
  const rows = must(await supabase.from('persone')
    .select('ac_cod, cognome, nome, titolo, indirizzo, cap, localita, prov, presso, email, email2, pec, cod_fiscale, tel, tel2, cell, cell2')
    .eq('ac_cod', acCod))
  return rows[0] || null
}

// Invio MANUALE di una email ai condòmini di uno stabile (via Netlify function).
export async function notificaStabile({ cod_sta, oggetto, messaggio }) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/.netlify/functions/notifica-stabile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ cod_sta, oggetto, messaggio }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || `Errore ${res.status}`)
  return d
}

// ============================ STRAORDINARIE ============================

// Condòmino: le straordinarie che lo riguardano (la RLS filtra già).
export async function fetchStraordinarieCondomino() {
  const gest = must(await supabase.from('gestioni_straordinarie').select('*'))
  if (!gest.length) return []
  const stas = [...new Set(gest.map(g => g.cod_sta))]
  const [rate, mieQuote, saldi, docs, condMap] = await Promise.all([
    must(await supabase.from('rate_straordinaria').select('cod_sta,cod_gestione,num_rata,scadenza,descrizione').in('cod_sta', stas)),
    must(await supabase.from('rate_straordinaria_occupazione').select('cod_sta,cod_gestione,num_rata,importo').in('cod_sta', stas)),
    must(await supabase.from('v_straord_occ_saldo').select('*').in('cod_sta', stas)),
    must(await supabase.from('documenti_straordinaria').select('*').in('cod_sta', stas).order('uploaded_at', { ascending: false })),
    mappaCondominii(stas),
  ])
  const perGest = (arr, g) => arr.filter(x => x.cod_sta === g.cod_sta && x.cod_gestione === g.cod_gestione)
  return gest.map(g => {
    const impPerRata = new Map()
    for (const q of perGest(mieQuote, g)) impPerRata.set(q.num_rata, (impPerRata.get(q.num_rata) || 0) + (Number(q.importo) || 0))
    const righe = perGest(rate, g).sort((a, b) => a.num_rata - b.num_rata).map(r => ({ ...r, importo: impPerRata.get(r.num_rata) ?? 0 }))
    const mieS = perGest(saldi, g)
    const dovuto = mieS.reduce((s, x) => s + (Number(x.dovuto) || 0), 0)
    const versato = mieS.reduce((s, x) => s + (Number(x.versato) || 0), 0)
    return {
      cod_sta: g.cod_sta, cod_gestione: g.cod_gestione, nome: g.nome, aperta: g.aperta,
      condominio: condMap.get(String(g.cod_sta)) || `Stabile ${g.cod_sta}`,
      rate: righe, dovuto, versato, saldo: dovuto - versato, documenti: perGest(docs, g),
    }
  })
    // Al condòmino mostriamo solo le straordinarie aperte, o quelle chiuse ma con documenti.
    .filter(g => g.aperta || (g.documenti && g.documenti.length > 0))
    .sort((a, b) => (Number(b.aperta) - Number(a.aperta)) || a.condominio.localeCompare(b.condominio))
}

export async function urlDocStraordinaria(path) {
  const { data, error } = await supabase.storage.from('docs-straordinaria').createSignedUrl(path, 3600)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

// Admin: straordinarie di uno stabile (aperte + chiuse) con rate (flag nascosta),
// dettaglio per singolo condòmino (rate imputate + saldo) e documenti.
export async function fetchStraordinarieAdmin(codSta) {
  const S = Number(codSta)
  const gest = must(await supabase.from('gestioni_straordinarie').select('*').eq('cod_sta', S))
  if (!gest.length) return []
  const [rate, quote, saldi, docs] = await Promise.all([
    must(await supabase.from('rate_straordinaria').select('*').eq('cod_sta', S)),
    must(await supabase.from('rate_straordinaria_occupazione').select('cod_gestione,num_rata,importo,ac_cod,cod_unita').eq('cod_sta', S)),
    must(await supabase.from('v_straord_occ_saldo').select('cod_gestione,ac_cod,dovuto,versato,saldo').eq('cod_sta', S)),
    must(await supabase.from('documenti_straordinaria').select('*').eq('cod_sta', S).order('uploaded_at', { ascending: false })),
  ])
  const acs = [...new Set(quote.map(q => q.ac_cod).filter(x => x != null))]
  const unitaCods = [...new Set(quote.map(q => q.cod_unita).filter(x => x != null))]
  const [persone, unita] = await Promise.all([
    acs.length ? must(await supabase.from('persone').select('ac_cod, cognome, nome').in('ac_cod', acs)) : [],
    unitaCods.length ? must(await supabase.from('unita').select('cod_sta, cod_unita, interno').eq('cod_sta', S).in('cod_unita', unitaCods)) : [],
  ])
  const pMap = new Map(persone.map(p => [p.ac_cod, p]))
  const uMap = new Map(unita.map(u => [u.cod_unita, u]))
  const perGest = (arr, g) => arr.filter(x => x.cod_gestione === g.cod_gestione)

  return gest.map(g => {
    const tot = new Map()
    for (const q of perGest(quote, g)) tot.set(q.num_rata, (tot.get(q.num_rata) || 0) + (Number(q.importo) || 0))
    const righe = perGest(rate, g).sort((a, b) => a.num_rata - b.num_rata).map(r => ({ ...r, importo_totale: tot.get(r.num_rata) ?? 0 }))

    // Dettaglio per condòmino: rate imputate (per num_rata) + saldo (esclude le nascoste).
    const perAc = new Map()   // ac_cod -> { ac_cod, nome, unita:Set, interni:Set, rate:Map(num_rata->importo) }
    for (const q of perGest(quote, g)) {
      let c = perAc.get(q.ac_cod)
      if (!c) { const p = pMap.get(q.ac_cod); c = { ac_cod: q.ac_cod, nome: p ? `${p.cognome || ''} ${p.nome || ''}`.trim() : `AC ${q.ac_cod}`, unita: new Set(), interni: new Set(), rate: new Map() }; perAc.set(q.ac_cod, c) }
      if (q.cod_unita != null) { c.unita.add(q.cod_unita); if (uMap.get(q.cod_unita)?.interno) c.interni.add(uMap.get(q.cod_unita).interno) }
      c.rate.set(q.num_rata, (c.rate.get(q.num_rata) || 0) + (Number(q.importo) || 0))
    }
    const salAc = new Map()
    for (const s of perGest(saldi, g)) { const c = salAc.get(s.ac_cod) || { dovuto: 0, versato: 0 }; c.dovuto += Number(s.dovuto) || 0; c.versato += Number(s.versato) || 0; salAc.set(s.ac_cod, c) }
    const condomini = [...perAc.values()].map(c => {
      const s = salAc.get(c.ac_cod) || { dovuto: 0, versato: 0 }
      return {
        ac_cod: c.ac_cod, nome: c.nome,
        unita: [...c.unita].sort((a, b) => a - b).join(', '), interni: [...c.interni].join(', '),
        rate: righe.map(r => ({ num_rata: r.num_rata, scadenza: r.scadenza, nascosta: r.nascosta, importo: c.rate.get(r.num_rata) ?? 0 })),
        dovuto: s.dovuto, versato: s.versato, saldo: s.dovuto - s.versato,
      }
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'it'))

    return { ...g, rate: righe, condomini, documenti: perGest(docs, g) }
  }).sort((a, b) => (Number(b.aperta) - Number(a.aperta)) || String(a.nome || '').localeCompare(String(b.nome || '')))
}

export async function toggleRataStraordinaria(cod_sta, cod_gestione, num_rata, nascosta) {
  const { error } = await supabase.from('rate_straordinaria')
    .update({ nascosta }).eq('cod_sta', cod_sta).eq('cod_gestione', cod_gestione).eq('num_rata', num_rata)
  if (error) throw new Error(error.message)
}

export async function caricaDocumentoStraordinaria({ cod_sta, cod_gestione, nome, cat, anno, file }) {
  const path = `${cod_sta}/${cod_gestione}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
  const up = await supabase.storage.from('docs-straordinaria').upload(path, file)
  if (up.error) throw new Error('Upload: ' + up.error.message)
  const ins = await supabase.from('documenti_straordinaria').insert({
    cod_sta, cod_gestione, nome: nome || file.name, cat: cat || null, anno: anno || null,
    size: `${(file.size / 1024).toFixed(0)} KB`, storage_path: path,
  })
  if (ins.error) throw new Error(ins.error.message)
}

export async function eliminaDocumentoStraordinaria(id, storage_path) {
  if (storage_path) { try { await supabase.storage.from('docs-straordinaria').remove([storage_path]) } catch {} }
  const { error } = await supabase.from('documenti_straordinaria').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// Admin: tutte le rate di una persona (ordinarie + straordinarie), per stabile/gestione.
export async function fetchRateCondomino(acCod) {
  const AC = Number(acCod)
  const [occ, saldiOrd, rso, saldiStr] = await Promise.all([
    must(await supabase.from('occupazioni').select('cod_sta,cod_gestione,cod_unita,c_cod,ruolo').eq('ac_cod', AC)),
    must(await supabase.from('v_occupazione_saldo').select('*').eq('ac_cod', AC)),
    must(await supabase.from('rate_straordinaria_occupazione').select('cod_sta,cod_gestione,num_rata,importo').eq('ac_cod', AC)),
    must(await supabase.from('v_straord_occ_saldo').select('*').eq('ac_cod', AC)),
  ])
  const stas = [...new Set([...occ.map(o => o.cod_sta), ...rso.map(r => r.cod_sta)])]
  const condMap = await mappaCondominii(stas)
  const sKey = s => `${s.cod_sta}|${s.cod_gestione}|${s.cod_unita}|${s.c_cod}`
  const sOrd = new Map(saldiOrd.map(s => [sKey(s), s]))

  const ordinarie = []
  for (const o of occ) {
    const det = await fetchDettaglioScheda(o)
    const s = sOrd.get(sKey(o)) || {}
    // Abbina i versamenti alla rispettiva rata (per num_rata).
    const vMap = new Map()
    for (const v of det.versamenti) { const arr = vMap.get(v.num_rata) || []; arr.push({ data: v.data, importo: v.importo, descrizione: v.descrizione }); vMap.set(v.num_rata, arr) }
    ordinarie.push({
      cod_sta: o.cod_sta, cod_gestione: o.cod_gestione, cod_unita: o.cod_unita, c_cod: o.c_cod, ruolo: o.ruolo,
      condominio: condMap.get(String(o.cod_sta)) || `Stabile ${o.cod_sta}`,
      rate: det.rate.map(r => ({ ...r, versamenti: vMap.get(r.num_rata) || [] })),
      dovuto: Number(s.dovuto) || 0, versato: Number(s.versato) || 0, saldo: Number(s.saldo) || 0,
    })
  }

  const [rateStr, gestStr, versStr] = await Promise.all([
    rso.length ? must(await supabase.from('rate_straordinaria').select('cod_sta,cod_gestione,num_rata,scadenza,descrizione,nascosta').in('cod_sta', stas)) : [],
    rso.length ? must(await supabase.from('gestioni_straordinarie').select('cod_sta,cod_gestione,nome').in('cod_sta', stas)) : [],
    rso.length ? must(await supabase.from('versamenti_straordinaria').select('cod_sta,cod_gestione,num_rata,importo,data').eq('ac_cod', AC)) : [],
  ])
  const vStrMap = new Map()
  for (const v of versStr) { const k = `${v.cod_sta}|${v.cod_gestione}|${v.num_rata}`; const arr = vStrMap.get(k) || []; arr.push({ data: v.data, importo: v.importo }); vStrMap.set(k, arr) }
  const impStr = new Map()
  for (const q of rso) { const k = `${q.cod_sta}|${q.cod_gestione}|${q.num_rata}`; impStr.set(k, (impStr.get(k) || 0) + (Number(q.importo) || 0)) }
  const nomeMap = new Map(gestStr.map(g => [`${g.cod_sta}|${g.cod_gestione}`, g.nome]))
  const sStr = new Map()
  for (const s of saldiStr) { const k = `${s.cod_sta}|${s.cod_gestione}`; const c = sStr.get(k) || { dovuto: 0, versato: 0 }; c.dovuto += Number(s.dovuto) || 0; c.versato += Number(s.versato) || 0; sStr.set(k, c) }
  const gestKeys = [...new Set(rso.map(q => `${q.cod_sta}|${q.cod_gestione}`))]
  const straordinarie = gestKeys.map(k => {
    const [cs, cg] = k.split('|').map(Number)
    const rate = rateStr.filter(r => r.cod_sta === cs && r.cod_gestione === cg && !r.nascosta).sort((a, b) => a.num_rata - b.num_rata)
      .map(r => ({ ...r, importo: impStr.get(`${cs}|${cg}|${r.num_rata}`) ?? 0, versamenti: vStrMap.get(`${cs}|${cg}|${r.num_rata}`) || [] }))
    const sal = sStr.get(k) || { dovuto: 0, versato: 0 }
    return { cod_sta: cs, cod_gestione: cg, nome: nomeMap.get(k), condominio: condMap.get(String(cs)) || `Stabile ${cs}`, rate, dovuto: sal.dovuto, versato: sal.versato, saldo: sal.dovuto - sal.versato }
  }).sort((a, b) => a.condominio.localeCompare(b.condominio))

  return { ordinarie, straordinarie }
}
