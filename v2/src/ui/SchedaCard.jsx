import { useState } from 'react'
import { fetchDettaglioScheda } from '../lib/data.js'
import { fmtEur, fmtData, nomePersona, ruoloLabel, statoSaldo, unitaLabel } from '../lib/util.js'

export default function SchedaCard({ scheda, mostraNominativo, badgeInquilino, dataVersamenti }) {
  const [open, setOpen] = useState(false)
  const [dett, setDett] = useState(null)
  const [loading, setLoading] = useState(false)
  const st = statoSaldo(scheda.dovuto, scheda.versato)

  async function toggle() {
    const next = !open; setOpen(next)
    if (next && !dett) {
      setLoading(true)
      try { setDett(await fetchDettaglioScheda(scheda)) } catch { setDett({ rate: [], versamenti: [] }) }
      setLoading(false)
    }
  }

  const unitaTxt = unitaLabel(scheda)

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <button onClick={toggle} className="w-full text-left p-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold truncate">{scheda.condominio}</div>
          <div className="text-xs text-gray-500 truncate">
            {unitaTxt} · {ruoloLabel(scheda.ruolo)}
            {mostraNominativo && scheda.persona ? ` · ${nomePersona(scheda.persona)}` : ''}
          </div>
          {badgeInquilino && <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">inquilino della tua unità</span>}
          {dataVersamenti && <div className="text-[11px] text-gray-400 mt-1">Versamenti aggiornati al {fmtData(dataVersamenti)}</div>}
        </div>
        <div className="text-right shrink-0">
          <span className={'text-[11px] px-2 py-0.5 rounded-full font-medium ' + st.c}>{st.t}</span>
          <div className="text-xs text-gray-400 mt-1">Saldo</div>
          <div className={'font-bold ' + (Number(scheda.saldo) > 0.005 ? 'text-rose-600' : 'text-gray-800')}>{fmtEur(scheda.saldo)}</div>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50/60">
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Box label="Dovuto" value={fmtEur(scheda.dovuto)} />
            <Box label="Versato" value={fmtEur(scheda.versato)} />
          </div>
          {loading ? <p className="text-xs text-gray-400">Carico il dettaglio…</p> : dett && (
            <>
              <Sezione titolo="Rate">
                {dett.rate.length === 0 && <Riga vuoto />}
                {dett.rate.map(r => (
                  <Riga key={r.num_rata}
                    sx={`Rata ${r.num_rata}${r.descrizione ? ' · ' + r.descrizione : ''}`}
                    meta={`Scad. ${fmtData(r.scadenza)}`}
                    dx={r.importo != null ? fmtEur(r.importo) : (r.stato_manuale || '—')} />
                ))}
              </Sezione>
              <Sezione titolo="Versamenti">
                {dett.versamenti.length === 0 && <Riga vuoto />}
                {dett.versamenti.map((v, i) => (
                  <Riga key={i} sx={fmtData(v.data)} meta={v.descrizione || ''} dx={fmtEur(v.importo)} dxClass="text-emerald-700" />
                ))}
              </Sezione>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const Box = ({ label, value }) => (
  <div className="bg-white rounded-xl p-3 border border-gray-100">
    <div className="text-[11px] text-gray-400">{label}</div>
    <div className="font-bold">{value}</div>
  </div>
)
const Sezione = ({ titolo, children }) => (
  <div className="mb-2">
    <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">{titolo}</div>
    <div className="space-y-1">{children}</div>
  </div>
)
const Riga = ({ sx, meta, dx, dxClass = 'text-gray-800', vuoto }) =>
  vuoto ? <div className="text-xs text-gray-400">Nessuna voce.</div> : (
    <div className="flex items-center justify-between text-sm bg-white rounded-lg px-3 py-1.5 border border-gray-100">
      <span className="min-w-0 truncate">{sx}{meta ? <span className="text-gray-400"> · {meta}</span> : ''}</span>
      <strong className={dxClass}>{dx}</strong>
    </div>
  )
