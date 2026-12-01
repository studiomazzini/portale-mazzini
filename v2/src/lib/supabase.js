import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anon) {
  // Non blocchiamo l'app: mostriamo un messaggio chiaro a video (vedi App.jsx).
  console.error('Config Supabase mancante: imposta VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY in .env')
}

export const supabaseConfigured = Boolean(url && anon)
export const supabase = createClient(url || 'http://localhost', anon || 'anon', {
  auth: { persistSession: true, autoRefreshToken: true },
})
