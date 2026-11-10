import { slotTimes, type Slot } from '@app/shared'
import type { SlotDay } from '@app/ui'
import { toIsoDate } from '@app/ui/formats'
import { useEffect, useState } from 'react'
import { api } from './api'

const DAYS_SHOWN = 7

/** The next days the salon is open for a service of this length, starting today. */
function openDays(minutes: number): string[] {
  const today = Date.parse(`${toIsoDate(new Date())}T00:00:00Z`)
  const days: string[] = []
  for (let i = 0; days.length < DAYS_SHOWN && i < 30; i++) {
    const date = new Date(today + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    if (slotTimes(date, minutes).length > 0) days.push(date)
  }
  return days
}

/** The coming days with their free and taken times for one stylist and service. Undefined while loading. */
export function useDays(serviceId: string | null, stylistId: string | null, minutes: number | undefined) {
  const [days, setDays] = useState<SlotDay[]>()

  useEffect(() => {
    setDays(undefined)
    if (!serviceId || !stylistId || !minutes) return
    let current = true
    Promise.all(
      openDays(minutes).map(async (date) => {
        const { slots } = await api<{ slots: Slot[] }>(
          `/api/availability?date=${date}&serviceId=${serviceId}&stylistId=${stylistId}`,
        )
        return {
          date,
          times: slots.map((s) => s.time),
          taken: slots.filter((s) => !s.available).map((s) => s.time),
        }
      }),
    ).then(
      (loaded) => current && setDays(loaded),
      () => current && setDays([]),
    )
    return () => {
      current = false
    }
  }, [serviceId, stylistId, minutes])

  return days
}
