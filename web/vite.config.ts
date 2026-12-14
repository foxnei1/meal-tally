import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { krogerMiddleware } from './server/kroger.ts'
import { cartMiddleware } from './server/cart.ts'

function localPricing(): Plugin {
  function middleware(mode: string) {
    const { KROGER_CLIENT_ID, KROGER_CLIENT_SECRET, KROGER_PROXY_TOKEN, KROGER_CART_TOKEN } = loadEnv(
      mode,
      process.cwd(),
      'KROGER_',
    )
    const pricing = krogerMiddleware({ KROGER_CLIENT_ID, KROGER_CLIENT_SECRET, KROGER_PROXY_TOKEN })
    const cart = cartMiddleware(KROGER_CART_TOKEN)
    return (
      req: import('node:http').IncomingMessage,
      res: import('node:http').ServerResponse,
      next: () => void,
    ) => cart(req, res, () => void pricing(req, res, next))
  }
  return {
    name: 'local-kroger',
    configureServer(server) {
      server.middlewares.use(middleware(server.config.mode))
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/auth/session', (_request, response) => {
        response.setHeader('Content-Type', 'application/json')
        response.setHeader('Cache-Control', 'no-store')
        response.end(JSON.stringify({ status: 'local' }))
      })
      server.middlewares.use(middleware(server.config.mode))
    },
  }
}

export default defineConfig({
  plugins: [react(), localPricing()],
  server: {
    // A save can briefly truncate a module. Wait for the write to settle before Vite caches it.
    watch: { awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 25 } },
    fs: {
      allow: [
        '.',
        ...['catalog.json', 'example_week.json', 'recipes.json', 'rotations.json'].map(
          (name) => '../reference/python/' + name,
        ),
      ],
    },
  },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'temporal', test: /node_modules[\\/](?:@js-temporal|jsbi)[\\/]/ },
            { name: 'validation', test: /node_modules[\\/]valibot[\\/]/ },
          ],
        },
      },
    },
  },
})
