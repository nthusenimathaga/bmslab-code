import { describe, expect, it } from 'vitest'
import { capabilitiesUsed } from './manifest-check'

const used = (source: string) => capabilitiesUsed('apps/server/src/index.ts', source)

describe('capabilitiesUsed', () => {
  it('reads capabilities from named imports', () => {
    expect(used(`import { createAuth, createDb, sms } from '@bmslab/sdk'`).used).toEqual(['auth', 'sms'])
    expect(used(`import {\n  email,\n  storage as files,\n} from "@bmslab/sdk"`).used).toEqual(['email', 'storage'])
  })

  it('ignores types and imports that are not capabilities', () => {
    expect(used(`import type { Email } from '@bmslab/sdk'`).used).toEqual([])
    expect(used(`import { type AuthUser, HttpError } from '@bmslab/sdk'`).used).toEqual([])
    expect(used(`import { authUsers } from '@bmslab/sdk/schema'`).used).toEqual([])
  })

  it('refuses imports that hide what is used', () => {
    expect(used(`import * as sdk from '@bmslab/sdk'`).problems).toHaveLength(1)
    expect(used(`import sdk from '@bmslab/sdk'`).problems).toHaveLength(1)
    expect(used(`const sdk = require('@bmslab/sdk')`).problems).toHaveLength(1)
    expect(used(`const sdk = await import('@bmslab/sdk')`).problems).toHaveLength(1)
  })
})
