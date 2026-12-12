import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      allow: [
        '.',
        ...['catalog.json', 'example_week.json', 'recipes.json', 'rotations.json'].map(
          (name) => '../reference/python/' + name,
        ),
      ],
    },
  },
  build: { target: 'es2022' },
})
