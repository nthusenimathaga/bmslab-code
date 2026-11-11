/**
 * The owner's view of what their app has been doing. Each call is one line in the dashboard's
 * Logs and Recent activity, kept for 30 days.
 *
 * Record what the owner would want to know happened, in words they would use: a booking made,
 * an order cancelled, a quote sent. Name people by first name at most; never write phone
 * numbers, addresses or anything else private into the text. Sign-ins and sent messages are
 * recorded by the SDK already.
 */
export function record(type: string, text: string): void {
  if (!/^[a-z][a-z-]{0,23}$/.test(type)) throw new Error('An activity type is a short lowercase word, such as booking')
  // The platform collects what the app prints; a line shaped like this one is an activity.
  console.log(JSON.stringify({ event: type, msg: text.slice(0, 300) }))
}

/** "082 *** 4567": a phone number with its middle hidden. */
export function maskPhone(phone: string): string {
  const local = phone.startsWith('+27') ? `0${phone.slice(3)}` : phone
  return local.length < 8 ? local : `${local.slice(0, 3)} *** ${local.slice(-4)}`
}
