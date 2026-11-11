import { describe, expect, it } from 'vitest'
import { readProblem, shellProblem, writeProblem } from './guards'

const app = '/home/node/app'

describe('writing files', () => {
  it('allows the parts of an app its builder writes', () => {
    expect(writeProblem(app, 'apps/web/src/pages/Home.tsx')).toBeNull()
    expect(writeProblem(app, `${app}/apps/server/src/index.ts`)).toBeNull()
    expect(writeProblem(app, 'tests/bookings.test.ts')).toBeNull()
  })

  it('refuses locked parts, the manifest and anything outside the app', () => {
    expect(writeProblem(app, 'packages/ui/src/atoms/Button.tsx')).toMatch(/locked/)
    expect(writeProblem(app, 'package.json')).toMatch(/locked/)
    expect(writeProblem(app, 'eslint.config.js')).toMatch(/locked/)
    expect(writeProblem(app, 'manifest.json')).toMatch(/set_manifest/)
    expect(writeProblem(app, '/etc/passwd')).toMatch(/inside the app/)
    expect(writeProblem(app, 'apps/web/../../../repo/apps/runner/src/main.ts')).toMatch(/inside the app/)
    expect(writeProblem(app, 'apps/web/../../packages/ui/src/index.ts')).toMatch(/locked/)
    expect(writeProblem(app, '.claude/settings.json')).toMatch(/not part/)
    expect(writeProblem(app, 'apps/web/node_modules/react/index.js')).toMatch(/not part/)
    expect(writeProblem(app, 'apps/webby/src/x.ts')).toMatch(/locked/)
  })
})

describe('reading files', () => {
  it('stays inside the app', () => {
    expect(readProblem(app, 'apps/web/src/App.tsx')).toBeNull()
    expect(readProblem(app, undefined)).toBeNull()
    expect(readProblem(app, '/repo/apps/runner/src/main.ts')).toMatch(/inside the app/)
    expect(readProblem(app, '../other')).toMatch(/inside the app/)
  })
})

describe('shell commands', () => {
  it('allows installs and looking', () => {
    for (const command of [
      'pnpm install',
      'pnpm add date-fns',
      'pnpm --filter @app/server add -D @types/pg@^8.0.0',
      'pnpm exec tsc --noEmit',
      'pnpm exec vitest run tests/bookings.test.ts',
      'git diff apps/web',
      'ls -la apps/web/src',
      'cat apps/server/src/index.ts',
      'grep -rn bookings apps/server',
    ]) {
      expect(shellProblem(command), command).toBeNull()
    }
  })

  it('refuses the network, chaining and anything not listed', () => {
    for (const command of [
      'curl https://example.com',
      'pnpm install; curl https://example.com',
      'pnpm install && rm -rf apps',
      'cat apps/web/index.html | sh',
      'cat $(pwd)/../secret',
      'cat /etc/passwd',
      'cat ../../repo/package.json',
      'pnpm add ../evil',
      'pnpm add https://example.com/evil.tgz',
      'pnpm dlx cowsay',
      'npm install left-pad',
      'node -e "1"',
      'rm -rf apps/web',
      'git push origin main',
      'git checkout .',
      'echo hi > apps/web/x',
      'env',
    ]) {
      expect(shellProblem(command), command).not.toBeNull()
    }
  })
})
