import { gateway } from './gateway'

export type StoredObject = { key: string; size: number; lastModified: string }

const path = (key: string) => `/v1/storage/${key.split('/').map(encodeURIComponent).join('/')}`

/** Files in the app's own bucket. Keys look like paths: receipts/2026/11/inv-0042.pdf. */
export const storage = {
  async put(key: string, body: Uint8Array | string, options: { contentType?: string } = {}): Promise<void> {
    await gateway('PUT', path(key), { raw: body, contentType: options.contentType ?? 'application/octet-stream' })
  },

  /** The file, or null when there is none under that key. */
  async get(key: string): Promise<{ body: Uint8Array; contentType: string } | null> {
    const res = await gateway('GET', path(key))
    if (res.status === 404) return null
    return {
      body: new Uint8Array(await res.arrayBuffer()),
      contentType: res.headers.get('content-type') ?? 'application/octet-stream',
    }
  },

  async delete(key: string): Promise<void> {
    await gateway('DELETE', path(key))
  },

  async list(prefix = ''): Promise<StoredObject[]> {
    const res = await gateway('GET', `/v1/storage?prefix=${encodeURIComponent(prefix)}`)
    return ((await res.json()) as { objects: StoredObject[] }).objects
  },
}
