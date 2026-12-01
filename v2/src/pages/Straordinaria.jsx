import { useState } from 'react'
import { fetchStraordinarieCondomino, urlDocStraordinaria } from '../lib/data.js'
import { useAsync, fmtEur, fmtData } from '../lib/util.js'

async function apriDoc(path) {
  try { window.open(await urlDocStraordinaria(path), '_blank') }
  catch (e) { alert('Impossibile aprire il file: ' + e.message) }
}

// Sezione "Gestione straordinaria" del condòmino: compare solo se ne ha almeno una.
export default function StraordinarieCondomino() {
  const { data } = useAsync(fetchStraordinarieCondomino, [])
  if (!data || !data.length) return null
  return (
    <div className="space-y-2">
      <div className="text-xs uppercase tracking-wide text-gray-400 mt-6">Gestione straordinaria</div>
      {data.map(g => <Card key={`${g.cod_sta}-${g.cod_gestione}`} g={g} />)}
    </div>
  )
}

function Card({ g }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full text-left p-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold truncate">{g.nome || 'Gestione straordinaria'}</div>
          <div className="text-xs text-gray-400 truncate">{g.condominio}{g.aperta ? '' : ' · chiusa'}</div>
        </div>
        {g.aperta && (
          <div className="text-right shrink-0">
            <div className="text-xs text-gray-400">Saldo</div>
            <div className={'font-bold ' + (Number(g.saldo) > 0.005 ? 'text-rose-600' : 'text-gray-800')}>{fmtEur(g.saldo)}</div>
          </div>
        )}
      </button>
      {open && (
        <div className="border-t border-gray-100 px-4 py-3 bg-gray-50/60 space-y-3">
          {g.aperta && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Box label="Dovuto" v={fmtEur(g.dovuto)} />
                <Box label="Versato" v={fmtEur(g.versato)} />
              </div>
              <Sez titolo="Rate">
                {g.rate.length === 0 && <div className="text-xs text-gray-400">Nessuna rata.</div>}
                {g.rate.map(r => (
                  <Riga key={r.num_rata}
                    sx={`Rata ${r.num_rata}${r.descrizione ? ' · ' + r.descrizione : ''}`}
                    meta={`Scad. ${fmtData(r.scadenza)}`} dx={fmtEur(r.importo)} />
                ))}
              </Sez>
            </>
          )}
          <Sez titolo="Documenti">
            {g.documenti.length === 0 && <div className="text-xs text-gray-400">Nessun documento.</div>}
            {g.documenti.map(d => (
              <button key={d.id} onClick={() => apriDoc(d.storage_path)}
                className="w-full flex items-center justify-between text-sm bg-white rounded-lg px-3 py-1.5 border border-gray-100 hover:bg-gray-50">
                <span className="truncate">📄 {d.nome}</span>
                <span className="text-xs text-sky-700 shrink-0">Scarica</span>
              </button>
            ))}
          </Sez>
        </div>
      )}
    </div>
  )
}

const Box = ({ label, v }) => (
  <div className="bg-white rounded-xl p-3 border border-gray-100"><div className="text-[11px] text-gray-400">{label}</div><div className="font-bold">{v}</div></div>
)
const Sez = ({ titolo, children }) => (
  <div><div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">{titolo}</div><div className="space-y-1">{children}</div></div>
)
const Riga = ({ sx, meta, dx }) => (
  <div className="flex items-center justify-between text-sm bg-white rounded-lg px-3 py-1.5 border border-gray-100">
    <span className="min-w-0 truncate">{sx}{meta ? <span className="text-gray-400"> · {meta}</span> : ''}</span><strong>{dx}</strong>
  </div>
)
