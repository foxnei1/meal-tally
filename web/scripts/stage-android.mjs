// Keep the signed installer entirely separate from the web and Capacitor builds.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import links from '../public/.well-known/assetlinks.json' with { type: 'json' }
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import release from '../android-release.json' with { type: 'json' }

const folder = new URL('../installer/artifact/', import.meta.url)
const name = 'meal-tally.apk'
const staged = fileURLToPath(new URL(name, folder))
const check = process.argv[2] === '--check'
const file = check ? staged : process.argv[2]
assert(file, 'Supply the path to the signed APK or --check')
const bytes = await readFile(file)
assert.equal(bytes.length, release.bytes)
assert.equal(createHash('sha256').update(bytes).digest('hex'), release.sha256)

// Verify the compiled Android identity, independently of the release metadata.
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
assert(sdk, 'Set ANDROID_HOME to the Android SDK with Build Tools 37.0.0')
const tools = join(sdk, 'build-tools', '37.0.0')
const exe = (name) => process.platform === 'win32' ? name + '.exe' : name
const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', exe('java')) : exe('java')
const manifest = execFileSync(join(tools, exe('aapt2')), ['dump', 'badging', file], { encoding: 'utf8' })
const identity = manifest.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m)
assert(identity, 'Missing Android package identity')
assert.equal(identity[1], 'dev.turntally.mealtally')
assert.equal(Number(identity[2]), release.build, 'APK build differs from release metadata')
assert.equal(identity[3], release.version, 'APK version differs from release metadata')
assert(!manifest.includes('application-debuggable'), 'Do not publish a debug APK')
const verified = execFileSync(java, [
  '-jar', join(tools, 'lib', 'apksigner.jar'), 'verify', '--verbose', '--print-certs', file,
], { encoding: 'utf8' })
assert.match(verified, /^Number of signers: 1\s*$/m)
const signer = verified.match(/certificate SHA-256 digest: ([0-9a-f]{64})\b/i)?.[1].toLowerCase()
// Play App Signing can add another certificate. Direct updates must keep the original pilot key.
assert.equal(signer, '976f591295e3a10518e777dc7ec1798174736da29a3af4ba35aaa141b0f6ee8e')
assert(links.some(({ target }) => target.package_name === identity[1] &&
  target.sha256_cert_fingerprints.some((hash) => hash.replaceAll(':', '').toLowerCase() === signer)),
'The pilot certificate must be listed in assetlinks.json')

if (!check) await mkdir(folder, { recursive: true })
assert(
  (await readdir(folder)).every((entry) => entry === name),
  'Unexpected file in installer assets',
)
if (!check) await writeFile(staged, bytes)
assert((await readFile(staged)).equals(bytes), 'Staged APK differs from the verified file')
console.log('Verified staged Meal Tally ' + release.version + ' build ' + release.build + ' for the private installer Worker.')
