import { describe, expect, it } from 'vitest'
import { dependencyProblems } from './dependencies'

describe('dependencyProblems', () => {
  it('accepts allowed packages by version and workspace packages', () => {
    expect(
      dependencyProblems('apps/web/package.json', {
        dependencies: { react: '^19.3.1', '@app/ui': 'workspace:*' },
        devDependencies: { vite: '8.3.7' },
      }),
    ).toEqual([])
  })

  it('refuses a package that is not on the allowlist', () => {
    expect(dependencyProblems('apps/server/package.json', { dependencies: { axios: '^1.0.0' } })).toEqual([
      'apps/server/package.json: "axios" is not an allowed package',
    ])
  })

  it('refuses an allowed name that comes from a URL, a git repo or a file', () => {
    for (const spec of ['https://example.com/react.tgz', 'github:someone/react', 'file:../react', 'npm:evil@1.0.0', '*', 'latest']) {
      expect(dependencyProblems('package.json', { dependencies: { react: spec } })).toHaveLength(1)
    }
  })
})
