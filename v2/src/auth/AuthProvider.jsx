import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

const AuthCtx = createContext(null)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Un utente è admin se riesce a leggere la propria riga in `admin`
  // (la RLS mostra la tabella admin solo agli admin).
  useEffect(() => {
    if (!session) { setIsAdmin(false); return }
    supabase.from('admin').select('user_id').limit(1)
      .then(({ data }) => setIsAdmin((data || []).length > 0))
      .catch(() => setIsAdmin(false))
  }, [session])

  const signOut = () => supabase.auth.signOut()

  return (
    <AuthCtx.Provider value={{ session, user: session?.user || null, isAdmin, loading, signOut }}>
      {children}
    </AuthCtx.Provider>
  )
}
