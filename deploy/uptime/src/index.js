/**
 * The uptime monitor, on Cloudflare: outside the hosting provider, so it can say the servers are
 * down when nothing on them can.
 *
 * Every five minutes it opens the studio, the website and every Online app, counts each day's
 * answers per address, and texts and emails the team when the studio, the website or the edge
 * stops answering, and again when it is back. The platform reads an app's 30 days for the
 * dashboard's Health card.
 *
 * An app is checked at its page, which the edge serves from storage. Its server is never asked,
 * so a check never wakes an app that is asleep.
 */

/** Checks one run may make. Cloudflare's free plan allows 50 requests a run, a few go to alerts. */
const MAX_CHECKS = 40
/** Two misses in a row, ten minutes, before anyone is woken. */
const DOWN_AFTER = 2

const SCHEMA = [
  'create table if not exists daily (target text not null, day text not null, up integer not null default 0, total integer not null default 0, primary key (target, day))',
  'create table if not exists state (target text primary key, misses integer not null default 0, alerted integer not null default 0)',
  'create table if not exists targets (id text primary key, url text not null)',
  'create table if not exists meta (key text primary key, value integer not null)',
]

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(checkAll(env))
  },

  async fetch(req, env) {
    const url = new URL(req.url)
    if (!env.UPTIME_SECRET || req.headers.get('authorization') !== `Bearer ${env.UPTIME_SECRET}`) return new Response('Not found', { status: 404 })
    if (url.pathname === '/uptime') {
      const target = url.searchParams.get('target') ?? ''
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get('days')) || 30))
      const since = dayOf(Date.now() - (days - 1) * 86_400_000)
      await ensureSchema(env)
      const row = await env.DB.prepare('select coalesce(sum(up), 0) as up, coalesce(sum(total), 0) as checks from daily where target = ? and day >= ?')
        .bind(target, since)
        .first()
      return Response.json({ up: row.up, checks: row.checks })
    }
    return new Response('Not found', { status: 404 })
  },
}

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)

async function ensureSchema(env) {
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)))
}

/** The platform's list of Online apps. When it cannot be had, the last one saved. */
async function appTargets(env) {
  try {
    const res = await fetch(`${env.STUDIO_URL}/api/hooks/uptime/targets`, {
      headers: { authorization: `Bearer ${env.UPTIME_SECRET}` },
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`targets: ${res.status}`)
    const { apps } = await res.json()
    await env.DB.batch([env.DB.prepare('delete from targets'), ...apps.map((a) => env.DB.prepare('insert into targets (id, url) values (?, ?)').bind(a.id, a.url))])
    return apps
  } catch {
    return (await env.DB.prepare('select id, url from targets').all()).results
  }
}

/** Up: any answer that is not a server error, within ten seconds. Redirects count as answers. */
async function answers(url) {
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': 'bms-uptime' }, signal: AbortSignal.timeout(10_000) })
    return res.status < 500
  } catch {
    return false
  }
}

async function checkAll(env) {
  await ensureSchema(env)
  const apps = await appTargets(env)

  // With more apps than one run may check, each run takes the next slice, so all are seen in turn.
  const room = MAX_CHECKS - 2
  const run = (await env.DB.prepare("select value from meta where key = 'run'").first())?.value ?? 0
  const start = apps.length > room ? (run * room) % apps.length : 0
  const slice = apps.length > room ? [...apps, ...apps].slice(start, start + room) : apps

  const platform = [
    { id: 'studio', url: `${env.STUDIO_URL}/api/health`, name: 'The studio' },
    { id: 'site', url: env.SITE_URL, name: 'The website' },
  ]
  const results = await Promise.all([...platform, ...slice].map(async (t) => ({ ...t, up: await answers(t.url) })))

  const day = dayOf(Date.now())
  await env.DB.batch([
    ...results.map((r) =>
      env.DB.prepare('insert into daily (target, day, up, total) values (?, ?, ?, 1) on conflict (target, day) do update set up = up + excluded.up, total = total + 1').bind(
        r.id,
        day,
        r.up ? 1 : 0,
      ),
    ),
    env.DB.prepare("insert into meta (key, value) values ('run', ?) on conflict (key) do update set value = excluded.value").bind(run + 1),
  ])

  // The edge is down when most apps fail at once; one app failing is that app's own business.
  const checkedApps = results.slice(platform.length)
  const failing = checkedApps.filter((r) => !r.up).length
  const watched = [
    ...results.slice(0, platform.length),
    ...(checkedApps.length >= 2 ? [{ id: 'edge', name: 'Client apps', up: failing * 2 <= checkedApps.length }] : []),
  ]
  for (const w of watched) await follow(env, w)
}

/** Count misses in a row; tell the team once on the way down and once on the way back. */
async function follow(env, { id, name, up }) {
  const state = (await env.DB.prepare('select misses, alerted from state where target = ?').bind(id).first()) ?? { misses: 0, alerted: 0 }
  const misses = up ? 0 : state.misses + 1
  let alerted = state.alerted
  if (!up && misses >= DOWN_AFTER && !alerted) {
    await tell(env, `BMS problem: ${name} ${name === 'Client apps' ? 'are' : 'is'} not answering (checked from Cloudflare).`)
    alerted = 1
  } else if (up && alerted) {
    await tell(env, `BMS fixed: ${name} ${name === 'Client apps' ? 'are' : 'is'} answering again.`)
    alerted = 0
  }
  await env.DB.prepare('insert into state (target, misses, alerted) values (?, ?, ?) on conflict (target) do update set misses = excluded.misses, alerted = excluded.alerted')
    .bind(id, misses, alerted)
    .run()
}

async function tell(env, text) {
  console.log(text)
  const sending = []
  if (env.ALERT_PHONE && env.BULKSMS_TOKEN) {
    sending.push(
      fetch('https://api.bulksms.com/v1/messages', {
        method: 'POST',
        headers: { authorization: `Basic ${btoa(env.BULKSMS_TOKEN)}`, 'content-type': 'application/json' },
        body: JSON.stringify({ to: env.ALERT_PHONE, body: text }),
      }),
    )
  }
  if (env.ALERT_EMAIL && env.RESEND_KEY) {
    sending.push(
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM, to: env.ALERT_EMAIL, subject: text, text }),
      }),
    )
  }
  const sent = await Promise.allSettled(sending)
  for (const s of sent) if (s.status === 'rejected' || !s.value.ok) console.error('an alert was not sent', s.reason ?? s.value.status)
}
