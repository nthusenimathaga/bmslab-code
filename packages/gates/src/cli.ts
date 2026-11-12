import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { exec } from './exec'
import { runGates } from './run'
import { syncApp } from './template'

const usage = `Usage:
  gates run <app folder> [--current-schema <file.sql>]   run the nine build gates
  gates sync <app folder>                                 create or update an app from the template`

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'current-schema': { type: 'string' } },
  })
  const [command, folder] = positionals
  if (!folder || (command !== 'run' && command !== 'sync')) {
    console.error(usage)
    process.exit(2)
  }
  const appDir = resolve(folder)

  if (command === 'sync') {
    await syncApp(appDir)
    console.log(`synced ${folder} with the template`)
    return
  }

  const scratchUrl = process.env.SCRATCH_DATABASE_URL
  if (!scratchUrl) throw new Error('SCRATCH_DATABASE_URL is not set. Run the gates through scripts/gates.sh.')

  // Not a gate: the app's packages have to be in place before anything can be checked.
  const install = await exec('pnpm', ['install', '--frozen-lockfile', '--prefer-offline', '--ignore-scripts'], {
    cwd: appDir,
  })
  if (install.code !== 0) {
    console.error(`Could not install the app's packages:\n${install.output}`)
    process.exit(1)
  }

  const result = await runGates({
    appDir,
    scratchUrl,
    currentSchemaSql: values['current-schema'] ? await readFile(values['current-schema'], 'utf8') : undefined,
    onGate(gate) {
      const seconds = (gate.ms / 1000).toFixed(1)
      const note = gate.ok && gate.detail ? `  ${gate.detail}` : ''
      console.log(`${gate.ok ? 'PASS' : 'FAIL'}  ${gate.id}  ${gate.name.padEnd(18)} ${seconds.padStart(5)}s${note}`)
      if (!gate.ok) console.log(`\n${gate.detail}\n`)
    },
  })

  await mkdir(join(appDir, '.gates'), { recursive: true })
  await writeFile(join(appDir, '.gates/report.json'), JSON.stringify(result, null, 2))
  console.log(result.ok ? 'All 9 safety checks passed!' : `Stopped at gate ${result.gates.length} of 9.`)
  process.exit(result.ok ? 0 : 1)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
