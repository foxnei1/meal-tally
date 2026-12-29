import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { HostedApp, Planner } from './features/auth/HostedApp'
import { android, listenForTaps } from './native/notifications'
import { registerLinks } from './native/links'

if (android) {
  // Fit the bundled application within the Android system bars.
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=contain')
  registerLinks()
  listenForTaps()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense
      fallback={
        <main className="wrap" role="status">
          Opening your planner…
        </main>
      }
    >
      {import.meta.env.DEV ? <Planner /> : <HostedApp />}
    </Suspense>
  </StrictMode>,
)

if (!android && import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/offline.js', { updateViaCache: 'none' }).catch(() => {
    // The sign-in and online planner still work when storage is restricted.
  })
}
