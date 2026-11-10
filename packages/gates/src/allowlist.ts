/**
 * The npm packages an app may depend on. A package is added here on purpose,
 * after someone has looked at it; an app cannot bring in anything else.
 */
export const allowedPackages = new Set([
  // The app's own workspace packages.
  '@app/schema',
  '@app/server',
  '@app/shared',
  '@app/ui',
  '@app/web',
  '@platform/sdk',

  // Web.
  'react',
  'react-dom',
  'react-router',
  'libphonenumber-js',
  '@fontsource-variable/dm-sans',
  '@fontsource-variable/inter',
  '@fontsource-variable/manrope',

  // Server and data.
  'drizzle-orm',
  'fastify',
  'pg',
  'zod',

  // Tooling the template pins.
  '@eslint/js',
  '@tailwindcss/vite',
  '@types/node',
  '@types/pg',
  '@types/react',
  '@types/react-dom',
  '@vitejs/plugin-react',
  'drizzle-kit',
  'eslint',
  'tailwindcss',
  'typescript',
  'typescript-eslint',
  'vite',
  'vitest',
])
