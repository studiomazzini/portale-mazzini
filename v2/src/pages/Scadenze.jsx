import { useState } from 'react'
import { fetchRateInScadenza, inviaPromemoriaRata } from '../lib/data.js'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'

const giorniA = d => Math.ceil((new Date(d) - new Date()) / 86400000)
const etich = d => { const g = giorniA(d); return g <= 0 ? 'scade oggi' : g === 1 ? 'scade domani' : `tra ${g} giorni` }
const colore = d => { const g = giorniA(d); return g <= 3 ? 'border-rose-200 bg-rose-50' : g <= 7 ? 'border-amber-200 bg-amber-50' : 'border-sky-200 bg-sky-50' }
const coloreT = d => { const g = giorniA(d); return g <= 3 ? 'text-rose-600 font-semibold' : g <= 7 ? 'text-amber-600' : 'text-sky-600' }
const keyRata = r => `${r.cod_sta}-${r.cod_gestione}-${r.num_rata}`

export default function Scadenze() {
  const { data, loading, error } = useAsync(() => fetchRateInScadenza(15), [])
  const [busy, setBusy] = useState({})
  const [esito, setEsito] = useState({})

  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const righe = data || []

  async function promemoria(r) {
    const k = keyRata(r)
    if (!window.confirm(`Inviare i promemoria email per la rata ${r.num_rata} di ${r.condominio}?\n(Chi è già stato avvisato o non ha email viene saltato.)`)) return
    setBusy(b => ({ ...b, [k]: true }))
    try {
      const d = await inviaPromemoriaRata(r)
      const parti = [`Inviati ${d.sent}`]
      if (d.gia) parti.push(`${d.gia} già avvisati`)
      if (d.senza_email) parti.push(`${d.senza_email} senza email`)
      setEsito(e => ({ ...e, [k]: parti.join(' · ') }))
    } catch (e) { alert('Errore: ' + e.message) }
    setBusy(b => ({ ...b, [k]: false }))
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Rate in scadenza</h2>
        <p className="text-xs text-gray-400">Prossimi 15 giorni — tutti gli stabili</p>
      </div>
      {righe.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 px-4 py-8 text-center text-sm text-gray-400">
          Nessuna rata in scadenza nei prossimi 15 giorni.
        </div>
      )}
      {righe.map(r => {
        const k = keyRata(r)
        return (
          <div key={k} className={'rounded-2xl border px-4 py-3 ' + colore(r.scadenza)}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{r.condominio}</div>
                <div className="text-xs text-gray-500">Rata {r.num_rata}{r.descrizione ? ' · ' + r.descrizione : ''}</div>
                <div className="text-xs mt-0.5">
                  <span className="text-gray-500">📅 {fmtData(r.scadenza)}</span>
                  <span className={'ml-2 ' + coloreT(r.scadenza)}>⏰ {etich(r.scadenza)}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-semibold text-gray-800">{fmtEur(r.totale)}</div>
                <div className="text-[11px] text-gray-400">{r.n_quote} quote</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 mt-2 pt-2 border-t border-black/5">
              <span className="text-[11px] text-gray-500">{esito[k] || ''}</span>
              <button onClick={() => promemoria(r)} disabled={busy[k]}
                className="text-xs px-3 py-1.5 rounded-lg bg-studio text-white font-medium disabled:opacity-60">
                {busy[k] ? 'Invio…' : '📧 Invia promemoria'}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
