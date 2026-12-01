import { useState } from 'react'
import { fetchCondominii, fetchMorosiCondominio, inviaSollecito } from '../lib/data.js'
import { useAsync, fmtEur, nomePersona, ruoloLabel } from '../lib/util.js'

export default function Morosi() {
  const { data: condominii, loading } = useAsync(fetchCondominii, [])
  const [sel, setSel] = useState('')

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Condòmini morosi</h2>
        <p className="text-xs text-gray-400">Posizioni con saldo a debito, per stabile</p>
      </div>
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {sel && <MorosiCondominio codSta={sel} />}
    </div>
  )
}

function MorosiCondominio({ codSta }) {
  const { data, loading, error } = useAsync(() => fetchMorosiCondominio(codSta), [codSta])
  const [busy, setBusy] = useState({})
  const [esito, setEsito] = useState({})

  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const morosi = data || []
  const totale = morosi.reduce((s, r) => s + (Number(r.saldo) || 0), 0)

  async function sollecita(r) {
    const k = r.key
    if (!window.confirm(`Inviare il sollecito di pagamento a ${nomePersona(r.persona)} per un saldo di ${fmtEur(r.saldo)}?`)) return
    setBusy(b => ({ ...b, [k]: true }))
    try {
      const d = await inviaSollecito(r)
      setEsito(e => ({ ...e, [k]: d.skipped ? 'Posizione in regola' : 'Sollecito inviato a ' + d.email }))
    } catch (e) { alert('Errore: ' + e.message) }
    setBusy(b => ({ ...b, [k]: false }))
  }

  if (morosi.length === 0)
    return <div className="bg-white rounded-2xl border border-gray-100 px-4 py-8 text-center text-sm text-gray-400">Nessun moroso in questo stabile. 🎉</div>

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Morosi" v={String(morosi.length)} />
        <Tile label="Totale a debito" v={fmtEur(totale)} rosso />
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {morosi.map(r => (
          <div key={r.key} className="px-4 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{nomePersona(r.persona)}</div>
                <div className="text-xs text-gray-400 truncate">
                  {(r.unita?.descrizione || `Unità ${r.cod_unita}`)} · {ruoloLabel(r.ruolo)}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-semibold text-rose-600">{fmtEur(r.saldo)}</div>
                <div className="text-[11px] text-gray-400">dovuto {fmtEur(r.dovuto)}</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 mt-1.5">
              <span className="text-[11px] text-gray-500">{esito[r.key] || ''}</span>
              <button onClick={() => sollecita(r)} disabled={busy[r.key]}
                className="text-xs px-3 py-1.5 rounded-lg bg-studio text-white font-medium disabled:opacity-60">
                {busy[r.key] ? 'Invio…' : '📧 Invia sollecito'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const Tile = ({ label, v, rosso }) => (
  <div className="bg-white rounded-xl p-3 border border-gray-100">
    <div className="text-[11px] text-gray-400">{label}</div>
    <div className={'font-bold ' + (rosso ? 'text-rose-600' : 'text-gray-800')}>{v}</div>
  </div>
)
