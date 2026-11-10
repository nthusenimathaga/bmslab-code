import { randomUUID } from 'node:crypto'

/**
 * Outside services sit behind one small interface each. The fake drivers accept everything
 * and send nothing; the gateway records every message in the message log either way.
 * Real drivers are written in phase 7.
 */

export type SendResult = {
  /** The provider's own reference for the message. */
  providerId: string
}

export type EmailMessage = {
  from: string
  fromName: string
  replyTo?: string
  to: string
  subject: string
  text: string
  html?: string
}

export interface EmailDriver {
  readonly name: string
  send(message: EmailMessage): Promise<SendResult>
}

export type SmsMessage = {
  /** E.164, such as +27821234567. */
  to: string
  text: string
}

export interface SmsDriver {
  readonly name: string
  send(message: SmsMessage): Promise<SendResult>
}

const fakeSend = async (): Promise<SendResult> => ({ providerId: `fake-${randomUUID()}` })

const emailDrivers: Record<string, EmailDriver> = {
  fake: { name: 'fake', send: fakeSend },
}

const smsDrivers: Record<string, SmsDriver> = {
  fake: { name: 'fake', send: fakeSend },
}

function pick<T>(kind: string, drivers: Record<string, T>, name: string): T {
  const driver = drivers[name]
  if (!driver) throw new Error(`Unknown ${kind} driver "${name}". Available: ${Object.keys(drivers).join(', ')}`)
  return driver
}

export const emailDriver = (name: string) => pick('email', emailDrivers, name)
export const smsDriver = (name: string) => pick('SMS', smsDrivers, name)
