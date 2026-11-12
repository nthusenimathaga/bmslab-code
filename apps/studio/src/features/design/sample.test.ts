import { emptyBrief, type Brief } from '@bms/shared/brief'
import { describe, expect, it } from 'vitest'
import { sampleFor } from './sample'

const brief = (type: string, tables: string[], payments: Brief['services']['payments'] = null): Brief => ({
  ...emptyBrief({ name: "Lerato's Hair Studio", type, town: 'Soshanguve' }),
  tables,
  services: { payments, sms: null, email: null },
})

describe('the Design screen sample', () => {
  it('looks like a salon for a salon', () => {
    const sample = sampleFor(brief('Hair and beauty', ['services', 'stylists', 'bookings'], 'payfast'), 'New app')
    expect(sample.nav.map((n) => n.label)).toEqual(['Today', 'Services', 'Stylists', 'Bookings', 'Customers', 'Payments'])
    expect(sample.nav.find((n) => n.label === 'Stylists')?.icon).toBe('user')
    expect(sample.item).toBe('booking')
    expect(sample.stats[0]?.label).toBe('New bookings')
    expect(sample.stats[1]).toMatchObject({ label: 'This month', value: 'R12 400' })
    expect(sample.customer.action).toBe('Book now')
  })

  it('looks like a delivery app for a courier', () => {
    const sample = sampleFor(brief('Courier and pickup and drop-off delivery', ['orders'], 'none'), 'New app')
    expect(sample.nav[1]).toEqual({ label: 'Orders', icon: 'truck', count: 2 })
    expect(sample.stats[1]?.label).toBe('Orders this month')
    expect(sample.customer.title).toBe('Place an order')
  })

  it('stays general when the brief says little', () => {
    const sample = sampleFor(brief('Something else', []), 'New app')
    expect(sample.brand).toBe('New app')
    expect(sample.item).toBe('request')
    expect(sample.customer.title).toBe('Get in touch')
  })
})
