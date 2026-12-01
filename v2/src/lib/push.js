import { supabase } from './supabase.js'

// Chiave VAPID PUBBLICA (pubblica per definizione; la privata resta nel backend).
// Letta da .env (VITE_VAPID_PUBLIC_KEY) così la coppia si puo' rigenerare senza toccare il codice.
const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

export const pushSupportata = () =>
  typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function b64ToUint8(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)))
}

export async function registraSW() {
  if (!pushSupportata()) return null
  try { return await navigator.serviceWorker.register('/sw.js') } catch { return null }
}

export async function statoNotifiche() {
  if (!pushSupportata()) return 'non-supportato'
  if (Notification.permission === 'denied') return 'negato'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg && await reg.pushManager.getSubscription()
  return sub ? 'attive' : 'spente'
}

export async function attivaNotifiche() {
  if (!pushSupportata()) throw new Error('Notifiche non supportate su questo dispositivo/browser.')
  if (!VAPID_PUBLIC) throw new Error('Chiave VAPID pubblica mancante: imposta VITE_VAPID_PUBLIC_KEY nel .env e riavvia npm run dev.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Permesso notifiche negato.')
  const reg = await registraSW()
  if (!reg) throw new Error('Service worker non disponibile.')
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC) })
  const { data: { user } } = await supabase.auth.getUser()
  const j = sub.toJSON()
  const row = { user_id: user.id, endpoint: sub.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }
  const sel = await supabase.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint).limit(1)
  const res = (sel.data && sel.data.length)
    ? await supabase.from('push_subscriptions').update(row).eq('endpoint', sub.endpoint)
    : await supabase.from('push_subscriptions').insert(row)
  if (res.error) throw new Error('Iscrizione non salvata: ' + res.error.message)
}

export async function disattivaNotifiche() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg && await reg.pushManager.getSubscription()
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
}
