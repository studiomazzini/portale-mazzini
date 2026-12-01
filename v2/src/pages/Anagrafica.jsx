import { fetchAnagrafica } from '../lib/data.js'
import { useAsync } from '../lib/util.js'

function Riga({ label, value, href }) {
  if (!value) return null
  return (
    <div className="flex justify-between gap-3 py-1 text-sm">
      <span className="text-gray-400 shrink-0">{label}</span>
      {href
        ? <a href={href} className="text-sky-700 hover:underline text-right break-all">{value}</a>
        : <span className="text-gray-800 text-right break-words">{value}</span>}
    </div>
  )
}

// Scheda anagrafica in SOLA LETTURA (i dati arrivano da YStabili via sync).
export default function Anagrafica({ acCod }) {
  const { data: p, loading, error } = useAsync(() => fetchAnagrafica(acCod), [acCod])
  if (loading) return <p className="text-xs text-gray-400 px-1 py-2">Carico i dati…</p>
  if (error) return <p className="text-xs text-rose-600 px-1 py-2">Errore: {error}</p>
  if (!p) return <p className="text-xs text-gray-400 px-1 py-2">Nessun dato anagrafico.</p>

  const indirizzo = [
    p.indirizzo,
    [p.cap, p.localita].filter(Boolean).join(' '),
    p.prov ? `(${p.prov})` : '',
  ].filter(Boolean).join(', ')

  return (
    <div className="bg-gray-50/70 rounded-xl px-3 py-2 divide-y divide-gray-100">
      {p.titolo && <Riga label="Titolo" value={p.titolo} />}
      {p.presso && <Riga label="Presso" value={p.presso} />}
      <Riga label="Indirizzo" value={indirizzo} />
      <Riga label="Email" value={p.email} href={p.email ? `mailto:${p.email}` : null} />
      <Riga label="Email 2" value={p.email2} href={p.email2 ? `mailto:${p.email2}` : null} />
      <Riga label="PEC" value={p.pec} href={p.pec ? `mailto:${p.pec}` : null} />
      <Riga label="Telefono" value={p.tel} href={p.tel ? `tel:${p.tel}` : null} />
      <Riga label="Telefono 2" value={p.tel2} href={p.tel2 ? `tel:${p.tel2}` : null} />
      <Riga label="Cellulare" value={p.cell} href={p.cell ? `tel:${p.cell}` : null} />
      <Riga label="Cellulare 2" value={p.cell2} href={p.cell2 ? `tel:${p.cell2}` : null} />
      <Riga label="Cod. fiscale" value={p.cod_fiscale} />
      <div className="pt-1 text-[10px] text-gray-400">Dati da YStabili — eventuali modifiche vanno fatte sul gestionale.</div>
    </div>
  )
}
