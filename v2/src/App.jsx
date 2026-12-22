import { useEffect, useState } from 'react'
import { useAuth } from './auth/AuthProvider.jsx'
import { supabaseConfigured } from './lib/supabase.js'
import Login from './auth/Login.jsx'
import Shell from './ui/Shell.jsx'
import MiePosizioni from './pages/MiePosizioni.jsx'
import Elenco from './pages/Elenco.jsx'
import Avvisi from './pages/Avvisi.jsx'
import Documenti from './pages/Documenti.jsx'
import Fornitori from './pages/Fornitori.jsx'
import Segnalazioni from './pages/Segnalazioni.jsx'
import Scadenze from './pages/Scadenze.jsx'
import Morosi from './pages/Morosi.jsx'
import StraordinarieAdmin from './pages/StraordinarieAdmin.jsx'
import RateCondomino from './pages/RateCondomino.jsx'
import Contatti from './pages/Contatti.jsx'
import Utenti from './pages/Utenti.jsx'
import DatiCondominio from './pages/DatiCondominio.jsx'
import DatiStabili from './pages/DatiStabili.jsx'

export default function App() {
  const { session, loading, isAdmin } = useAuth()
  const [view, setViewRaw] = useState('posizioni')
  const [auto, setAuto] = useState(true)            // true finché l'utente non naviga a mano
  const setView = v => { setAuto(false); setViewRaw(v) }

  // L'admin non ha "Posizioni": lo portiamo sulla scheda operativa (Elenco).
  useEffect(() => { if (isAdmin && auto) setViewRaw('elenco') }, [isAdmin, auto])

  if (!supabaseConfigured) return <ConfigMancante />
  if (loading) return <Centro>Caricamento…</Centro>
  if (!session) return <Login />

  return (
    <Shell view={view} setView={setView}>
      {view === 'elenco' ? <Elenco />
        : view === 'avvisi' ? <Avvisi />
        : view === 'documenti' ? <Documenti />
        : view === 'fornitori' ? <Fornitori />
        : view === 'segnalazioni' ? <Segnalazioni />
        : view === 'scadenze' ? <Scadenze />
        : view === 'morosi' ? <Morosi />
        : view === 'straordinarie' ? <StraordinarieAdmin />
        : view === 'rate' ? <RateCondomino />
        : view === 'contatti' ? <Contatti />
        : view === 'utenti' ? <Utenti />
        : view === 'condominio' ? <DatiCondominio />
        : view === 'dati-stabili' ? <DatiStabili />
        : <MiePosizioni />}
    </Shell>
  )
}

const Centro = ({ children }) => (
  <div className="min-h-screen flex items-center justify-center text-sm text-gray-400">{children}</div>
)
const ConfigMancante = () => (
  <div className="min-h-screen flex items-center justify-center p-6">
    <div className="max-w-sm text-center">
      <div className="font-semibold mb-2">Configurazione mancante</div>
      <p className="text-sm text-gray-500">Crea un file <code>.env</code> (vedi <code>.env.example</code>) con
        <code className="block mt-2">VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>, poi riavvia <code>npm run dev</code>.</p>
    </div>
  </div>
)
