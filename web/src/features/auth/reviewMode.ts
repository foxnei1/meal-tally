// A page that entered the demo cannot become a live client again. Even
// late events after logout must stay in that session until a full reload.
type Transport = (path: string, init: RequestInit) => Promise<Response>
let demo: Transport | undefined
export const inDemo = () => !!demo
export const apiFetch: Transport = (path, init) => (demo ? demo(path, init) : fetch(path, init))

export async function startDemo(code: string, role: 'owner' | 'adult') {
  if (demo) throw Error('Reload to start a fresh demo.')
  const res = await fetch('/api/review', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'X-Meal-Tally': 'review', 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok || (await res.json()).status !== 'demo')
    throw Error(res.status === 429 ? 'Wait a minute and try again.' : 'Check the demo access code.')
  const { newDemo } = await import('./reviewSession')
  demo = newDemo(role)
}
