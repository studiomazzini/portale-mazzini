import { useEffect, useState } from 'react'

export const fmtEur = n => (Number(n) || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })
export const fmtData = d => (d ? new Date(d).toLocaleDateString('it-IT') : '—')
export const fmtDataOra = d => (d ? new Date(d).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
export const nomePersona = p => [p?.cognome, p?.nome].filter(Boolean).join(' ').trim() || '—'
export const keyOcc = o => `${o.cod_sta}|${o.cod_gestione}|${o.cod_unita}|${o.c_cod}`

// Etichetta unità: mostra SEMPRE il n° unità di YStabili (cod_unita),
// seguito da eventuale descrizione o interno quando presenti.
export const unitaLabel = (o) => {
  const n = o?.cod_unita ?? o?.unita?.cod_unita
  const base = n != null ? `Unità ${n}` : 'Unità —'
  const d = o?.unita?.descrizione
  const i = o?.unita?.interno
  const extra = d || (i != null && i !== '' ? `int. ${i}` : '')
  return extra ? `${base} · ${extra}` : base
}

const RUOLO_LABEL = {
  proprietario: 'Proprietario', inquilino: 'Inquilino', usufruttuario: 'Usufruttuario',
  nudo_proprietario: 'Nudo proprietario', ex_proprietario: 'Ex proprietario', ex_inquilino: 'Ex inquilino',
}
export const ruoloLabel = r => RUOLO_LABEL[r] || r || '—'

export function statoSaldo(dovuto, versato) {
  const d = Number(dovuto) || 0, v = Number(versato) || 0
  if (d <= 0) return { k: 'nd', t: 'Non definito', c: 'bg-gray-100 text-gray-500' }
  if (v >= d - 0.005) return { k: 'pagata', t: 'In regola', c: 'bg-emerald-100 text-emerald-700' }
  if (v > 0.005) return { k: 'parziale', t: 'Parziale', c: 'bg-amber-100 text-amber-700' }
  return { k: 'aperta', t: 'Da versare', c: 'bg-rose-100 text-rose-700' }
}

// Piccolo hook per query asincrone con stato loading/errore.
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  useEffect(() => {
    let alive = true
    setState(s => ({ ...s, loading: true, error: null }))
    Promise.resolve(fn())
      .then(data => { if (alive) setState({ data, loading: false, error: null }) })
      .catch(error => { if (alive) setState({ data: null, loading: false, error: error.message || String(error) }) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}
