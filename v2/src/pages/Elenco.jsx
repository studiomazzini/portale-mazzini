import { useEffect, useState } from 'react'
import { fetchCondominii, fetchElencoCondominio, inviaAccesso, cercaCondomini } from '../lib/data.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { useAsync, fmtEur, nomePersona, ruoloLabel, statoSaldo } from '../lib/util.js'
import Anagrafica from './Anagrafica.jsx'

async function inviaAccessoRiga(r) {
  const email = window.prompt(`Invia l'accesso a ${nomePersona(r.persona)}.\nEmail a cui inviarlo:`, r.persona?.email || '')
  if (email == null) return
  try { const d = await inviaAccesso(r.ac_cod, email.trim()); alert('Accesso inviato a ' + d.email) }
  catch (e) { alert('Errore: ' + e.message) }
}

// Riga condòmino: nominativo + saldo + invia accesso, con anagrafica espandibile.
function RigaCondomino({ r, showCondominio }) {
  const [open, setOpen] = useState(false)
  const st = statoSaldo(r.dovuto, r.versato)
  const isEx = String(r.ruolo || '').startsWith('ex_')
  return (
    <div className="px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <button onClick={() => setOpen(o => !o)} className="text-sm font-medium truncate text-left hover:underline">
            {nomePersona(r.persona)} <span className="text-gray-300">{open ? '▾' : '▸'}</span>
          </button>
          <div className="text-xs text-gray-400 truncate">
            {showCondominio ? `${r.condominio} · ` : ''}{(r.unita?.descrizione || `Unità ${r.cod_unita}`)} · {ruoloLabel(r.ruolo)}
          </div>
          {!isEx && (
            <button onClick={() => inviaAccessoRiga(r)} className="text-[11px] text-sky-700 hover:underline mt-0.5">Invia accesso</button>
          )}
        </div>
        <div className="text-right shrink-0">
          <span className={'text-[10px] px-2 py-0.5 rounded-full ' + st.c}>{st.t}</span>
          <div className={'text-sm font-semibold ' + (Number(r.saldo) > 0.005 ? 'text-rose-600' : 'text-gray-700')}>{fmtEur(r.saldo)}</div>
        </div>
      </div>
      {open && <div className="mt-2"><Anagrafica acCod={r.ac_cod} /></div>}
    </div>
  )
}

export default function Elenco() {
  const { session } = useAuth()
  const { data: condominii, loading } = useAsync(fetchCondominii, [session?.access_token])
  const [sel, setSel] = useState('')
  const [q, setQ] = useState('')
  const [qDeb, setQDeb] = useState('')
  useEffect(() => { const t = setTimeout(() => setQDeb(q), 300); return () => clearTimeout(t) }, [q])
  const termine = qDeb.trim()

  return (
    <div className="space-y-4">
      <input value={q} onChange={e => setQ(e.target.value)}
        placeholder={sel ? 'Cerca per cognome in questo stabile…' : 'Cerca un condòmino per cognome (tutti gli stabili)…'}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm" />

      <select value={sel} onChange={e => setSel(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-white">
        <option value="">{loading ? 'Carico i condomìni…' : 'Tutti gli stabili (scegli per filtrare)…'}</option>
        {(condominii || []).map(c => <option key={c.codice} value={c.codice}>{c.nome} ({c.codice})</option>)}
      </select>

      {sel ? (
        // Stabile selezionato: elenco dello stabile, eventualmente filtrato per nome
        <ElencoCondominio codSta={sel} filtro={termine} />
      ) : termine.length >= 2 ? (
        // Nessuno stabile: ricerca globale per cognome
        <Ricerca q={termine} />
      ) : (
        <p className="text-sm text-gray-400 text-center py-6">
          Scegli uno stabile per vederne l'elenco, oppure cerca un condòmino per cognome.
        </p>
      )}
    </div>
  )
}

function Ricerca({ q }) {
  const { data, loading, error } = useAsync(() => cercaCondomini(q), [q])
  if (loading) return <p className="text-sm text-gray-400">Cerco…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>
  const righe = data || []
  if (!righe.length) return <p className="text-sm text-gray-400 text-center py-6">Nessun condòmino trovato per “{q}”.</p>

  return (
    <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
      {righe.map(r => <RigaCondomino key={r.key} r={r} showCondominio />)}
    </div>
  )
}

function ElencoCondominio({ codSta, filtro }) {
  const { data, loading, error } = useAsync(() => fetchElencoCondominio(codSta), [codSta])
  if (loading) return <p className="text-sm text-gray-400">Carico…</p>
  if (error) return <p className="text-sm text-rose-600">Errore: {error}</p>

  const attivi = data.filter(r => !String(r.ruolo || '').startsWith('ex_'))
  const t = (filtro || '').trim().toLowerCase()
  const visibili = t
    ? attivi.filter(r => `${r.persona?.cognome || ''} ${r.persona?.nome || ''}`.toLowerCase().includes(t))
    : attivi
  const totDov = visibili.reduce((s, r) => s + (Number(r.dovuto) || 0), 0)
  const totVer = visibili.reduce((s, r) => s + (Number(r.versato) || 0), 0)

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Tile label="Dovuto" v={fmtEur(totDov)} />
        <Tile label="Versato" v={fmtEur(totVer)} />
        <Tile label="Saldo" v={fmtEur(totDov - totVer)} rosso={totDov - totVer > 0.005} />
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-50">
        {visibili.map(r => <RigaCondomino key={r.key} r={r} />)}
        {visibili.length === 0 && (
          <div className="px-4 py-6 text-sm text-gray-400 text-center">
            {t ? `Nessun condòmino in questo stabile per “${filtro.trim()}”.` : 'Nessuna posizione attiva.'}
          </div>
        )}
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
