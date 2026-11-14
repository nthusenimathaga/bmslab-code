import { timingSafeEqual } from 'node:crypto'
import { schema, type Db } from '@bms/db'
import { hashToken, newLoginCode, randomToken } from '@bms/shared'
import { TERMS_VERSION } from '@bms/shared/studio'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import parsePhoneNumber from 'libphonenumber-js/min'
import { refuse, type Viewer } from '../../core/http'
import type { Mailer } from '../../core/mail'
import { buildBars, building, planState } from '../usage/service'
import { suspension } from '../safety/service'

/**
 * Getting in. People sign in with their email and a six-digit code sent to it; there are no
 * passwords. The first time, they also need an invite code. An invite either lets them start
 * a workspace of their own or adds them to someone else's.
 */

const CODE_MINUTES = 10
const MAX_ATTEMPTS = 5
const MAX_CODES_PER_15_MIN = 5
const STARTER_PLAN = 'starter'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** An invite that can still be used by this email address, or a refusal that says why not. */
async function usableInvite(db: Db | Tx, code: string, forEmail: string) {
  const [invite] = await db.select().from(schema.invites).where(eq(schema.invites.code, code.trim().toUpperCase())).limit(1)
  const bad = (why: string) => refuse(403, 'bad_invite', why)
  if (!invite) throw bad('Unknown invite code. Check it and try again.')
  if (invite.revokedAt) throw bad('Invite cancelled.')
  if (invite.usedAt) throw bad('Invite already used.')
  if (invite.expiresAt < new Date()) throw bad('Invite expired. Ask for a new one.')
  if (invite.email && invite.email !== forEmail) throw bad('Invite is for another email.')
  return invite
}

/** E.164, or a refusal. */
export function phoneNumber(input: string): string {
  const parsed = parsePhoneNumber(input)
  if (!parsed?.isValid()) throw refuse(400, 'invalid', 'Please check this phone number.')
  return parsed.number
}

/** What the studio needs to know about the person on every page. */
export async function describeViewer(db: Db, viewer: Viewer) {
  const { user, workspace, role } = viewer
  const [workspaces, [terms], idea] = await Promise.all([
    db
      .select({ id: schema.workspaces.id, name: schema.workspaces.name, role: schema.memberships.role })
      .from(schema.memberships)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
      .where(eq(schema.memberships.userId, user.id))
      .orderBy(schema.memberships.createdAt),
    db
      .select({ version: schema.termsAcceptances.version })
      .from(schema.termsAcceptances)
      .where(and(eq(schema.termsAcceptances.userId, user.id), eq(schema.termsAcceptances.version, TERMS_VERSION)))
      .limit(1),
    firstIdea(db, viewer),
  ])
  return {
    user: { id: user.id, email: user.email, name: user.name, phone: user.phone },
    // One of the BMS team: the studio shows them the review queue.
    operator: user.operator,
    workspace: workspace && {
      id: workspace.id,
      name: workspace.name,
      businessType: workspace.businessType,
      town: workspace.town,
      phone: workspace.phone,
    },
    role,
    workspaces,
    usage: workspace ? buildBars(await building(db, workspace.id)) : null,
    plan: workspace ? await planOf(db, workspace) : null,
    // Why nothing can be built or published in this workspace now, when BMS has it on hold.
    suspended: workspace ? ((await suspension(db, workspace.id))?.reason ?? null) : null,
    // First setup: an owner describes the business once, and everyone accepts the current terms.
    needs: { business: role === 'owner' && !workspace?.town, terms: !terms },
    // What they typed on the website before they were invited, until their first app exists.
    idea,
  }
}

/** Where the workspace's plan stands: on its trial, paid, or held until it is paid. */
async function planOf(db: Db, workspace: NonNullable<Viewer['workspace']>) {
  const [row] = await db.select({ failedAt: schema.billing.failedAt }).from(schema.billing).where(eq(schema.billing.workspaceId, workspace.id)).limit(1)
  return { state: planState(workspace, row?.failedAt ?? null), trialEndsAt: workspace.paidUntil ? null : (workspace.trialEndsAt?.toISOString() ?? null) }
}

/** The app this person described on the website, while their workspace has no app yet. */
async function firstIdea(db: Db, { user, workspace }: Viewer): Promise<string | null> {
  if (!workspace) return null
  const [invite] = await db.select({ prompt: schema.invites.prompt }).from(schema.invites).where(eq(schema.invites.usedBy, user.id)).limit(1)
  if (!invite?.prompt) return null
  const [app] = await db.select({ id: schema.apps.id }).from(schema.apps).where(eq(schema.apps.workspaceId, workspace.id)).limit(1)
  return app ? null : invite.prompt
}

/** Step one: ask for a code. A new person must hold an invite. */
export async function startSignIn(db: Db, mail: Mailer, email: string, inviteCode: string | undefined) {
  const [user] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1)
  const invite = inviteCode ? await usableInvite(db, inviteCode, email) : null
  if (!user && !invite) {
    throw refuse(403, 'invite_needed', 'BMS is invite only. Enter your invite code to log in for the first time.')
  }

  const [recent] = await db
    .select({ count: sql<string>`count(*)` })
    .from(schema.loginCodes)
    .where(and(eq(schema.loginCodes.email, email), gt(schema.loginCodes.createdAt, new Date(Date.now() - 15 * 60_000))))
  if (Number(recent?.count ?? 0) >= MAX_CODES_PER_15_MIN) {
    throw refuse(429, 'too_many', 'Too many tries. Wait a few minutes and try again.')
  }

  const code = newLoginCode()
  const [row] = await db
    .insert(schema.loginCodes)
    .values({
      email,
      codeHash: '',
      inviteCode: invite?.code,
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
    })
    .returning({ id: schema.loginCodes.id })
  // Hashed with the row's id, so the same six digits never hash the same way twice.
  await db.update(schema.loginCodes).set({ codeHash: hashToken(`${row!.id}:${code}`) }).where(eq(schema.loginCodes.id, row!.id))

  await mail.send({
    to: email,
    subject: `${code} is your BMS login code`,
    text: `Your BMS login code is ${code}.\n\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email.`,
  })
}

/**
 * Step two: the code. This is where a new account, its workspace or its team place are made.
 * Gives back the token of the session it starts.
 */
export async function verifyCode(db: Db, email: string, code: string, browser: { userAgent: string; ip: string }) {
  const [pending] = await db
    .select()
    .from(schema.loginCodes)
    .where(and(eq(schema.loginCodes.email, email), isNull(schema.loginCodes.usedAt), gt(schema.loginCodes.expiresAt, new Date())))
    .orderBy(desc(schema.loginCodes.createdAt))
    .limit(1)
  if (!pending || pending.attempts >= MAX_ATTEMPTS) {
    throw refuse(400, 'code_expired', 'Code expired. Tap Send new code.')
  }
  const given = Buffer.from(hashToken(`${pending.id}:${code}`))
  if (!timingSafeEqual(given, Buffer.from(pending.codeHash))) {
    await db
      .update(schema.loginCodes)
      .set({ attempts: sql`${schema.loginCodes.attempts} + 1` })
      .where(eq(schema.loginCodes.id, pending.id))
    throw refuse(400, 'bad_code', 'That code is not right. Check the email and try again.')
  }

  const token = randomToken()
  await db.transaction(async (tx) => {
    await tx.update(schema.loginCodes).set({ usedAt: new Date() }).where(eq(schema.loginCodes.id, pending.id))
    await tx.insert(schema.users).values({ email }).onConflictDoNothing()
    const [user] = await tx.select().from(schema.users).where(eq(schema.users.email, email)).limit(1)

    let workspaceId: string | null = null
    if (pending.inviteCode) {
      const invite = await usableInvite(tx, pending.inviteCode, email)
      if (invite.workspaceId && invite.role) {
        workspaceId = invite.workspaceId
        await tx.insert(schema.memberships).values({ workspaceId, userId: user!.id, role: invite.role }).onConflictDoNothing()
      } else {
        // A new workspace starts on its free trial.
        const [plan] = await tx.select({ trialDays: schema.plansCatalog.trialDays }).from(schema.plansCatalog).where(eq(schema.plansCatalog.key, STARTER_PLAN)).limit(1)
        const [workspace] = await tx
          .insert(schema.workspaces)
          .values({ name: invite.business ?? 'My business', plan: STARTER_PLAN, trialEndsAt: new Date(Date.now() + (plan?.trialDays ?? 14) * 24 * 60 * 60 * 1000) })
          .returning({ id: schema.workspaces.id })
        workspaceId = workspace!.id
        await tx.insert(schema.memberships).values({ workspaceId, userId: user!.id, role: 'owner' })
      }
      await tx.update(schema.invites).set({ usedAt: new Date(), usedBy: user!.id }).where(eq(schema.invites.code, invite.code))
    }

    await tx.insert(schema.sessions).values({
      id: hashToken(token),
      userId: user!.id,
      workspaceId,
      userAgent: browser.userAgent.slice(0, 400),
      ip: browser.ip,
    })
  })
  return token
}

/** Someone on the website asked for a demo, perhaps with the app they want. The team hears by email. */
export async function joinWaitlist(
  db: Db,
  mail: Mailer,
  teamEmail: string | undefined,
  email: string,
  prompt: string | undefined,
  file?: { name: string; data: string },
) {
  const row = db.insert(schema.waitlist).values({ email, prompt })
  await (prompt ? row.onConflictDoUpdate({ target: schema.waitlist.email, set: { prompt } }) : row.onConflictDoNothing())
  if (!teamEmail) return
  // The request is saved either way: a send that fails is on record with the platform's messages.
  await mail
    .send({
      to: teamEmail,
      subject: `Demo request from ${email}`,
      text: [
        `${email} asked for a demo on the website.`,
        prompt ? `They want to build:\n${prompt}` : 'They did not describe an app.',
        ...(file ? [`They attached ${file.name}.`] : []),
      ].join('\n\n'),
      attachments: file && [{ filename: file.name, content: file.data }],
    })
    .catch(() => {})
}

export async function endSession(db: Db, sessionId: string) {
  await db.update(schema.sessions).set({ revokedAt: new Date() }).where(eq(schema.sessions.id, sessionId))
}

/**
 * First setup: the owner's business details, and everyone's agreement to the terms.
 * workspaceId is the workspace whose details are still needed, or null when they are not.
 */
export async function finishSetup(
  db: Db,
  setup: {
    userId: string
    workspaceId: string | null
    businessName?: string
    businessType?: string
    town?: string
    phone?: string
    ip: string
  },
) {
  if (setup.workspaceId) {
    if (!setup.businessName || !setup.businessType || !setup.town || !setup.phone) {
      throw refuse(400, 'invalid', 'Fill in your business name, what you do, your town and a phone number.')
    }
    await db
      .update(schema.workspaces)
      .set({ name: setup.businessName, businessType: setup.businessType, town: setup.town, phone: phoneNumber(setup.phone) })
      .where(eq(schema.workspaces.id, setup.workspaceId))
  }
  await db
    .insert(schema.termsAcceptances)
    .values({ userId: setup.userId, version: TERMS_VERSION, ip: setup.ip })
    .onConflictDoNothing()
}
