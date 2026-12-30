// Verify the static artifact locally. No account or deployment is needed.
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { parseEnv } from 'node:util'
import sharp from 'sharp'
import assert from 'node:assert/strict'

const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
assert.equal(config.assets.directory, './dist')
assert.equal(config.assets.not_found_handling, 'single-page-application')
assert.deepEqual(config.assets.run_worker_first, ['/api', '/api/*'])
assert.equal(config.main, 'server/hosted/worker.ts')
const installer = JSON.parse(await readFile('installer/wrangler.jsonc', 'utf8'))
assert.equal(installer.workers_dev, false)
assert.equal(installer.preview_urls, false)
assert.equal(installer.assets.run_worker_first, true)
assert.equal(installer.build.command, 'node scripts/stage-android.mjs --check')
assert.equal(installer.assets.directory, './artifact')
assert(!installer.routes && !installer.route)
assert(config.services.some((s) => s.binding === 'ANDROID_INSTALLER' && s.service === installer.name))
assert((await stat(join(config.assets.directory, 'android-qr.svg'))).size > 0)
assert(config.compatibility_flags.includes('fetch_redirect_error'))
assert(config.durable_objects.bindings.some((binding) => binding.name === 'SHOPPERS'))
const dist = config.assets.directory
assert((await stat(join(dist, '.well-known', 'assetlinks.json'))).isFile(), 'Missing Android App Links')
// Check actual local credentials when present. Never print them in diagnostics.
const localEnv = await readFile('.env.local', 'utf8').catch((error) => {
  if (error.code !== 'ENOENT') throw error
  return ''
})
const secrets = [parseEnv(localEnv), process.env].flatMap((env) =>
  [
    'KROGER_PROXY_TOKEN',
    'KROGER_CART_TOKEN',
    'KROGER_CLIENT_SECRET',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SECRET_KEY',
    'PILOT_ACCOUNTS',
    'HOUSEHOLD_ACCESS_TOKEN',
    'PLAY_REVIEW_CODE',
  ]
    .map((key) => env[key])
    .filter((value) => value && value.length >= 12),
)
for (const dir of ['privacy', 'delete-account']) {
  const page = await readFile(join(dist, dir, 'index.html'), 'utf8')
  assert(page.includes('Meal Tally') && page.includes('mailto:foxneil@gmail.com'))
  assert(page.includes('/account-help.css') && !page.includes('<script'))
  if (dir === 'delete-account') assert(page.includes('/?account=delete') && page.includes('Permanently delete account'))
}
assert((await stat(join(dist, 'account-help.css'))).size > 0)
const index = await readFile(join(dist, 'index.html'), 'utf8')
const paths = Array.from(index.matchAll(/(?:href|src)="([^"]+)"/g), (m) => m[1])
assert(paths.some((file) => file.endsWith('.js')) && paths.some((file) => file.endsWith('.css')))
const catalog = JSON.parse(await readFile('../reference/python/catalog.json', 'utf8'))
for (const folder of ['cove', 'cove/thumb']) {
  const seen = new Set()
  for (const id of Object.keys(catalog.meals)) {
    const file = join(dist, folder, id + '.webp')
    const bytes = await readFile(file)
    const { format, width, height } = await sharp(bytes).metadata()
    assert(format === 'webp' && width >= 192 && height >= 192, file)
    const hash = createHash('sha256').update(bytes).digest('hex')
    assert(!seen.has(hash), 'Duplicate recipe photo ' + file)
    seen.add(hash)
  }
}
for (const asset of [...paths, '/cove/manrope-OFL.txt', '/cove/manrope.woff2']) {
  assert(/^\/[a-z0-9_-]/i.test(asset) && !asset.includes('..'), 'Expected a local asset')
  assert((await stat(join(dist, asset))).size > 0, asset)
}
for (const file of await readdir(dist, { recursive: true })) {
  if ((await stat(join(dist, file))).isDirectory()) continue
  if (file === '_headers') continue
  if (file.replaceAll('\\', '/') === '.well-known/assetlinks.json') {
    const text = await readFile(join(dist, file), 'utf8')
    assert(!secrets.some((secret) => text.includes(secret)))
    const entries = JSON.parse(text)
    assert.equal(entries.length, 1)
    assert.deepEqual(entries[0].relation, ['delegate_permission/common.handle_all_urls'])
    assert.equal(entries[0].target.namespace, 'android_app')
    assert.equal(entries[0].target.package_name, 'dev.turntally.mealtally')
    const hashes = entries[0].target.sha256_cert_fingerprints
    assert(hashes.length && hashes.every((h) => /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(h)))
    continue
  }
  assert(/\.(html|js|css|svg|woff2|webp|txt)$/.test(file), 'Unexpected build output ' + file)
  if (/\.(html|js|css|svg|txt)$/.test(file)) {
    const text = await readFile(join(dist, file), 'utf8')
    assert(!secrets.some((secret) => text.includes(secret)), 'Server credential in build')
    assert(
      !/worked_shared|trend_confirmed_fast|sha256_lf|\.local\.json|KROGER_(?:PROXY_TOKEN|CART_TOKEN|CLIENT_SECRET)|sb_secret_|@electric-sql\/pglite/.test(
        text,
      ),
      'Test or private inputs in bundle',
    )
  }
}
console.log('Static app, local assets and single-page routing verified.')
