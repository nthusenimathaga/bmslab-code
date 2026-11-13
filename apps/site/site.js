// bmslab.co.za. No build step: this file is served as it is.

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// Cards ease in once, when they are reached.
const reveal = document.querySelectorAll('.rv')
if (calm || !('IntersectionObserver' in window)) reveal.forEach((el) => el.classList.add('in'))
else {
  const seen = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('in')
        seen.unobserve(entry.target)
      }),
    { rootMargin: '0px 0px -6% 0px' },
  )
  reveal.forEach((el) => seen.observe(el))
}

// The nav sits on the sky until the page scrolls, then turns white.
const nav = document.querySelector('[data-nav]')
const solid = () => nav.classList.toggle('solid', scrollY > 24)
addEventListener('scroll', solid, { passive: true })
solid()

// The logo row: [name, logo file, wordmark height]. A wordmark is the name itself, so it gets no
// label beside it. The list is written several times so it slides round without a gap.
const tools = [['Yoco', 'yoco.png'], ['PayFast', 'payfast.svg'], ['Paystack', 'paystack.svg'], ['WhatsApp', 'whatsapp.svg'], ['Xero', 'xero.svg'], ['Sage', 'sage.svg', 22], ['The Courier Guy', 'the-courier-guy.svg', 28], ['SMSPortal', 'smsportal.svg']]
const round = [...tools, ...tools]
document.querySelector('[data-logos]').innerHTML = [...round, ...round]
  .map(([name, file, height], i) => {
    const mark = height
      ? `<img src="/assets/tools/${file}" alt="${name}" style="height:${height}px" loading="lazy">`
      : `<img src="/assets/tools/${file}" alt="" loading="lazy"><span>${name}</span>`
    return `<li${i >= tools.length ? ' aria-hidden="true"' : ''}>${mark}</li>`
  })
  .join('')

// Both forms leave an email address with the studio's waiting list. The prompt box adds the app
// described, and a file if one was attached; both reach the team by email.
const ask = async (email, prompt, file) => {
  const res = await fetch('/api/auth/waitlist', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, ...(prompt && { prompt }), ...(file && { file }) }),
  })
  if (!res.ok) throw new Error(String(res.status))
}
const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
const retry = 'We could not send that just now. Try again, or email <a href="mailto:help@bmslab.co.za">help@bmslab.co.za</a>.'

// The prompt box: describe the app, then say where the invite goes, then it is sent.
const box = document.querySelector('[data-prompt]')
const idea = box.elements.idea
const steps = Object.fromEntries([...box.querySelectorAll('[data-step]')].map((el) => [el.dataset.step, el]))
const say = (step, text) => (steps[step].querySelector('[data-prompt-note]').innerHTML = text)
const show = (name) => {
  for (const [key, el] of Object.entries(steps)) el.hidden = key !== name
  box.querySelectorAll('[data-prompt-note]').forEach((el) => (el.textContent = ''))
  if (name === 'email') box.elements.email.focus()
}
const typed = () => box.classList.toggle('typed', idea.value.length > 0)
idea.addEventListener('input', typed)

// While the box is empty an example types itself, its key words in bold. The switch picks
// examples of apps for staff or for customers.
const examples = {
  team: [
    ['A ', 'job card app', ' for my ', 'plumbing team', ', with photos and the customer’s signature.'],
    ['A ', 'delivery app', ' where my ', 'drivers', ' capture proof of delivery at every stop.'],
    ['A ', 'patrol log', ' for my ', 'security guards', ', with incident reports and photos.'],
  ],
  customers: [
    ['A ', 'booking app', ' where my ', 'customers', ' pick a time and pay a deposit.'],
    ['A ', 'client portal', ' where my ', 'clients', ' approve quotes and download invoices.'],
    ['An ', 'order app', ' where my ', 'shops', ' reorder stock from their phones.'],
  ],
}
const exampleEl = box.querySelector('[data-example]')
let audience = 'team'
let turn = 0
let timer = null
const paint = (parts, chars) => {
  let left = chars
  exampleEl.innerHTML = parts
    .map((part, i) => {
      const text = part.slice(0, Math.max(0, left))
      left -= part.length
      return i % 2 ? `<b>${text}</b>` : text
    })
    .join('')
}
const play = () => {
  clearTimeout(timer)
  const parts = examples[audience][turn % examples[audience].length]
  const total = parts.join('').length
  if (calm) return paint(parts, total)
  let chars = 0
  const step = () => {
    paint(parts, ++chars)
    if (chars < total) timer = setTimeout(step, 28)
    else
      timer = setTimeout(() => {
        turn++
        play()
      }, 2600)
  }
  step()
}
play()

const knob = document.querySelector('[data-switch]')
const choose = (who) => {
  audience = who
  turn = 0
  knob.classList.toggle('on', who === 'customers')
  document.querySelectorAll('[data-for]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.for === who)))
  play()
}
document.querySelectorAll('[data-for]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.for)))
knob.addEventListener('click', () => choose(audience === 'team' ? 'customers' : 'team'))

// A template, an industry or a "Start" link fills the box and brings it into view.
const start = (text) => {
  if (!steps.done.hidden) return box.scrollIntoView({ block: 'center' })
  show('idea')
  if (text) idea.value = text
  typed()
  box.scrollIntoView({ block: 'center' })
  idea.focus({ preventScroll: true })
  idea.setSelectionRange(idea.value.length, idea.value.length)
}
document.querySelectorAll('[data-ideas]').forEach((list) =>
  list.addEventListener('click', (e) => {
    const button = e.target.closest('[data-idea]')
    if (button) start(button.dataset.idea)
  }),
)
document.querySelectorAll('[data-focus-start]').forEach((link) =>
  link.addEventListener('click', (e) => {
    e.preventDefault()
    start()
  }),
)

// A photo of a paper form or a price list, or a PDF, as in the builder.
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
      typed()
    }
    heard.onerror = (e) =>
      say('idea', e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Allow microphone access in your browser to speak.' : e.error === 'no-speech' ? '' : 'Voice typing stopped. Try again.')
    heard.onend = () => {
      listening = null
      idea.value = kept
      typed()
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

box.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (!steps.email.hidden) {
    const input = box.elements.email
    const email = input.value.trim()
    if (!email || !input.checkValidity()) return say('email', 'Type your email address first.')
    const button = steps.email.querySelector('[type="submit"]')
    button.disabled = true
    try {
      await ask(email, idea.value.trim() || 'See the attached file.', file && { name: file.name, type: file.type, data: await base64(file) })
      show('done')
    } catch (err) {
      say('email', file && (err.message === '400' || err.message === '413') ? 'We could not take that file. Go back and attach an image or PDF up to 10 MB.' : retry)
    }
    button.disabled = false
    return
  }
  stopListening()
  if (!idea.value.trim() && !file) {
    idea.focus()
    return say('idea', 'Describe your app in a sentence first.')
  }
  show('email')
})
// Enter sends, as in the builder. Shift and Enter starts a new line.
idea.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    box.requestSubmit()
  }
})
box.querySelector('[data-prompt-back]').addEventListener('click', () => show('idea'))

// FAQ: a category on the left shows its questions on the right.
const cats = [...document.querySelectorAll('[data-cat]')]
cats.forEach((cat) =>
  cat.addEventListener('click', () => {
    cats.forEach((c) => c.setAttribute('aria-selected', String(c === cat)))
    document.querySelectorAll('[data-cat-list]').forEach((list) => (list.hidden = list.dataset.catList !== cat.dataset.cat))
  }),
)

// Book a free demo: the email address alone, with what was asked about when a plan sent them here.
const demo = document.querySelector('[data-demo]')
const note = document.querySelector('[data-demo-note]')
document.querySelectorAll('[data-topic]').forEach((link) =>
  link.addEventListener('click', () => {
    demo.elements.topic.value = link.dataset.topic
    setTimeout(() => demo.elements.email.focus({ preventScroll: true }), 600)
  }),
)
demo.addEventListener('submit', async (e) => {
  e.preventDefault()
  const input = demo.elements.email
  const email = input.value.trim()
  if (!email || !input.checkValidity()) {
    note.textContent = 'Type your email address first.'
    note.className = 'demo-note bad'
    return input.focus()
  }
  const button = demo.querySelector('button')
  button.disabled = true
  try {
    const topic = demo.elements.topic.value
    await ask(email, topic && `Asked about: ${topic}`)
    demo.hidden = true
    note.textContent = 'Thank you. We will email you to book your demo.'
    note.className = 'demo-note good'
  } catch {
    button.disabled = false
    note.innerHTML = retry
    note.className = 'demo-note bad'
  }
})
