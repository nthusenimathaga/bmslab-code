import type { ReactNode } from 'react'
import { Heading, Text } from '../src'

/** One labelled example on a gallery page. */
export function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="g-spec">
      <p className="g-label">{label}</p>
      {children}
    </div>
  )
}

/** A titled group of examples on a gallery page. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="g-sec">
      <h2 className="g-sec-h">{title}</h2>
      <div className="g-grid">{children}</div>
    </section>
  )
}

export function FoundationsDemo() {
  return (
    <>
      <Section title="Type scale">
        <Spec label="<Heading> · <Text>">
          <Heading level="display">Book your appointment</Heading>
          <Heading level={1}>Book your appointment</Heading>
          <Heading level={2}>Book your appointment</Heading>
          <Heading level={3}>Book your appointment</Heading>
          <Text>Book your appointment</Text>
          <Text size="small" tone="muted">
            Book your appointment
          </Text>
        </Spec>
      </Section>
    </>
  )
}
