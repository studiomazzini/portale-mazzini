import { useState } from 'react'
import { fetchAvvisi, fetchCondominii, creaAvviso, urlAllegatoAvviso, eliminaAvviso } from '../lib/data.js'
import { useAsync, fmtData } from '../lib/util.js'

async function apriAllegato(path) {
  try { window.open(await urlAllegatoAvviso(path), '_blank') }
  catch (e) { alert('Impossibile aprire l\'allegato: ' + e.message) }
}
import { useAuth } from '../auth/AuthProvider.jsx'

export default function Avvisi() {
  const { isAdmin } = useAuth()
  const [reload, setReload] = useState(0)
  const { data, loading, error } = useAsync(fetchAvvisi, [reload])

  return (
    <div className="space-y-4">
      {isAdmin && <NuovoAvviso onCreato={() => setReload(x => x + 1)} />}
      {loading ? <p className="text-sm text-gray-400">Carico…</p>
        : error ? <p className="text-sm text-rose-600">Errore: {error}</p>
        : (data.length === 0 ? <p className="text-sm text-gray-500 text-center py-8">Nessun avviso.</p>
          : <div className="space-y-2">{data.map(a => (
              <div key={a.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-semibold">{a.titolo}</div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-gray-400">{fmtData(a.creato_il)}</span>
                    {isAdmin && (
                      <button
                        onClick={async () => { if (!window.confirm('Eliminare questo avviso?')) return; try { await eliminaAvviso(a); setReload(x => x + 1) } catch (e) { alert(e.message) } }}
                        className="text-[11px] text-rose-600 hover:underline">Elimina</button>
                    )}
                  </div>
                </div>
                <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{a.testo}</p>
                {(a.avvisi_allegati_v2 || []).length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {a.avvisi_allegati_v2.map(al => (
                      <button key={al.id} onClick={() => apriAllegato(al.path)}
                        className="text-xs text-sky-700 underline inline-flex items-center gap-1">📎 {al.nome || 'allegato'}</button>
                    ))}
                  </div>
                )}
                {a.cod_sta == null && <span className="inline-block mt-2 text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">globale</span>}
              </div>
            ))}</div>)}
    </div>
  )
}

function NuovoAvviso({ onCreato }) {
  const { data: condominii } = useAsync(fetchCondominii, [])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ cod_sta: '', titolo: '', testo: '' })
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)

  async function salva(e) {
    e.preventDefault(); setBusy(true)
    try {
      await creaAvviso({ cod_sta: f.cod_sta ? Number(f.cod_sta) : null, titolo: f.titolo, testo: f.testo, files })
      setF({ cod_sta: '', titolo: '', testo: '' }); setFiles([]); setOpen(false); onCreato()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="w-full bg-studio text-white rounded-xl py-2.5 text-sm font-semibold">+ Nuovo avviso</button>
  return (
    <form onSubmit={salva} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <select value={f.cod_sta} onChange={e => setF({ ...f, cod_sta: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
        <option value="">Tutti gli stabili (globale)</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome}</option>)}
      </select>
      <input required placeholder="Titolo" value={f.titolo} onChange={e => setF({ ...f, titolo: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <textarea required placeholder="Testo dell'avviso" value={f.testo} onChange={e => setF({ ...f, testo: e.target.value })} rows={4} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <input type="file" multiple onChange={e => setFiles([...e.target.files])} className="text-xs" />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Invio…' : 'Pubblica'}</button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </form>
  )
}
