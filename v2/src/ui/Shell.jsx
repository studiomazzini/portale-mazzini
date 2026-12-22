import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider.jsx'
import { statoNotifiche, attivaNotifiche, disattivaNotifiche } from '../lib/push.js'
import { fetchContatti } from '../lib/data.js'

function NotificheBtn() {
  const [stato, setStato] = useState('')
  useEffect(() => { statoNotifiche().then(setStato).catch(() => {}) }, [])
  if (stato === 'non-supportato' || stato === '') return null
  async function toggle() {
    try {
      if (stato === 'attive') { await disattivaNotifiche(); setStato('spente') }
      else { await attivaNotifiche(); setStato('attive') }
    } catch (e) { alert(e.message) }
  }
  return (
    <button onClick={toggle} title="Notifiche push"
      className="text-xs text-gray-500 hover:text-gray-800">{stato === 'attive' ? '🔔 Attive' : '🔕 Notifiche'}</button>
  )
}

function Footer() {
  const [c, setC] = useState(null)
  useEffect(() => { fetchContatti().then(setC).catch(() => {}) }, [])
  if (!c || !(c.nome || c.telefono || c.email || c.indirizzo || c.orari)) return null
  return (
    <footer className="mt-10 border-t border-gray-100 bg-white">
      <div className="max-w-3xl mx-auto px-4 py-5 text-xs text-gray-500 space-y-0.5">
        {c.nome && <div className="font-semibold text-gray-700">{c.nome}</div>}
        {c.indirizzo && <div>{c.indirizzo}</div>}
        <div className="flex flex-wrap gap-x-4 gap-y-0.5">
          {c.telefono && <span>☎ {c.telefono}</span>}
          {c.email && <a href={`mailto:${c.email}`} className="text-studio-accent hover:underline">✉ {c.email}</a>}
          {c.orari && <span>🕑 {c.orari}</span>}
        </div>
      </div>
    </footer>
  )
}

export default function Shell({ view, setView, children }) {
  const { user, isAdmin, signOut } = useAuth()
  const tabs = isAdmin
    ? [
        { id: 'elenco', label: 'Panoramica utenti' },
        { id: 'rate', label: 'Rate' },
        { id: 'scadenze', label: 'Rate in scadenza' },
        { id: 'morosi', label: 'Morosi' },
        { id: 'straordinarie', label: 'Straordinarie' },
        { id: 'avvisi', label: 'Avvisi' },
        { id: 'documenti', label: 'Documenti' },
        { id: 'segnalazioni', label: 'Segnalazioni' },
        { id: 'fornitori', label: 'Fornitori' },
        { id: 'utenti', label: 'Gestione accessi' },
        { id: 'dati-stabili', label: 'Dati stabili' },
        { id: 'contatti', label: 'Contatti' },
      ]
    : [
        { id: 'posizioni', label: 'Posizioni' },
        { id: 'condominio', label: 'Il condominio' },
        { id: 'avvisi', label: 'Avvisi' },
        { id: 'documenti', label: 'Documenti' },
        { id: 'segnalazioni', label: 'Segnalazioni' },
      ]

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <div className="font-bold tracking-tight leading-none">Studio Mazzini</div>
            <div className="text-[11px] text-gray-400">Portale Condominiale</div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-500 hidden sm:block">{user?.email}</span>
            <NotificheBtn />
            <button onClick={signOut} className="text-xs text-gray-500 hover:text-gray-800">Esci</button>
          </div>
        </div>
        {tabs.length > 1 && (
          <div className="max-w-3xl mx-auto px-4 flex gap-1 overflow-x-auto">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setView(t.id)}
                className={'px-3 py-2 text-sm border-b-2 -mb-px whitespace-nowrap ' +
                  (view === t.id ? 'border-studio-accent text-studio font-semibold' : 'border-transparent text-gray-400')}>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>
      <main className="max-w-3xl w-full mx-auto px-4 py-5 flex-1">{children}</main>
      <Footer />
    </div>
  )
}
