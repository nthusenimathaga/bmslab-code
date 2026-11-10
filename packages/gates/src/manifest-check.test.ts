import { describe, expect, it } from 'vitest'
import { capabilitiesUsed } from './manifest-check'

const used = (source: string) => capabilitiesUsed('apps/server/src/index.ts', source)

describe('capabilitiesUsed', () => {
  it('reads capabilities from named imports', () => {
    expect(used(`import { createAuth, createDb, sms } from '@platform/sdk'`).used).toEqual(['auth', 'sms'])
    expect(used(`import {\n  email,\n  storage as files,\n} from "@platform/sdk"`).used).toEqual(['email', 'storage'])
  })

  it('ignores types and imports that are not capabilities', () => {
    expect(used(`import type { Email } from '@platform/sdk'`).used).toEqual([])
    expect(used(`import { type AuthUser, HttpError } from '@platform/sdk'`).used).toEqual([])
    expect(used(`import { authUsers } from '@platform/sdk/schema'`).used).toEqual([])
  })

  it('refuses imports that hide what is used', () => {
    expect(used(`import * as sdk from '@platform/sdk'`).problems).toHaveLength(1)
    expect(used(`import sdk from '@platform/sdk'`).problems).toHaveLength(1)
    expect(used(`const sdk = require('@platform/sdk')`).problems).toHaveLength(1)
    expect(used(`const sdk = await import('@platform/sdk')`).problems).toHaveLength(1)
  })
})
