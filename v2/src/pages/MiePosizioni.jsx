import { useState } from 'react'
import { fetchMiePosizioni, fetchVersamentiAggiornati } from '../lib/data.js'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'
import SchedaCard from '../ui/SchedaCard.jsx'
import Anagrafica from './Anagrafica.jsx'
import StraordinarieCondomino from './Straordinaria.jsx'

export default function MiePosizioni() {
  const { session } = useAuth()
  const { data, loading, error } = useAsync(async () => {
    const [righe, mie, versAgg] = await Promise.all([
      fetchMiePosizioni(),
      supabase.from('persone').select('ac_cod'),
      fetchVersamentiAggiornati().catch(() => null),
    ])
    const miei = new Set((mie.data || []).map(p => p.ac_cod))
    return { righe, miei, versAgg }
  }, [session?.access_token])   // rilegge quando il token diventa valido (primo accesso / refresh)

  if (loading) return <Skeleton />
  if (error) return <Errore testo={error} />
  const { righe, miei, versAgg } = data
  if (!righe.length) return <Vuoto />

  const mie = righe.filter(r => miei.has(r.ac_cod))
  const inquilini = righe.filter(r => !miei.has(r.ac_cod)) // opzione B: inquilini delle mie unità
  const totSaldo = mie.reduce((s, r) => s + (Number(r.saldo) || 0), 0)

  return (
    <div className="space-y-4">
      <div className="bg-studio text-white rounded-2xl p-4 flex items-center justify-between">
        <div>
          <div className="text-xs opacity-70">Saldo complessivo</div>
          <div className="text-2xl font-bold">{fmtEur(totSaldo)}</div>
        </div>
        <div className="text-xs opacity-70">{mie.length} posizion{mie.length === 1 ? 'e' : 'i'}</div>
      </div>

      {versAgg && <div className="text-[11px] text-gray-400 -mt-2">Versamenti aggiornati al {fmtData(versAgg)}</div>}

      <DatiMiei acCods={[...miei]} />

      <div className="space-y-2">
        {mie.map(s => <SchedaCard key={s.key} scheda={s} mostraNominativo={mie.length > 1} />)}
      </div>

      {inquilini.length > 0 && (
        <div>
          <div className="text-xs uppercase tracking-wide text-gray-400 mt-4 mb-2">Inquilini delle tue unità</div>
          <div className="space-y-2">
            {inquilini.map(s => <SchedaCard key={s.key} scheda={s} mostraNominativo badgeInquilino />)}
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
