import { useState } from 'react'
import { fetchMieiStabili } from '../lib/data.js'
import { useAsync } from '../lib/util.js'

const formattaIban = iban => (iban ? iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : '—')

function Copia({ valore, label = 'Copia' }) {
  const [ok, setOk] = useState(false)
  if (!valore) return null
  function copia() {
    const testo = String(valore).replace(/\s+/g, ' ').trim()
    navigator.clipboard?.writeText(testo).then(() => { setOk(true); setTimeout(() => setOk(false), 2000) }).catch(() => {})
  }
  return (
    <button onClick={copia}
      className={'flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 transition-colors ' +
        (ok ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600 hover:bg-gray-200')}>
      {ok ? '✓ Copiato' : '📋 ' + label}
    </button>
  )
}

function Riga({ label, children }) {
  return (
    <div className="px-4 py-3 border-b border-gray-50 last:border-0">
      <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{label}</div>
      {children}
    </div>
  )
}

export function CardStabile({ c }) {
  const indirizzo = [c.via, [c.cap, c.localita || c.citta].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  const haBanca = c.iban || c.istituto
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-studio text-white">
        <div className="font-semibold leading-tight">{c.nome}</div>
        <div className="text-[11px] opacity-70">Codice stabile {c.codice}</div>
      </div>

      {c.cod_fiscale && (
        <Riga label="Codice fiscale">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono font-semibold text-gray-800">{c.cod_fiscale}</span>
            <Copia valore={c.cod_fiscale} />
          </div>
        </Riga>
      )}

      {indirizzo && (
        <Riga label="Indirizzo">
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-800">{indirizzo}</span>
            <Copia valore={indirizzo} />
          </div>
        </Riga>
      )}

      {c.intestazione && (
        <Riga label="Intestazione conto">
          <span className="text-gray-800 font-medium">{c.intestazione}</span>
        </Riga>
      )}

      {c.istituto && (
        <Riga label="Istituto bancario">
          <span className="text-gray-800">{c.istituto}{c.sia ? ` · SIA ${c.sia}` : ''}</span>
        </Riga>
      )}

      {c.iban && (
        <Riga label="IBAN">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono font-bold text-gray-800 tracking-wide break-all">{formattaIban(c.iban)}</span>
            <Copia valore={c.iban} />
          </div>
        </Riga>
      )}

      {!c.cod_fiscale && !indirizzo && !haBanca && (
        <div className="px-4 py-5 text-sm text-gray-400 text-center">Nessun dato disponibile. Contatta lo studio.</div>
      )}
    </div>
  )
}

export default function DatiCondominio() {
  const { data, loading, error } = useAsync(fetchMieiStabili, [])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  const stabili = data || []
  if (!stabili.length) return <p className="text-sm text-gray-400 text-center py-10">Nessun condominio associato a questo accesso.</p>

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Il condominio</h2>
        <p className="text-xs text-gray-400">Dati del condominio: codice fiscale, indirizzo e coordinate bancarie</p>
      </div>
      {stabili.map(c => <CardStabile key={c.codice} c={c} />)}
      <div className="bg-amber-50 border border-amber-100 rounded-2xl px-4 py-3">
        <p className="text-sm text-amber-800">
          <strong>⚠️ Importante:</strong> usa queste coordinate bancarie solo per il pagamento delle rate condominiali. Per qualsiasi dubbio contatta lo studio.
        </p>
      </div>
    </div>
  )
}
