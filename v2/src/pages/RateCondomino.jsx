import { useState } from 'react'
import { fetchCondominii, fetchElencoCondominio, fetchRateCondomino } from '../lib/data.js'
import { useAsync, fmtEur, fmtData, nomePersona, ruoloLabel } from '../lib/util.js'

export default function RateCondomino() {
  const { data: condominii, loading } = useAsync(fetchCondominii, [])
  const [codSta, setCodSta] = useState('')
  const [sel, setSel] = useState(null)   // { ac_cod, nome }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Rate per condòmino</h2>
        <p className="text-xs text-gray-400">Tutte le rate di competenza — ordinarie e straordinarie, separate</p>
      </div>
      <select value={codSta} onChange={e => { setCodSta(e.target.value); setSel(null) }}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {codSta && !sel && <UtentiStabile codSta={codSta} onPick={setSel} />}
      {sel && <DettaglioRate persona={sel} onIndietro={() => setSel(null)} />}
    </div>
  )
}

function UtentiStabile({ codSta, onPick }) {
  const { data, loading, error } = useAsync(() => fetchElencoCondominio(codSta), [codSta])
  const [q, setQ] = useState('')
  if (loading) return <p className="text-sm text-gray-400">Carico gli utenti…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  // Utenti unici dello stabile (una voce per persona), con i n° unità YStabili.
  const map = new Map()   // ac_cod -> { ac_cod, nome, unita:Set }
  for (const r of (data || [])) {
    if (r.ac_cod == null) continue
    let p = map.get(r.ac_cod)
    if (!p) { p = { ac_cod: r.ac_cod, nome: nomePersona(r.persona), unita: new Set() }; map.set(r.ac_cod, p) }
    if (r.cod_unita != null) p.unita.add(r.cod_unita)
  }
  const persone = [...map.values()]
    .map(p => ({ ...p, unita: [...p.unita].sort((a, b) => a - b) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it'))

  const term = q.trim().toLowerCase()
  const vis = term ? persone.filter(p => p.nome.toLowerCase().includes(term)) : persone

  return (
    <div className="space-y-2">
      <input value={q} onChange={e => setQ(e.target.value)}
        placeholder="Cerca per cognome in questo stabile…" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />
      {!vis.length ? (
        <p className="text-sm text-gray-400 text-center py-6">Nessun utente {term ? 'trovato' : 'nello stabile'}.</p>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
          {vis.map(p => (
            <button key={p.ac_cod} onClick={() => onPick(p)} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate">{p.nome}</span>
              {p.unita.length > 0 && <span className="text-xs text-gray-400 shrink-0">Unità {p.unita.join(', ')}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function DettaglioRate({ persona, onIndietro }) {
  const { data, loading, error } = useAsync(() => fetchRateCondomino(persona.ac_cod), [persona.ac_cod])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  const { ordinarie, straordinarie } = data
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="font-semibold">{persona.nome}</div>
        <button onClick={onIndietro} className="text-xs text-sky-700 hover:underline">← cambia condòmino</button>
      </div>
      <Blocco titolo="Rate ordinarie" righe={ordinarie} tipo="ord" />
      <Blocco titolo="Rate straordinarie" righe={straordinarie} tipo="str" />
      {ordinarie.length === 0 && straordinarie.length === 0 && (
        <p className="text-sm text-gray-400 text-center py-6">Nessuna rata per questo condòmino.</p>
      )}
    </div>
  )
}

function Blocco({ titolo, righe, tipo }) {
  if (!righe.length) return null
  const bordo = tipo === 'str' ? 'border-l-amber-400' : 'border-l-sky-400'
  const badge = tipo === 'str' ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'
  return (
    <div className="space-y-2">
      <div className="text-xs uppercase tracking-wide text-gray-400">{titolo}</div>
      {righe.map((g, i) => (
        <div key={i} className={'bg-white rounded-2xl border border-gray-100 border-l-4 ' + bordo + ' p-4 space-y-2'}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold truncate">{g.condominio}</div>
              <div className="text-xs text-gray-500 truncate mt-0.5">
                <span className={'text-[10px] px-1.5 py-0.5 rounded ' + badge}>{tipo === 'str' ? 'Straordinaria' : 'Ordinaria'}</span>
                {tipo === 'str' && g.nome ? ' · ' + g.nome : ''}
                {tipo === 'ord' ? ` · Unità ${g.cod_unita} · ${ruoloLabel(g.ruolo)}` : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] text-gray-400">Saldo</div>
              <div className={'font-bold ' + (Number(g.saldo) > 0.005 ? 'text-rose-600' : 'text-gray-800')}>{fmtEur(g.saldo)}</div>
            </div>
          </div>
          <div className="divide-y divide-gray-50 border border-gray-100 rounded-xl">
            {g.rate.map(r => (
              <div key={r.num_rata} className="px-3 py-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">Rata {r.num_rata}{r.descrizione ? ' · ' + r.descrizione : ''}<span className="text-gray-400"> · Scad. {fmtData(r.scadenza)}</span></span>
                  <strong>{fmtEur(r.importo ?? 0)}</strong>
                </div>
                {(r.versamenti || []).length > 0 && (
                  <div className="mt-0.5 space-y-0.5">
                    {r.versamenti.map((v, j) => (
                      <div key={j} className="flex items-center justify-between gap-2 text-xs text-emerald-700">
                        <span className="min-w-0 truncate">↳ Versato il {fmtData(v.data)}</span>
                        <span className="font-semibold">{fmtEur(v.importo)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {g.rate.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">Nessuna rata.</div>}
          </div>
          <div className="flex gap-4 text-xs">
            <span className="text-gray-500">Dovuto <strong className="text-gray-800">{fmtEur(g.dovuto)}</strong></span>
            <span className="text-gray-500">Versato <strong className="text-emerald-700">{fmtEur(g.versato)}</strong></span>
          </div>
        </div>
      ))}
    </div>
  )
}
