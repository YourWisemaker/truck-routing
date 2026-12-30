import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Tests run in a zone no fixture uses, so code that leaks the browser's own zone fails.
process.env.TZ = 'Asia/Jakarta'

export default defineConfig({
  plugins: [react()],
  build: {
    // MapLibre is one lazy chunk of about 1 MB that cannot be split further.
    chunkSizeWarningLimit: 1100,
  },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
})
