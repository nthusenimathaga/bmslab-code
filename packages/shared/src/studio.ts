/**
 * Facts the studio's pages and the API both need. Nothing here touches Node.
 */

/** The version of the terms and acceptable use policy people accept at first setup. */
export const TERMS_VERSION = '2026-11-14'

/** What the business does: South Africa's common sectors, A to Z. The owner can also type their own. */
export const businessTypes = [
  'Accounting & bookkeeping',
  'Agriculture & farming',
  'Architecture & drafting',
  'Arts & crafts',
  'Bakery & cakes',
  'Beauty salon & nails',
  'Bed & breakfast & guesthouses',
  'Car repairs & panel beating',
  'Car wash',
  'Catering',
  'Childcare & crèche',
  'Church & non-profit',
  'Cleaning services',
  'Clothing & fashion',
  'Computer & phone repairs',
  'Construction & building',
  'Consulting',
  'Courier & deliveries',
  'Dentist',
  'Doctor & medical practice',
  'Driving school',
  'Electrician',
  'Engineering',
  'Events & weddings',
  'Financial services & insurance',
  'Fitness & gym',
  'Funeral services',
  'Furniture & upholstery',
  'Gardening & landscaping',
  'Hair salon & barber',
  'Hardware & building supplies',
  'Health & wellness',
  'Home care & nursing',
  'IT & software',
  'Legal services',
  'Liquor store & tavern',
  'Manufacturing',
  'Marketing & design',
  'Mining services',
  'Music & entertainment',
  'Painting & decorating',
  'Pet care & vet',
  'Pharmacy',
  'Photography & video',
  'Plumbing',
  'Printing & signage',
  'Property & estate agents',
  'Recruitment & staffing',
  'Restaurant & takeaway',
  'Retail shop',
  'Security services',
  'Solar & backup power',
  'Spaza shop',
  'Sports club',
  'Taxi & shuttle',
  'Tourism & tours',
  'Transport & logistics',
  'Travel agency',
  'Tutoring & education',
  'Tyres & exhaust',
  'Wholesale & distribution',
  'Other',
] as const

export const roleNotes = {
  owner: 'Full control, billing & deleting',
  editor: 'Build, test & publish',
  viewer: 'View only, change nothing',
} as const

/** What a person can be told about, and how they hear about it unless they choose otherwise. */
export const notificationEvents = [
  {
    event: 'question',
    label: 'Builder has a question',
    email: true,
    sms: true,
  },
  {
    event: 'step',
    label: 'Build step finishes or fails',
    email: true,
    sms: false,
  },
  {
    event: 'review',
    label: 'App is approved & online',
    email: true,
    sms: true,
  },
  { event: 'usage', label: 'Build usage or messages running low', email: true, sms: false },
  {
    event: 'attention',
    label: 'Payment or web address needs attention',
    email: true,
    sms: true,
  },
] as const

/** Below this width the studio shows the phone notice instead of the builder. */
export const PHONE_WIDTH = 768
