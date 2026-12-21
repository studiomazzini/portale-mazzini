import { useRef, useState } from 'react'
import { fetchSegnalazioni, creaSegnalazione, aggiornaSegnalazione, inviaMessaggioSegnalazione, eliminaSegnalazione, urlAllegato, fetchMieiCondominii } from '../lib/data.js'
import { useAsync, fmtDataOra, nomePersona } from '../lib/util.js'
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
  const [busy, setBusy] = useState(false)
  const [aperto, setAperto] = useState(false)

  async function apri(path) { try { window.open(await urlAllegato(path), '_blank') } catch (e) { alert(e.message) } }

  async function cambiaStato(stato) {
    setBusy(true)
    try { await aggiornaSegnalazione(s.id, { stato }); onChange() }
    catch (e) { alert(e.message) } finally { setBusy(false) }
  }

  async function elimina() {
    if (!window.confirm(`Eliminare definitivamente la segnalazione «${s.oggetto}»?\n\nVerranno cancellati anche tutti i messaggi e gli allegati. L'operazione non è reversibile.`)) return
    setBusy(true)
    try { await eliminaSegnalazione(s.id); onChange() }
    catch (e) { alert('Errore: ' + e.message) } finally { setBusy(false) }
  }

  const etichetta = (item) => item.da_studio ? 'Studio' : (isAdmin ? (s.persona ? nomePersona(s.persona) : 'Condòmino') : 'Tu')

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <button onClick={() => setAperto(o => !o)} className="w-full text-left">
        <div className="flex items-baseline justify-between gap-2">
          <div className="font-semibold">{s.oggetto}</div>
          <span className={'text-[10px] px-2 py-0.5 rounded-full shrink-0 ' + (STATO[s.stato] || '')}>{STATO_LABEL[s.stato] || s.stato}</span>
        </div>
        <div className="text-[11px] text-gray-400">{fmtDataOra(s.creato_il)}</div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-gray-500">
          {isAdmin && s.persona && <span>👤 {nomePersona(s.persona)}</span>}
          {s.condominio && <span>🏢 {s.condominio}</span>}
          {s.cod_unita != null && <span>Unità {s.cod_unita}</span>}
          {s.thread.length > 1 && <span className="text-gray-400">💬 {s.thread.length} messaggi</span>}
        </div>
      </button>

      {/* Anteprima chiusa: solo il primo messaggio; aperta: tutto il thread */}
      <div className="mt-3 space-y-2">
        {(aperto ? s.thread : s.thread.slice(0, 1)).map(item => (
          <div key={item.key} className={'flex ' + (item.da_studio ? 'justify-end' : 'justify-start')}>
            <div className={'max-w-[88%] rounded-2xl px-3 py-2 ' + (item.da_studio ? 'bg-[#f3e7ec]' : 'bg-gray-100')}>
              <div className="text-[10px] text-gray-400 mb-0.5">{etichetta(item)} · {fmtDataOra(item.creato_il)}</div>
              {item.testo && <p className="text-sm text-gray-700 whitespace-pre-wrap">{item.testo}</p>}
              {item.allegati.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-1">
                  {item.allegati.map(a => (
                    <button key={a.id} onClick={() => apri(a.path)} className="text-xs text-sky-700 underline">📎 {a.nome || 'allegato'}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {!aperto && s.thread.length > 1 && (
        <button onClick={() => setAperto(true)} className="text-xs text-studio mt-2">Vedi conversazione ({s.thread.length} messaggi) ▾</button>
      )}

      {aperto && (
        <div className="mt-3 border-t border-gray-100 pt-3 space-y-3">
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <button disabled={busy || s.stato === 'in_lavorazione'} onClick={() => cambiaStato('in_lavorazione')} className="text-xs bg-amber-100 text-amber-700 rounded-lg px-3 py-1.5 disabled:opacity-40">In lavorazione</button>
              <button disabled={busy || s.stato === 'chiusa'} onClick={() => cambiaStato('chiusa')} className="text-xs bg-emerald-100 text-emerald-700 rounded-lg px-3 py-1.5 disabled:opacity-40">Chiudi</button>
              {s.stato === 'chiusa' && <button disabled={busy} onClick={() => cambiaStato('aperta')} className="text-xs bg-gray-100 text-gray-600 rounded-lg px-3 py-1.5">Riapri</button>}
              <button disabled={busy} onClick={elimina} className="text-xs bg-rose-50 text-rose-600 rounded-lg px-3 py-1.5 ml-auto">Elimina</button>
            </div>
          )}
          <Composer segnalazioneId={s.id} daStudio={isAdmin} onInviato={onChange} />
        </div>
      )}
    </div>
  )
}

function Composer({ segnalazioneId, daStudio, onInviato }) {
  const [testo, setTesto] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  async function invia() {
    if (!testo.trim() && files.length === 0) { alert('Scrivi un messaggio o allega un file.'); return }
    setBusy(true)
    try {
      await inviaMessaggioSegnalazione({ segnalazione_id: segnalazioneId, testo, files, daStudio })
      setTesto(''); setFiles([]); if (fileRef.current) fileRef.current.value = ''
      onInviato()
    } catch (e) { alert(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2">
      <textarea value={testo} onChange={e => setTesto(e.target.value)} rows={2}
        placeholder={daStudio ? 'Rispondi al condòmino…' : 'Scrivi un messaggio…'}
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50" />
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <span key={i} className="text-[11px] bg-gray-100 rounded-full px-2 py-0.5 flex items-center gap-1">
              {f.name}
              <button onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))} className="text-gray-400">×</button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <label className="text-xs text-gray-500 cursor-pointer border border-gray-200 rounded-lg px-3 py-1.5">
          📎 Allega
          <input ref={fileRef} type="file" multiple className="hidden" onChange={e => setFiles(f => [...f, ...e.target.files])} />
        </label>
        <button disabled={busy} onClick={invia} className="text-sm bg-studio text-white rounded-xl px-4 py-1.5 font-semibold disabled:opacity-50 ml-auto">
          {busy ? 'Invio…' : 'Invia'}
        </button>
      </div>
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
