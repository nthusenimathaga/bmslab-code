/** Retry an async step with a fixed delay. Used while waiting for a service to accept connections. */
export async function retry<T>(
  label: string,
  fn: () => Promise<T>,
  { attempts = 30, delayMs = 2000 }: { attempts?: number; delayMs?: number } = {},
): Promise<T> {
  let lastError: unknown
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      if (i < attempts) {
        console.log(`${label}: not ready (${i}/${attempts}): ${(err as Error).message}`)
        await new Promise((r) => setTimeout(r, delayMs))
      }
    }
  }
  throw new Error(`${label}: gave up after ${attempts} attempts`, { cause: lastError })
}
