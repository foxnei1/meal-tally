import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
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
          groups: [{ name: 'temporal', test: /node_modules[\\/](?:@js-temporal|jsbi)[\\/]/ }],
        },
      },
    },
  },
})
