import { App } from '@capacitor/app'
import { inDemo } from '../features/auth/reviewMode'

export const returned = 'meal-tally:android-return'
export const cartReturned = 'meal-tally:cart-return'
let signInReturned = false

// Retain the result if the callback completed before React mounted.
export function takeSignInReturn() {
  const pending = signInReturned
  signInReturned = false
  return pending
}

// Both cold and warm ACTION_VIEW intents arrive via Capacitor's retained
// appUrlOpen event. Never load an incoming URL as a WebView document.
export function callback(raw: string, origin: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return
  }
  if (
    url.origin !== origin ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    raw.length > 4096
  )
    return
  if (url.pathname === '/join') return url.hash ? undefined : '/join'
  if (url.pathname !== '/api/auth/android' && url.pathname !== '/api/kroger/cart/android') return
  // Auth can return an expiry error in the fragment. Never forward fragment values.
  if (url.hash) {
    const failed = new URLSearchParams(url.hash.slice(1)).has('error') || url.searchParams.has('error')
    if (url.pathname === '/api/auth/android' && failed && !url.searchParams.has('code'))
      return '/api/auth/android?error=expired'
    return
  }
  const codes = url.searchParams.getAll('code')
  if (url.searchParams.has('error') ? codes.length !== 0 : codes.length !== 1 || !codes[0]) return
  return url.pathname + url.search
}

export async function openLink(raw: string) {
  if (inDemo()) return
  const path = callback(raw, window.location.origin)
  if (!path) return
  if (path === '/join') {
    window.history.replaceState(null, '', path)
  } else {
    // Keep the verifier and session cookies HttpOnly. The existing Worker
    // validates the PKCE proof or cart state and responds with a 303.
    const cart = path.startsWith('/api/kroger/')
    try {
      await fetch(path, {
        headers: { 'X-Meal-Tally': cart ? 'cart' : 'auth' },
        redirect: 'manual',
        credentials: 'same-origin',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(cart ? 32000 : 15000),
      })
    } catch {
      // Recheck the session even if the response was lost.
    }
    if (cart) {
      window.dispatchEvent(new Event(cartReturned))
      return
    }
    signInReturned = true
    window.history.replaceState(null, '', '/')
  }
  window.dispatchEvent(new Event(returned))
}

export function registerLinks() {
  void App.addListener('appUrlOpen', ({ url }) => {
    void openLink(url)
  })
  void App.addListener('resume', () => window.dispatchEvent(new Event('focus')))
}
