import { useEffect, useMemo, useState } from 'react'
import { fetchCondominii, fetchUtentiStabile, inviaAccesso, cambiaStatoAccesso, collegaAccessoEsistente, fetchDeleghe, aggiungiDelega, rimuoviDelega, cercaPersoneConLogin } from '../lib/data.js'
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
  const [deleghePer, setDeleghePer] = useState(null)   // riga di cui gestire le deleghe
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
                {r.login_id && (
                  <button onClick={() => setDeleghePer(r)} disabled={!!mass}
                    className="text-[11px] text-violet-700 hover:underline disabled:opacity-50">Deleghe</button>
                )}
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
      {deleghePer && <DelegheModal row={deleghePer} onClose={() => setDeleghePer(null)} />}
    </div>
  )
}

function DelegheModal({ row, onClose }) {
  const [list, setList] = useState(null)
  const [q, setQ] = useState('')
  const [res, setRes] = useState([])
  const [busy, setBusy] = useState(false)
  const carica = async () => { try { setList(await fetchDeleghe(row.login_id)) } catch { setList([]) } }
  useEffect(() => { carica() }, [])
  useEffect(() => {
    const t = setTimeout(async () => {
      try { setRes(q.trim().length >= 2 ? await cercaPersoneConLogin(q) : []) } catch { setRes([]) }
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  async function aggiungi(p) {
    setBusy(true)
    try { await aggiungiDelega(row.login_id, p.login_id); setQ(''); setRes([]); await carica() }
    catch (e) { alert('Errore: ' + e.message) }
    setBusy(false)
  }
  async function rimuovi(d) {
    if (!window.confirm(`Togliere a ${nomePersona(row)} la possibilità di consultare ${d.nome}?`)) return
    setBusy(true)
    try { await rimuoviDelega(d.id); await carica() } catch (e) { alert('Errore: ' + e.message) }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl p-4 space-y-3 max-h-[85vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold truncate">Deleghe di {nomePersona(row)}</h3>
          <button onClick={onClose} className="text-gray-400 text-2xl leading-none px-1">×</button>
        </div>
        <p className="text-xs text-gray-500">Persone che <b>{nomePersona(row)}</b> potrà consultare entrando con il proprio accesso (rate, versamenti e documenti). In sola lettura, revocabile.</p>
        {list === null ? <p className="text-sm text-gray-400">Carico…</p> : list.length === 0
          ? <p className="text-xs text-gray-400">Nessuna delega attiva.</p>
          : <ul className="divide-y divide-gray-50 border border-gray-100 rounded-xl">
              {list.map(d => (
                <li key={d.id} className="flex items-center justify-between px-3 py-2 text-sm gap-2">
                  <span className="truncate">{d.nome}</span>
                  <button onClick={() => rimuovi(d)} disabled={busy} className="text-[11px] text-rose-600 hover:underline disabled:opacity-50 shrink-0">Rimuovi</button>
                </li>
              ))}
            </ul>}
        <div className="pt-2 border-t border-gray-100">
          <label className="text-xs text-gray-500">Aggiungi una persona da far consultare a {nomePersona(row)}:</label>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per cognome o nome…"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mt-1" />
          {res.length > 0 && (
            <ul className="mt-1 border border-gray-100 rounded-xl divide-y divide-gray-50 max-h-48 overflow-auto">
              {res.map(p => (
                <li key={p.login_id}>
                  <button onClick={() => aggiungi(p)} disabled={busy}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">{p.nome}</button>
                </li>
              ))}
            </ul>
          )}
          {q.trim().length >= 2 && res.length === 0 && <p className="text-[11px] text-gray-400 mt-1">Nessun risultato (solo persone che hanno già un accesso).</p>}
        </div>
      </div>
    </div>
  )
}
