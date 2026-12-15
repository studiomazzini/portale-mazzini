import { useEffect, useMemo, useState } from 'react'
import { fetchCondominii, fetchUtentiStabile, inviaAccesso, cambiaStatoAccesso, collegaAccessoEsistente } from '../lib/data.js'
import { useAsync, nomePersona } from '../lib/util.js'

export default function Utenti() {
  const { data: condominii, loading } = useAsync(fetchCondominii, [])
  const [codSta, setCodSta] = useState('')
  const nomeStabile = (condominii || []).find(c => String(c.codice) === String(codSta))?.nome || ''

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Gestione accessi</h2>
        <p className="text-xs text-gray-400">Utenti suddivisi per condominio, con invito singolo o massivo</p>
      </div>
      <select value={codSta} onChange={e => setCodSta(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Scegli un condominio…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>
      {codSta && <GestioneStabile key={codSta} codSta={codSta} nomeStabile={nomeStabile} />}
    </div>
  )
}

function GestioneStabile({ codSta, nomeStabile }) {
  const [reload, setReload] = useState(0)
  const { data, loading, error } = useAsync(() => fetchUtentiStabile(codSta), [codSta, reload])
  const [rows, setRows] = useState([])
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('tutti')   // tutti | con | senza
  const [busy, setBusy] = useState({})
  const [mass, setMass] = useState(null)          // null | {fatti, tot}
  useEffect(() => { if (data) setRows(data) }, [data])

  const vis = useMemo(() => {
    const t = q.trim().toLowerCase()
    return rows.filter(r => {
      if (filtro === 'con' && !r.entrato) return false
      if (filtro === 'senza' && r.entrato) return false
      if (!t) return true
      return `${r.cognome || ''} ${r.nome || ''}`.toLowerCase().includes(t) || (r.email || '').toLowerCase().includes(t)
    })
  }, [rows, q, filtro])

  if (loading) return <p className="text-sm text-gray-400">Carico gli utenti…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const setB = (k, v) => setBusy(p => ({ ...p, [k]: v }))
  const entrati = rows.filter(r => r.entrato).length
  const senzaAccessoConEmail = rows.filter(r => !r.entrato && r.email)
  const senzaEmail = rows.filter(r => !r.entrato && !r.email).length
  const incerto = rows.some(r => r.statoIncerto)

  async function invia(r) {
    const email = window.prompt(`Invia l'accesso a ${nomePersona(r)}.\nEmail a cui inviarlo:`, r.email || '')
    if (email == null) return
    if (!email.trim()) { alert('Email mancante.'); return }
    setB(r.ac_cod, true)
    try { const d = await inviaAccesso(r.ac_cod, email.trim()); setRows(rs => rs.map(x => x.ac_cod === r.ac_cod ? { ...x, invitato: true } : x)); alert('Invito inviato a ' + d.email) }
    catch (e) { alert('Errore: ' + e.message) }
    setB(r.ac_cod, false)
  }

  async function invitaTutti() {
    const cand = senzaAccessoConEmail
    if (!cand.length) { alert('Nessun utente da invitare' + (senzaEmail ? ` (${senzaEmail} senza email)` : '') + '.'); return }
    if (!window.confirm(`Inviare l'accesso a ${cand.length} utenti che non hanno ancora effettuato l'accesso a «${nomeStabile}»?` +
      (senzaEmail ? `\n(${senzaEmail} senza email verranno saltati)` : '') +
      `\nVerrà inviata un'email a ciascuno.`)) return
    let ok = 0, ko = 0
    setMass({ fatti: 0, tot: cand.length })
    for (let i = 0; i < cand.length; i++) {
      const r = cand[i]
      try { await inviaAccesso(r.ac_cod, r.email); ok++; setRows(rs => rs.map(x => x.ac_cod === r.ac_cod ? { ...x, invitato: true } : x)) }
      catch { ko++ }
      setMass({ fatti: i + 1, tot: cand.length })
    }
    setMass(null)
    alert(`Inviti inviati: ${ok}` + (ko ? ` · errori: ${ko}` : '') + (senzaEmail ? ` · saltati senza email: ${senzaEmail}` : ''))
  }

  async function collega(r) {
    const email = window.prompt(`Collega «${nomePersona(r)}» a un accesso GIÀ esistente.\nScrivi l'email dell'accesso con cui la persona entra già nel portale:`, '')
    if (email == null) return
    if (!email.trim()) { alert('Email mancante.'); return }
    if (!window.confirm(`Collegare ${nomePersona(r)} all'account che usa «${email.trim()}»?\n\nLa persona vedrà anche questa posizione entrando con quell'email, senza bisogno di un nuovo invito.\n\nFallo SOLO se è la stessa persona reale.`)) return
    setB(r.ac_cod, true)
    try {
      await collegaAccessoEsistente(r.ac_cod, email.trim())
      alert(`Collegato. ${nomePersona(r)} ora rientra sotto l'accesso «${email.trim()}»: entrando con quell'email vedrà anche questa posizione. Nessun nuovo invito necessario.`)
      setReload(x => x + 1)
    } catch (e) { alert('Errore: ' + e.message) }
    setB(r.ac_cod, false)
  }

  async function toggle(r) {
    if (!r.login_id) { alert('Questa persona non ha ancora un login.'); return }
    const azione = r.bannato ? 'attiva' : 'disattiva'
    if (!window.confirm(`${azione === 'disattiva' ? 'Disattivare' : 'Riattivare'} l'accesso di ${nomePersona(r)}?`)) return
    setB(r.ac_cod, true)
    try {
      await cambiaStatoAccesso(r.login_id, azione)
      setRows(rs => rs.map(x => x.login_id === r.login_id ? { ...x, bannato: azione !== 'attiva' } : x))
    } catch (e) { alert('Errore: ' + e.message) }
    setB(r.ac_cod, false)
  }

  return (
    <div className="space-y-3">
      {incerto && <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-1.5">Stato accessi non verificabile ora (servizio non raggiungibile): alcune voci potrebbero non essere aggiornate.</p>}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-gray-500">{entrati} hanno effettuato l'accesso · {rows.length} utenti</p>
        <button onClick={invitaTutti} disabled={!!mass || senzaAccessoConEmail.length === 0}
          className="text-xs px-3 py-1.5 rounded-lg bg-studio text-white font-medium disabled:opacity-50">
          {mass ? `Invio… ${mass.fatti}/${mass.tot}` : `📧 Invita chi non è ancora entrato (${senzaAccessoConEmail.length})`}
        </button>
      </div>
      <div className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca nome o email in questo stabile…"
          className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm" />
        <select value={filtro} onChange={e => setFiltro(e.target.value)}
          className="border border-gray-200 rounded-xl px-2 py-2 text-sm bg-white">
          <option value="tutti">Tutti</option>
          <option value="con">Attivi</option>
          <option value="senza">Inattivi</option>
        </select>
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {vis.map(r => (
          <div key={r.ac_cod} className="flex items-center justify-between px-4 py-2.5 gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">
                {nomePersona(r)}{r.unita.length > 0 && <span className="text-xs text-gray-400 font-normal"> · Unità {r.unita.join(', ')}</span>}
              </div>
              <div className="text-xs text-gray-400 truncate">{r.email || '— nessuna email —'}</div>
              <div className="flex gap-3 mt-0.5">
                <button onClick={() => invia(r)} disabled={busy[r.ac_cod] || !!mass}
                  className="text-[11px] text-sky-700 hover:underline disabled:opacity-50">{r.entrato ? 'Reinvia accesso' : 'Invia accesso'}</button>
                {(r.entrato || r.bannato) && (
                  <button onClick={() => toggle(r)} disabled={busy[r.ac_cod] || !!mass}
                    className={'text-[11px] hover:underline disabled:opacity-50 ' + (r.bannato ? 'text-emerald-600' : 'text-rose-600')}>
                    {r.bannato ? 'Riattiva' : 'Disattiva'}
                  </button>
                )}
                <button onClick={() => collega(r)} disabled={busy[r.ac_cod] || !!mass}
                  className="text-[11px] text-indigo-700 hover:underline disabled:opacity-50">Collega accesso</button>
              </div>
            </div>
            <div className="text-right shrink-0">
              {r.bannato
                ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Disattivato</span>
                : r.entrato
                  ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Attivo</span>
                  : <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Inattivo</span>}
            </div>
          </div>
        ))}
        {vis.length === 0 && <div className="px-4 py-6 text-sm text-gray-400 text-center">Nessun utente in questo stabile.</div>}
      </div>
    </div>
  )
}
