import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { loadEnv } from './env'

describe('loadEnv', () => {
  it('returns typed, coerced values', () => {
    const env = loadEnv({ PORT: z.coerce.number(), NAME: z.string() }, { PORT: '3001', NAME: 'api' })
    expect(env).toEqual({ PORT: 3001, NAME: 'api' })
  })

  it('names every missing setting', () => {
    expect(() => loadEnv({ A: z.string(), B: z.string() }, {})).toThrow(/A:[\s\S]*B:/)
  })
})
