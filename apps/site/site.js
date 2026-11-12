// The bmslab.co.za page. No build step: this file is served as it is.

// Things ease in as they are reached.
const items = document.querySelectorAll('.rv')
if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
  items.forEach((el) => el.classList.add('in'))
} else {
  const seen = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('in')
        seen.unobserve(entry.target)
      }),
    { rootMargin: '0px 0px -6% 0px' },
  )
  items.forEach((el) => seen.observe(el))
}

// The tools strip: [name, file, wordmark height]. A wordmark is the name itself, so it gets no label.
// The list is written twice so it can slide round without a gap.
const tools = [["Paystack", "paystack.svg"], ["Yoco", "yoco.png"], ["PayFast", "payfast.svg"], ["WhatsApp", "whatsapp.svg"], ["SMSPortal", "smsportal.svg"], ["Clickatell", "clickatell.png"], ["BulkSMS", "bulksms.svg"], ["Twilio", "twilio.svg"], ["Resend", "resend.svg"], ["SendGrid", "sendgrid.svg"], ["The Courier Guy", "the-courier-guy.svg", 30], ["Fastway Couriers", "fastway-couriers.png", 26], ["Google Maps", "google-maps.svg"], ["OpenAI", "openai.svg"], ["Anthropic", "anthropic.svg"], ["OpenRouter", "openrouter.svg"], ["Google Gemini", "google-gemini.svg"], ["Arduino", "arduino.svg"], ["ESP32", "esp32.svg"], ["Raspberry Pi", "raspberry-pi.svg"], ["Stripe", "stripe.svg"], ["PayPal", "paypal.svg"], ["Shopify", "shopify.svg"], ["WooCommerce", "woocommerce.svg", 20], ["Xero", "xero.svg"], ["Sage", "sage.svg", 22], ["QuickBooks", "quickbooks.svg"], ["Google Sheets", "google-sheets.svg"], ["Google Calendar", "google-calendar.svg"], ["Calendly", "calendly.svg"], ["HubSpot", "hubspot.svg"], ["Mailchimp", "mailchimp.svg"], ["Telegram", "telegram.svg"], ["Instagram", "instagram.svg"], ["Zoom", "zoom.svg", 18], ["MQTT", "mqtt.svg"], ["Bluetooth", "bluetooth.svg"], ["Zigbee", "zigbee.svg"]]
const strip = document.querySelector('[data-marquee]')
strip.innerHTML = [...tools, ...tools]
  .map(([name, file, height], i) => {
    const img = height
      ? `<img src="assets/tools/${file}" alt="${name}" style="height:${height}px" loading="lazy">`
      : `<img src="assets/tools/${file}" alt="" loading="lazy"><span>${name}</span>`
    return `<li${i >= tools.length ? ' aria-hidden="true"' : ''}>${img}</li>`
  })
  .join('')

// Request an invite: adds the address to the studio's waiting list.
const form = document.querySelector('[data-invite]')
const note = document.querySelector('[data-invite-note]')
form.addEventListener('submit', async (e) => {
  e.preventDefault()
  const input = form.elements.email
  const email = input.value.trim()
  if (!email || !input.checkValidity()) {
    note.textContent = 'Type your email address first.'
    note.className = 'invite-note bad'
    input.focus()
    return
  }
  const button = form.querySelector('button')
  button.disabled = true
  try {
    const res = await fetch('/api/auth/waitlist', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!res.ok) throw new Error(String(res.status))
    form.hidden = true
    note.textContent = 'Thank you. We will email you to book your demo.'
    note.className = 'invite-note good'
  } catch {
    button.disabled = false
    note.innerHTML = 'We could not send that just now. Try again, or ask from the <a href="https://build.bmslab.co.za/signin">sign-in page</a>.'
    note.className = 'invite-note bad'
  }
})
