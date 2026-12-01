import { fetchRateInScadenza } from '../lib/data.js'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'

const giorniA = d => Math.ceil((new Date(d) - new Date()) / 86400000)
const etich = d => { const g = giorniA(d); return g <= 0 ? 'scade oggi' : g === 1 ? 'scade domani' : `tra ${g} giorni` }
const colore = d => { const g = giorniA(d); return g <= 3 ? 'border-rose-200 bg-rose-50' : g <= 7 ? 'border-amber-200 bg-amber-50' : 'border-sky-200 bg-sky-50' }
const coloreT = d => { const g = giorniA(d); return g <= 3 ? 'text-rose-600 font-semibold' : g <= 7 ? 'text-amber-600' : 'text-sky-600' }

export default function Scadenze() {
  const { data, loading, error } = useAsync(() => fetchRateInScadenza(15), [])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const righe = data || []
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
      {righe.map(r => (
        <div key={`${r.cod_sta}-${r.cod_gestione}-${r.num_rata}`} className={'rounded-2xl border px-4 py-3 ' + colore(r.scadenza)}>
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
        </div>
      ))}
    </div>
  )
}
