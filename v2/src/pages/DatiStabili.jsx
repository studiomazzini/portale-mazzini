import { useMemo, useState } from 'react'
import { fetchMieiStabili } from '../lib/data.js'
import { useAsync } from '../lib/util.js'
import { CardStabile } from './DatiCondominio.jsx'

// Admin: dati anagrafici e bancari di ogni stabile (la RLS admin restituisce tutti).
export default function DatiStabili() {
  const { data, loading, error } = useAsync(fetchMieiStabili, [])
  const [sel, setSel] = useState('')
  const stabili = useMemo(() => data || [], [data])
  const scelto = stabili.find(c => String(c.codice) === String(sel))

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Dati stabili</h2>
        <p className="text-xs text-gray-400">Codice fiscale, indirizzo e coordinate bancarie di ogni condominio</p>
      </div>
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {stabili.map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {error && <p className="text-sm text-rose-600">Errore: {error}</p>}
      {scelto && <CardStabile c={scelto} />}
    </div>
  )
}
