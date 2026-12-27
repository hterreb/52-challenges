import { configDefaults, defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests do not start the Cloudflare plugin.
const exclude = [...configDefaults.exclude, '.claude/**']

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: [...exclude, 'src/**/*.integration.test.ts'],
        },
      },
      {
        test: {
          name: 'client',
          include: ['src/**/*.test.tsx', 'src/**/*.integration.test.ts'],
          exclude,
          environment: 'jsdom',
          setupFiles: ['src/test/setup.ts'],
          testTimeout: 20000,
        },
      },
      {
        test: {
          name: 'worker',
          include: ['worker/**/*.test.ts'],
          exclude,
        },
      },
    ],
  },
})
