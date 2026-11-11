import { readFile } from 'node:fs/promises'

const SERVICE_ACCOUNT = '/var/run/secrets/kubernetes.io/serviceaccount'

export type Resource = {
  apiVersion: string
  kind: string
  metadata: { name: string; namespace?: string; labels?: Record<string, string> }
  [key: string]: unknown
}

type Ref = Pick<Resource, 'apiVersion' | 'kind'> & { metadata: { name: string; namespace?: string } }

const plurals: Record<string, string> = {
  Namespace: 'namespaces',
  ResourceQuota: 'resourcequotas',
  LimitRange: 'limitranges',
  NetworkPolicy: 'networkpolicies',
  Secret: 'secrets',
  Service: 'services',
  Deployment: 'deployments',
  Job: 'jobs',
}

function pathOf(ref: Ref): string {
  const plural = plurals[ref.kind]
  if (!plural) throw new Error(`Kubernetes kind ${ref.kind} is not one the platform manages`)
  const root = ref.apiVersion.includes('/') ? `/apis/${ref.apiVersion}` : `/api/${ref.apiVersion}`
  const namespace = ref.metadata.namespace ? `/namespaces/${ref.metadata.namespace}` : ''
  return `${root}${namespace}/${plural}/${ref.metadata.name}`
}

/**
 * The Kubernetes API, as the platform's own service account. Only the few calls the
 * platform needs: apply a resource, read one, delete one.
 *
 * The pod sets NODE_EXTRA_CA_CERTS to the cluster's certificate authority, so plain fetch trusts the API server.
 */
export class Kube {
  constructor(
    private readonly baseUrl = 'https://kubernetes.default.svc',
    private readonly tokenFile = `${SERVICE_ACCOUNT}/token`,
  ) {}

  private async call(method: string, path: string, body?: unknown, contentType = 'application/json') {
    // Read every time: Kubernetes replaces the token file as tokens expire.
    const token = (await readFile(this.tokenFile, 'utf8')).trim()
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': contentType }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`Kubernetes ${method} ${path} failed: ${res.status} ${await res.text()}`)
    return (await res.json()) as Record<string, unknown>
  }

  /** Create the resource, or bring an existing one in line with this description. Safe to repeat. */
  async apply(resource: Resource) {
    // Server-side apply; JSON is valid YAML.
    const applied = await this.call(
      'PATCH',
      `${pathOf(resource)}?fieldManager=bmslab&force=true`,
      resource,
      'application/apply-patch+yaml',
    )
    if (!applied) throw new Error(`Kubernetes has no place for ${resource.kind} ${resource.metadata.name}`)
  }

  async get<T = Record<string, unknown>>(ref: Ref): Promise<T | null> {
    return (await this.call('GET', pathOf(ref))) as T | null
  }

  /** Delete every resource of one kind in a namespace that carries a label, with whatever they own. */
  async deleteLabelled(kind: Pick<Resource, 'apiVersion' | 'kind'>, namespace: string, label: string, value: string) {
    const collection = pathOf({ ...kind, metadata: { name: '', namespace } }).replace(/\/$/, '')
    await this.call('DELETE', `${collection}?labelSelector=${encodeURIComponent(`${label}=${value}`)}&propagationPolicy=Background`)
  }

  /** Delete the resource and whatever it owns, such as a Job's pod. Does nothing if it is already gone. */
  async delete(ref: Ref) {
    await this.call('DELETE', `${pathOf(ref)}?propagationPolicy=Background`)
  }
}
