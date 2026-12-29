import { App } from '@capacitor/app'

export const returned = 'meal-tally:android-return'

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
    url.hash ||
    raw.length > 4096
  )
    return
  if (url.pathname === '/join') return '/join'
  if (url.pathname !== '/api/auth/callback' && url.pathname !== '/api/kroger/cart/callback') return
  if (url.searchParams.getAll('code').length !== 1 && !url.searchParams.has('error')) return
  return url.pathname + url.search
}

export async function openLink(raw: string) {
  const path = callback(raw, window.location.origin)
  if (!path) return
  if (path === '/join') {
    window.history.replaceState(null, '', path)
  } else {
    // Keep the verifier and session cookies HttpOnly. The existing Worker
    // validates the PKCE proof or cart state and responds with a 303.
    try {
      await fetch(path, {
        redirect: 'manual',
        credentials: 'same-origin',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(15000),
      })
    } catch {
      // Recheck the session even if the response was lost.
    }
    if (path.startsWith('/api/kroger/')) return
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
