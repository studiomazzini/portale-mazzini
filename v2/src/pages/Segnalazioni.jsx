import { useState } from 'react'
import { fetchSegnalazioni, creaSegnalazione, aggiornaSegnalazione, inviaRispostaSegnalazione, urlAllegato, fetchMieiCondominii } from '../lib/data.js'
import { useAsync, fmtData, nomePersona } from '../lib/util.js'
import { useAuth } from '../auth/AuthProvider.jsx'

const STATO = {
  aperta: 'bg-rose-100 text-rose-700', in_lavorazione: 'bg-amber-100 text-amber-700', chiusa: 'bg-emerald-100 text-emerald-700',
}
const STATO_LABEL = { aperta: 'Aperta', in_lavorazione: 'In lavorazione', chiusa: 'Chiusa' }

export default function Segnalazioni() {
  const { isAdmin } = useAuth()
  const [reload, setReload] = useState(0)
  const { data, loading, error } = useAsync(fetchSegnalazioni, [reload])

  return (
    <div className="space-y-4">
      {!isAdmin && <NuovaSegnalazione onCreato={() => setReload(x => x + 1)} />}
      {loading ? <p className="text-sm text-gray-400">Carico…</p>
        : error ? <p className="text-sm text-rose-600">Errore: {error}</p>
        : (data.length === 0 ? <p className="text-sm text-gray-500 text-center py-8">Nessuna segnalazione.</p>
          : <div className="space-y-2">{data.map(s => <SegnCard key={s.id} s={s} isAdmin={isAdmin} onChange={() => setReload(x => x + 1)} />)}</div>)}
    </div>
  )
}

function SegnCard({ s, isAdmin, onChange }) {
  const [risposta, setRisposta] = useState(s.risposta || '')
  const [busy, setBusy] = useState(false)

  async function salva(stato) {
    setBusy(true)
    const nuova = risposta.trim()
    const cambiata = nuova && nuova !== (s.risposta || '').trim()   // invia l'email solo se la risposta è nuova/modificata
    try {
      await aggiornaSegnalazione(s.id, { stato, risposta })
      if (cambiata) {
        try { await inviaRispostaSegnalazione(s.id) }
        catch (e) { alert('Risposta salvata, ma email al condòmino non inviata: ' + e.message) }
      }
      onChange()
    }
    catch (e) { alert(e.message) } finally { setBusy(false) }
  }
  async function apri(path) { try { window.open(await urlAllegato(path), '_blank') } catch (e) { alert(e.message) } }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-semibold">{s.oggetto}</div>
        <span className={'text-[10px] px-2 py-0.5 rounded-full shrink-0 ' + (STATO[s.stato] || '')}>{STATO_LABEL[s.stato] || s.stato}</span>
      </div>
      <div className="text-[11px] text-gray-400">{fmtData(s.creato_il)}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-gray-500">
        {isAdmin && s.persona && <span>👤 {nomePersona(s.persona)}</span>}
        {s.condominio && <span>🏢 {s.condominio}</span>}
        {s.cod_unita != null && <span>Unità {s.cod_unita}</span>}
      </div>
      <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{s.testo}</p>

      {(s.segnalazioni_allegati_v2 || []).length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {s.segnalazioni_allegati_v2.map(a => (
            <button key={a.id} onClick={() => apri(a.path)} className="text-xs text-sky-700 underline">{a.nome || 'allegato'}</button>
          ))}
        </div>
      )}

      {s.risposta && !isAdmin && (
        <div className="mt-2 bg-gray-50 rounded-xl p-3 text-sm"><span className="text-[11px] text-gray-400">Risposta dello studio</span><p className="whitespace-pre-wrap">{s.risposta}</p></div>
      )}

      {isAdmin && (
        <div className="mt-3 border-t border-gray-100 pt-3 space-y-2">
          <textarea value={risposta} onChange={e => setRisposta(e.target.value)} placeholder="Risposta…" rows={2} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => salva('in_lavorazione')} className="text-xs bg-amber-100 text-amber-700 rounded-lg px-3 py-1.5">In lavorazione</button>
            <button disabled={busy} onClick={() => salva('chiusa')} className="text-xs bg-emerald-100 text-emerald-700 rounded-lg px-3 py-1.5">Chiudi</button>
            <button disabled={busy} onClick={() => salva(s.stato)} className="text-xs bg-gray-100 text-gray-600 rounded-lg px-3 py-1.5">Salva risposta</button>
          </div>
        </div>
      )}
    </div>
  )
}

function NuovaSegnalazione({ onCreato }) {
  const { data: condominii } = useAsync(fetchMieiCondominii, [])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ cod_sta: '', oggetto: '', testo: '' })
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)

  async function salva(e) {
    e.preventDefault(); setBusy(true)
    const c = (condominii || []).find(x => String(x.cod_sta) === String(f.cod_sta))
    try {
      await creaSegnalazione({ cod_sta: c?.cod_sta, cod_unita: c?.cod_unita, ac_cod: c?.ac_cod, oggetto: f.oggetto, testo: f.testo, files })
      setF({ cod_sta: '', oggetto: '', testo: '' }); setFiles([]); setOpen(false); onCreato()
    } catch (err) { alert(err.message) } finally { setBusy(false) }
  }

  if (!open) return <button onClick={() => setOpen(true)} className="w-full bg-studio text-white rounded-xl py-2.5 text-sm font-semibold">+ Nuova segnalazione</button>
  return (
    <form onSubmit={salva} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2">
      <select required value={f.cod_sta} onChange={e => setF({ ...f, cod_sta: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50">
        <option value="">Condominio…</option>
        {(condominii || []).map(c => <option key={c.cod_sta} value={c.cod_sta}>{c.nome}</option>)}
      </select>
      <input required placeholder="Oggetto" value={f.oggetto} onChange={e => setF({ ...f, oggetto: e.target.value })} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <textarea required placeholder="Descrizione" value={f.testo} onChange={e => setF({ ...f, testo: e.target.value })} rows={4} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      <input type="file" multiple onChange={e => setFiles([...e.target.files])} className="text-xs" />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="bg-studio text-white rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Invio…' : 'Invia'}</button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 px-3">Annulla</button>
      </div>
    </form>
  )
}
