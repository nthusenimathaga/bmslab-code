import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto'

function key(keyHex: string): Buffer {
  const buf = Buffer.from(keyHex, 'hex')
  if (buf.length !== 32) throw new Error('The secrets key must be 32 bytes, written as 64 hex characters')
  return buf
}

/**
 * Encrypt a secret before it is stored in the database (AES-256-GCM).
 * The key lives outside the database, so a database dump alone exposes nothing.
 */
export function seal(plain: string, keyHex: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(keyHex), iv)
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), body].map((p) => (typeof p === 'string' ? p : p.toString('base64url'))).join('.')
}

/** Decrypt a value written by seal. Throws if the value was changed or the key is wrong. */
export function open(sealed: string, keyHex: string): string {
  const [version, iv, tag, body] = sealed.split('.')
  if (version !== 'v1' || !iv || !tag || body === undefined) throw new Error('Not a sealed value')
  const decipher = createDecipheriv('aes-256-gcm', key(keyHex), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8')
}

/** A long random value to use as a bearer token or password. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

/** Tokens are stored as this hash, so the stored value cannot be used as the token. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

const letters = 'abcdefghijklmnopqrstuvwxyz'
const lettersAndDigits = `${letters}0123456789`

/**
 * A short random ID that is safe in a Kubernetes name, a Postgres identifier and a bucket name:
 * lowercase letters and digits, starting with a letter.
 */
export function newId(length = 10): string {
  let id = letters[randomInt(letters.length)]!
  while (id.length < length) id += lettersAndDigits[randomInt(lettersAndDigits.length)]
  return id
}

/** A six-digit code for signing in, as a string so leading zeros survive. */
export function newLoginCode(): string {
  return String(randomInt(1_000_000)).padStart(6, '0')
}

// No 0, O, 1 or I: an invite code is read from an email and typed by hand.
const inviteAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** An invite code in the form BMS-XXXX-XXXX. */
export function newInviteCode(): string {
  const group = () => Array.from({ length: 4 }, () => inviteAlphabet[randomInt(inviteAlphabet.length)]).join('')
  return `BMS-${group()}-${group()}`
}
