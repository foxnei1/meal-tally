// Verify the static artifact locally. No account or deployment is needed.
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import assert from 'node:assert/strict'

const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
assert.equal(config.assets.directory, './dist')
assert.equal(config.assets.not_found_handling, 'single-page-application')
const dist = config.assets.directory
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
  assert(/\.(html|js|css|svg|woff2|webp|txt)$/.test(file), 'Unexpected build output ' + file)
  if (file.endsWith('.js')) {
    const text = await readFile(join(dist, file), 'utf8')
    assert(
      !/worked_shared|trend_confirmed_fast|sha256_lf|\.local\.json/.test(text),
      'Test or private inputs in bundle',
    )
  }
}
console.log('Static app, local assets and single-page routing verified.')
