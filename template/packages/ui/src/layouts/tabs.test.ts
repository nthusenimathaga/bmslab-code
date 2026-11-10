import { describe, expect, it } from 'vitest'
import { splitTabs } from './tabs'

const sections = ['Today', 'Bookings', 'Clients', 'Payments', 'Messages', 'Settings']

describe('splitTabs', () => {
  it('keeps every item as a tab when there are four or fewer', () => {
    expect(splitTabs(sections.slice(0, 4))).toEqual({
      tabs: ['Today', 'Bookings', 'Clients', 'Payments'],
      more: [],
    })
    expect(splitTabs(sections.slice(0, 2))).toEqual({ tabs: ['Today', 'Bookings'], more: [] })
  })

  it('keeps the first three and puts the rest under More when there are more than four', () => {
    expect(splitTabs(sections)).toEqual({
      tabs: ['Today', 'Bookings', 'Clients'],
      more: ['Payments', 'Messages', 'Settings'],
    })
    expect(splitTabs(sections.slice(0, 5))).toEqual({
      tabs: ['Today', 'Bookings', 'Clients'],
      more: ['Payments', 'Messages'],
    })
  })

  it('gives no tabs for no items', () => {
    expect(splitTabs([])).toEqual({ tabs: [], more: [] })
  })
})
