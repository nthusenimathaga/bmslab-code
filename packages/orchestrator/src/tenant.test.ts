import { describe, expect, it } from 'vitest'
import { namespaceResources, workloadResources } from './tenant'

/** Read a nested value by path, such as spec.hard.pods or spec.egress.0.ports. */
const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((v, key) => (v as Record<string, unknown> | undefined)?.[key], value)

describe('namespaceResources', () => {
  const resources = namespaceResources('abc123', 'bmslab')
  const find = (kind: string, name?: string) =>
    resources.find((r) => r.kind === kind && (!name || r.metadata.name === name))

  it('puts the app in its own namespace that refuses privileged pods', () => {
    const namespace = find('Namespace')
    expect(namespace?.metadata.name).toBe('app-abc123')
    expect(namespace?.metadata.labels?.['pod-security.kubernetes.io/enforce']).toBe('restricted')
  })

  it('denies all traffic by default, in and out', () => {
    expect(find('NetworkPolicy', 'default-deny')?.spec).toEqual({ podSelector: {}, policyTypes: ['Ingress', 'Egress'] })
  })

  it('lets in only the edge, and lets out only PgBouncer, the gateway and DNS', () => {
    const allow = find('NetworkPolicy', 'allow-platform')
    expect(at(allow, 'spec.ingress')).toHaveLength(1)
    expect(at(allow, 'spec.ingress.0.from.0.podSelector.matchLabels')).toEqual({ app: 'caddy' })
    expect(at(allow, 'spec.egress')).toHaveLength(3)
    const out = [0, 1, 2].map((i) => [
      at(allow, `spec.egress.${i}.to.0.podSelector.matchLabels`),
      at(allow, `spec.egress.${i}.ports.0.port`),
    ])
    expect(out).toEqual([
      [{ app: 'pgbouncer' }, 6432],
      [{ app: 'gateway' }, 3002],
      [{ 'k8s-app': 'kube-dns' }, 53],
    ])
  })

  it('caps what the namespace can use', () => {
    expect(at(find('ResourceQuota'), 'spec.hard.pods')).toBe('4')
  })
})

describe('workloadResources', () => {
  const [deployment, service, alias] = workloadResources({
    appId: 'abc123',
    slug: 'salon',
    env: 'test',
    version: 3,
    image: 'bmslab/app-runner:dev',
    platformNamespace: 'bmslab',
  })
  const pod = at(deployment, 'spec.template.spec')
  const container = at(pod, 'containers.0')

  it('runs the pod sandboxed, as a non-root user, on a read-only filesystem', () => {
    expect(at(pod, 'runtimeClassName')).toBe('sandboxed')
    expect(at(pod, 'securityContext.runAsNonRoot')).toBe(true)
    expect(at(pod, 'automountServiceAccountToken')).toBe(false)
    expect(at(container, 'securityContext')).toEqual({
      allowPrivilegeEscalation: false,
      readOnlyRootFilesystem: true,
      capabilities: { drop: ['ALL'] },
    })
  })

  it('gives the pod its version and its settings, and a fixed size', () => {
    expect(at(container, 'env')).toContainEqual({ name: 'BUNDLE_VERSION', value: '3' })
    expect(at(container, 'envFrom')).toEqual([{ secretRef: { name: 'test-settings' } }])
    expect(at(container, 'resources.limits')).toMatchObject({ cpu: '1', memory: '512Mi' })
    expect(at(pod, 'nodeSelector')).toEqual({ 'bmslab.co.za/sandbox': 'true' })
  })

  it('names the Test pod so the edge can find it by the app’s address', () => {
    expect(service?.metadata).toMatchObject({ name: 'test', namespace: 'app-abc123' })
    expect(alias?.metadata).toMatchObject({ name: 'preview-salon', namespace: 'bmslab' })
    expect(at(alias, 'spec.externalName')).toBe('test.app-abc123.svc.cluster.local')
  })
})

describe('a Live workload', () => {
  const live = { appId: 'abc123', slug: 'salon', env: 'live' as const, version: 3, image: 'bmslab/app-runner:dev', platformNamespace: 'bmslab' }

  it('carries the labels Sablier finds it by, so it can sleep and be woken', () => {
    const resources = workloadResources(live)
    expect(resources).toHaveLength(2)
    expect(resources[0]?.metadata.labels).toEqual({ app: 'live', 'sablierapp.dev/enable': 'true', 'sablierapp.dev/group': 'app-abc123' })
    // The pod's own labels stay as they were: the Service selects on them.
    expect(at(resources[0], 'spec.template.metadata.labels')).toEqual({ app: 'live' })
  })

  it('is left alone by Sablier while the owner has it paused', () => {
    const [deployment] = workloadResources({ ...live, stopped: true })
    expect(deployment?.metadata.labels).toEqual({ app: 'live' })
    expect(at(deployment, 'spec.replicas')).toBe(0)
  })

  it('starts a fresh pod when asked to, by changing the pod’s description', () => {
    const [deployment] = workloadResources({ ...live, restart: '2026-11-11T12:00:00Z' })
    expect(at(deployment, 'spec.template.metadata.annotations')).toEqual({ 'bmslab.co.za/restart': '2026-11-11T12:00:00Z' })
  })
})
