import { setting } from './env'

const list = (value: string | undefined) =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/** What the platform tells the app about itself when it starts it. */
export const appSettings = {
  /** The business name, as customers see it. */
  get name(): string {
    return process.env.APP_NAME ?? 'App'
  },
  /** Test is where the app is built and tried; Live is the published app. */
  get env(): 'test' | 'live' {
    return process.env.APP_ENV === 'live' ? 'live' : 'test'
  },
  /** The app's own address, without a trailing slash. Use it in links sent by SMS or email. */
  get url(): string {
    return (process.env.APP_URL ?? '').replace(/\/$/, '')
  },
  /** Phone numbers and email addresses that sign in with the owner role. */
  get owners(): string[] {
    return list(process.env.OWNERS)
  },
}

const oauthKeys = (provider: 'GOOGLE' | 'FACEBOOK') => {
  const clientId = process.env[`${provider}_CLIENT_ID`]
  const clientSecret = process.env[`${provider}_CLIENT_SECRET`]
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

/** What sign-in needs from the platform. Kept apart from appSettings, which app code reads. */
export const authSettings = {
  /** Signs the sign-in cookies and the links sent by email. */
  get secret(): string {
    return setting('AUTH_SECRET')
  },
  /** The app's own keys for Google sign-in, or null when the owner has not supplied them. */
  get google() {
    return oauthKeys('GOOGLE')
  },
  /** The app's own keys for Facebook sign-in, or null when the owner has not supplied them. */
  get facebook() {
    return oauthKeys('FACEBOOK')
  },
}
