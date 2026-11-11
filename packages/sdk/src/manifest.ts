import { z } from 'zod'

/**
 * manifest.json: what an app is allowed to use and how it looks.
 * The platform reads it to check a build, to fill the dashboard and to decide what needs review.
 */

export const capabilityNames = ['auth', 'email', 'sms', 'storage', 'payments', 'marketing'] as const
export type Capability = (typeof capabilityNames)[number]

/** What an app's server imports from @bmslab/sdk to use each capability. */
export const capabilityImports: Record<Capability, string> = {
  auth: 'createAuth',
  email: 'email',
  sms: 'sms',
  storage: 'storage',
  payments: 'payments',
  // Marketing goes only to people whose consent the app recorded, so an app that sends it records consent.
  marketing: 'consent',
}

/** The ways people can sign in to an app. Each one is off until the manifest lists it. */
export const signInMethods = ['email', 'sms', 'google', 'facebook'] as const
export type SignInMethod = (typeof signInMethods)[number]
export const signInList = z
  .array(z.enum(signInMethods))
  .refine((list) => new Set(list).size === list.length, 'List each sign-in method once')

export const layoutNames = ['sidebar', 'topbar', 'rail', 'split'] as const
export const fontNames = ['Inter', 'DM Sans', 'Manrope'] as const

/** Contrast of white text on a colour, by the WCAG formula. 4.5 or more is readable. */
export function contrastWithWhite(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
  return 1.05 / (luminance + 0.05)
}

const writes = /\b(insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|copy|call|do|set|lock|vacuum|refresh|comment|execute|prepare|listen|notify)\b/i

/** A quick look at a metric's SQL: one statement that only reads. The database enforces it too. */
export function isReadOnlySelect(sqlText: string): boolean {
  const text = sqlText.trim().replace(/;\s*$/, '')
  return /^(select|with)\b/i.test(text) && !text.includes(';') && !writes.test(text) && !/\binto\b/i.test(text)
}

const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, 'Use lowercase letters, digits and dashes, starting with a letter')
const identifier = z.string().regex(/^[a-z_][a-z0-9_]*$/, 'Use a table name as it is in the database')
const host = z.string().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Use a host name such as api.example.com')

const metric = z.strictObject({
  name: slug,
  /** Shown above the figure on the dashboard. */
  label: z.string().min(1).max(40),
  sql: z.string().refine(isReadOnlySelect, 'A metric must be a single SELECT that changes nothing'),
  /** rand: the query gives an amount in cents. */
  format: z.enum(['number', 'rand']).default('number'),
})

export const manifestSchema = z.strictObject({
  /** The business name, as customers see it. */
  name: z.string().min(1).max(60),
  theme: z.strictObject({
    accent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #0F766E')
      .refine((hex) => contrastWithWhite(hex) >= 4.5, 'The accent colour must be dark enough for white text'),
    radius: z.number().int().min(0).max(16),
    font: z.enum(fontNames),
  }),
  layout: z.enum(layoutNames),
  capabilities: z
    .array(z.enum(capabilityNames))
    .refine((list) => new Set(list).size === list.length, 'List each capability once'),
  /** The sign-in methods that are on. With none listed, nobody can sign in. */
  signIn: signInList.default([]),
  /** Outside APIs the app calls. Requests to any other host are refused. */
  connectors: z.array(z.strictObject({ name: slug, hosts: z.array(host).min(1) })).default([]),
  /** Keys the owner must supply. Server keys never reach the app; browser keys are public by design. */
  keySlots: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[A-Z][A-Z0-9_]*$/, 'Use capitals, digits and underscores, such as MAPS_KEY'),
        kind: z.enum(['server', 'browser']),
        usedFor: z.string().min(1).max(120),
      }),
    )
    .default([]),
  /** Figures for the dashboard's Overview: up to four numbers and one daily series, each a read-only query. */
  metrics: z
    .strictObject({
      kpis: z.array(metric).max(4).default([]),
      /** Must return two columns: a day and a number. */
      series: metric.optional(),
    })
    .default({ kpis: [] }),
  /** Tables of reference data, such as services and prices, that may be copied to Live at publish. */
  referenceTables: z.array(identifier).default([]),
})

export type Manifest = z.infer<typeof manifestSchema>

export type ManifestResult = { ok: true; manifest: Manifest } | { ok: false; errors: string[] }

/** Check a manifest. Errors read as "theme.accent: The accent colour must be dark enough for white text". */
export function validateManifest(input: unknown): ManifestResult {
  const result = manifestSchema.safeParse(input)
  if (result.success) return { ok: true, manifest: result.data }
  return {
    ok: false,
    errors: result.error.issues.map((issue) => `${issue.path.join('.') || 'manifest'}: ${issue.message}`),
  }
}
