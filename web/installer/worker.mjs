import { WorkerEntrypoint } from 'cloudflare:workers'
import release from '../android-release.json'

// No public routes. Only the app Worker's service binding can call the RPC method.
export default class Installer extends WorkerEntrypoint {
  fetch() {
    return new Response(null, { status: 404 })
  }

  apk(sha256) {
    if (sha256 !== release.sha256) return new Response(null, { status: 404 })
    return this.env.FILES.fetch(new Request('https://installer.invalid/meal-tally.apk'))
  }
}
