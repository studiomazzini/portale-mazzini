import { useState } from 'react'
import { supabase } from '../lib/supabase.js'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setErr('Email o password non corretti.')
    setBusy(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
        <div className="text-center mb-6">
          <div className="text-2xl font-bold tracking-tight">Studio Mazzini</div>
          <div className="text-sm text-gray-500">Portale Condominiale</div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-gray-50" autoComplete="email" />
          <input type="password" required placeholder="Password" value={password} onChange={e => setPassword(e.target.value)}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm bg-gray-50" autoComplete="current-password" />
          {err && <p className="text-xs text-rose-600">{err}</p>}
          <button type="submit" disabled={busy}
            className="w-full bg-studio text-white rounded-xl py-2.5 text-sm font-semibold disabled:opacity-50">
            {busy ? 'Accesso…' : 'Entra'}
          </button>
        </form>
        <div className="text-center mt-4">
          <a href="/imposta-password.html" className="text-xs text-gray-500 hover:underline">Imposta o reimposta la password</a>
        </div>
      </div>
    </div>
  )
}
