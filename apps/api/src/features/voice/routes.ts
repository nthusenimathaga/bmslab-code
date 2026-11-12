import type { FastifyInstance } from 'fastify'
import { member, refuse } from '../../core/http'

/**
 * Voice typing in the studio. The browser streams the microphone straight to AssemblyAI; it
 * gets a one-use token from here for each recording, so the API key never leaves the server.
 */
export function voiceRoutes(app: FastifyInstance, apiKey: string | undefined) {
  app.post('/api/voice/token', async (req) => {
    member(req, 'editor')
    if (!apiKey) throw refuse(503, 'voice_off', 'Voice typing is not set up yet.')
    // The token must be used within a minute; one recording may last up to ten.
    const res = await fetch('https://streaming.assemblyai.com/v3/token?expires_in_seconds=60&max_session_duration_seconds=600', {
      headers: { authorization: apiKey },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (!res?.ok) {
      req.log.warn({ status: res?.status }, 'AssemblyAI did not give a streaming token')
      throw refuse(503, 'voice_unavailable', 'Voice typing is not available right now. Try again in a minute.')
    }
    const { token } = (await res.json()) as { token: string }
    return { token }
  })
}
