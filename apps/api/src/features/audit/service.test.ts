import { describe, expect, it } from 'vitest'
import { maskIp } from './service'

describe('addresses in the audit log', () => {
  it('are cut to their network', () => {
    expect(maskIp('102.65.14.201')).toBe('102.65.x.x')
    expect(maskIp('::ffff:41.13.7.9')).toBe('41.13.x.x')
    expect(maskIp('2c0f:f4c0:1185:1::10')).toBe('2c0f:f4c0:x')
  })

  it('leave the name of a service as it is', () => {
    expect(maskIp('api')).toBe('api')
    expect(maskIp('gateway')).toBe('gateway')
  })
})
