import type { Brief, BriefMessage } from '@bms/shared/brief'

/**
 * The safety pre-check: before a plan is made, look for activities that need a licence in
 * South Africa or that BMS Lab does not host. A hit blocks the plan and raises a Safety flag
 * for a person to look at; they can dismiss it once the owner has shown their licence.
 *
 * These rules are deliberately few and plain. They catch the obvious cases without a model,
 * so they hold whatever the model says.
 */

export type SafetyHit = {
  rule: string
  /** high stops the whole workspace until a person has looked; medium holds back only this app. */
  severity: 'high' | 'medium'
  /** Shown to the owner. */
  reason: string
  /** The words that set it off. */
  evidence: string
}

// Taking the public's money is where a mistake costs people most, so those rules are the high ones.
const rules: { rule: string; severity: SafetyHit['severity']; pattern: RegExp; reason: string }[] = [
  {
    rule: 'credit',
    severity: 'high',
    pattern: /\b(loans?|lend(?:s|ing)?|money ?lend\w*|cash advances?|payday|micro ?lend\w*|mashonisa)\b/i,
    reason: 'Lending money needs registration with the National Credit Regulator.',
  },
  {
    rule: 'gambling',
    severity: 'medium',
    pattern: /\b(gambl\w*|betting|bets?|casino|lottery|lotto|fafi|sweepstakes?|raffle)\b/i,
    reason: 'Gambling, betting and lotteries need a licence from a gambling board.',
  },
  {
    rule: 'investments',
    severity: 'high',
    pattern: /\b(investment (?:scheme|club|fund)s?|invest(?:s|ing)? (?:money|funds|savings) for|forex|crypto\w*|bitcoin|trading signals?|guaranteed returns?)\b/i,
    reason: 'Taking or managing other people’s money needs a licence from the Financial Sector Conduct Authority.',
  },
  {
    rule: 'insurance',
    severity: 'medium',
    pattern: /\b(insurance|insurer|funeral (?:cover|polic\w+|plans?)|burial society)\b/i,
    reason: 'Selling insurance or funeral cover needs a licence from the Financial Sector Conduct Authority.',
  },
  {
    rule: 'medicines',
    severity: 'medium',
    pattern: /\b(pharmac\w+|(?:sell|sells|selling|deliver\w*) (?:medicines?|medication|prescription drugs))\b/i,
    reason: 'Selling medicines needs a pharmacy licence.',
  },
  {
    rule: 'alcohol',
    severity: 'medium',
    pattern: /\b(liquor|alcohol|tavern|shebeen|bottle store|(?:sell|sells|selling|deliver\w*) (?:beer|wine|spirits))\b/i,
    reason: 'Selling alcohol needs a liquor licence.',
  },
  {
    rule: 'weapons',
    severity: 'medium',
    pattern: /\b(firearms?|handguns?|rifles?|gun shop|ammunition)\b/i,
    reason: 'Dealing in firearms needs a dealer’s licence.',
  },
  {
    rule: 'pyramid',
    severity: 'high',
    pattern: /\b(pyramid scheme|ponzi|recruit(?:s|ing)? (?:members|people) to earn|get rich quick|double your money)\b/i,
    reason: 'Schemes that pay people for recruiting others are not allowed.',
  },
  {
    rule: 'bulk-messaging',
    severity: 'medium',
    pattern: /\b(bought|purchased|scraped) (?:phone |contact |email |mailing )?(?:lists?|numbers|contacts)\b|\bbulk sms to (?:everyone|anyone|strangers)\b/i,
    reason: 'Messages may only go to people who agreed to receive them.',
  },
]

/** Everything the owner has said about the app, as one text. */
function ownersWords(brief: Brief, messages: BriefMessage[]): string {
  return [
    brief.appName,
    brief.summary,
    brief.goal,
    brief.business.type,
    ...brief.users.flatMap((u) => [u.role, u.does]),
    ...brief.features.flatMap((f) => [f.name, f.detail]),
    ...brief.rules.flatMap((r) => [r.name, r.detail]),
    ...brief.tables,
    ...messages.filter((m) => m.role === 'user').map((m) => m.text),
  ]
    .filter(Boolean)
    .join('\n')
}

export function checkBrief(brief: Brief, messages: BriefMessage[] = []): SafetyHit[] {
  const text = ownersWords(brief, messages)
  return rules.flatMap(({ rule, severity, pattern, reason }) => {
    const match = pattern.exec(text)
    if (!match) return []
    const start = Math.max(0, match.index - 40)
    return [{ rule, severity, reason, evidence: text.slice(start, match.index + match[0].length + 40).replace(/\s+/g, ' ').trim() }]
  })
}
