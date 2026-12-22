import { useState } from 'react'
import {
  fetchCondominiiFull, fetchFornitoriStabile, cercaFornitori, creaFornitore, aggiornaFornitore,
  eliminaFornitore, collegaFornitore, scollegaFornitore, fetchInterventiStabile, creaIntervento,
  apriInterventoEmail, aggiornaStatoIntervento, eliminaIntervento, urlAllegatoIntervento, fetchPersoneStabile,
} from '../lib/data.js'
import { useAsync, fmtDataOra } from '../lib/util.js'
import { useAuth } from '../auth/AuthProvider.jsx'

const STATI = { aperto: 'Aperto', in_corso: 'In corso', chiuso: 'Chiuso', annullato: 'Annullato' }
const STATO_COL = { aperto: 'bg-rose-100 text-rose-700', in_corso: 'bg-amber-100 text-amber-700', chiuso: 'bg-emerald-100 text-emerald-700', annullato: 'bg-gray-100 text-gray-500' }

export default function Fornitori() {
  const { isAdmin } = useAuth()
  const { data: condominii } = useAsync(fetchCondominiiFull, [])
  const [sel, setSel] = useState('')
  const c = (condominii || []).find(x => String(x.id) === String(sel))
  if (!isAdmin) return <p className="text-sm text-gray-500">Sezione riservata all'amministratore.</p>
  return (
    <div className="space-y-4">
      <select value={sel} onChange={e => setSel(e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">Scegli un condominio…</option>
        {(condominii || []).map(c => <option key={c.id} value={c.id}>{c.nome} ({c.codice})</option>)}
      </select>
      {c && <Sezione key={c.id} codSta={c.codice} nome={c.nome} />}
    </div>
  )
}

function Sezione({ codSta, nome }) {
  const [reload, setReload] = useState(0)
  const ric = () => setReload(x => x + 1)
  const { data: fornitori, loading } = useAsync(() => fetchFornitoriStabile(codSta), [codSta, reload])
  const { data: persone } = useAsync(() => fetchPersoneStabile(codSta), [codSta])
  const { data: interventi } = useAsync(() => fetchInterventiStabile(codSta), [codSta, reload])
  const [addOpen, setAddOpen] = useState(false)
  const [interventoPer, setInterventoPer] = useState(null)

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs uppercase tracking-wide text-gray-400">Fornitori di {nome}</div>
          {!addOpen && <button onClick={() => setAddOpen(true)} className="text-[11px] text-sky-700 hover:underline">+ Aggiungi fornitore</button>}
        </div>
        {addOpen && <AggiungiFornitore codSta={codSta} onFatto={() => { setAddOpen(false); ric() }} onAnnulla={() => setAddOpen(false)} />}
        {loading ? <p className="text-sm text-gray-400">Carico…</p>
          : (fornitori || []).length === 0 ? <p className="text-sm text-gray-400">Nessun fornitore collegato a questo condominio.</p>
            : <div className="space-y-2">{(fornitori || []).map(f => <CardFornitore key={f.id} f={f} codSta={codSta} onApri={() => setInterventoPer(f)} onCambia={ric} />)}</div>}
      </div>

      {interventoPer && <FormIntervento fornitore={interventoPer} codSta={codSta} persone={persone || []} onFatto={() => { setInterventoPer(null); ric() }} onAnnulla={() => setInterventoPer(null)} />}

      <div>
        <div className="text-xs uppercase tracking-wide text-gray-400 mb-2">Interventi</div>
        {(interventi || []).length === 0 ? <p className="text-sm text-gray-400">Nessun intervento.</p>
          : <div className="space-y-2">{(interventi || []).map(i => <CardIntervento key={i.id} i={i} onCambia={ric} />)}</div>}
      </div>
    </div>
  )
}

function CardFornitore({ f, codSta, onApri, onCambia }) {
  const [edit, setEdit] = useState(false)
  async function scollega() {
    if (!window.confirm(`Scollegare «${f.nome}» da questo condominio?\n(resta in anagrafica per gli altri condomìni)`)) return
    try { await scollegaFornitore(f.id, codSta); onCambia() } catch (e) { alert(e.message) }
  }
  async function elimina() {
    if (!window.confirm(`Eliminare «${f.nome}» dall'anagrafica, da TUTTI i condomìni?\nGli interventi già registrati restano nello storico.`)) return
    try { await eliminaFornitore(f.id); onCambia() } catch (e) { alert(e.message) }
  }
  if (edit) return <div className="bg-white rounded-2xl border border-gray-100 p-4"><EditFornitore f={f} onFatto={() => { setEdit(false); onCambia() }} onAnnulla={() => setEdit(false)} /></div>
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="min-w-0">
        <div className="font-semibold truncate">{f.nome}{f.categoria && <span className="text-xs text-gray-400 font-normal"> · {f.categoria}</span>}</div>
        <div className="text-xs text-gray-500 flex flex-wrap gap-x-3">
          {f.email && <span>✉ {f.email}</span>}{f.telefono && <span>☎ {f.telefono}</span>}
          {!f.email && <span className="text-amber-700">nessuna email</span>}
        </div>
        {f.note && <div className="text-[11px] text-gray-400 mt-0.5">{f.note}</div>}
      </div>
      <div className="flex flex-wrap gap-3 mt-2 text-[11px]">
        <button onClick={onApri} className="text-studio font-semibold">+ Apri intervento</button>
        <button onClick={() => setEdit(true)} className="text-gray-600 hover:underline">Modifica</button>
        <button onClick={scollega} className="text-amber-700 hover:underline">Scollega</button>
        <button onClick={elimina} className="text-rose-600 hover:underline ml-auto">Elimina</button>
      </div>
    </div>
  )
}

function EditFornitore({ f, onFatto, onAnnulla }) {
  const [v, setV] = useState({ nome: f.nome || '', categoria: f.categoria || '', email: f.email || '', telefono: f.telefono || '', note: f.note || '' })
  const [busy, setBusy] = useState(false)
  async function salva(e) {
    e.preventDefault(); if (!v.nome.trim()) return alert('Il nome è obbligatorio.')
    setBusy(true)
    try { await aggiornaFornitore(f.id, { nome: v.nome.trim(), categoria: v.categoria || null, email: v.email || null, telefono: v.telefono || null, note: v.note || null }); onFatto() }
    catch (e) { alert(e.message) } finally { setBusy(false) }
  }
  return <FormFornitoreFields v={v} setV={setV} busy={busy} onSubmit={salva} onAnnulla={onAnnulla} label="Salva modifiche" />
}

function AggiungiFornitore({ codSta, onFatto, onAnnulla }) {
  const [modo, setModo] = useState('nuovo')
  const [v, setV] = useState({ nome: '', categoria: '', email: '', telefono: '', note: '' })
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState(''); const [res, setRes] = useState([])
  async function cerca(term) { setQ(term); try { setRes(term.trim().length >= 1 ? await cercaFornitori(term) : []) } catch { setRes([]) } }
  async function creaNuovo(e) {
    e.preventDefault(); if (!v.nome.trim()) return alert('Il nome è obbligatorio.')
    setBusy(true)
    try { await creaFornitore({ ...v, nome: v.nome.trim(), codSta }); onFatto() } catch (e) { alert(e.message) } finally { setBusy(false) }
  }
  async function collega(f) { setBusy(true); try { await collegaFornitore(f.id, codSta); onFatto() } catch (e) { alert(e.message) } finally { setBusy(false) } }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <div className="flex gap-2 text-xs">
        <button onClick={() => setModo('nuovo')} className={'px-3 py-1 rounded-lg ' + (modo === 'nuovo' ? 'bg-studio text-white' : 'bg-gray-100 text-gray-600')}>Nuovo</button>
        <button onClick={() => setModo('esistente')} className={'px-3 py-1 rounded-lg ' + (modo === 'esistente' ? 'bg-studio text-white' : 'bg-gray-100 text-gray-600')}>Collega esistente</button>
      </div>
      {modo === 'nuovo'
        ? <FormFornitoreFields v={v} setV={setV} busy={busy} onSubmit={creaNuovo} onAnnulla={onAnnulla} label="Crea e collega" />
        : <div className="space-y-2">
            <input value={q} onChange={e => cerca(e.target.value)} placeholder="Cerca un fornitore già in anagrafica…" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
            <div className="border border-gray-100 rounded-xl divide-y divide-gray-50 max-h-56 overflow-auto">
              {res.map(f => (
                <button key={f.id} onClick={() => collega(f)} disabled={busy} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
                  {f.nome}{f.categoria ? ` · ${f.categoria}` : ''}
                </button>
              ))}
              {q.trim().length >= 1 && res.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">Nessun fornitore trovato. Usa «Nuovo».</div>}
            </div>
            <button onClick={onAnnulla} className="text-sm text-gray-500 px-1">Annulla</button>
          </div>}
    </div>
  )
}

function FormFornitoreFields({ v, setV, busy, onSubmit, onAnnulla, label }) {
  const set = k => e => setV({ ...v, [k]: e.target.value })
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <input required placeholder="Nome / Ditta" value={v.nome} onChange={set('nome')} className="border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <input placeholder="Categoria (es. elettricista)" value={v.categoria} onChange={set('categoria')} className="border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input type="email" placeholder="Email" value={v.email} onChange={set('email')} className="border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <input placeholder="Telefono" value={v.telefono} onChange={set('telefono')} className="border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      </div>
      <input placeholder="Note (facoltative)" value={v.note} onChange={set('note')} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Salvo…' : label}</button>
        <button type="button" onClick={onAnnulla} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </form>
  )
}

function FormIntervento({ fornitore, codSta, persone, onFatto, onAnnulla }) {
  const [f, setF] = useState({ oggetto: '', descrizione: '', referente: '' })
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const haMail = !!fornitore.email

  async function salva(e) {
    e.preventDefault(); if (!f.oggetto.trim()) return alert('Inserisci l\'oggetto.')
    if (!haMail && !window.confirm('Questo fornitore non ha email: l\'intervento verrà salvato ma non inviato. Procedere?')) return
    setBusy(true)
    try {
      const { esito } = await creaIntervento({ fornitoreId: fornitore.id, codSta, referenteAcCod: f.referente ? Number(f.referente) : null, oggetto: f.oggetto.trim(), descrizione: f.descrizione, files, invia: haMail })
      alert(haMail ? (esito?.sent ? `Intervento inviato a ${fornitore.nome} (${esito.to}).` : 'Intervento salvato.') : 'Intervento salvato (fornitore senza email).')
      onFatto()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }
  return (
    <div className="bg-white rounded-2xl border-2 border-studio/20 p-4 space-y-2">
      <div className="text-sm font-semibold">Apri intervento → {fornitore.nome}{fornitore.categoria ? ` · ${fornitore.categoria}` : ''}</div>
      <form onSubmit={salva} className="space-y-2">
        <input required placeholder="Oggetto (es. Riparazione citofono)" value={f.oggetto} onChange={e => setF({ ...f, oggetto: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <textarea placeholder="Descrizione del problema / richiesta" value={f.descrizione} onChange={e => setF({ ...f, descrizione: e.target.value })} rows={4} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <select value={f.referente} onChange={e => setF({ ...f, referente: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
          <option value="">Referente condòmino (facoltativo)…</option>
          {persone.map(p => <option key={p.ac_cod} value={p.ac_cod}>{p.nome}{p.unita.length ? ` · Unità ${p.unita.join(', ')}` : ''}</option>)}
        </select>
        <input type="file" multiple onChange={e => setFiles([...e.target.files])} className="text-xs" />
        {!haMail && <p className="text-[11px] text-amber-700">⚠ Questo fornitore non ha un'email: l'intervento verrà salvato ma non inviato. Aggiungi l'email con «Modifica».</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Invio…' : (haMail ? 'Invia intervento' : 'Salva intervento')}</button>
          <button type="button" onClick={onAnnulla} className="text-sm text-gray-500 px-3">Annulla</button>
        </div>
      </form>
    </div>
  )
}

function CardIntervento({ i, onCambia }) {
  const [busy, setBusy] = useState(false)
  async function apriAll(path) { try { window.open(await urlAllegatoIntervento(path), '_blank') } catch (e) { alert(e.message) } }
  async function stato(s) { setBusy(true); try { await aggiornaStatoIntervento(i.id, s); onCambia() } catch (e) { alert(e.message) } finally { setBusy(false) } }
  async function reinvia() {
    if (!i.fornitore) return alert('Fornitore non più disponibile.')
    if (!window.confirm('Re-inviare l\'email al fornitore?')) return
    setBusy(true)
    try { const d = await apriInterventoEmail(i.id); alert(d.sent ? `Email re-inviata (${d.to}).` : 'Email non inviata.'); onCambia() }
    catch (e) { alert('Errore: ' + e.message) } finally { setBusy(false) }
  }
  async function elimina() {
    if (!window.confirm('Eliminare questo intervento dallo storico?')) return
    setBusy(true)
    try { await eliminaIntervento(i.id); onCambia() } catch (e) { alert(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-medium truncate">{i.oggetto}</div>
        <span className={'text-[10px] px-2 py-0.5 rounded-full shrink-0 ' + (STATO_COL[i.stato] || '')}>{STATI[i.stato] || i.stato}</span>
      </div>
      <div className="text-[11px] text-gray-400">{fmtDataOra(i.creato_il)}{i.email_inviata_il ? ' · email inviata' : ''}</div>
      <div className="text-xs text-gray-500 flex flex-wrap gap-x-3">
        {i.fornitore && <span>🔧 {i.fornitore.nome}{i.fornitore.categoria ? ` (${i.fornitore.categoria})` : ''}</span>}
        {i.referente && <span>👤 {i.referente}</span>}
      </div>
      {i.descrizione && <p className="text-sm text-gray-600 whitespace-pre-wrap">{i.descrizione}</p>}
      {i.allegati.length > 0 && <div className="flex flex-wrap gap-2">{i.allegati.map(a => <button key={a.id} onClick={() => apriAll(a.path)} className="text-xs text-sky-700 underline">📎 {a.nome || 'allegato'}</button>)}</div>}
      <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
        {i.stato !== 'in_corso' && <button disabled={busy} onClick={() => stato('in_corso')} className="text-amber-700 hover:underline">In corso</button>}
        {i.stato !== 'chiuso' && <button disabled={busy} onClick={() => stato('chiuso')} className="text-emerald-700 hover:underline">Chiudi</button>}
        {i.stato !== 'aperto' && <button disabled={busy} onClick={() => stato('aperto')} className="text-gray-600 hover:underline">Riapri</button>}
        <button disabled={busy} onClick={reinvia} className="text-sky-700 hover:underline">Re-invia email</button>
        <button disabled={busy} onClick={elimina} className="text-rose-600 hover:underline ml-auto">Elimina</button>
      </div>
    </div>
  )
}
