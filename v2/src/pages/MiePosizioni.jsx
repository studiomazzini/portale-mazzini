import { useState } from 'react'
import { fetchMiePosizioni, fetchVersamentiAggiornatiStabili, fetchMieiDeleganti } from '../lib/data.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'
import SchedaCard from '../ui/SchedaCard.jsx'
import Anagrafica from './Anagrafica.jsx'
import StraordinarieCondomino from './Straordinaria.jsx'

export default function MiePosizioni() {
  const { session } = useAuth()
  const { data, loading, error } = useAsync(async () => {
    const [righe, pers, deleganti] = await Promise.all([
      fetchMiePosizioni(),
      supabase.from('persone').select('ac_cod, login_id'),
      fetchMieiDeleganti().catch(() => []),
    ])
    const uid = session?.user?.id
    const own = new Set((pers.data || []).filter(p => p.login_id === uid).map(p => p.ac_cod))
    const delAc = new Set(deleganti.flatMap(d => d.acCods))
    const stas = [...new Set(righe.map(r => r.cod_sta))]
    const dateVers = await fetchVersamentiAggiornatiStabili(stas).catch(() => ({}))
    return { righe, own, delAc, deleganti, dateVers }
  }, [session?.access_token])   // rilegge quando il token diventa valido (primo accesso / refresh)

  if (loading) return <Skeleton />
  if (error) return <Errore testo={error} />
  const { righe, own, delAc, deleganti, dateVers } = data
  if (!righe.length) return <Vuoto />

  const mie = righe.filter(r => own.has(r.ac_cod))
  const inquilini = righe.filter(r => !own.has(r.ac_cod) && !delAc.has(r.ac_cod)) // opzione B: inquilini delle mie unità
  const totSaldo = mie.reduce((s, r) => s + (Number(r.saldo) || 0), 0)
  const delegati = deleganti
    .map(d => { const rr = righe.filter(r => d.acCods.includes(r.ac_cod)); return { ...d, righe: rr, saldo: rr.reduce((s, r) => s + (Number(r.saldo) || 0), 0) } })
    .filter(d => d.righe.length)

  return (
    <div className="space-y-4">
      {mie.length > 0 && (
        <div className="bg-studio text-white rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs opacity-70">Saldo complessivo</div>
            <div className="text-2xl font-bold">{fmtEur(totSaldo)}</div>
          </div>
          <div className="text-xs opacity-70">{mie.length} posizion{mie.length === 1 ? 'e' : 'i'}</div>
        </div>
      )}

      <div className="bg-amber-50 border border-amber-100 rounded-2xl px-4 py-2.5 -mt-2">
        <p className="text-[11px] text-amber-800">ℹ️ Per ragioni tecniche e logistiche, i versamenti vengono aggiornati circa ogni 2 settimane: la data indicata su ogni condominio è quella dell'ultima variazione registrata.</p>
      </div>

      <DatiMiei acCods={[...own]} />

      {mie.length > 0 && (
        <div className="space-y-2">
          {mie.map(s => <SchedaCard key={s.key} scheda={s} mostraNominativo={mie.length > 1} dataVersamenti={dateVers?.[s.cod_sta]} />)}
        </div>
      )}

      {delegati.map(d => (
        <div key={d.login_id}>
          <div className="flex items-baseline justify-between mt-4 mb-2">
            <div className="text-xs uppercase tracking-wide text-violet-500">Consulti per conto di: {d.nome}</div>
            <div className="text-[11px] text-gray-400">saldo {fmtEur(d.saldo)}</div>
          </div>
          <div className="space-y-2">
            {d.righe.map(s => <SchedaCard key={s.key} scheda={s} mostraNominativo={d.righe.length > 1} dataVersamenti={dateVers?.[s.cod_sta]} />)}
          </div>
        </div>
      ))}

      {inquilini.length > 0 && (
        <div>
          <div className="text-xs uppercase tracking-wide text-gray-400 mt-4 mb-2">Inquilini delle tue unità</div>
          <div className="space-y-2">
            {inquilini.map(s => <SchedaCard key={s.key} scheda={s} mostraNominativo badgeInquilino dataVersamenti={dateVers?.[s.cod_sta]} />)}
          </div>
        </div>
      )}

      <StraordinarieCondomino />
    </div>
  )
}

function DatiMiei({ acCods }) {
  const [open, setOpen] = useState(false)
  if (!acCods.length) return null
  return (
    <div className="bg-white rounded-2xl border border-gray-100">
      <button onClick={() => setOpen(o => !o)} className="w-full text-left px-4 py-3 flex items-center justify-between">
        <span className="text-sm font-medium">I miei dati</span>
        <span className="text-gray-300">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="px-4 pb-3 space-y-2">
          {acCods.map(ac => <Anagrafica key={ac} acCod={ac} />)}
        </div>
      )}
    </div>
  )
}

const Skeleton = () => (
  <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="h-20 bg-white rounded-2xl border border-gray-100 animate-pulse" />)}</div>
)
const Vuoto = () => <p className="text-sm text-gray-500 text-center py-10">Nessuna posizione associata a questo accesso.</p>
const Errore = ({ testo }) => <p className="text-sm text-rose-600 text-center py-10">Errore nel caricamento: {testo}</p>
