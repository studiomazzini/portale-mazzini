import { useEffect, useMemo, useState } from 'react'
import { fetchUtentiAccessi, inviaAccesso, cambiaStatoAccesso } from '../lib/data.js'
import { useAsync, nomePersona } from '../lib/util.js'

export default function Utenti() {
  const { data, loading, error } = useAsync(fetchUtentiAccessi, [])
  const [rows, setRows] = useState([])
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('tutti')   // tutti | con | senza
  const [busy, setBusy] = useState({})
  useEffect(() => { if (data) setRows(data) }, [data])

  const vis = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => {
      if (filtro === 'con' && !r.ha_accesso) return false
      if (filtro === 'senza' && r.ha_accesso) return false
      if (!t) return true
      return `${r.cognome || ''} ${r.nome || ''}`.toLowerCase().includes(t) || (r.email || '').toLowerCase().includes(t)
    })
  }, [rows, q, filtro])

  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const setB = (k, v) => setBusy(p => ({ ...p, [k]: v }))

  async function invia(r) {
    const email = window.prompt(`Invia l'accesso a ${nomePersona(r)}.\nEmail a cui inviarlo:`, r.email || '')
    if (email == null) return
    setB(r.ac_cod, true)
    try { const d = await inviaAccesso(r.ac_cod, email.trim()); alert('Accesso inviato a ' + d.email) }
    catch (e) { alert('Errore: ' + e.message) }
    setB(r.ac_cod, false)
  }

  async function toggle(r) {
    if (!r.login_id) { alert('Questa persona non ha ancora un login.'); return }
    const azione = r.attivo ? 'disattiva' : 'attiva'
    if (!window.confirm(`${azione === 'disattiva' ? 'Disattivare' : 'Riattivare'} l'accesso di ${nomePersona(r)}?`)) return
    setB(r.ac_cod, true)
    try {
      await cambiaStatoAccesso(r.login_id, azione)
      setRows(rs => rs.map(x => x.login_id === r.login_id ? { ...x, attivo: azione === 'attiva' } : x))
    } catch (e) { alert('Errore: ' + e.message) }
    setB(r.ac_cod, false)
  }

  const conAccesso = rows.filter(r => r.ha_accesso).length

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Gestione utenti / accessi</h2>
        <p className="text-xs text-gray-400">{conAccesso} con accesso · {rows.length} persone</p>
      </div>
      <div className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca nome o email…"
          className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <select value={filtro} onChange={e => setFiltro(e.target.value)}
          className="border border-gray-200 rounded-xl px-2 py-2 text-sm bg-white">
          <option value="tutti">Tutti</option>
          <option value="con">Con accesso</option>
          <option value="senza">Senza accesso</option>
        </select>
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {vis.slice(0, 300).map(r => (
          <div key={r.ac_cod} className="flex items-center justify-between px-4 py-2.5 gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{nomePersona(r)}</div>
              <div className="text-xs text-gray-400 truncate">{r.email || '— nessuna email —'}</div>
              <div className="flex gap-3 mt-0.5">
                <button onClick={() => invia(r)} disabled={busy[r.ac_cod]}
                  className="text-[11px] text-sky-700 hover:underline disabled:opacity-50">Invia accesso</button>
                {r.ha_accesso && (
                  <button onClick={() => toggle(r)} disabled={busy[r.ac_cod]}
                    className={'text-[11px] hover:underline disabled:opacity-50 ' + (r.attivo ? 'text-rose-600' : 'text-emerald-600')}>
                    {r.attivo ? 'Disattiva' : 'Riattiva'}
                  </button>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              {!r.ha_accesso
                ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Nessun accesso</span>
                : r.attivo
                  ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Attivo</span>
                  : <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Disattivato</span>}
            </div>
          </div>
        ))}
        {vis.length === 0 && <div className="px-4 py-6 text-sm text-gray-400 text-center">Nessun risultato.</div>}
      </div>
      {vis.length > 300 && <p className="text-[11px] text-gray-400 text-center">Mostro i primi 300 — affina la ricerca.</p>}
    </div>
  )
}
