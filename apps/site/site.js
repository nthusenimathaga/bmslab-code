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

// While the box is empty an example types itself, its key words in bold.
const examples = [
  ['A ', 'job card app', ' for my ', 'plumbing team', ', with photos and the customer’s signature.'],
  ['A ', 'delivery app', ' where my ', 'drivers', ' capture proof of delivery at every stop.'],
  ['A ', 'booking app', ' where my ', 'customers', ' pick a time and pay a deposit.'],
  ['A ', 'patrol log', ' for my ', 'security guards', ', with incident reports and photos.'],
  ['A ', 'client portal', ' where my ', 'clients', ' approve quotes and download invoices.'],
]
const exampleEl = box.querySelector('[data-example]')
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
  const parts = examples[turn % examples.length]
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

// Speak instead of typing, as in the studio: the microphone streams straight to AssemblyAI with a
// one-use token from the platform. Each finished sentence is added after what is already there.
const RATE = 16000
const CHUNK = RATE / 20 // AssemblyAI takes audio in 50 ms pieces.
const TAP = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true }
}
registerProcessor('tap', Tap)`
const mic = box.querySelector('[data-mic]')
let listening = null
let starting = false
const micState = (on) => {
  mic.setAttribute('aria-pressed', String(on))
  mic.setAttribute('aria-label', on ? 'Stop listening' : 'Speak instead of typing')
}
const finishListening = () => {
  const s = listening
  if (!s) return
  listening = null
  s.stream.getTracks().forEach((t) => t.stop())
  s.context.close().catch(() => {})
  if (s.partial) idea.value = [s.kept, s.partial].filter(Boolean).join(' ')
  typed()
  micState(false)
}
const stopListening = () => {
  const ws = listening?.ws
  if (!ws || ws.readyState !== WebSocket.OPEN) return finishListening()
  // Finish the sentence being spoken; the socket closes after AssemblyAI's last words.
  ws.send(JSON.stringify({ type: 'ForceEndpoint' }))
  ws.send(JSON.stringify({ type: 'Terminate' }))
  listening.stream.getTracks().forEach((t) => t.stop())
  setTimeout(() => ws.close(), 3000)
}
const startListening = async () => {
  starting = true
  say('idea', '')
  micState(true)
  let stream
  try {
    const res = await fetch('/api/voice/site-token', { method: 'POST' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.message || 'Voice typing could not start. Type your idea instead.')
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
    const context = new AudioContext({ sampleRate: RATE })
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
    await context.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const tap = new AudioWorkletNode(context, 'tap')
    context.createMediaStreamSource(stream).connect(tap)
    const ws = new WebSocket(`wss://streaming.assemblyai.com/v3/ws?sample_rate=${RATE}&encoding=pcm_s16le&speech_model=universal-3-5-pro&token=${encodeURIComponent(body.token)}`)
    ws.binaryType = 'arraybuffer'
    const s = (listening = { ws, context, stream, kept: idea.value.trim(), partial: '' })
    ws.onmessage = (e) => {
      const message = JSON.parse(String(e.data))
      if (message.type !== 'Turn') return
      const text = (message.transcript || '').trim()
      if (message.end_of_turn) {
        s.kept = [s.kept, text].filter(Boolean).join(' ')
        s.partial = ''
      } else s.partial = text
      idea.value = [s.kept, s.partial].filter(Boolean).join(' ')
      typed()
    }
    ws.onerror = () => say('idea', 'Voice typing stopped. Try again.')
    ws.onclose = finishListening
    let buffer = new Float32Array(0)
    tap.port.onmessage = (e) => {
      const joined = new Float32Array(buffer.length + e.data.length)
      joined.set(buffer)
      joined.set(e.data, buffer.length)
      buffer = joined
      while (buffer.length >= CHUNK) {
        const pcm = new Int16Array(CHUNK)
        for (let i = 0; i < CHUNK; i++) pcm[i] = Math.max(-1, Math.min(1, buffer[i])) * 0x7fff
        if (ws.readyState === WebSocket.OPEN) ws.send(pcm.buffer)
        buffer = buffer.slice(CHUNK)
      }
    }
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop())
    if (listening) finishListening()
    else micState(false)
    say('idea', err?.name === 'NotAllowedError' ? 'Allow microphone access in your browser to speak.' : err?.message?.includes(' ') ? err.message : 'Voice typing could not start. Type your idea instead.')
  }
}
if (navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined') {
  mic.hidden = false
  mic.addEventListener('click', () => {
    if (starting) return
    if (listening) stopListening()
    else startListening().finally(() => (starting = false))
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
