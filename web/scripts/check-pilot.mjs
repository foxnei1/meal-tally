// Read-only smoke check. No cookies, API credentials, emails or cart writes.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const config = await readFile('../supabase/config.toml', 'utf8')
const origin = config.match(/^site_url\s*=\s*"(https:\/\/[a-z0-9.-]+)"$/m)?.[1]
assert(origin, 'Expected the pilot HTTPS origin in supabase/config.toml')
function get(path, purpose, extra = {}) {
  return fetch(new URL(path, origin), {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    headers: purpose ? { 'X-Meal-Tally': purpose, ...extra } : extra,
  })
}
const index = await readFile('dist/index.html', 'utf8')
const bundle = index.match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1]
assert(bundle, 'Build the app first')
for (const path of ['/', '/groceries/next-week', '/android']) {
  const response = await get(path, undefined, { 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' })
  assert.equal(response.status, 200, path)
  assert.match(response.headers.get('content-type') ?? '', /text\/html/)
  assert((await response.text()).includes(bundle), 'Hosted release does not match local build')
  assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
}
for (const dir of ['privacy', 'delete-account']) {
  const result = await get('/' + dir + '/')
  assert.equal(result.status, 200, dir)
  assert.match(result.headers.get('content-type') ?? '', /text\/html/)
  assert.equal(await result.text(), await readFile('dist/' + dir + '/index.html', 'utf8'))
}
const script = await get(bundle)
const association = await get('/.well-known/assetlinks.json')
assert.equal(association.status, 200)
assert.match(association.headers.get('content-type') ?? '', /application\/json/)
assert.deepEqual(await association.json(), JSON.parse(await readFile('dist/.well-known/assetlinks.json', 'utf8')))
assert.equal(script.status, 200)
assert.match(script.headers.get('content-type') ?? '', /javascript/)
for (const [path, kind, expected] of [
  ['/api/auth/session', 'auth', 200],
  ['/api/android/release', 'android', 401],
  ['/api/android/download', 'android', 401],
  ['/api/kroger/status', 'pricing', 401],
  ['/api/kroger/cart/status', 'cart', 401],
  ['/api/unavailable', 'auth', 404],
]) {
  const result = await get(path, kind)
  assert.equal(result.status, expected, path)
  assert.match(result.headers.get('content-type') ?? '', /application\/json/)
  assert.match(result.headers.get('cache-control') ?? '', /no-store/)
  assert(!result.headers.has('set-cookie'))
  if (path === '/api/auth/session') {
    const { review, ...session } = await result.json()
    assert.deepEqual(session, { status: 'signed-out', registration: true })
    assert(review === undefined || review === true, 'Unexpected review setting')
    if (process.argv.includes('--require-review'))
      assert.equal(review, true, 'The deployed Worker does not advertise the reviewer demo')
    // A GET must never unlock a sample session or consume a code attempt.
    const probe = await get('/api/review')
    assert.equal(probe.status, review ? 403 : 404)
    assert.match(probe.headers.get('cache-control') ?? '', /no-store/)
    assert(!probe.headers.has('set-cookie'))
  }
}
const household = await fetch(new URL('/api/household', origin), {
  method: 'POST',
  headers: { 'X-Meal-Tally': 'household', 'Content-Type': 'application/json', Origin: origin },
  body: JSON.stringify({ action: 'read', known: null }),
  signal: AbortSignal.timeout(15000),
  redirect: 'manual',
})
assert.equal(household.status, 401)
assert.match(household.headers.get('cache-control') ?? '', /no-store/)
const callback = await get('/api/auth/callback')
assert.equal(callback.status, 303)
assert(!callback.headers.has('set-cookie'))
assert.equal(new URL(callback.headers.get('location'), origin).href, origin + '/?signin=retry#')
const native = await get('/api/auth/android', 'auth')
assert.equal(native.status, 303)
assert(!native.headers.has('set-cookie'))
assert.equal(new URL(native.headers.get('location'), origin).href, origin + '/?signin=retry#')
for (const path of ['/api/auth/android', '/api/kroger/cart/android']) {
  const response = await get(path)
  assert.equal(response.status, 303)
  assert(!response.headers.has('set-cookie'))
  assert.equal(new URL(response.headers.get('location'), origin).href, origin + '/api/auth/android-help#')
}
const help = await get('/api/auth/android-help')
assert.equal(help.status, 200)
assert.match(help.headers.get('cache-control') ?? '', /no-store/)
assert.match(await help.text(), /Enable supported links/)
console.log('Live release, signed-out access and callback checks passed for ' + origin)
