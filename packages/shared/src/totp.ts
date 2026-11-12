import { createHmac, randomBytes } from 'node:crypto'

/**
 * Time-based one-time codes (RFC 6238), as authenticator apps make them: six digits, a new
 * one every 30 seconds, from a secret the app and the server both hold.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP_SECONDS = 30

/** A new secret, in the base32 form authenticator apps take. */
export function newTotpSecret(): string {
  let bits = ''
  for (const byte of randomBytes(20)) bits += byte.toString(2).padStart(8, '0')
  return bits.match(/.{5}/g)!.map((five) => ALPHABET[parseInt(five, 2)]).join('')
}

function decode(secret: string): Buffer {
  let bits = ''
  for (const char of secret.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += ALPHABET.indexOf(char).toString(2).padStart(5, '0')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((eight) => parseInt(eight, 2)))
}

/** The time step a moment falls in. */
export const totpStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS)

/** The six digits for one time step. */
export function totpCode(secret: string, step = totpStep()): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', decode(secret)).update(counter).digest()
  const offset = mac[mac.length - 1]! & 0x0f
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * The time step a code belongs to, or null when it is not right. A phone's clock may be a
 * little out, so the steps either side of now count too. Steps up to and including `after`
 * have been used already and are not taken again.
 */
export function checkTotp(secret: string, code: string, after: number | null = null, now = Date.now()): number | null {
  const current = totpStep(now)
  for (const step of [current, current - 1, current + 1]) {
    if (after !== null && step <= after) continue
    if (totpCode(secret, step) === code) return step
  }
  return null
}

/**
 * What an authenticator app scans to take the secret in. The studio draws it as a QR code
 * that holds 106 bytes, so an address too long for that gives way to a plain label.
 */
export function totpUri(secret: string, account: string): string {
  const uri = (label: string) => `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=BMS%20Lab`
  return uri(account).length <= 106 ? uri(account) : uri('Admin')
}
