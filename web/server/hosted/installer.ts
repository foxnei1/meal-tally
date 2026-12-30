import release from '../../android-release.json'
import { headers, json, unavailable, type Bindings } from './http'

export const installerPath = '/api/android/download'
export const releasePath = '/api/android/release'
export const releaseDetails = () => json(release)

// Called only after the browser session and its tab tag have been validated.
export async function installer(env: Bindings) {
  const file = await env.ANDROID_INSTALLER?.apk(release.sha256)
  if (!file?.body || file.status !== 200) return unavailable()
  return new Response(file.body, {
    headers: {
      ...headers,
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="Meal-Tally-' + release.version + '.apk"',
    },
  })
}
