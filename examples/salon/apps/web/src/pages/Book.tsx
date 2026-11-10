import type { Booking, Service, Stylist } from '@app/shared'
import {
  Alert,
  BookingFlow,
  Button,
  DescriptionList,
  Heading,
  PublicShell,
  RadioGroup,
  SlotPicker,
  Spinner,
  Text,
  Textarea,
} from '@app/ui'
import { formatDate, formatRand, sastToDate } from '@app/ui/formats'
import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { api, useApi, type ApiError } from '../lib/api'
import { useDays } from '../lib/days'
import { HeaderActions } from '../lib/HeaderActions'
import { salon } from '../lib/salon'
import { useSession } from '../lib/session'

const steps = [
  { id: 'service', label: 'Choose a service' },
  { id: 'time', label: 'Pick a stylist and a time' },
  { id: 'confirm', label: 'Check and confirm' },
]

const duration = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`

/**
 * The booking flow. What has been chosen lives in the address, so the choices survive
 * the trip to the sign-in page and back.
 */
export default function Book() {
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const step = params.get('step') ?? 'service'
  const serviceId = params.get('service')
  const stylistId = params.get('stylist')
  const date = params.get('date')
  const time = params.get('time')

  const services = useApi<{ services: Service[] }>('/api/services')
  const stylists = useApi<{ stylists: Stylist[] }>('/api/stylists')
  const service = services.data?.services.find((s) => s.id === serviceId)
  const stylist = stylists.data?.stylists.find((s) => s.id === stylistId)
  const days = useDays(serviceId, stylistId, service?.minutes)

  const [note, setNote] = useState('')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [booked, setBooked] = useState<Booking>()

  const set = (changes: Record<string, string | null>) =>
    setParams((old) => {
      const next = new URLSearchParams(old)
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key)
        else next.set(key, value)
      }
      return next
    })

  const confirm = async () => {
    setSaving(true)
    setError(undefined)
    try {
      const res = await api<{ booking: Booking }>('/api/bookings', {
        body: { serviceId, stylistId, date, time, note: note || undefined },
      })
      setBooked(res.booking)
    } catch (err) {
      setError((err as ApiError).message)
      // Someone else took the time: back to the times, which are loaded afresh.
      if ((err as ApiError).code === 'slot_taken') set({ step: 'time', time: null })
    } finally {
      setSaving(false)
    }
  }

  if (step === 'confirm' && user !== undefined && !user?.name && !booked) {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(`/book?${params}`)}`} replace />
  }

  if (booked) {
    return (
      <PublicShell brand={salon.name} actions={<HeaderActions />} width="narrow">
        <div className="flex flex-col gap-4 py-8">
          <Heading level={1}>You&apos;re booked</Heading>
          <Text>
            {booked.service} with {booked.stylist} on {formatDate(booked.startsAt)} at {time}. We&apos;ve sent the
            details to your phone.
          </Text>
          <div className="flex gap-2">
            <Button href="/my-bookings">My bookings</Button>
            <Button variant="secondary" href="/">
              Back to home
            </Button>
          </div>
        </div>
      </PublicShell>
    )
  }

  const canContinue =
    step === 'service' ? Boolean(service) : step === 'time' ? Boolean(stylist && date && time) : Boolean(user)

  return (
    <PublicShell brand={salon.name} actions={<HeaderActions />} width="narrow">
      <BookingFlow
        steps={steps}
        current={step}
        summary={service ? `${service.name} · ${duration(service.minutes)} · ${formatRand(service.priceCents)}` : undefined}
        canContinue={canContinue}
        loading={saving}
        continueLabel={step === 'confirm' ? 'Confirm booking' : 'Continue'}
        onBack={() => set({ step: step === 'confirm' ? 'time' : 'service' })}
        onContinue={() => (step === 'service' ? set({ step: 'time' }) : step === 'time' ? set({ step: 'confirm' }) : confirm())}
      >
        {error && <Alert tone="danger">{error}</Alert>}

        {step === 'service' &&
          (services.data ? (
            <RadioGroup
              label="Service"
              hideLabel
              name="service"
              value={serviceId ?? undefined}
              onChange={(id) => set({ service: id, date: null, time: null })}
              options={services.data.services.map((s) => ({
                value: s.id,
                label: s.name,
                description: `${duration(s.minutes)} · ${formatRand(s.priceCents)}`,
              }))}
            />
          ) : (
            <Spinner label="Loading services" />
          ))}

        {step === 'time' && (
          <>
            <RadioGroup
              label="Stylist"
              name="stylist"
              value={stylistId ?? undefined}
              onChange={(id) => set({ stylist: id, date: null, time: null })}
              options={(stylists.data?.stylists ?? []).map((s) => ({ value: s.id, label: s.name }))}
            />
            {stylist &&
              (days ? (
                <SlotPicker
                  label="Day and time"
                  days={days}
                  duration={service?.minutes}
                  value={date && time ? { date, time } : null}
                  onChange={(slot) => set({ date: slot?.date ?? null, time: slot?.time ?? null })}
                />
              ) : (
                <Spinner label="Loading times" />
              ))}
          </>
        )}

        {step === 'confirm' && service && stylist && date && time && (
          <>
            <DescriptionList
              items={[
                { term: 'Service', detail: service.name },
                { term: 'Stylist', detail: stylist.name },
                { term: 'When', detail: `${formatDate(sastToDate(date, time))} at ${time}` },
                { term: 'Takes', detail: duration(service.minutes) },
                { term: 'Price', detail: formatRand(service.priceCents) },
              ]}
            />
            <Textarea
              label="Anything we should know?"
              optional
              maxLength={280}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </>
        )}
      </BookingFlow>
    </PublicShell>
  )
}
