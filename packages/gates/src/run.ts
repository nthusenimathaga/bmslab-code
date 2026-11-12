import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { validateManifest, type Capability, type Manifest } from '@bmslab/sdk/manifest'
import { bootCheck } from './boot'
import { buildBundle } from './bundle'
import { dependencyProblems } from './dependencies'
import { exec } from './exec'
import { TEST_AUTH_SECRET, startFakeGateway } from './fake-gateway'
import { appFiles } from './files'
import { capabilitiesUsed, undeclared } from './manifest-check'
import { classifyPlan, currentColumnTypes, describePlan, planMigration, refused } from './schema-guard'
import { createScratchDb, dropScratchDb, query, runSql } from './scratch'
import { scanText } from './secret-scan'

export type GateOutcome = { ok: boolean; detail: string }
export type GateReport = { id: number; name: string; ok: boolean; detail: string; ms: number }

export type GateOptions = {
  appDir: string
  /** A Postgres server where the gates may create and drop temporary databases. */
  scratchUrl: string
  /** The schema of the version now deployed, as SQL. Leave out for a first version. */
  currentSchemaSql?: string
  /**
   * For bringing an old version back: tables and columns added since then are kept rather than
   * dropped, because the old code runs without them and dropping them would lose data.
   */
  keepExtra?: boolean
  /** Called as each gate finishes. */
  onGate?: (report: GateReport) => void
}

const pass = (detail = ''): GateOutcome => ({ ok: true, detail })
const fail = (detail: string): GateOutcome => ({ ok: false, detail })
const tool = (appDir: string, ...args: string[]) => exec('pnpm', ['exec', ...args], { cwd: appDir })

/**
 * Run the nine build gates in order and stop at the first failure.
 * They run one after another so memory use stays predictable.
 */
export async function runGates(options: GateOptions): Promise<{ ok: boolean; gates: GateReport[] }> {
  const { appDir, scratchUrl } = options
  // Carried from one gate to the next.
  let schemaSql = ''
  let dbUrl: string | undefined
  let manifest: Manifest | undefined
  let gateway: Awaited<ReturnType<typeof startFakeGateway>> | undefined

  const gates: [string, () => Promise<GateOutcome>][] = [
    [
      'Code check',
      async () => {
        const result = await tool(appDir, 'tsc', '--noEmit')
        return result.code === 0 ? pass() : fail(result.output)
      },
    ],
    [
      'Screen & design rules',
      async () => {
        // --no-inline-config: a comment in the code cannot switch a rule off.
        const result = await tool(appDir, 'eslint', '.', '--no-inline-config', '--max-warnings', '0')
        return result.code === 0 ? pass() : fail(result.output)
      },
    ],
    [
      'Safe add-ons',
      async () => {
        const problems: string[] = []
        const packageFiles = ['package.json', ...(await appFiles(appDir)).filter((f) => f.endsWith('package.json'))]
        for (const file of packageFiles) {
          problems.push(...dependencyProblems(file, JSON.parse(await readFile(join(appDir, file), 'utf8'))))
        }
        if (problems.length) return fail(problems.join('\n'))
        const install = await exec('pnpm', ['install', '--frozen-lockfile', '--offline', '--ignore-scripts'], {
          cwd: appDir,
        })
        return install.code === 0 ? pass() : fail(`pnpm-lock.yaml does not match the package.json files.\n${install.output}`)
      },
    ],
    [
      'Password scan',
      async () => {
        const findings = []
        for (const file of await appFiles(appDir)) {
          if (/\.(png|jpe?g|gif|webp|ico|woff2?|pdf)$/i.test(file)) continue
          findings.push(...scanText(file, await readFile(join(appDir, file), 'utf8')))
        }
        return findings.length
          ? fail(findings.map((f) => `${f.file}:${f.line}: ${f.rule}`).join('\n'))
          : pass()
      },
    ],
    [
      'Data protection',
      async () => {
        const exported = await tool(
          appDir,
          'drizzle-kit',
          'export',
          '--dialect',
          'postgresql',
          '--schema',
          'packages/schema/src/index.ts',
        )
        if (exported.code !== 0) return fail(exported.output)
        // drizzle-kit prints its own notices before the SQL.
        const start = exported.output.search(/^(CREATE|ALTER|DO)\b/m)
        schemaSql = start === -1 ? '' : exported.output.slice(start)

        dbUrl = await createScratchDb(scratchUrl)
        if (options.currentSchemaSql) await runSql(dbUrl, options.currentSchemaSql)

        const planned = classifyPlan(await planMigration({ fromUrl: dbUrl, schemaSql }), await currentColumnTypes(dbUrl))
        const plan = options.keepExtra ? planned.filter((statement) => statement.class !== 'destructive') : planned
        await mkdir(join(appDir, '.gates'), { recursive: true })
        await writeFile(join(appDir, '.gates/schema.sql'), schemaSql)
        await writeFile(join(appDir, '.gates/plan.json'), JSON.stringify(plan, null, 2))
        if (refused(plan).length) return fail(describePlan(refused(plan)))

        // Leave the scratch database on the new schema for the gates that follow.
        for (const statement of plan) await runSql(dbUrl, statement.ddl)
        const count = (c: string) => plan.filter((s) => s.class === c).length
        return pass(plan.length ? `${count('safe')} safe, ${count('risky')} risky statements` : 'no data changes')
      },
    ],
    [
      'App settings check',
      async () => {
        const checked = validateManifest(JSON.parse(await readFile(join(appDir, 'manifest.json'), 'utf8')))
        if (!checked.ok) return fail(checked.errors.join('\n'))
        manifest = checked.manifest

        const problems: string[] = []
        const used = new Map<string, Capability[]>()
        for (const file of (await appFiles(appDir)).filter((f) => /^apps\/server\/.*\.ts$/.test(f))) {
          const found = capabilitiesUsed(file, await readFile(join(appDir, file), 'utf8'))
          problems.push(...found.problems)
          used.set(file, found.used)
        }
        problems.push(...undeclared(manifest, used))

        // Each metric must run against the new schema, read only, and return the right shape.
        const metrics = [
          ...manifest.metrics.kpis.map((m) => ({ ...m, columns: 1 })),
          ...(manifest.metrics.series ? [{ ...manifest.metrics.series, columns: 2 }] : []),
        ]
        for (const metric of metrics) {
          const sqlText = metric.sql.trim().replace(/;\s*$/, '')
          try {
            await runSql(dbUrl!, `BEGIN READ ONLY; EXPLAIN ${sqlText}; ROLLBACK`)
            const shape = await query(dbUrl!, `SELECT * FROM (${sqlText}) metric LIMIT 0`)
            if (shape.fields.length !== metric.columns) {
              problems.push(`Metric "${metric.name}" must return ${metric.columns} column(s), not ${shape.fields.length}`)
            }
          } catch (err) {
            problems.push(`Metric "${metric.name}" does not run on this schema: ${(err as Error).message}`)
          }
        }
        return problems.length ? fail(problems.join('\n')) : pass()
      },
    ],
    [
      'Feature tests',
      async () => {
        gateway = await startFakeGateway(manifest!.name)
        const result = await exec('pnpm', ['exec', 'vitest', 'run'], {
          cwd: appDir,
          env: { DATABASE_URL: dbUrl!, GATEWAY_URL: gateway.url, GATEWAY_TOKEN: 'tests', AUTH_SECRET: TEST_AUTH_SECRET },
        })
        return result.code === 0 ? pass(/Tests\s+(\d+ passed)/.exec(result.output)?.[1] ?? '') : fail(result.output)
      },
    ],
    [
      'App packaging',
      async () => {
        const built = await buildBundle(appDir, schemaSql)
        return built.ok ? pass() : fail(built.output)
      },
    ],
    [
      'Start-up check',
      async () => {
        const booted = await bootCheck({ appDir, databaseUrl: dbUrl!, gatewayUrl: gateway!.url })
        return booted.ok ? pass() : fail(booted.output)
      },
    ],
  ]

  const reports: GateReport[] = []
  try {
    for (const [index, [name, run]] of gates.entries()) {
      const started = Date.now()
      const outcome = await run().catch((err: Error) => fail(err.message))
      const report = { id: index + 1, name, ...outcome, ms: Date.now() - started }
      reports.push(report)
      options.onGate?.(report)
      if (!outcome.ok) break
    }
  } finally {
    await gateway?.stop()
    if (dbUrl) await dropScratchDb(scratchUrl, dbUrl)
  }
  return { ok: reports.length === gates.length && reports.every((r) => r.ok), gates: reports }
}
