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
      ? `<img src="/assets/tools/${file}" alt="${name}" style="height:${height}px" loading="lazy">`
      : `<img src="/assets/tools/${file}" alt="" loading="lazy"><span>${name}</span>`
    return `<li${i >= tools.length ? ' aria-hidden="true"' : ''}>${img}</li>`
  })
  .join('')

// Both forms leave an email address with the studio's waiting list. The prompt box adds the app
// described, and a file if one was attached, which reaches the team by email.
const ask = async (email, prompt, file) => {
  const res = await fetch('/api/auth/waitlist', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, ...(prompt && { prompt }), ...(file && { file }) }),
  })
  if (!res.ok) throw new Error(String(res.status))
}
// The file's bytes as base64, which is how the request carries them.
const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
const retry = 'We could not send that just now. Try again, or ask from the <a href="https://build.bmslab.co.za/signin">sign-in page</a>.'

// The prompt box: describe the app, then say where the invite goes, then it is sent.
const box = document.querySelector('[data-prompt]')
const idea = box.elements.idea
const steps = Object.fromEntries([...box.querySelectorAll('[data-step]')].map((el) => [el.dataset.step, el]))
const show = (name) => {
  for (const [key, el] of Object.entries(steps)) el.hidden = key !== name
  box.querySelectorAll('[data-prompt-note]').forEach((el) => (el.textContent = ''))
  if (name === 'done') document.querySelector('[data-quick]').hidden = true
  else (name === 'idea' ? idea : box.elements.email).focus()
}
const say = (name, text) => (steps[name].querySelector('[data-prompt-note]').innerHTML = text)
// A photo of a form or a price list, or a PDF, as in the builder.
const MAX_FILE_BYTES = 10 * 1024 * 1024
const picker = box.querySelector('[data-file]')
const fileTag = box.querySelector('[data-file-tag]')
let file = null
const setFile = (chosen) => {
  file = chosen
  picker.value = ''
  fileTag.hidden = !chosen
  box.querySelector('[data-file-name]').textContent = chosen ? chosen.name : ''
}
box.querySelector('[data-attach]').addEventListener('click', () => picker.click())
picker.addEventListener('change', () => {
  const chosen = picker.files[0]
  if (!chosen) return
  if (chosen.size > MAX_FILE_BYTES) {
    picker.value = ''
    return say('idea', 'That file is over 10 MB. Attach a smaller one.')
  }
  say('idea', '')
  setFile(chosen)
})
box.querySelector('[data-file-remove]').addEventListener('click', () => setFile(null))

// Speak instead of typing. The browser's own speech service turns it into text; browsers
// without one get no mic button.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
const mic = box.querySelector('[data-mic]')
let listening = null
const stopListening = () => listening?.stop()
if (Speech) {
  mic.hidden = false
  mic.addEventListener('click', () => {
    if (listening) return stopListening()
    const heard = new Speech()
    heard.lang = 'en-ZA'
    heard.continuous = true
    heard.interimResults = true
    // What was typed before speaking stays; each finished sentence is added after it.
    let kept = idea.value.trim()
    heard.onresult = (e) => {
      let pending = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const said = e.results[i][0].transcript.trim()
        if (e.results[i].isFinal) kept = [kept, said].filter(Boolean).join(' ')
        else pending = [pending, said].filter(Boolean).join(' ')
      }
      idea.value = [kept, pending].filter(Boolean).join(' ')
    }
    heard.onerror = (e) =>
      say('idea', e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Allow microphone access in your browser to speak.' : e.error === 'no-speech' ? '' : 'Voice typing stopped. Try again.')
    heard.onend = () => {
      listening = null
      idea.value = kept
      mic.setAttribute('aria-pressed', 'false')
      mic.setAttribute('aria-label', 'Speak instead of typing')
    }
    say('idea', '')
    heard.start()
    listening = heard
    mic.setAttribute('aria-pressed', 'true')
    mic.setAttribute('aria-label', 'Stop listening')
  })
}

const start = (text) => {
  idea.value = text
  show('idea')
  box.scrollIntoView({ block: 'center' })
}

box.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (!steps.email.hidden) {
    const input = box.elements.email
    const email = input.value.trim()
    if (!email || !input.checkValidity()) return say('email', 'Type your email address first.')
    const button = steps.email.querySelector('.btn')
    button.disabled = true
    try {
      await ask(email, idea.value.trim(), file && { name: file.name, type: file.type, data: await base64(file) })
      show('done')
    } catch (err) {
      say('email', file && (err.message === '400' || err.message === '413') ? 'We could not take that file. Go back & attach an image or PDF up to 10 MB.' : retry)
    }
    button.disabled = false
    return
  }
  stopListening()
  if (!idea.value.trim()) return say('idea', 'Describe your app in a sentence first.')
  show('email')
})
// Enter sends, as in the builder. Shift & Enter starts a new line.
idea.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    box.requestSubmit()
  }
})
box.querySelector('[data-prompt-back]').addEventListener('click', () => show('idea'))
document.querySelector('[data-quick]').addEventListener('click', (e) => {
  if (e.target.dataset.idea) start(e.target.dataset.idea)
})
// A sector under "Who it is for" starts the box with that kind of business.
document.querySelector('[data-sectors]').addEventListener('click', (e) => {
  if (e.target.tagName === 'BUTTON' && steps.done.hidden) start(`An app for ${e.target.textContent.toLowerCase()}: `)
})

// Book a free demo: the email address alone.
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
    await ask(email)
    form.hidden = true
    note.textContent = 'Thank you. We will email you to book your demo.'
    note.className = 'invite-note good'
  } catch {
    button.disabled = false
    note.innerHTML = retry
    note.className = 'invite-note bad'
  }
})
