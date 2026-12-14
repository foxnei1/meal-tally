import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// Cache only files produced by this build. Never use a runtime request as
// a cache key for account data, auth callbacks or a request containing a query.
const files = (await readdir('dist', { recursive: true }))
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) =>
    /^(?:assets\/.*\.(?:js|css)|cove\/.*\.(?:woff2|webp|svg)|(?:bowl|household-dish)\.svg)$/.test(f),
  )
  .sort()
const hash = createHash('sha256')
for (const name of ['index.html', ...files]) hash.update(name).update(await readFile('dist/' + name))
const source = await readFile('scripts/service-worker.js', 'utf8')
await writeFile(
  'dist/offline.js',
  'const release="meal-tally-shell-' +
    hash.update(source).digest('hex').slice(0, 16) +
    '"\nconst assets=' +
    JSON.stringify(files.map((f) => '/' + f)) +
    '\n' +
    source,
)
console.log('Offline shell built with ' + files.length + ' public assets')
