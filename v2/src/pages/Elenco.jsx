import { useState } from 'react'
import { fetchCondominii, fetchElencoCondominio, inviaAccesso } from '../lib/data.js'

async function inviaAccessoRiga(r) {
  const email = window.prompt(`Invia l'accesso a ${(r.persona?.cognome || '') + ' ' + (r.persona?.nome || '')}.\nEmail a cui inviarlo:`, '')
  if (email == null) return
  try { const d = await inviaAccesso(r.ac_cod, email.trim()); alert('Accesso inviato a ' + d.email) }
  catch (e) { alert('Errore: ' + e.message) }
}
import { useAsync, fmtEur, nomePersona, ruoloLabel, statoSaldo } from '../lib/util.js'

export default function Elenco() {
  const { data: condominii, loading } = useAsync(fetchCondominii, [])
  const [sel, setSel] = useState('')

  return (
    <div className="space-y-4">
      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {sel && <ElencoCondominio codSta={sel} />}
    </div>
  )
}

function ElencoCondominio({ codSta }) {
  const { data, loading, error } = useAsync(() => fetchElencoCondominio(codSta), [codSta])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const attivi = data.filter(r => !String(r.ruolo || '').startsWith('ex_'))
  const totDov = attivi.reduce((s, r) => s + (Number(r.dovuto) || 0), 0)
  const totVer = attivi.reduce((s, r) => s + (Number(r.versato) || 0), 0)

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Dovuto" v={fmtEur(totDov)} />
        <Tile label="Versato" v={fmtEur(totVer)} />
        <Tile label="Saldo" v={fmtEur(totDov - totVer)} rosso={totDov - totVer > 0.005} />
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {attivi.map(r => {
          const st = statoSaldo(r.dovuto, r.versato)
          return (
            <div key={r.key} className="flex items-center justify-between px-4 py-2.5 gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{nomePersona(r.persona)}</div>
                <div className="text-xs text-gray-400 truncate">
                  {(r.unita?.descrizione || `Unità ${r.cod_unita}`)} · {ruoloLabel(r.ruolo)}
                </div>
                {!String(r.ruolo || '').startsWith('ex_') && (
                  <button onClick={() => inviaAccessoRiga(r)} className="text-[11px] text-sky-700 hover:underline mt-0.5">Invia accesso</button>
                )}
              </div>
              <div className="text-right shrink-0">
                <span className={'text-[10px] px-2 py-0.5 rounded-full ' + st.c}>{st.t}</span>
                <div className={'text-sm font-semibold ' + (Number(r.saldo) > 0.005 ? 'text-rose-600' : 'text-gray-700')}>{fmtEur(r.saldo)}</div>
              </div>
            </div>
          )
        })}
        {attivi.length === 0 && <div className="px-4 py-6 text-sm text-gray-400 text-center">Nessuna posizione attiva.</div>}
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
