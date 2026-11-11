import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import type { GateReport } from '@bms/gates'
import { validateManifest } from '@bmslab/sdk/manifest'
import pg from 'pg'
import { z } from 'zod'
import { generateResource } from './generate'

/**
 * The platform's own tools, given to the builder beside reading and writing files. Each does
 * one thing that must go through code: change the manifest, run the checks, read Test data.
 */

const text = (value: string, isError = false) => ({ content: [{ type: 'text' as const, text: value }], isError })

export const describeGates = (gates: GateReport[]) =>
  gates.map((g) => `${g.ok ? 'PASS' : 'FAIL'}  ${g.id}  ${g.name}${g.ok ? '' : `\n\n${g.detail.slice(0, 8000)}\n`}`).join('\n')

export function platformTools(options: {
  appDir: string
  mode: 'build' | 'plan'
  /** Runs every check and reports each one. */
  runChecks: () => Promise<{ ok: boolean; gates: GateReport[] }>
  /** The Test database through its SELECT-only role, when the app has one. */
  databaseUrl: string | null
}) {
  const setManifest = tool(
    'set_manifest',
    'Replace manifest.json with a new manifest. Pass the whole manifest, not only what changed. It is checked first and saved only if it is valid.',
    { manifest: z.record(z.string(), z.unknown()) },
    async ({ manifest }) => {
      const checked = validateManifest(manifest)
      if (!checked.ok) return text(`Not saved. The manifest is not valid:\n${checked.errors.join('\n')}`, true)
      await writeFile(join(options.appDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
      return text('Saved manifest.json.')
    },
  )

  const runChecks = tool(
    'run_checks',
    'Run the nine checks every version must pass, in order, stopping at the first failure: typecheck, lint and UI rules, dependencies, secret scan, schema guard, manifest, tests, build, boot test.',
    {},
    async () => {
      const result = await options.runChecks()
      return text(`${describeGates(result.gates)}\n\n${result.ok ? 'All nine checks passed.' : `Stopped at check ${result.gates.length} of 9.`}`, !result.ok)
    },
  )

  const query = tool(
    'query',
    'Run one SELECT statement on the app’s Test database and get up to 50 rows back. Read only.',
    { sql: z.string().min(1).max(4000) },
    async ({ sql }) => {
      if (!options.databaseUrl) return text('This app has no Test database yet: nothing has been built.', true)
      const client = new pg.Client({ connectionString: options.databaseUrl })
      try {
        await client.connect()
        // The role itself can only read; the limit keeps an answer small.
        const result = await client.query(`select * from (${sql.trim().replace(/;\s*$/, '')}) answer limit 50`)
        return text(JSON.stringify(result.rows))
      } catch (err) {
        return text(`The query did not run: ${(err as Error).message}`, true)
      } finally {
        await client.end().catch(() => {})
      }
    },
  )

  const scaffoldTable = tool(
    'scaffold_table',
    'Write the predictable code for a table that is already in packages/schema: its owner-only routes under /api/<table> and an owner page to list, add, edit and delete rows. Give the table’s exported name, such as "services". It never overwrites a file, and says what is left to wire up.',
    { table: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/) },
    async ({ table }) => {
      try {
        const made = await generateResource(options.appDir, { table })
        return text(`Wrote:\n${made.files.join('\n')}\n\n${made.notes}`)
      } catch (err) {
        return text(`Nothing was written: ${(err as Error).message}`, true)
      }
    },
  )

  return createSdkMcpServer({
    name: 'platform',
    tools: options.mode === 'plan' ? [query] : [setManifest, runChecks, scaffoldTable],
  })
}
