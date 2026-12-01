import { useState } from 'react'
import {
  fetchCondominii, fetchStraordinarieAdmin, toggleRataStraordinaria,
  caricaDocumentoStraordinaria, eliminaDocumentoStraordinaria, urlDocStraordinaria,
} from '../lib/data.js'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'

async function apriDoc(path) {
  try { window.open(await urlDocStraordinaria(path), '_blank') } catch (e) { alert(e.message) }
}

export default function StraordinarieAdmin() {
  const { data: condominii, loading } = useAsync(fetchCondominii, [])
  const [sel, setSel] = useState('')
  const [reload, setReload] = useState(0)
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Gestioni straordinarie</h2>
        <p className="text-xs text-gray-400">Rate (con possibilità di nasconderle) e documenti, per stabile</p>
      </div>
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {sel && <Lista codSta={sel} reloadKey={reload} onCambia={() => setReload(x => x + 1)} />}
    </div>
  )
}

function Lista({ codSta, reloadKey, onCambia }) {
  const { data, loading, error } = useAsync(() => fetchStraordinarieAdmin(codSta), [codSta, reloadKey])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-6">Nessuna gestione straordinaria per questo stabile.</p>
  return <div className="space-y-3">{data.map(g => <CardAdmin key={g.cod_gestione} g={g} onCambia={onCambia} />)}</div>
}

function CardAdmin({ g, onCambia }) {
  const [busy, setBusy] = useState(null)
  async function toggle(r) {
    setBusy(r.num_rata)
    try { await toggleRataStraordinaria(g.cod_sta, g.cod_gestione, r.num_rata, !r.nascosta); onCambia() }
    catch (e) { alert('Errore: ' + e.message) }
    setBusy(null)
  }
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
      <div className="min-w-0">
        <div className="font-semibold truncate">{g.nome || 'Straordinaria'}</div>
        <div className="text-[11px] text-gray-400">{g.aperta ? 'aperta' : 'chiusa — solo documenti'}</div>
      </div>

      {g.aperta && (
        <div>
          <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">Schema rate</div>
          <div className="divide-y divide-gray-50 border border-gray-100 rounded-xl">
            {g.rate.map(r => (
              <div key={r.num_rata} className={'flex items-center justify-between gap-3 px-3 py-2 text-sm ' + (r.nascosta ? 'opacity-50' : '')}>
                <div className="min-w-0">
                  <div className="truncate">Rata {r.num_rata}{r.descrizione ? ' · ' + r.descrizione : ''}{r.nascosta ? ' · (nascosta)' : ''}</div>
                  <div className="text-xs text-gray-400">Scad. {fmtData(r.scadenza)} · {fmtEur(r.importo_totale)}</div>
                </div>
                <button onClick={() => toggle(r)} disabled={busy === r.num_rata}
                  className={'text-[11px] px-2 py-1 rounded-lg shrink-0 disabled:opacity-50 ' + (r.nascosta ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600')}>
                  {r.nascosta ? 'Mostra' : 'Nascondi'}
                </button>
              </div>
            ))}
            {g.rate.length === 0 && <div className="px-3 py-3 text-xs text-gray-400">Nessuna rata.</div>}
          </div>
        </div>
      )}

      {g.aperta && <Condomini g={g} />}

      <DocsStraord g={g} onCambia={onCambia} />
    </div>
  )
}

function Condomini({ g }) {
  const [open, setOpen] = useState(false)
  const lista = g.condomini || []
  const totDov = lista.reduce((s, c) => s + (Number(c.dovuto) || 0), 0)
  const totSal = lista.reduce((s, c) => s + (Number(c.saldo) || 0), 0)
  return (
    <div>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between text-[11px] uppercase tracking-wide text-gray-400 mb-1">
        <span>Condòmini ({lista.length}) · dovuto {fmtEur(totDov)} · saldo {fmtEur(totSal)}</span>
        <span>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="space-y-2">
          {lista.map(c => (
            <div key={c.ac_cod} className="border border-gray-100 rounded-xl px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{c.nome}</div>
                  {c.unita && <div className="text-[11px] text-gray-400">Unità {c.unita}{c.interni ? ` · int. ${c.interni}` : ''}</div>}
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-gray-400">dovuto {fmtEur(c.dovuto)} · versato {fmtEur(c.versato)}</div>
                  <div className={'text-sm font-semibold ' + (Number(c.saldo) > 0.005 ? 'text-rose-600' : 'text-emerald-600')}>saldo {fmtEur(c.saldo)}</div>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {c.rate.map(r => (
                  <span key={r.num_rata}
                    className={'text-[11px] px-2 py-0.5 rounded-lg ' + (r.nascosta ? 'bg-gray-50 text-gray-400 line-through' : 'bg-amber-50 text-amber-800')}>
                    R{r.num_rata} {fmtEur(r.importo)}
                  </span>
                ))}
                {c.rate.length === 0 && <span className="text-[11px] text-gray-400">nessuna rata</span>}
              </div>
            </div>
          ))}
          {lista.length === 0 && <div className="text-xs text-gray-400">Nessun condòmino con rate.</div>}
        </div>
      )}
    </div>
  )
}

function DocsStraord({ g, onCambia }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ nome: '', file: null })
  const [busy, setBusy] = useState(false)

  async function carica(e) {
    e.preventDefault()
    if (!f.file) return alert('Seleziona un file.')
    setBusy(true)
    try {
      await caricaDocumentoStraordinaria({ cod_sta: g.cod_sta, cod_gestione: g.cod_gestione, nome: f.nome, file: f.file })
      setF({ nome: '', file: null }); setOpen(false); onCambia()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }
  async function elimina(d) {
    if (!window.confirm('Eliminare il documento?')) return
    try { await eliminaDocumentoStraordinaria(d.id, d.storage_path); onCambia() } catch (e) { alert(e.message) }
  }

  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">Documenti</div>
      <div className="space-y-1">
        {g.documenti.map(d => (
          <div key={d.id} className="flex items-center justify-between text-sm bg-gray-50 rounded-lg px-3 py-1.5">
            <button onClick={() => apriDoc(d.storage_path)} className="truncate text-left">📄 {d.nome}</button>
            <button onClick={() => elimina(d)} className="text-[11px] text-rose-600 shrink-0 ml-2">Elimina</button>
          </div>
        ))}
        {g.documenti.length === 0 && <div className="text-xs text-gray-400">Nessun documento.</div>}
      </div>
      {open ? (
        <form onSubmit={carica} className="mt-2 space-y-2">
          <input placeholder="Nome (facoltativo)" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
          <input type="file" onChange={e => setF({ ...f, file: e.target.files[0] })} className="text-xs" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Carico…' : 'Carica'}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
          </div>
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="mt-2 w-full border border-gray-200 text-gray-700 rounded-xl py-2 text-sm font-medium hover:bg-gray-50">+ Carica documento</button>
      )}
    </div>
  )
}
