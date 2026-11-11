import { spawn } from 'node:child_process'

export type ExecResult = { code: number; output: string }

/** Run a command and collect everything it prints. Never throws on a non-zero exit. */
export function exec(
  command: string,
  args: string[],
  options: { cwd: string; env?: Record<string, string> },
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      // NO_COLOR, so what a failing check printed can be shown to a person as plain text.
      env: { ...process.env, ...options.env, NO_COLOR: '1', CI: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? 1, output: output.trim() }))
  })
}
