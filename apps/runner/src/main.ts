import { fileURLToPath } from 'node:url'
import { runGates, type GateReport } from '@bms/gates'
import { loadEnv } from '@bms/shared'
import { z } from 'zod'
import { runAgent, type AgentInput, type AgentResult } from './agent'
import { createRunApi, type Outcome, type OutcomeBody } from './api'
import { continuePrompt, explainPrompt, fixPrompt, readFinal, simplePrompt, systemPrompt, taskPrompt } from './prompts'
import { platformTools } from './tools'
import { createWorkspace } from './workspace'

/**
 * The agent runner: the one program a build sandbox runs. It does one run and exits.
 *
 *   1. Ask the platform what the run is, and fetch the app's code.
 *   2. Let the builder work on it (or, to restore a version, put the old code back; for a new
 *      look, write the owner's theme into manifest.json).
 *   3. Run the nine checks. If they fail, the builder gets one more try.
 *   4. Hand back a commit and a built app, or say why there is none.
 *
 * A question for the owner, or a step that runs out of credits, ends the sandbox early with
 * the work in progress saved; a later sandbox picks the same session up.
 */

const env = loadEnv({
  RUN_API_URL: z.string().url(),
  RUN_TOKEN: z.string().min(1),
  // The model proxy. The builder reaches the model only through it.
  MODEL_URL: z.string().url(),
  // The package mirror, the only registry a sandbox can reach.
  REGISTRY_URL: z.string().url().optional(),
  // Postgres for the temporary databases the checks create and drop.
  SCRATCH_DATABASE_URL: z.string().url(),
  // The app, with the template's packages already installed.
  APP_DIR: z.string().default('/home/node/app'),
  SKILLS_DIR: z.string().default(fileURLToPath(new URL('../../../skills', import.meta.url))),
})

const ATTEMPTS = 2

async function main() {
  const api = createRunApi(env.RUN_API_URL, env.RUN_TOKEN)
  const spec = await api.spec()
  const workspace = createWorkspace(env.APP_DIR, { registryUrl: env.REGISTRY_URL, skillsDir: env.SKILLS_DIR })

  let sessionId = spec.sessionId
  // The agent counts what a whole session has cost; a run is charged for its own part of it.
  let counted = spec.sessionSpentUsd
  let costUsd = 0
  const account = (result: AgentResult) => {
    sessionId = result.sessionId ?? sessionId
    const spent = result.sessionCostUsd >= counted ? result.sessionCostUsd - counted : result.sessionCostUsd
    counted = Math.max(counted, result.sessionCostUsd)
    costUsd += spent
  }
  const report = (outcome: OutcomeBody) => api.outcome({ ...outcome, sessionId, costUsd } as Outcome)

  let gates: GateReport[] = []
  let passed: string | null = null
  /** Run the nine checks. Code that has already passed them unchanged is not checked twice. */
  const check = async () => {
    await workspace.install()
    const tree = await workspace.tree()
    if (tree === passed) return { ok: true, gates }
    const result = await runGates({
      appDir: env.APP_DIR,
      scratchUrl: env.SCRATCH_DATABASE_URL,
      currentSchemaSql: spec.currentSchemaSql ?? undefined,
      // A version being restored keeps the tables and columns added since, so losing them is not a failure.
      keepExtra: spec.task.kind === 'restore',
      onGate: (gate) => void api.event({ type: 'gate', data: { id: gate.id, name: gate.name, ok: gate.ok } }),
    })
    gates = result.gates
    passed = result.ok ? tree : null
    return result
  }

  try {
    await workspace.prepare(spec.hasCode ? await api.code() : null)

    // Bringing an old version back needs no builder: its code goes through the checks and becomes a new version.
    if (spec.task.kind === 'restore') {
      await workspace.restore(spec.task.commit)
      void api.event({ type: 'checks', data: { attempt: 1 } })
      if (!(await check()).ok) return await report({ kind: 'failed', summary: `Version ${spec.task.version} no longer passes the checks, so it was not restored. Your current version is unchanged.`, gates })
      return await finish(spec.task.label, `Version ${spec.task.version} is back, saved as a new version.`)
    }

    // The app starts from the look the owner chose; a new look on its own needs no builder either.
    if (spec.theme) await workspace.setTheme(spec.theme)
    if (spec.task.kind === 'design') {
      void api.event({ type: 'checks', data: { attempt: 1 } })
      if (!(await check()).ok) return await report({ kind: 'failed', summary: 'The new look did not pass the checks, so it was not saved. Your app looks as it did.', gates })
      return await finish(spec.task.label, 'Your app has its new look. See it in Test, and Publish to put it Online.')
    }

    const title = spec.task.kind === 'step' ? spec.task.title : spec.task.text.slice(0, 60)
    const attachment = spec.context.attachment ? await api.attachment() : null
    const agent = (prompt: string | null, more: Partial<AgentInput> = {}) =>
      runAgent({
        appDir: env.APP_DIR,
        mode: spec.mode,
        model: spec.model,
        system: systemPrompt(spec),
        prompt,
        sessionId,
        budgetUsd: Math.max(0.01, spec.budgetUsd - costUsd),
        tools: platformTools({ appDir: env.APP_DIR, mode: spec.mode, runChecks: check, databaseUrl: spec.databaseUrl }),
        modelUrl: env.MODEL_URL,
        token: env.RUN_TOKEN,
        api,
        ...more,
      })

    /** Deal with a turn that did not simply end. Returns true when the sandbox should stop here. */
    const stopped = async (result: AgentResult): Promise<boolean> => {
      account(result)
      if (result.kind === 'done') return false
      if (result.kind === 'error') {
        await report({ kind: 'failed', summary: `The builder could not finish: ${result.message} Nothing was charged and your last working version is still in place.`, gates })
        return true
      }
      const work = spec.mode === 'build' ? await workspace.saveWork() : null
      if (work) await api.putCode(work)
      await report(result.kind === 'asked' ? { kind: 'asked', toolUseId: result.toolUseId, asked: result.asked } : { kind: 'overran' })
      return true
    }

    let result: AgentResult
    if (spec.resume?.kind === 'answer') result = await agent(null, { answer: spec.resume })
    else if (spec.resume?.kind === 'budget') result = await agent(spec.resume.choice === 'simple' ? simplePrompt(title, env.APP_DIR) : continuePrompt(title, env.APP_DIR))
    else result = await agent(taskPrompt(spec, env.APP_DIR), { attachment: attachment && { type: spec.context.attachment!.type, data: attachment } })
    if (await stopped(result)) return

    // Plan mode changes nothing, so there is nothing to check or save.
    if (spec.mode === 'plan') return await report({ kind: 'finished', summary: result.kind === 'done' ? result.text.trim() : '', label: 'Answer', gates: [], commit: null })

    for (let attempt = 1; ; attempt++) {
      void api.event({ type: 'checks', data: { attempt } })
      if ((await check()).ok) break
      if (attempt === ATTEMPTS) {
        const why = await agent(explainPrompt(title, env.APP_DIR, gates), { mode: 'plan', tools: platformTools({ appDir: env.APP_DIR, mode: 'plan', runChecks: check, databaseUrl: null }) })
        account(why)
        const summary = why.kind === 'done' && why.text.trim() ? why.text.trim() : `${title} did not pass its checks, twice.`
        return await report({ kind: 'failed', summary, gates })
      }
      // The first attempt did not pass: the second goes to the stronger model.
      result = await agent(fixPrompt(title, env.APP_DIR, gates), { model: spec.escalationModel ?? spec.model })
      if (await stopped(result)) return
    }

    const final = readFinal(result.kind === 'done' ? result.text : '', title)
    return await finish(final.label, final.summary)
  } catch (err) {
    console.error(err)
    await report({ kind: 'failed', summary: `The builder stopped on an error of ours: ${(err as Error).message.slice(0, 600)} Nothing was charged and your last working version is still in place.`, gates })
  }

  /** The checks passed: commit, and hand the platform the repo and the built app. */
  async function finish(label: string, summary: string) {
    const commit = await workspace.commit(label)
    if (commit) {
      await api.putBundle(await workspace.builtApp())
      await api.putCode((await workspace.bundle())!)
    }
    await report({ kind: 'finished', summary, label, gates, commit })
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
