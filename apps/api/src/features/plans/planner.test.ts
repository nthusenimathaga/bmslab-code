import { emptyBrief, type Brief } from '@bms/shared/brief'
import { describe, expect, it } from 'vitest'
import { buildPlan, sizeFactor, toggleProblem } from './planner'

/** The salon from the design: the brief the bookings recipes were written for. */
const salon = (): Brief => ({
  ...emptyBrief({ name: "Lerato's Hair Studio", type: 'Hair and beauty', town: 'Soshanguve' }),
  appName: 'Lerato Bookings',
  goal: 'Clients book online and pay a deposit, so fewer of them fail to turn up',
  users: [
    { role: 'Clients', does: 'Book, pay a deposit, reschedule' },
    { role: 'Stylists', does: 'See their own day' },
    { role: 'Owner', does: 'Manage services, staff and money' },
  ],
  features: [
    { name: 'Services and prices', detail: 'Durations and prices in rands' },
    { name: 'Stylist calendars', detail: 'Hours and days off for 3 stylists' },
    { name: 'Booking page', detail: 'Service, stylist, open time' },
    { name: 'Deposits', detail: '30% through PayFast, email receipt' },
    { name: 'SMS reminders', detail: '24 hours before each booking' },
    { name: 'Change or cancel', detail: 'Up to 24 hours before' },
  ],
  rules: [
    { name: 'Deposit', detail: '30% at booking' },
    { name: 'No-shows', detail: 'Deposit is kept' },
  ],
  services: { payments: 'payfast', sms: 'Reminder 24 hours before', email: 'Receipts' },
  tables: ['Clients', 'Stylists', 'Services', 'Bookings', 'Deposits'],
})

/** A business no recipe was written for. */
const koi = (): Brief => ({
  ...emptyBrief({ name: 'Mokoena Koi', type: 'Other', town: 'Hartbeespoort' }),
  goal: 'Buyers see which fish are still for sale and reserve one',
  users: [
    { role: 'Buyers', does: 'Browse fish and reserve one' },
    { role: 'Breeder', does: 'Lists fish and marks them sold' },
  ],
  features: [
    { name: 'Fish catalogue', detail: 'Every fish for sale with photos, size, bloodline and price' },
    { name: 'Reserve a fish', detail: 'A buyer holds one fish for 48 hours' },
    { name: 'Pay the deposit', detail: 'A buyer pays 20% to confirm the reservation' },
    { name: 'Collection day', detail: 'The breeder sees who is collecting which fish, and when' },
  ],
  services: { payments: 'payfast', sms: 'none', email: 'A receipt when a deposit is paid' },
  tables: ['Fish', 'Buyers', 'Reservations', 'Payments'],
})

describe('buildPlan', () => {
  it('gives the salon the nine steps and the costs on the Plan board', () => {
    const plan = buildPlan(salon())
    expect(plan.map((s) => [s.title, s.estimate])).toEqual([
      ['Sign-in', 30],
      ['Services and prices', 35],
      ['Stylist calendars', 55],
      ['Booking page', 70],
      ['Deposits', 65],
      ['SMS reminders', 40],
      ['Change or cancel', 40],
      ['Owner dashboard', 55],
      ['Safety checks', 30],
    ])
    expect(sizeFactor(salon())).toBe(1)
    expect(plan.filter((s) => s.fixed).map((s) => s.key)).toEqual(['sign-in', 'checks'])
    expect(plan.find((s) => s.key === 'booking-page')?.needs).toEqual(['services-prices', 'staff-calendars'])
    expect(plan.find((s) => s.key === 'deposits')?.detail).toBe('30% through PayFast, email receipt')
  })

  it('plans a business nobody wrote a recipe for, one step for each thing it does', () => {
    const plan = buildPlan(koi())
    expect(plan.map((s) => [s.title, s.recipe, s.estimate])).toEqual([
      ['Sign-in', 'sign-in', 30],
      // A catalogue with prices is the price-list recipe; a reservation is a booking.
      ['Fish catalogue', 'services-prices', 35],
      ['Reserve a fish', 'booking-page', 70],
      ['Pay the deposit', 'deposits', 65],
      ['Collection day', null, 50],
      // Payments are already covered by the deposit step; the receipt email is not covered by any.
      ['Email', 'email', 25],
      ['Owner dashboard', 'owner-dashboard', 55],
      ['Safety checks', 'checks', 30],
    ])
    expect(plan.find((s) => s.key === 'booking-page')?.needs).toEqual(['services-prices'])
    expect(plan.find((s) => s.key === 'deposits')?.needs).toEqual(['booking-page'])
  })

  it('builds a step after the steps it needs, whatever order the brief lists them in', () => {
    const brief = koi()
    brief.features = [brief.features[2]!, brief.features[1]!, brief.features[0]!]
    const keys = buildPlan(brief).map((s) => s.key)
    expect(keys.indexOf('booking-page')).toBeLessThan(keys.indexOf('deposits'))
  })

  it('gives two features of the same kind their own steps', () => {
    const brief = koi()
    brief.features = [
      { name: 'Book a viewing', detail: 'A buyer books a time to see the fish' },
      { name: 'Book a delivery', detail: 'A buyer books a delivery slot' },
    ]
    const steps = buildPlan(brief).filter((s) => s.title.startsWith('Book'))
    expect(steps.map((s) => s.recipe)).toEqual(['booking-page', null])
    expect(new Set(steps.map((s) => s.key)).size).toBe(2)
  })

  it('charges more for a bigger brief', () => {
    const brief = salon()
    brief.users.push({ role: 'Receptionist', does: 'Books for walk-ins' }, { role: 'Manager', does: 'Runs a branch' })
    expect(buildPlan(brief).find((s) => s.key === 'booking-page')!.estimate).toBeGreaterThan(70)
  })
})

describe('removing and restoring steps', () => {
  const steps = () => buildPlan(salon()).map((s) => ({ ...s, removed: false }))

  it('keeps a step that others need, and says which', () => {
    expect(toggleProblem(steps(), 'services-prices', true)).toBe('Booking page needs Services and prices. Remove it first.')
    expect(toggleProblem(steps(), 'booking-page', true)).toBe('Deposits, SMS reminders and Change or cancel need Booking page. Remove them first.')
    expect(toggleProblem(steps(), 'sms-reminders', true)).toBeNull()
  })

  it('never removes sign-in or checks', () => {
    expect(toggleProblem(steps(), 'checks', true)).toMatch(/stays in the build steps/)
  })

  it('restores a step only after what it needs', () => {
    const all = steps().map((s) => ({ ...s, removed: ['booking-page', 'deposits'].includes(s.key) }))
    expect(toggleProblem(all, 'deposits', false)).toBe('Deposits needs Booking page. Restore it first.')
    expect(toggleProblem(all, 'booking-page', false)).toBeNull()
  })
})
