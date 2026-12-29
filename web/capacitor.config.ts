import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'dev.turntally.mealtally',
  appName: 'Meal Tally',
  webDir: 'dist',
  // Keep the bundled UI on the Worker origin so its first-party, HttpOnly
  // cookies work. MainActivity sends only /api/ requests to the network.
  server: { hostname: 'meal-tally.turntally-family.workers.dev', androidScheme: 'https' },
  loggingBehavior: 'none',
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
}
export default config
