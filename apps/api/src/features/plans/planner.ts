import { paymentLabels, wanted, type Brief } from '@bms/shared/brief'

/**
 * Turns a finished brief into an ordered build plan. Each thing the brief says the app must do
 * becomes a step. Where a prebuilt recipe covers it, the step takes that recipe's measured cost
 * and what it depends on; anything else is built to order at a standard cost. Every plan starts
 * with sign-in and ends with checks.
 */

export type PlanStep = {
  key: string
  title: string
  detail: string
  /** The prebuilt recipe this step is assembled from, where one exists. */
  recipe: string | null
  /** Keys of the steps this one cannot be built without. */
  needs: string[]
  /** In every plan; the owner cannot remove it. */
  fixed: boolean
  estimate: number
}

type Recipe = { key: string; match: RegExp; base: number; needs?: string[] }

/**
 * Prebuilt recipes, with credits for a brief of ordinary size. A feature is matched on its name,
 * first match first, so the narrower recipes come before the broader ones.
 */
const recipes: Recipe[] = [
  { key: 'deposits', match: /deposit/i, base: 65, needs: ['booking-page'] },
  { key: 'sms-reminders', match: /remind/i, base: 40, needs: ['booking-page'] },
  { key: 'change-cancel', match: /cancel|reschedul/i, base: 40, needs: ['booking-page'] },
  { key: 'staff-calendars', match: /calendar|roster|shift|working hours|availability/i, base: 55 },
  { key: 'booking-page', match: /book|appointment|reserv/i, base: 70, needs: ['services-prices', 'staff-calendars'] },
  { key: 'services-prices', match: /price|services|menu|catalogue|catalog/i, base: 35 },
  { key: 'quotes-invoices', match: /quot|invoice/i, base: 70 },
  { key: 'stock', match: /stock|inventory/i, base: 60 },
  { key: 'payments', match: /\bpay|checkout/i, base: 65 },
  { key: 'owner-dashboard', match: /dashboard|overview|reports?\b/i, base: 55 },
]

/** Credits for a feature no recipe covers. */
const CUSTOM_BASE = 50
const SIGN_IN_BASE = 30
const CHECKS_BASE = 30

const takesPayments = (brief: Brief) => brief.services.payments !== null && brief.services.payments !== 'none'

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

/**
 * How much bigger than ordinary this brief is. An ordinary brief has up to three kinds of user
 * and five things to keep track of; each one more adds a little to every step.
 */
export function sizeFactor(brief: Brief): number {
  const factor = 1 + 0.05 * Math.max(0, brief.users.length - 3) + 0.03 * Math.max(0, brief.tables.length - 5)
  return Math.min(factor, 2)
}

const roundTo5 = (n: number) => Math.max(5, Math.round(n / 5) * 5)

type Draft = Omit<PlanStep, 'estimate'> & { base: number }

/** Put every step after the steps it needs, otherwise keeping the order given. */
function inBuildOrder(steps: Draft[]): Draft[] {
  const placed: Draft[] = []
  const place = (step: Draft, trail: string[] = []) => {
    if (placed.includes(step) || trail.includes(step.key)) return
    for (const key of step.needs) {
      const needed = steps.find((s) => s.key === key)
      if (needed) place(needed, [...trail, step.key])
    }
    placed.push(step)
  }
  steps.forEach((step) => place(step))
  return placed
}

export function buildPlan(brief: Brief): PlanStep[] {
  const used = new Set<string>()
  const features: Draft[] = brief.features.map((feature) => {
    const recipe = recipes.find((r) => !used.has(r.key) && r.match.test(feature.name))
    let key = recipe?.key ?? `feature-${slug(feature.name) || 'step'}`
    while (used.has(key)) key += '-2'
    used.add(key)
    return { key, title: feature.name, detail: feature.detail, recipe: recipe?.key ?? null, needs: recipe?.needs ?? [], fixed: false, base: recipe?.base ?? CUSTOM_BASE }
  })

  // The services the brief asks for, where no feature already covers them.
  const said = brief.features.map((f) => `${f.name} ${f.detail}`).join('\n')
  const extra = (key: string, title: string, detail: string, base: number, covered: boolean) => {
    if (!covered && !used.has(key)) features.push({ key, title, detail, recipe: key, needs: [], fixed: false, base })
  }
  if (takesPayments(brief)) {
    const provider = paymentLabels[brief.services.payments!]
    extra('payments', 'Payments', `Through ${provider}, your own account`, 65, used.has('deposits') || /\bpay|deposit|checkout/i.test(said))
  }
  if (wanted(brief.services.sms)) extra('sms', 'SMS messages', brief.services.sms, 40, used.has('sms-reminders') || /\bsms\b|text message/i.test(said))
  if (wanted(brief.services.email)) extra('email', 'Email', brief.services.email, 25, /e-?mail/i.test(said))
  extra('owner-dashboard', 'Owner dashboard', 'Totals & recent activity', 55, false)

  const included = new Set(features.map((f) => f.key))
  const steps: Draft[] = [
    {
      key: 'sign-in',
      title: 'Sign-in',
      detail: brief.users.length > 1 ? 'SMS or email login for each user type' : 'SMS or email login',
      recipe: 'sign-in',
      needs: [],
      fixed: true,
      base: SIGN_IN_BASE,
    },
    ...inBuildOrder(features.map((f) => ({ ...f, needs: f.needs.filter((key) => included.has(key)) }))),
    { key: 'checks', title: 'Safety checks', detail: 'Auto-checks before handover', recipe: 'checks', needs: [], fixed: true, base: CHECKS_BASE },
  ]

  const factor = sizeFactor(brief)
  return steps.map(({ base, ...step }) => ({ ...step, estimate: roundTo5(base * factor) }))
}

type StepState = { key: string; title: string; needs: string[]; fixed: boolean; removed: boolean }

/**
 * Why a step cannot be removed or restored right now, in words for the owner. Null when it can.
 * A step others depend on stays until they go; a step comes back only after what it depends on.
 */
export function toggleProblem(steps: StepState[], key: string, removed: boolean): string | null {
  const step = steps.find((s) => s.key === key)
  if (!step) return 'That build step is not in these build steps.'
  if (step.fixed) return `Every app needs ${step.title}, so it stays in the build steps.`
  const names = (list: StepState[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(list.map((s) => s.title))
  if (removed) {
    const dependants = steps.filter((s) => !s.removed && s.needs.includes(key))
    return dependants.length ? `${names(dependants)} ${dependants.length > 1 ? 'need' : 'needs'} ${step.title}. Remove ${dependants.length > 1 ? 'them' : 'it'} first.` : null
  }
  const gone = steps.filter((s) => s.removed && step.needs.includes(s.key))
  return gone.length ? `${step.title} needs ${names(gone)}. Restore ${gone.length > 1 ? 'them' : 'it'} first.` : null
}
