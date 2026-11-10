import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const src = fileURLToPath(new URL('.', import.meta.url))
const groups = readdirSync(src, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)

/** The classes each stylesheet defines outright: the first class of a selector that is not scoped under another. */
function definedClasses(css: string): Set<string> {
  const found = new Set<string>()
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)
  for (const [, selectors = ''] of rules) {
    if (selectors.trim().startsWith('@')) continue
    for (const selector of selectors.split(',')) {
      // .k-btn.k-modal-close refines another group's class on purpose; .k-step alone claims it.
      const match = /^\s*\.(k-[\w-]+)(?![\w-]*\.)/.exec(selector)
      if (match && !/^\s*\.k-[\w-]+\.k-/.test(selector)) found.add(match[1]!)
    }
  }
  return found
}

test('no two groups of the kit style the same class', () => {
  const owner = new Map<string, string>()
  const clashes: string[] = []
  for (const group of groups) {
    for (const file of readdirSync(join(src, group)).filter((name) => name.endsWith('.css'))) {
      for (const name of definedClasses(readFileSync(join(src, group, file), 'utf8'))) {
        const first = owner.get(name)
        if (first && first !== group) clashes.push(`.${name} is styled by both ${first} and ${group}`)
        owner.set(name, group)
      }
    }
  }
  expect(clashes).toEqual([])
})

test('no component hard-codes an accent colour', () => {
  // The accent has to come from --k-primary, or an app's theme would not reach the component.
  const accents = ['#1d4ed8', '#0f766e', '#c2255c']
  const offenders: string[] = []
  for (const group of groups.filter((g) => g !== 'foundations')) {
    for (const file of readdirSync(join(src, group)).filter((name) => name.endsWith('.css'))) {
      const css = readFileSync(join(src, group, file), 'utf8').toLowerCase()
      for (const accent of accents) if (css.includes(accent)) offenders.push(`${group}/${file} hard-codes ${accent}`)
    }
  }
  expect(offenders).toEqual([])
})
