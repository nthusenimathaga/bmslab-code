/**
 * The pages the public sees when an address has no running app behind it. They are whole,
 * self-contained documents: no script, no outside file, so they load whatever else is down.
 */

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const page = (title: string, style: string, body: string, head = '') =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">${head}<title>${escape(title)}</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased}main{flex:1;display:flex;align-items:center;justify-content:center;padding:48px 24px;text-align:center}h1{margin:0}p{margin:0}a{text-decoration:none}${style}</style></head><body>${body}</body></html>`

const platformStyle = `body{font-family:Inter,system-ui,sans-serif;font-size:14px;color:#0A0F1A;background:#fff}header{padding:24px 32px;font-weight:600;font-size:16px;color:#003560}footer{padding:20px 32px;font-size:12px;color:#6B7480}h1{margin-top:20px;font-size:28px;font-weight:600;letter-spacing:-0.025em}p{margin-top:10px;line-height:1.6;color:#5A6472}.host{display:inline-flex;height:30px;padding:0 12px;border-radius:8px;background:#F2F4F7;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;color:#3F4752;align-items:center}.b{margin-top:26px;display:inline-flex;height:38px;padding:0 16px;border-radius:8px;background:#003560;color:#fff;font-weight:500;align-items:center}`

/** An address under the apps domain, or a domain pointed at the platform, that no app answers. */
export function nothingHere(host: string, studioUrl: string): string {
  return page(
    'Nothing here yet',
    platformStyle,
    `<header>BMS Lab</header><main><div style="max-width:480px"><span class="host">${escape(host)}</span><h1>Nothing here yet</h1><p>This address isn’t connected to an app.<br>If you were sent this link, check it with the business that shared it.</p><a class="b" href="${escape(studioUrl)}">Build an app with BMS Lab</a><p style="margin-top:22px;font-size:13px"><a href="${escape(`${studioUrl}/report?address=${encodeURIComponent(host)}`)}" style="color:#5A6472;text-decoration:underline">Report a problem</a></p></div></main><footer>© ${new Date().getFullYear()} BMS Lab</footer>`,
  )
}

/**
 * BMS Lab took the app offline. The page says only that, with nothing of the business on it:
 * no name, no colours, no contact details.
 */
export function unavailable(host: string, studioUrl: string): string {
  return page(
    'This app is unavailable',
    platformStyle,
    `<header>BMS Lab</header><main><div style="max-width:480px"><span class="host">${escape(host)}</span><h1>This app is unavailable</h1><p>It has been taken offline.<br>If you run this app, sign in to BMS Lab to see why.</p><p style="margin-top:22px;font-size:13px"><a href="${escape(`${studioUrl}/report?address=${encodeURIComponent(host)}`)}" style="color:#5A6472;text-decoration:underline">Report a problem</a></p></div></main><footer>© ${new Date().getFullYear()} BMS Lab</footer>`,
  )
}

/** An app whose routes the edge is still loading. The page asks again by itself. */
export function oneMoment(): string {
  return page('One moment', platformStyle, `<main><div><h1 style="font-size:20px">One moment</h1><p>This page is on its way.</p></div></main>`, '<meta http-equiv="refresh" content="3">')
}

/** The owner has paused the app. The page carries the business's own name, colour and contact details. */
export function takingABreak(business: { name: string; accent: string; font: string; phone: string | null; town: string | null }): string {
  const accent = /^#[0-9a-fA-F]{6}$/.test(business.accent) ? business.accent : '#003560'
  const font = /^[A-Za-z ]+$/.test(business.font) ? `'${business.font}', ` : ''
  // +27825550142 as people here write it: 082 555 0142.
  const local = business.phone?.replace(/^\+27(\d{2})(\d{3})(\d{4})$/, '0$1 $2 $3') ?? null
  const contact =
    local || business.town
      ? `<div class="reach"><span>Need us before then?</span>${local ? `<a href="tel:${escape(business.phone!)}">${escape(local)}</a>` : ''}${business.town ? `<span>${escape(business.town)}</span>` : ''}</div>`
      : ''
  return page(
    `${business.name} is taking a short break`,
    `body{font-family:${font}system-ui,sans-serif;font-size:15px;color:#1B1F27;background:#FBFAF8}header{padding:20px 28px;display:flex;align-items:center;gap:10px;font-size:18px;font-weight:600}header i{width:36px;height:36px;border-radius:18px;background:${accent};color:#fff;font-style:normal;display:flex;align-items:center;justify-content:center}footer{padding:18px 28px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:12px;color:#6B7480}.k{font-size:12px;font-weight:500;letter-spacing:.16em;color:${accent}}h1{margin-top:14px;font-size:clamp(30px,5vw,44px);line-height:1.1;font-weight:600}p.t{margin-top:14px;line-height:1.6;color:#5A6472}.reach{margin-top:28px;display:inline-flex;flex-direction:column;gap:6px;padding:18px 24px;border-radius:18px;background:#F1EEEA;text-align:left;font-size:13px;color:#5A6472}.reach a{font-size:22px;color:${accent}}`,
    `<header><i>${escape(business.name.trim().charAt(0).toUpperCase())}</i>${escape(business.name)}</header><main><div style="max-width:520px"><p class="k">PAUSED</p><h1>We’re taking a short break</h1><p class="t">We will be back soon.<br>Anything you have already arranged with us is safe.</p>${contact}</div></main><footer><span>© ${escape(business.name)}</span><span>Hosted by BMS Lab</span></footer>`,
  )
}
