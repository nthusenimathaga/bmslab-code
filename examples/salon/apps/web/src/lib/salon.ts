import { openingHours } from '@app/shared'
import type { OpeningHoursValue } from '@app/ui'
import manifest from '../../../../manifest.json'

/** The salon's public details, shown on the home page. */
export const salon = {
  name: manifest.name,
  phone: '+27125550142',
  address: '14 Mabopane Highway\nSoshanguve, 0152',
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** The booking rules' opening hours, in the shape the kit shows a week of hours in. */
export const weekHours = Object.fromEntries(
  dayNames.map((day, weekday) => {
    const hours = openingHours[weekday]
    return [day, hours ? { open: true, from: clock(hours[0]), to: clock(hours[1]) } : { open: false, from: '08:00', to: '17:00' }]
  }),
) as OpeningHoursValue
