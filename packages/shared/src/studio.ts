/**
 * Facts the studio's pages and the API both need. Nothing here touches Node.
 */

/** The version of the terms and acceptable use policy people accept at first setup. */
export const TERMS_VERSION = '2026-11'

export const businessTypes = ['Hair and beauty', 'Trades and repairs', 'Retail', 'Food', 'Other'] as const

export const roleNotes = {
  owner: 'Everything, including billing and deleting apps',
  editor: 'Build, test and publish apps',
  viewer: 'See apps and data, change nothing',
} as const

/** What a person can be told about, and how they hear about it unless they choose otherwise. */
export const notificationEvents = [
  { event: 'question', label: 'The builder has a question', email: true, sms: true },
  { event: 'step', label: 'A build step finishes or fails', email: true, sms: false },
  { event: 'review', label: 'My app is approved and live', email: true, sms: true },
  { event: 'credits', label: 'Credits are running low', email: true, sms: false },
  { event: 'attention', label: 'A payment or domain needs attention', email: true, sms: true },
] as const

/** Below this width the studio shows the phone notice instead of the builder. */
export const PHONE_WIDTH = 768
