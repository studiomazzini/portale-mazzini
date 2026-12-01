import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider.jsx'
import { statoNotifiche, attivaNotifiche, disattivaNotifiche } from '../lib/push.js'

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

export default function Shell({ view, setView, children }) {
  const { user, isAdmin, signOut } = useAuth()
  const tabs = [
    { id: 'posizioni', label: 'Posizioni' },
    { id: 'avvisi', label: 'Avvisi' },
    { id: 'documenti', label: 'Documenti' },
    { id: 'segnalazioni', label: 'Segnalazioni' },
  ]
  if (isAdmin) tabs.push({ id: 'elenco', label: 'Elenco' })

  return (
    <div className="min-h-screen">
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
          <div className="max-w-3xl mx-auto px-4 flex gap-1">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setView(t.id)}
                className={'px-3 py-2 text-sm border-b-2 -mb-px ' +
                  (view === t.id ? 'border-studio-accent text-studio font-semibold' : 'border-transparent text-gray-400')}>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>
      <main className="max-w-3xl mx-auto px-4 py-5">{children}</main>
    </div>
  )
}
