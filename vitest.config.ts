import { configDefaults, defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests do not start the Cloudflare plugin.
const exclude = [...configDefaults.exclude, '.claude/**']

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify('test') },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: [...exclude, 'src/**/*.integration.test.ts'],
        },
      },
      {
        extends: true,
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
        extends: true,
        test: {
          name: 'worker',
          include: ['worker/**/*.test.ts'],
          exclude,
        },
      },
    ],
  },
})
