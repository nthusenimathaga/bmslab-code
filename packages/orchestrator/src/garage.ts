/** Client for Garage's admin API (v2). Every call is safe to repeat. */
export class GarageAdmin {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T | null> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`Garage ${method} ${path} failed: ${res.status} ${await res.text()}`)
    const text = await res.text()
    return text ? (JSON.parse(text) as T) : ({} as T)
  }

  /** A new node stores nothing until it has a role in the layout. Give this single node one. */
  async ensureLayout(capacityBytes: number) {
    const layout = await this.call<{ version: number; roles: unknown[] }>('GET', '/v2/GetClusterLayout')
    if (!layout) throw new Error('Garage returned no layout')
    if (layout.roles.length > 0) return
    const status = await this.call<{ nodes: { id: string }[] }>('GET', '/v2/GetClusterStatus')
    const node = status?.nodes[0]
    if (!node) throw new Error('Garage reports no nodes')
    await this.call('POST', '/v2/UpdateClusterLayout', {
      roles: [{ id: node.id, zone: 'dc1', capacity: capacityBytes, tags: [] }],
    })
    await this.call('POST', '/v2/ApplyClusterLayout', { version: layout.version + 1 })
  }

  async ensureBucket(alias: string): Promise<string> {
    const query = `?globalAlias=${encodeURIComponent(alias)}`
    const found = await this.call<{ id: string }>('GET', `/v2/GetBucketInfo${query}`).catch(() => null)
    if (found) return found.id
    const created = await this.call<{ id: string }>('POST', '/v2/CreateBucket', { globalAlias: alias })
    if (!created) throw new Error(`Garage did not create bucket ${alias}`)
    return created.id
  }

  /** The id of every bucket. */
  async listBuckets(): Promise<string[]> {
    const buckets = await this.call<{ id: string }[]>('GET', '/v2/ListBuckets')
    return (buckets ?? []).map((b) => b.id)
  }

  /** Register a key whose ID and secret we already hold, so no secret has to be read back. */
  async ensureKey(key: { accessKeyId: string; secretAccessKey: string; name: string }) {
    const query = `?id=${encodeURIComponent(key.accessKeyId)}`
    const found = await this.call('GET', `/v2/GetKeyInfo${query}`).catch(() => null)
    if (!found) await this.call('POST', '/v2/ImportKey', key)
  }

  async allow(
    bucketId: string,
    accessKeyId: string,
    permissions: { read?: boolean; write?: boolean; owner?: boolean },
  ) {
    await this.call('POST', '/v2/AllowBucketKey', { bucketId, accessKeyId, permissions })
  }

  /** Cap how much a bucket may hold. Garage refuses writes past either limit. */
  async setQuota(bucketId: string, quota: { maxBytes: number; maxObjects: number }) {
    await this.call('POST', `/v2/UpdateBucket?id=${encodeURIComponent(bucketId)}`, {
      quotas: { maxSize: quota.maxBytes, maxObjects: quota.maxObjects },
    })
  }

  /** How many bytes a bucket holds now, or null when there is no such bucket. */
  async bucketBytes(alias: string): Promise<number | null> {
    const found = await this.call<{ bytes: number }>('GET', `/v2/GetBucketInfo?globalAlias=${encodeURIComponent(alias)}`)
    return found ? found.bytes : null
  }

  /** Cap how much a bucket may hold, found by its name. */
  async setQuotaByAlias(alias: string, quota: { maxBytes: number; maxObjects: number }) {
    const found = await this.call<{ id: string }>('GET', `/v2/GetBucketInfo?globalAlias=${encodeURIComponent(alias)}`)
    if (found) await this.setQuota(found.id, quota)
  }

  /** Let Garage's web endpoint serve a bucket's files to anyone who can reach that endpoint. */
  async serveAsWebsite(bucketId: string) {
    await this.call('POST', `/v2/UpdateBucket?id=${encodeURIComponent(bucketId)}`, {
      websiteAccess: { enabled: true, indexDocument: 'index.html' },
    })
  }

  /** Remove a bucket, which must already be empty, and report whether it existed. */
  async deleteBucket(alias: string) {
    const found = await this.call<{ id: string }>('GET', `/v2/GetBucketInfo?globalAlias=${encodeURIComponent(alias)}`).catch(
      () => null,
    )
    if (found) await this.call('POST', `/v2/DeleteBucket?id=${encodeURIComponent(found.id)}`)
  }

  async deleteKey(accessKeyId: string) {
    await this.call('POST', `/v2/DeleteKey?id=${encodeURIComponent(accessKeyId)}`).catch(() => null)
  }
}
