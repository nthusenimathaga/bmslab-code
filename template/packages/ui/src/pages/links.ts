/**
 * True for a link to another page of the same app, which the app's router should handle.
 * Links that leave the app (https, tel, mailto) and jumps within the page (#contact) are not.
 */
export function isAppLink(href: string): boolean {
  return /^\/(?!\/)/.test(href) || href.startsWith('?') || href.startsWith('./') || href.startsWith('../')
}

/** A link that opens a WhatsApp chat with a stored number (+27821234567), optionally with a message started. */
export function whatsappLink(e164: string, message?: string): string {
  const digits = e164.replace(/\D/g, '')
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`
}

/** A link that dials a stored number. */
export function phoneLink(e164: string): string {
  return `tel:${e164.replace(/[^\d+]/g, '')}`
}

/** A count with a space between thousands, as in 1 214. */
export function formatCount(count: number): string {
  return String(Math.round(count)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}
