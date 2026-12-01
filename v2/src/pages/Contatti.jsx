import { useEffect, useState } from 'react'
import { fetchContatti, salvaContatti } from '../lib/data.js'
import { useAsync } from '../lib/util.js'

const CAMPI = [
  { k: 'nome', l: 'Nome studio' },
  { k: 'telefono', l: 'Telefono' },
  { k: 'email', l: 'Email (riceve le segnalazioni)' },
  { k: 'indirizzo', l: 'Indirizzo' },
  { k: 'orari', l: 'Orari' },
]

export default function Contatti() {
  const { data, loading, error } = useAsync(fetchContatti, [])
  const [f, setF] = useState(null)
  const [stato, setStato] = useState('')
  useEffect(() => { if (data) setF({ ...data }) }, [data])

  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  if (!f) return null

  const s = (k, v) => setF(p => ({ ...p, [k]: v }))
  const salva = async () => {
    setStato('salvo')
    try { await salvaContatti(f); setStato('ok'); setTimeout(() => setStato(''), 2500) }
    catch (e) { setStato(''); alert('Errore: ' + e.message) }
  }

  return (
    <div className="space-y-4 max-w-lg">
      <div>
        <h2 className="text-lg font-bold">Contatti studio</h2>
        <p className="text-xs text-gray-400">Mostrati a piè di pagina e usati per le email.</p>
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        {CAMPI.map(({ k, l }) => (
          <label key={k} className="block">
            <span className="text-xs text-gray-500">{l}</span>
            <input value={f[k] || ''} onChange={e => s(k, e.target.value)}
              className="mt-1 w-full border border-gray-200 rounded-xl px-3 py-2 text-sm" />
          </label>
        ))}
        <div className="flex items-center gap-3 pt-1">
          <button onClick={salva} disabled={stato === 'salvo'}
            className="px-4 py-2 rounded-xl bg-studio text-white text-sm font-semibold disabled:opacity-60">
            {stato === 'salvo' ? 'Salvo…' : 'Salva'}
          </button>
          {stato === 'ok' && <span className="text-sm text-emerald-600 font-medium">Salvato!</span>}
        </div>
      </div>
    </div>
  )
}
