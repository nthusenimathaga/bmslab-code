import type { SafetyHit } from '../briefs/safety'

/**
 * The Safety check at publish: look at the words a version puts in front of the public for
 * the two things BMS Lab never hosts. One is a page that passes itself off as a bank or as
 * SARS. The other is a form that asks for what only a bank should ever ask: a card's number
 * and security code, or a banking password or PIN. Apps take payments through PayFast's own
 * page, so no honest app needs either.
 *
 * The rules are few and plain, and run without a model.
 */

const BANKS = String.raw`(?:capitec|fnb|first national bank|absa|nedbank|standard bank|tymebank|african bank|discovery bank|investec|sars|efiling|south african revenue service)`

/** A name that reads as a bank's or the tax office's own. */
const lookalikeName = new RegExp(String.raw`\b${BANKS}\b`, 'i')

/** A bank's or SARS's name right beside words that ask the visitor to sign in to it or prove who they are. */
const lookalikeWording = new RegExp(
  String.raw`\b${BANKS}\b[^.<>{}]{0,60}\b(?:log ?in|sign ?in|verify your (?:account|identity|profile|details)|confirm your (?:account|identity|details)|update your (?:account|banking) details|claim your refund|account (?:has been )?(?:suspended|locked))\b`,
  'i',
)

const credentials: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(?:cvv|cvc|card security code|card verification (?:value|code))\b/i,
    reason: 'A page asks for a card’s security code. Cards are only ever typed in on the payment provider’s own page.',
  },
  {
    pattern: /\b(?:online|internet|mobile) banking (?:password|pin|username|login)\b|\b(?:banking|bank|card|atm) pin\b|\bbanking (?:app )?password\b/i,
    reason: 'A page asks for a banking password or PIN. Nobody but the person’s bank may ask for those.',
  },
]

const around = (text: string, match: RegExpExecArray) =>
  text.slice(Math.max(0, match.index - 60), match.index + match[0].length + 60).replace(/\s+/g, ' ').trim()

/**
 * What a version says, checked. `names` are the names it trades under (the app's, the
 * business's, its addresses); `pages` is the text of its built web files.
 */
export function checkVersion(names: string[], pages: string): SafetyHit[] {
  const hits: SafetyHit[] = []
  const named = names.find((name) => lookalikeName.test(name))
  if (named) {
    hits.push({ rule: 'lookalike-name', severity: 'high', reason: 'The app’s name or address reads as a bank’s or SARS’s own.', evidence: named })
  }
  const wording = lookalikeWording.exec(pages)
  if (wording) {
    hits.push({ rule: 'lookalike-wording', severity: 'medium', reason: 'A page names a bank or SARS and asks the visitor to sign in or confirm who they are.', evidence: around(pages, wording) })
  }
  for (const { pattern, reason } of credentials) {
    const match = pattern.exec(pages)
    if (match) {
      hits.push({ rule: 'credentials', severity: 'high', reason, evidence: around(pages, match) })
      break
    }
  }
  return hits
}
