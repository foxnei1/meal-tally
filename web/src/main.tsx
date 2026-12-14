import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { HostedApp, Planner } from './features/auth/HostedApp'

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
