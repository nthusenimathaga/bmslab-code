import type { Manifest } from '@bmslab/sdk/manifest'

/**
 * A first privacy notice for an app, written from what the platform knows about it: who the
 * business is and what the app uses. The owner reads it, changes what does not fit and saves
 * it; only then does it count as theirs.
 */
export function draftNotice(input: { business: string; town: string | null; phone: string | null; manifest: Manifest | null }): string {
  const { business, manifest } = input
  const uses = (capability: string) => Boolean(manifest?.capabilities.some((c) => c === capability))
  // +27825550142 as people here write it: 082 555 0142.
  const phone = input.phone?.replace(/^\+27(\d{2})(\d{3})(\d{4})$/, '0$1 $2 $3') ?? null
  const reach = [uses('sms') && 'SMS', uses('email') && 'email'].filter(Boolean).join(' or ')

  return [
    `Who we are\n${business}${input.town ? `, ${input.town}` : ''}. ${phone ? `You can reach us on ${phone}.` : 'You can reach us through this app.'}`,

    [
      'What we keep',
      `When you use this app we keep what you give us${uses('auth') ? ', such as your name and your mobile number or email address,' : ''} and what you do here.`,
      uses('payments') ? 'Card payments are taken by PayFast on its own page. We never see or keep your card number.' : '',
      uses('storage') ? 'Files you upload are kept so that the app can show them to you and to us.' : '',
    ]
      .filter(Boolean)
      .join('\n'),

    [
      'Why we keep it',
      `Only to give you the service you asked for${reach ? `, and to tell you about it by ${reach}` : ''}.`,
      uses('marketing') ? 'We send news and offers only to people who agreed to them, and every message says how to stop.' : 'We do not use your details for advertising.',
    ].join('\n'),

    'Who else sees it\nNobody, apart from the companies that run this service for us: BMS Lab, which hosts this app in South Africa, and the companies that carry our messages and payments. We never sell your information.',

    'How long we keep it\nFor as long as you use this service, and after that only for as long as the law requires.',

    `Your rights\nUnder the Protection of Personal Information Act you may ask us for a copy of what we hold about you, ask us to correct it, or ask us to delete it. ${uses('auth') ? 'Sign in and use the buttons on this page, or contact us.' : 'Contact us to ask.'} If you are unhappy with our answer you may complain to the Information Regulator (inforegulator.org.za).`,
  ].join('\n\n')
}
