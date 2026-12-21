import { useState } from 'react'
import {
  fetchMieiDocumenti, fetchCondominiiFull, fetchDocumentiCondominio, urlDocumento, caricaDocumento, eliminaDocumento, notificaStabile,
  fetchMieiDocumentiRiservati, fetchGruppiStabile, fetchPersoneStabile, creaGruppo, aggiornaGruppo, eliminaGruppo,
  fetchDocumentiRiservatiGruppo, caricaDocumentoRiservato, eliminaDocumentoRiservato, notificaGruppo,
  fetchMieiDocumentiPersonali, fetchDocumentiPersonaliStabile, caricaDocumentoPersonale, eliminaDocumentoPersonale, notificaPersonale,
} from '../lib/data.js'
import { useAsync, fmtData } from '../lib/util.js'
import { useAuth } from '../auth/AuthProvider.jsx'

const CATEGORIE = ['convocazione', 'verbale', 'bilancio', 'riparto', 'comunicazione', 'altro']

async function apri(bucket, path) {
  try { window.open(await urlDocumento(bucket, path), '_blank') }
  catch (e) { alert('Impossibile aprire il file: ' + e.message) }
}

function RigaDoc({ d, onElimina }) {
  return (
    <div className="w-full flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-gray-50">
      <button onClick={() => apri(d.bucket, d.storage_path)} className="min-w-0 flex items-center gap-3 text-left flex-1">
        <span className="text-lg shrink-0">📄</span>
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{d.personale && <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 mr-1 align-middle">personale</span>}{d.riservato && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 mr-1 align-middle">riservato</span>}{d.name}</div>
          <div className="text-xs text-gray-400 truncate">{d.cat || '—'}{d.year ? ` · ${d.year}` : ''}{d.size ? ` · ${d.size}` : ''}{d.uploaded_at ? ` · ${fmtData(d.uploaded_at)}` : ''}</div>
        </div>
      </button>
      <div className="flex items-center gap-3 shrink-0">
        <button onClick={() => apri(d.bucket, d.storage_path)} className="text-xs text-sky-700">Scarica</button>
        {onElimina && <button onClick={() => onElimina(d)} className="text-xs text-rose-600 hover:underline">Elimina</button>}
      </div>
    </div>
  )
}

export default function Documenti() {
  const { isAdmin } = useAuth()
  return isAdmin ? <DocumentiAdmin /> : <MieiDocumenti />
}

function MieiDocumenti() {
  const { data, loading, error } = useAsync(async () => {
    const [pub, ris, pers] = await Promise.all([
      fetchMieiDocumenti(),
      fetchMieiDocumentiRiservati().catch(() => []),
      fetchMieiDocumentiPersonali().catch(() => []),
    ])
    return [...pers, ...ris, ...pub]
  }, [])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  if (!data.length) return <p className="text-sm text-gray-500 text-center py-8">Nessun documento disponibile.</p>

  const perCond = {}
  for (const d of data) (perCond[d.condominio] ||= []).push(d)

  return (
    <div className="space-y-4">
      {Object.entries(perCond).map(([cond, docs]) => (
        <div key={cond}>
          <div className="text-xs uppercase tracking-wide text-gray-400 mb-2">{cond}</div>
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {docs.map((d, i) => <RigaDoc key={i} d={d} />)}
          </div>
        </div>
      ))}
    </div>
  )
}

function DocumentiAdmin() {
  const { data: condominii } = useAsync(fetchCondominiiFull, [])
  const [sel, setSel] = useState('')
  const [reload, setReload] = useState(0)
  const codSta = (condominii || []).find(c => String(c.id) === String(sel))?.codice

  return (
    <div className="space-y-4">
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">Scegli un condominio…</option>
        {(condominii || []).map(c => <option key={c.id} value={c.id}>{c.nome} ({c.codice})</option>)}
      </select>
      {sel && <DocsCondominio condId={sel} codSta={codSta} reloadKey={reload} onCambia={() => setReload(x => x + 1)} />}
    </div>
  )
}

function DocsCondominio({ condId, codSta, reloadKey, onCambia }) {
  const { data, loading, error } = useAsync(() => fetchDocumentiCondominio(condId), [condId, reloadKey])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  return (
    <div className="space-y-4">
      <Carica condId={condId} onCaricato={onCambia} />
      {[['docs', 'Documenti', 'docs-condominiali'], ['general_docs', 'Documenti generali', 'docs-generali']].map(([tab, label]) => (
        <div key={tab}>
          <div className="text-xs uppercase tracking-wide text-gray-400 mb-2">{label}</div>
          <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
            {(data[tab] || []).length === 0 && <div className="px-4 py-5 text-sm text-gray-400 text-center">Nessun documento.</div>}
            {(data[tab] || []).map((d, i) => <RigaDoc key={i} d={d} onElimina={async (doc) => {
              if (!window.confirm(`Eliminare il documento «${doc.name}»?`)) return
              try { await eliminaDocumento({ tabella: tab, bucket: doc.bucket, storage_path: doc.storage_path }); onCambia() }
              catch (e) { alert('Errore: ' + e.message) }
            }} />)}
          </div>
        </div>
      ))}
      {codSta != null && <DocumentiPersonali codSta={codSta} />}
      {codSta != null && <AvvisaCondomini codSta={codSta} />}
      {codSta != null && <GruppiRiservati codSta={codSta} />}
    </div>
  )
}

// ---- Documenti personali: inviati a condòmini scelti singolarmente ---------
function DocumentiPersonali({ codSta }) {
  const [reload, setReload] = useState(0)
  const { data: docs, loading } = useAsync(() => fetchDocumentiPersonaliStabile(codSta), [codSta, reload])
  const { data: persone } = useAsync(() => fetchPersoneStabile(codSta), [codSta])
  const [open, setOpen] = useState(false)

  async function elimina(d) {
    if (!window.confirm(`Eliminare il documento personale «${d.name}»?`)) return
    try { await eliminaDocumentoPersonale(d.id, d.storage_path); setReload(x => x + 1) }
    catch (e) { alert('Errore: ' + e.message) }
  }

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wide text-gray-400">Documenti personali</div>
        {!open && <button onClick={() => setOpen(true)} className="text-[11px] text-sky-700 hover:underline">+ Carica personale</button>}
      </div>
      <p className="text-[11px] text-gray-400">Visibili solo ai condòmini selezionati (e ai loro delegati).</p>
      {open && <CaricaPersonale codSta={codSta} persone={persone || []} onFatto={() => { setOpen(false); setReload(x => x + 1) }} onAnnulla={() => setOpen(false)} />}
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {loading && <div className="px-4 py-3 text-xs text-gray-400">Carico…</div>}
        {!loading && (docs || []).length === 0 && <div className="px-4 py-5 text-sm text-gray-400 text-center">Nessun documento personale.</div>}
        {(docs || []).map(d => (
          <div key={d.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <button onClick={() => apri(d.bucket, d.storage_path)} className="min-w-0 text-left flex-1">
              <div className="text-sm font-medium truncate">📄 {d.name}</div>
              <div className="text-xs text-gray-400 truncate">
                {d.cat || '—'}{d.year ? ` · ${d.year}` : ''}{d.uploaded_at ? ` · ${fmtData(d.uploaded_at)}` : ''}
                {d.destinatari?.length ? ` · ${d.destinatari.join(', ')}` : ''}
              </div>
            </button>
            <button onClick={() => elimina(d)} className="text-xs text-rose-600 hover:underline shrink-0">Elimina</button>
          </div>
        ))}
      </div>
    </div>
  )
}

function CaricaPersonale({ codSta, persone, onFatto, onAnnulla }) {
  const [sel, setSel] = useState(new Set())
  const [q, setQ] = useState('')
  const [f, setF] = useState({ nome: '', cat: 'comunicazione', anno: new Date().getFullYear(), file: null, notifica: false })
  const [busy, setBusy] = useState(false)
  const toggle = ac => setSel(s => { const n = new Set(s); n.has(ac) ? n.delete(ac) : n.add(ac); return n })
  const term = q.trim().toLowerCase()
  const vis = term ? persone.filter(p => p.nome.toLowerCase().includes(term)) : persone

  async function salva(e) {
    e.preventDefault()
    if (sel.size === 0) return alert('Seleziona almeno un destinatario.')
    if (!f.file) return alert('Seleziona un file.')
    setBusy(true)
    try {
      const id = await caricaDocumentoPersonale({ codSta, acCods: [...sel], nome: f.nome, cat: f.cat, anno: Number(f.anno), file: f.file })
      if (f.notifica) {
        try {
          const d = await notificaPersonale({ docId: id, oggetto: 'Nuovo documento riservato', messaggio: 'Gentile condòmino,\nè disponibile un nuovo documento riservato a lei nel portale condominiale. Può consultarlo nella sezione Documenti.\nCordiali saluti.' })
          alert(`Documento caricato. Email inviate: ${d.sent}${d.falliti ? ` · ${d.falliti} non riuscite` : ''}.`)
        } catch (err) { alert('Documento caricato, ma email non inviata: ' + err.message) }
      }
      onFatto()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={salva} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca un condòmino…" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="text-[11px] text-gray-400">{sel.size} destinatari selezionati</div>
      <div className="max-h-52 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50">
        {vis.map(p => (
          <label key={p.ac_cod} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-gray-50">
            <input type="checkbox" checked={sel.has(p.ac_cod)} onChange={() => toggle(p.ac_cod)} />
            <span className="min-w-0 truncate">{p.nome}{p.unita.length ? ` · Unità ${p.unita.join(', ')}` : ''}</span>
          </label>
        ))}
        {vis.length === 0 && <div className="px-3 py-3 text-xs text-gray-400">Nessun condòmino.</div>}
      </div>
      <input placeholder="Nome documento (facoltativo)" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="grid grid-cols-2 gap-2">
        <select value={f.cat} onChange={e => setF({ ...f, cat: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
          {CATEGORIE.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <input type="number" value={f.anno} onChange={e => setF({ ...f, anno: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      </div>
      <input type="file" onChange={e => setF({ ...f, file: e.target.files[0] })} className="text-xs" />
      <label className="flex items-center gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={f.notifica} onChange={e => setF({ ...f, notifica: e.target.checked })} />
        Invia notifica email ai destinatari dopo il caricamento
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Carico…' : 'Carica documento personale'}</button>
        <button type="button" onClick={onAnnulla} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </form>
  )
}

// ---- Documenti riservati a gruppi di condòmini (admin) --------------------
function GruppiRiservati({ codSta }) {
  const [reload, setReload] = useState(0)
  const ric = () => setReload(x => x + 1)
  const { data: gruppi, loading, error } = useAsync(() => fetchGruppiStabile(codSta), [codSta, reload])
  const { data: persone } = useAsync(() => fetchPersoneStabile(codSta), [codSta])
  const [nuovo, setNuovo] = useState(false)

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wide text-gray-400">Documenti riservati (gruppi)</div>
        {!nuovo && <button onClick={() => setNuovo(true)} className="text-[11px] text-sky-700 hover:underline">+ Nuovo gruppo</button>}
      </div>
      {nuovo && <EditorGruppo codSta={codSta} persone={persone || []} onFatto={() => { setNuovo(false); ric() }} onAnnulla={() => setNuovo(false)} />}
      {loading && <p className="text-sm text-gray-400">Carico i gruppi…</p>}
      {error && <p className="text-sm text-rose-600">Errore: {error}</p>}
      {gruppi && gruppi.length === 0 && !nuovo && (
        <p className="text-sm text-gray-400">Nessun gruppo. Crea un gruppo per condividere documenti con una parte dei condòmini.</p>
      )}
      {(gruppi || []).map(g => <CardGruppo key={g.id} g={g} codSta={codSta} persone={persone || []} onCambia={ric} />)}
    </div>
  )
}

function EditorGruppo({ codSta, persone, gruppo, onFatto, onAnnulla }) {
  const [nome, setNome] = useState(gruppo?.nome || '')
  const [sel, setSel] = useState(new Set(gruppo?.membri || []))
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const toggle = ac => setSel(s => { const n = new Set(s); n.has(ac) ? n.delete(ac) : n.add(ac); return n })
  const term = q.trim().toLowerCase()
  const vis = term ? persone.filter(p => p.nome.toLowerCase().includes(term)) : persone

  async function salva() {
    if (!nome.trim()) return alert('Dai un nome al gruppo.')
    if (sel.size === 0) return alert('Seleziona almeno un utente.')
    setBusy(true)
    try {
      if (gruppo) await aggiornaGruppo(gruppo.id, nome.trim(), [...sel])
      else await creaGruppo(codSta, nome.trim(), [...sel])
      onFatto()
    } catch (e) { alert(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome del gruppo (es. Scala A, Consiglieri)"
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca un condòmino…"
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="text-[11px] text-gray-400">{sel.size} selezionati</div>
      <div className="max-h-60 overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-50">
        {vis.map(p => (
          <label key={p.ac_cod} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer hover:bg-gray-50">
            <input type="checkbox" checked={sel.has(p.ac_cod)} onChange={() => toggle(p.ac_cod)} />
            <span className="min-w-0 truncate">{p.nome}{p.unita.length ? ` · Unità ${p.unita.join(', ')}` : ''}</span>
          </label>
        ))}
        {vis.length === 0 && <div className="px-3 py-3 text-xs text-gray-400">Nessun utente.</div>}
      </div>
      <div className="flex gap-2">
        <button onClick={salva} disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? 'Salvo…' : (gruppo ? 'Salva modifiche' : 'Crea gruppo')}
        </button>
        <button onClick={onAnnulla} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </div>
  )
}

function CardGruppo({ g, codSta, persone, onCambia }) {
  const [tab, setTab] = useState(null)   // null | 'docs' | 'edit' | 'mail'
  async function elimina() {
    if (!window.confirm(`Eliminare il gruppo «${g.nome}»? I documenti riservati a questo gruppo verranno rimossi.`)) return
    try { await eliminaGruppo(g.id); onCambia() } catch (e) { alert(e.message) }
  }
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold truncate">{g.nome}</div>
          <div className="text-[11px] text-gray-400">{g.membri.length} membri · {g.n_doc} documenti</div>
        </div>
        <div className="flex gap-2 shrink-0 text-[11px]">
          <button onClick={() => setTab(tab === 'docs' ? null : 'docs')} className="text-sky-700 hover:underline">Documenti</button>
          <button onClick={() => setTab(tab === 'edit' ? null : 'edit')} className="text-gray-600 hover:underline">Modifica</button>
          <button onClick={() => setTab(tab === 'mail' ? null : 'mail')} className="text-gray-600 hover:underline">Email</button>
          <button onClick={elimina} className="text-rose-600 hover:underline">Elimina</button>
        </div>
      </div>
      {tab === 'edit' && <EditorGruppo codSta={codSta} persone={persone} gruppo={g} onFatto={() => { setTab(null); onCambia() }} onAnnulla={() => setTab(null)} />}
      {tab === 'docs' && <DocsGruppo g={g} codSta={codSta} onCambia={onCambia} />}
      {tab === 'mail' && <MailGruppo g={g} onFatto={() => setTab(null)} />}
    </div>
  )
}

function DocsGruppo({ g, codSta, onCambia }) {
  const [reload, setReload] = useState(0)
  const { data, loading } = useAsync(() => fetchDocumentiRiservatiGruppo(g.id), [g.id, reload])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ nome: '', cat: 'comunicazione', anno: new Date().getFullYear(), file: null, notifica: false })
  const [busy, setBusy] = useState(false)

  async function salva(e) {
    e.preventDefault()
    if (!f.file) return alert('Seleziona un file.')
    setBusy(true)
    try {
      await caricaDocumentoRiservato({ gruppoId: g.id, codSta, nome: f.nome, cat: f.cat, anno: Number(f.anno), file: f.file })
      if (f.notifica) {
        try {
          const d = await notificaGruppo({ gruppoId: g.id, oggetto: 'Nuovo documento disponibile', messaggio: 'Gentile condòmino,\nè disponibile un nuovo documento riservato nel portale condominiale. Può consultarlo nella sezione Documenti.\nCordiali saluti.' })
          alert(`Documento caricato. Email inviate: ${d.sent}${d.falliti ? ` · ${d.falliti} non riuscite` : ''}.`)
        } catch (err) { alert('Documento caricato, ma email non inviata: ' + err.message) }
      }
      setF({ nome: '', cat: 'comunicazione', anno: new Date().getFullYear(), file: null, notifica: false }); setOpen(false); setReload(x => x + 1); onCambia()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }
  async function elimina(d) {
    if (!window.confirm('Eliminare il documento?')) return
    try { await eliminaDocumentoRiservato(d.id, d.storage_path); setReload(x => x + 1); onCambia() } catch (e) { alert(e.message) }
  }

  return (
    <div className="space-y-2">
      <div className="border border-gray-100 rounded-xl divide-y divide-gray-50">
        {loading && <div className="px-3 py-2 text-xs text-gray-400">Carico…</div>}
        {(data || []).map(d => (
          <div key={d.id} className="flex items-center justify-between px-3 py-1.5 text-sm">
            <button onClick={() => apri(d.bucket, d.storage_path)} className="min-w-0 truncate text-left">📄 {d.name}</button>
            <button onClick={() => elimina(d)} className="text-[11px] text-rose-600 shrink-0 ml-2">Elimina</button>
          </div>
        ))}
        {!loading && (data || []).length === 0 && <div className="px-3 py-2 text-xs text-gray-400">Nessun documento riservato.</div>}
      </div>
      {open ? (
        <form onSubmit={salva} className="space-y-2">
          <input placeholder="Nome (facoltativo)" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <select value={f.cat} onChange={e => setF({ ...f, cat: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
              {CATEGORIE.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" value={f.anno} onChange={e => setF({ ...f, anno: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
          </div>
          <input type="file" onChange={e => setF({ ...f, file: e.target.files[0] })} className="text-xs" />
          <label className="flex items-center gap-2 text-xs text-gray-600">
            <input type="checkbox" checked={f.notifica} onChange={e => setF({ ...f, notifica: e.target.checked })} />
            Invia notifica email al gruppo dopo il caricamento
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Carico…' : 'Carica nel gruppo'}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
          </div>
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="w-full border border-gray-200 text-gray-700 rounded-xl py-2 text-sm font-medium hover:bg-gray-50">+ Carica documento per il gruppo</button>
      )}
    </div>
  )
}

function MailGruppo({ g, onFatto }) {
  const [oggetto, setOggetto] = useState('Comunicazione dallo studio')
  const [messaggio, setMessaggio] = useState('Gentile condòmino,\nle inviamo una comunicazione riservata. Può consultare i documenti nel portale condominiale.\nCordiali saluti.')
  const [busy, setBusy] = useState(false)
  async function invia() {
    if (!messaggio.trim()) return alert('Scrivi il messaggio.')
    if (!window.confirm(`Inviare l'email ai ${g.membri.length} membri del gruppo «${g.nome}»?`)) return
    setBusy(true)
    try {
      const d = await notificaGruppo({ gruppoId: g.id, oggetto, messaggio })
      alert(`Inviate ${d.sent} email${d.falliti ? ` · ${d.falliti} non riuscite` : ''} (${d.destinatari} con indirizzo).`)
      onFatto()
    } catch (e) { alert('Errore: ' + e.message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-2">
      <input value={oggetto} onChange={e => setOggetto(e.target.value)} placeholder="Oggetto" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <textarea value={messaggio} onChange={e => setMessaggio(e.target.value)} rows={4} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <button onClick={invia} disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Invio…' : 'Invia al gruppo'}</button>
        <button onClick={onFatto} className="text-sm text-gray-500 px-3">Chiudi</button>
      </div>
      <p className="text-[11px] text-gray-400">Va solo ai membri del gruppo che hanno un indirizzo email.</p>
    </div>
  )
}

// Invio manuale di una notifica email ai condòmini dello stabile. Non parte mai
// da solo: l'admin lo usa quando vuole (es. dopo aver caricato i documenti).
function AvvisaCondomini({ codSta }) {
  const [open, setOpen] = useState(false)
  const [oggetto, setOggetto] = useState('Nuovi documenti disponibili')
  const [messaggio, setMessaggio] = useState(
    'Gentile condòmino,\nsono disponibili nuovi documenti nel portale condominiale. Può consultarli accedendo alla sezione Documenti.\nCordiali saluti.'
  )
  const [busy, setBusy] = useState(false)
  const [esito, setEsito] = useState('')

  async function invia() {
    if (!messaggio.trim()) return alert('Scrivi il messaggio.')
    if (!window.confirm('Inviare la notifica via email ai condòmini di questo stabile?')) return
    setBusy(true); setEsito('')
    try {
      const d = await notificaStabile({ cod_sta: codSta, oggetto, messaggio })
      setEsito(`Inviate ${d.sent} email${d.falliti ? ` · ${d.falliti} non riuscite` : ''} (${d.destinatari} con indirizzo).`)
      setOpen(false)
    } catch (e) { alert('Errore: ' + e.message) }
    setBusy(false)
  }

  if (!open) return (
    <div className="pt-1">
      <button onClick={() => setOpen(true)}
        className="w-full border border-gray-200 text-gray-700 rounded-xl py-2.5 text-sm font-medium hover:bg-gray-50">
        ✉ Avvisa i condòmini via email
      </button>
      {esito && <p className="text-[11px] text-emerald-600 mt-1 text-center">{esito}</p>}
    </div>
  )

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <div className="text-xs uppercase tracking-wide text-gray-400">Notifica ai condòmini</div>
      <input value={oggetto} onChange={e => setOggetto(e.target.value)} placeholder="Oggetto"
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <textarea value={messaggio} onChange={e => setMessaggio(e.target.value)} rows={5}
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <button onClick={invia} disabled={busy}
          className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? 'Invio…' : 'Invia email'}
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
      <p className="text-[11px] text-gray-400">Va solo ai condòmini di questo stabile che hanno un indirizzo email. Nessun invio automatico: parte solo ora, su tua conferma.</p>
    </div>
  )
}

function Carica({ condId, onCaricato }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ tabella: 'docs', nome: '', cat: 'convocazione', anno: new Date().getFullYear(), file: null })
  const [busy, setBusy] = useState(false)

  async function salva(e) {
    e.preventDefault()
    if (!f.file) return alert('Seleziona un file.')
    setBusy(true)
    try {
      const bucket = f.tabella === 'docs' ? 'docs-condominiali' : 'docs-generali'
      await caricaDocumento({ tabella: f.tabella, bucket, condId, nome: f.nome, cat: f.cat, anno: Number(f.anno), file: f.file })
      setF({ tabella: 'docs', nome: '', cat: 'convocazione', anno: new Date().getFullYear(), file: null }); setOpen(false); onCaricato()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="w-full bg-studio text-white rounded-xl py-2.5 text-sm font-semibold">+ Carica documento</button>
  return (
    <form onSubmit={salva} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <select value={f.tabella} onChange={e => setF({ ...f, tabella: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
          <option value="docs">Documenti</option>
          <option value="general_docs">Documenti generali</option>
        </select>
        <select value={f.cat} onChange={e => setF({ ...f, cat: e.target.value })} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
          {CATEGORIE.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <input placeholder="Nome (facoltativo)" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <input type="number" value={f.anno} onChange={e => setF({ ...f, anno: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <input type="file" onChange={e => setF({ ...f, file: e.target.files[0] })} className="text-xs" />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Carico…' : 'Carica'}</button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </form>
  )
}
