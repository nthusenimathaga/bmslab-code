import type { FastifyInstance } from 'fastify'
import { clientIp, member, refuse } from '../../core/http'

/** A one-use AssemblyAI streaming token: used within a minute, for one recording of this length. */
async function streamingToken(apiKey: string, seconds: number, log: FastifyInstance['log']) {
  const res = await fetch(`https://streaming.assemblyai.com/v3/token?expires_in_seconds=60&max_session_duration_seconds=${seconds}`, {
    headers: { authorization: apiKey },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null)
  if (!res?.ok) {
    log.warn({ status: res?.status }, 'AssemblyAI did not give a streaming token')
    throw refuse(503, 'voice_unavailable', 'Voice typing is not available right now. Try again in a minute.')
  }
  const { token } = (await res.json()) as { token: string }
  return { token }
}

/**
 * The website's voice typing is open to anyone, so it is kept small: two-minute recordings,
 * a few an hour from one address, and a ceiling for the whole site each day.
 */
const SITE_SECONDS = 120
const SITE_PER_HOUR = 5
const SITE_PER_DAY = 300

export function voiceRoutes(app: FastifyInstance, apiKey: string | undefined) {
  /**
   * Voice typing in the studio. The browser streams the microphone straight to AssemblyAI; it
   * gets a one-use token from here for each recording, so the API key never leaves the server.
   */
  app.post('/api/voice/token', async (req) => {
    member(req, 'editor')
    if (!apiKey) throw refuse(503, 'voice_off', 'Voice typing is not set up yet.')
    return streamingToken(apiKey, 600, req.log)
  })

  // Recent website tokens: when each address asked, and how many the site gave out today.
  const asked = new Map<string, number[]>()
  let day = ''
  let today = 0
  app.post('/api/voice/site-token', async (req) => {
    if (!apiKey) throw refuse(503, 'voice_off', 'Voice typing is not set up yet.')
    const now = Date.now()
    const date = new Date(now).toISOString().slice(0, 10)
    if (date !== day) {
      day = date
      today = 0
      asked.clear()
    }
    const ip = clientIp(req)
    const recent = (asked.get(ip) ?? []).filter((t) => now - t < 3_600_000)
    if (recent.length >= SITE_PER_HOUR || today >= SITE_PER_DAY) {
      throw refuse(429, 'voice_busy', 'Voice typing is resting for now. Type your idea instead.')
    }
    const token = await streamingToken(apiKey, SITE_SECONDS, req.log)
    asked.set(ip, [...recent, now])
    today++
    return token
  })
}
