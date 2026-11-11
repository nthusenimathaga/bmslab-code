import { describe, expect, it } from 'vitest'
import { HOSTNAME, renderCaddyfile, type Route } from './service'

const base = `*.apps.test {\n\t# <apps>\n\thandle {\n\t\timport platform_page\n\t}\n}\n\n# <domains>\n`
const render = (routes: Route[]) => renderCaddyfile(base, routes, 'apps.test')

describe('the edge’s routes', () => {
  it('gives a live app a route under the apps domain', () => {
    const text = render([{ host: 'salon.apps.test', appId: 'abc123', kind: 'app', version: 7 }])
    expect(text).toContain('@app0 host salon.apps.test')
    expect(text).toContain('import live_app abc123 7')
  })

  it('leaves a paused app’s own address to the platform’s page', () => {
    expect(render([{ host: 'salon.apps.test', appId: 'abc123', kind: 'page' }])).toBe(base.replace('# <apps>', '').replace('# <domains>', ''))
  })

  it('makes a client’s domain a site of its own, and sends other addresses to the primary one', () => {
    const text = render([
      { host: 'salon.apps.test', appId: 'abc123', kind: 'redirect', to: 'book.lerato.co.za' },
      { host: 'book.lerato.co.za', appId: 'abc123', kind: 'app', version: 3 },
      { host: 'www.lerato.co.za', appId: 'abc123', kind: 'page' },
    ])
    expect(text).toContain('redir https://book.lerato.co.za{uri} 308')
    expect(text).toContain('book.lerato.co.za {\n\timport client_site\n\timport live_app abc123 3\n}')
    expect(text).toContain('www.lerato.co.za {\n\timport client_site\n\timport platform_page\n}')
  })

  it('writes nothing that is not a plain hostname or id into the config', () => {
    const text = render([
      { host: 'bad host {env.SECRET}', appId: 'abc123', kind: 'app', version: 1 },
      { host: 'ok.apps.test', appId: 'abc; respond', kind: 'app', version: 1 },
      { host: 'two.apps.test', appId: 'abc123', kind: 'redirect', to: 'evil.com{uri}\n}' },
    ])
    expect(text).not.toMatch(/SECRET|respond|evil/)
  })

  it('refuses a Caddyfile with no place for the routes', () => {
    expect(() => renderCaddyfile('example.com {\n}\n', [], 'apps.test')).toThrow(/no place/)
  })

  it('knows a hostname from anything else', () => {
    for (const host of ['book.leratohair.co.za', 'leratohair.co.za', 'a-b.example.com', 'salon.apps.localhost']) expect(HOSTNAME.test(host)).toBe(true)
    for (const host of ['localhost', 'Book.example.com', '-a.example.com', 'a..b.com', 'a b.com', 'a.com/', 'a.com:443', '*.example.com']) expect(HOSTNAME.test(host)).toBe(false)
  })
})
