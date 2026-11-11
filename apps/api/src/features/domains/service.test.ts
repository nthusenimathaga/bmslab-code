import { describe, expect, it } from 'vitest'
import { hostOf, recordFor, registrable, suggestions } from './service'

describe('domains', () => {
  it('finds the name that was bought', () => {
    expect(registrable('book.leratohair.co.za')).toBe('leratohair.co.za')
    expect(registrable('leratohair.co.za')).toBe('leratohair.co.za')
    expect(registrable('www.shop.example.com')).toBe('example.com')
  })

  it('asks for an alias on a subdomain and an address on a bare domain', () => {
    expect(recordFor('book.leratohair.co.za', 'salon.bmslab.site', '196.0.0.1')).toEqual({ type: 'CNAME', name: 'book', value: 'salon.bmslab.site' })
    expect(recordFor('a.b.example.com', 'salon.bmslab.site', '196.0.0.1')).toEqual({ type: 'CNAME', name: 'a.b', value: 'salon.bmslab.site' })
    expect(recordFor('leratohair.co.za', 'salon.bmslab.site', '196.0.0.1')).toEqual({ type: 'A', name: '@', value: '196.0.0.1' })
  })

  it('reads a domain however it was typed', () => {
    expect(hostOf(' https://Book.LeratoHair.co.za/booking?x=1 ')).toBe('book.leratohair.co.za')
    expect(hostOf('leratohair.co.za.')).toBe('leratohair.co.za')
    expect(hostOf('not a domain')).toBeNull()
    expect(hostOf('localhost')).toBeNull()
  })

  it('suggests the name under each ending it sells', () => {
    expect(suggestions('Lerato Hair')).toEqual(['leratohair.co.za', 'leratohaironline.co.za', 'leratohair.com', 'leratohair.africa'])
    expect(suggestions('leratohair.com')[0]).toBe('leratohair.com')
    expect(suggestions('x')).toEqual([])
  })
})
