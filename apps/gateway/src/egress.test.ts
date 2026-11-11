import { describe, expect, it } from 'vitest'
import { fillKeys, isPrivateAddress } from './egress'

describe('the owner’s keys in an outside call', () => {
  it('are put in where the app left their names', () => {
    expect(fillKeys('https://maps.example.com/geo?key={{MAPS_KEY}}', { MAPS_KEY: 'abc123' })).toEqual({ text: 'https://maps.example.com/geo?key=abc123', missing: [] })
    expect(fillKeys('Bearer {{API_TOKEN}}', { API_TOKEN: 's3cret' }).text).toBe('Bearer s3cret')
  })

  it('are reported missing when the owner has not added a value', () => {
    expect(fillKeys('{{MAPS_KEY}} {{OTHER}}', { MAPS_KEY: null, OTHER: null }).missing).toEqual(['MAPS_KEY', 'OTHER'])
  })

  it('leave alone anything that is not one of the app’s keys', () => {
    expect(fillKeys('Hello {{name}} and {{UNKNOWN}}', { MAPS_KEY: 'x' })).toEqual({ text: 'Hello {{name}} and {{UNKNOWN}}', missing: [] })
  })
})

describe('where an outside call may go', () => {
  it('is never inside the cluster or the machine', () => {
    for (const address of ['10.42.0.7', '127.0.0.1', '172.20.1.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) {
      expect(isPrivateAddress(address), address).toBe(true)
    }
  })

  it('is any public address', () => {
    for (const address of ['8.8.8.8', '197.97.145.150', '172.32.0.1', '2606:4700::1111']) expect(isPrivateAddress(address), address).toBe(false)
  })
})
