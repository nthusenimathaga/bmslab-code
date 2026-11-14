import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { fromNodeHeaders } from 'better-auth/node'
import { phoneNumber } from 'better-auth/plugins/phone-number'
import { eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { record } from './activity'
import { email, type Email } from './email'
import { HttpError } from './errors'
import { GatewayError } from './gateway'
import { signInList, type SignInMethod } from './manifest'
import { authAccounts, authRateLimits, authSessions, authUsers, authVerifications } from './schema'
import { appSettings, authSettings } from './settings'
import { sms } from './sms'

const SESSION_DAYS = 30
const CODE_MINUTES = 10

// Better Auth keeps an email address for everyone. Someone who signs in by SMS gets a random
// one under this domain, which can never receive mail, and the app sees no email for them.
const NO_EMAIL = '@phone.invalid'

// Carries the caller's address, as Fastify knows it, to Better Auth's rate limiter.
const CLIENT_ADDRESS = 'x-client-address'

export type AuthUser = {
  id: string
  phone: string | null
  email: string | null
  name: string | null
  role: string
}

export type AuthOptions<TSchema extends Record<string, unknown>> = {
  db: NodePgDatabase<TSchema>
  /**
   * The sign-in methods that are on, from 'email', 'sms', 'google' and 'facebook': pass the
   * manifest's signIn list. A method that is not listed is off. Google and Facebook also stay
   * off until the owner has supplied the app's own keys for them.
   */
  methods?: string[]
  /**
   * Phone numbers (E.164) and email addresses that get the owner role when their account is created.
   * Defaults to the owners the platform knows for this app. Everyone else starts as a customer.
   */
  owners?: string[]
}

export type Auth = {
  /** Register with Fastify to add the sign-in routes under /api/auth. */
  routes: (app: FastifyInstance) => Promise<void>
  /** The signed-in person, or null. */
  getUser: (req: FastifyRequest) => Promise<AuthUser | null>
  /** The signed-in person. Answers 401 when nobody is signed in. */
  requireUser: (req: FastifyRequest) => Promise<AuthUser>
  /** The signed-in person, who must hold one of these roles. Answers 403 otherwise. */
  requireRole: (req: FastifyRequest, ...roles: string[]) => Promise<AuthUser>
}

// Sent without waiting, as Better Auth advises, so that how long a reply takes does not show
// whether an address has an account.
function sendMail(message: Email) {
  if (message.to.endsWith(NO_EMAIL)) return
  email.send(message).catch((err: unknown) => console.error('A sign-in email was not sent.', err))
}

/**
 * Sign-in for the app's own users, by Better Auth: email and password, a code sent by SMS,
 * Google and Facebook. Its routes are Better Auth's own, under /api/auth, plus GET /api/auth/me.
 */
export function createAuth<TSchema extends Record<string, unknown>>(options: AuthOptions<TSchema>): Auth {
  const methods = new Set<SignInMethod>(signInList.parse(options.methods ?? []))
  const owners = new Set((options.owners ?? appSettings.owners).map((o) => o.trim().toLowerCase()))
  const isOwner = (identity: unknown) => typeof identity === 'string' && owners.has(identity.toLowerCase())

  // An address the provider has not confirmed gets no session until its owner opens the link
  // mailed to it, so nobody becomes an owner on an address that is not theirs.
  const social = (name: 'google' | 'facebook') => {
    const keys = methods.has(name) ? authSettings[name] : null
    return keys ? { ...keys, requireEmailVerification: true } : undefined
  }

  const auth = betterAuth({
    // The app's own address is also the only origin Better Auth trusts.
    baseURL: appSettings.url || undefined,
    secret: authSettings.secret,
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        rateLimit: authRateLimits,
      },
    }),

    emailAndPassword: {
      enabled: methods.has('email'),
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: methods.has('email')
        ? async ({ user, url }) =>
            sendMail({
              to: user.email,
              subject: 'Reset your password',
              text: `Open this link to choose a new password:\n\n${url}\n\nIt works for one hour. If you did not ask for it, ignore this email.`,
            })
        : undefined,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      sendVerificationEmail: async ({ user, url }) =>
        sendMail({
          to: user.email,
          subject: 'Confirm your email address',
          text: `Open this link to confirm your email address:\n\n${url}\n\nIt works for one hour. If you did not ask for it, ignore this email.`,
        }),
    },
    socialProviders: { google: social('google'), facebook: social('facebook') },
    plugins: methods.has('sms')
      ? [
          phoneNumber({
            expiresIn: CODE_MINUTES * 60,
            phoneNumberValidator: (phone) => /^\+[1-9]\d{7,14}$/.test(phone),
            // When the business's SMS are used up, the code goes by email to a person who has one.
            sendOTP: async ({ phoneNumber: to, code }) => {
              const text = `Your sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes.`
              try {
                await sms.send({ to, text })
              } catch (err) {
                if (!(err instanceof GatewayError) || err.code !== 'sms_used_up') throw err
                const [user] = await options.db.select({ email: authUsers.email }).from(authUsers).where(eq(authUsers.phoneNumber, to)).limit(1)
                if (!user || user.email.endsWith(NO_EMAIL)) {
                  throw new APIError('FORBIDDEN', { message: 'Logins by SMS are paused for now. Ask the business to top up, or log in with email.' })
                }
                await email.send({ to: user.email, subject: 'Your sign-in code', text: `${text}\n\nIt came by email because this app’s SMS are paused for now.` })
              }
            },
            // The first right code creates the account. The person adds their name afterwards.
            signUpOnVerification: {
              getTempEmail: () => `${crypto.randomUUID()}${NO_EMAIL}`,
              getTempName: () => '',
            },
          }),
        ]
      : [],
    // A phone number signs in with a code only, so the plugin's password routes are off.
    disabledPaths: ['/sign-in/phone-number', '/phone-number/request-password-reset', '/phone-number/reset-password'],

    user: {
      // The role cannot be set by anything a browser sends, and Better Auth's replies leave it
      // out, so signing up with an address does not show whether it is an owner's.
      additionalFields: { role: { type: 'string', defaultValue: 'customer', input: false, returned: false } },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, role: isOwner(user.email) || isOwner(user.phoneNumber) ? 'owner' : 'customer' },
          }),
        },
      },
      session: {
        create: {
          // A blocked person gets no session, however they proved who they are.
          before: async (session) => {
            const [user] = await options.db.select({ blocked: authUsers.blocked }).from(authUsers).where(eq(authUsers.id, session.userId)).limit(1)
            if (user?.blocked) return false
          },
          after: async (session) => {
            const [user] = await options.db.select({ name: authUsers.name }).from(authUsers).where(eq(authUsers.id, session.userId)).limit(1)
            record('sign-in', `${user?.name.split(' ')[0] || 'Someone'} signed in`)
          },
        },
      },
    },
    hooks: {
      // A new password signs every other device out, whatever the browser asked for.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/change-password') {
          return { context: { ...ctx, body: { ...ctx.body, revokeOtherSessions: true } } }
        }
      }),
    },

    session: { expiresIn: SESSION_DAYS * 24 * 60 * 60 },
    // Counted in the database, so the limits hold across restarts and across pods.
    rateLimit: { enabled: true, storage: 'database' },
    advanced: {
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS] },
      // __Host- ties each cookie to this exact host over HTTPS, so no other app on the shared
      // domain can read or overwrite it. Better Auth's own secure prefix is the weaker __Secure-,
      // so that is switched off and the prefix and the Secure flag are set here.
      useSecureCookies: false,
      cookiePrefix: '__Host-auth',
      defaultCookieAttributes: { secure: true },
    },
  })

  const getUser: Auth['getUser'] = async (req) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) })
    if (!session) return null
    // The session's own copy of the person has no role, so the row is read here.
    const [user] = await options.db.select().from(authUsers).where(eq(authUsers.id, session.user.id)).limit(1)
    if (!user || user.blocked) return null
    return {
      id: user.id,
      phone: user.phoneNumber,
      email: user.email.endsWith(NO_EMAIL) ? null : user.email,
      name: user.name || null,
      role: user.role,
    }
  }

  const requireUser: Auth['requireUser'] = async (req) => {
    const user = await getUser(req)
    if (!user) throw new HttpError(401, 'not_signed_in', 'Sign in to continue.')
    return user
  }

  const requireRole: Auth['requireRole'] = async (req, ...roles) => {
    const user = await requireUser(req)
    if (!roles.includes(user.role)) throw new HttpError(403, 'not_allowed', 'You do not have access to this.')
    return user
  }

  const routes: Auth['routes'] = async (app) => {
    app.route({
      method: ['GET', 'POST'],
      url: '/api/auth/*',
      async handler(req, reply) {
        const headers = fromNodeHeaders(req.headers)
        headers.set(CLIENT_ADDRESS, req.ip)
        const response = await auth.handler(
          new Request(new URL(req.url, `http://${req.headers.host}`), {
            method: req.method,
            headers,
            body: req.body ? JSON.stringify(req.body) : undefined,
          }),
        )
        reply.status(response.status)
        response.headers.forEach((value, key) => reply.header(key, value))
        return reply.send(response.body ? await response.text() : null)
      },
    })

    // The signed-in person as the app knows them, or null.
    app.get('/api/auth/me', async (req) => ({ user: await getUser(req) }))
  }

  return { routes, getUser, requireUser, requireRole }
}
