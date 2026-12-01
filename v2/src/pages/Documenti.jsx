import { useState } from 'react'
import { fetchMieiDocumenti, fetchCondominiiFull, fetchDocumentiCondominio, urlDocumento, caricaDocumento } from '../lib/data.js'
import { useAsync, fmtData } from '../lib/util.js'
import { useAuth } from '../auth/AuthProvider.jsx'

const CATEGORIE = ['convocazione', 'verbale', 'bilancio', 'riparto', 'comunicazione', 'altro']

async function apri(bucket, path) {
  try { window.open(await urlDocumento(bucket, path), '_blank') }
  catch (e) { alert('Impossibile aprire il file: ' + e.message) }
}

function RigaDoc({ d }) {
  return (
    <button onClick={() => apri(d.bucket, d.storage_path)}
      className="w-full flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-gray-50 text-left">
      <div className="min-w-0 flex items-center gap-3">
        <span className="text-lg shrink-0">📄</span>
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{d.name}</div>
          <div className="text-xs text-gray-400 truncate">{d.cat || '—'}{d.year ? ` · ${d.year}` : ''}{d.size ? ` · ${d.size}` : ''}{d.uploaded_at ? ` · ${fmtData(d.uploaded_at)}` : ''}</div>
        </div>
      </div>
      <span className="text-xs text-sky-700 shrink-0">Scarica</span>
    </button>
  )
}

export default function Documenti() {
  const { isAdmin } = useAuth()
  return isAdmin ? <DocumentiAdmin /> : <MieiDocumenti />
}

function MieiDocumenti() {
  const { data, loading, error } = useAsync(fetchMieiDocumenti, [])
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

  return (
    <div className="space-y-4">
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">Scegli un condominio…</option>
        {(condominii || []).map(c => <option key={c.id} value={c.id}>{c.nome} ({c.codice})</option>)}
      </select>
      {sel && <DocsCondominio condId={sel} reloadKey={reload} onCambia={() => setReload(x => x + 1)} />}
    </div>
  )
}

function DocsCondominio({ condId, reloadKey, onCambia }) {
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
            {(data[tab] || []).map((d, i) => <RigaDoc key={i} d={d} />)}
          </div>
        </div>
      ))}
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
