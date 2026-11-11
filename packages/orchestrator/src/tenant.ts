import type { Kube, Resource } from './kube'

/**
 * What an app looks like in Kubernetes: its own namespace, closed off by default,
 * with one small pod per environment.
 */

export type Env = 'test' | 'live'

export const namespaceOf = (appId: string) => `app-${appId}`

const APP_PORT = 8080

// Fixed sizes: a server's size decides how many pods run at once, never how big one is.
const podSize = {
  test: { requests: { cpu: '250m', memory: '256Mi' }, limits: { cpu: '1', memory: '512Mi' } },
  live: { requests: { cpu: '100m', memory: '128Mi' }, limits: { cpu: '500m', memory: '384Mi' } },
}

// Test pods run beside the build sandboxes; live pods run on the runtime node.
const nodeRole = { test: 'sandbox', live: 'runtime' }

/** The namespace and its guards: what an app may use and who it may talk to. */
export function namespaceResources(appId: string, platformNamespace: string): Resource[] {
  const namespace = namespaceOf(appId)
  const meta = (name: string) => ({ name, namespace })
  const inPlatform = (app: string, port: number) => ({
    to: [
      {
        namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': platformNamespace } },
        podSelector: { matchLabels: { app } },
      },
    ],
    ports: [{ protocol: 'TCP', port }],
  })

  return [
    {
      apiVersion: 'v1',
      kind: 'Namespace',
      metadata: {
        name: namespace,
        labels: {
          'bmslab.co.za/tenant': 'true',
          'bmslab.co.za/app': appId,
          // Kubernetes itself refuses pods that run as root or ask for extra privileges.
          'pod-security.kubernetes.io/enforce': 'restricted',
        },
      },
    },
    {
      apiVersion: 'v1',
      kind: 'ResourceQuota',
      metadata: meta('quota'),
      // Room for a Test pod, a Live pod and a second Live pod during a rollout.
      spec: {
        hard: {
          pods: '4',
          'requests.cpu': '1',
          'requests.memory': '1Gi',
          'limits.cpu': '4',
          'limits.memory': '2Gi',
          'requests.ephemeral-storage': '4Gi',
          'limits.ephemeral-storage': '4Gi',
        },
      },
    },
    {
      apiVersion: 'v1',
      kind: 'LimitRange',
      metadata: meta('limits'),
      spec: {
        limits: [
          {
            type: 'Container',
            defaultRequest: { cpu: '100m', memory: '128Mi', 'ephemeral-storage': '1Gi' },
            default: { cpu: '500m', memory: '384Mi', 'ephemeral-storage': '1Gi' },
          },
        ],
      },
    },
    {
      apiVersion: 'networking.k8s.io/v1',
      kind: 'NetworkPolicy',
      metadata: meta('default-deny'),
      spec: { podSelector: {}, policyTypes: ['Ingress', 'Egress'] },
    },
    {
      apiVersion: 'networking.k8s.io/v1',
      kind: 'NetworkPolicy',
      metadata: meta('allow-platform'),
      spec: {
        podSelector: {},
        policyTypes: ['Ingress', 'Egress'],
        // In: the edge, and the gateway, which tells the app about confirmed payments and replies.
        ingress: [
          {
            from: ['caddy', 'gateway'].map((app) => ({
              namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': platformNamespace } },
              podSelector: { matchLabels: { app } },
            })),
            ports: [{ protocol: 'TCP', port: APP_PORT }],
          },
        ],
        // Out: its database through PgBouncer, the capability gateway, and name lookups.
        egress: [
          inPlatform('pgbouncer', 6432),
          inPlatform('gateway', 3002),
          {
            to: [
              {
                namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'kube-system' } },
                podSelector: { matchLabels: { 'k8s-app': 'kube-dns' } },
              },
            ],
            ports: [
              { protocol: 'UDP', port: 53 },
              { protocol: 'TCP', port: 53 },
            ],
          },
        ],
      },
    },
  ]
}

export type Workload = {
  appId: string
  slug: string
  env: Env
  /** The bundle version to run. */
  version: number
  /** The app runner image. */
  image: string
  platformNamespace: string
  /** True while the owner has the app paused: everything stays in place, with no pod. */
  stopped?: boolean
  /** Changing this starts a fresh pod on the same version, which is how a pod picks up new settings. */
  restart?: string
}

/** The Secret holding an environment's settings. Its values reach the pod as environment variables. */
export function settingsSecret(appId: string, env: Env, settings: Record<string, string>): Resource {
  return {
    apiVersion: 'v1',
    kind: 'Secret',
    metadata: { name: `${env}-settings`, namespace: namespaceOf(appId) },
    stringData: settings,
  }
}

/** One environment's pod and its Service, and for Test the name the edge finds it by. Live's route names its Service outright. */
export function workloadResources(w: Workload): Resource[] {
  const namespace = namespaceOf(w.appId)
  const labels = { app: w.env }
  return [
    {
      apiVersion: 'apps/v1',
      kind: 'Deployment',
      // A Live pod sleeps when nobody has called it for a while and wakes on the next call:
      // Sablier, which the edge asks before it passes a request on, finds it by these labels.
      metadata: { name: w.env, namespace, labels: w.env === 'live' && !w.stopped ? { ...labels, ...sleeps(w.appId) } : labels },
      spec: {
        replicas: w.stopped ? 0 : 1,
        selector: { matchLabels: labels },
        template: {
          metadata: { labels, ...(w.restart && { annotations: { 'bmslab.co.za/restart': w.restart } }) },
          spec: {
            // gVisor in production; the normal runtime on a local cluster.
            runtimeClassName: 'sandboxed',
            nodeSelector: { [`bmslab.co.za/${nodeRole[w.env]}`]: 'true' },
            automountServiceAccountToken: false,
            enableServiceLinks: false,
            terminationGracePeriodSeconds: 15,
            securityContext: { runAsNonRoot: true, runAsUser: 1000, seccompProfile: { type: 'RuntimeDefault' } },
            containers: [
              {
                name: 'app',
                image: w.image,
                env: [
                  { name: 'PORT', value: String(APP_PORT) },
                  { name: 'BUNDLE_VERSION', value: String(w.version) },
                ],
                envFrom: [{ secretRef: { name: `${w.env}-settings` } }],
                ports: [{ containerPort: APP_PORT }],
                readinessProbe: { httpGet: { path: '/healthz', port: APP_PORT }, periodSeconds: 2 },
                // When a pod is replaced, keep it serving for a moment while the cluster stops
                // sending it requests, so no visitor meets a closed door during a new version.
                lifecycle: { preStop: { sleep: { seconds: 5 } } },
                livenessProbe: { httpGet: { path: '/healthz', port: APP_PORT }, periodSeconds: 20 },
                resources: {
                  requests: { ...podSize[w.env].requests, 'ephemeral-storage': '1Gi' },
                  limits: { ...podSize[w.env].limits, 'ephemeral-storage': '1Gi' },
                },
                securityContext: {
                  allowPrivilegeEscalation: false,
                  readOnlyRootFilesystem: true,
                  capabilities: { drop: ['ALL'] },
                },
                // The bundle is unpacked here; nothing else on the filesystem can be written.
                volumeMounts: [{ name: 'tmp', mountPath: '/tmp' }],
              },
            ],
            volumes: [{ name: 'tmp', emptyDir: { sizeLimit: '1Gi' } }],
          },
        },
      },
    },
    {
      apiVersion: 'v1',
      kind: 'Service',
      metadata: { name: w.env, namespace, labels },
      spec: { selector: labels, ports: [{ port: APP_PORT }] },
    },
    ...(w.env === 'test' ? [edgeAlias(w)] : []),
  ]
}

/** The name the edge gives Sablier for an app's Live pod. */
export const sleepGroup = (appId: string) => `app-${appId}`
const sleeps = (appId: string) => ({ 'sablierapp.dev/enable': 'true', 'sablierapp.dev/group': sleepGroup(appId) })

/** Where the edge reaches an app's Live pod. */
export const liveUpstream = (appId: string) => `live.${namespaceOf(appId)}.svc.cluster.local:${APP_PORT}`

/**
 * A name in the platform namespace that points at the app's Test Service, so the edge can route
 * salon.preview.<domain> to preview-salon without knowing the app's ID.
 */
function edgeAlias(w: Pick<Workload, 'appId' | 'slug' | 'platformNamespace'>): Resource {
  return {
    apiVersion: 'v1',
    kind: 'Service',
    metadata: { name: `preview-${w.slug}`, namespace: w.platformNamespace, labels: { 'bmslab.co.za/app': w.appId } },
    spec: { type: 'ExternalName', externalName: `test.${namespaceOf(w.appId)}.svc.cluster.local` },
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type DeploymentStatus = {
  metadata: { generation: number }
  status?: { observedGeneration?: number; updatedReplicas?: number; availableReplicas?: number; replicas?: number }
}

/** Start (or replace) an environment's pod and wait until the new one answers its health check. */
export async function runWorkload(kube: Kube, w: Workload, timeoutMs = 180_000) {
  const resources = workloadResources(w)
  for (const resource of resources) await kube.apply(resource)
  if (w.stopped) return

  const deployment = resources[0]!
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const now = await kube.get<DeploymentStatus>(deployment)
    const s = now?.status
    const rolledOut =
      now &&
      s &&
      (s.observedGeneration ?? 0) >= now.metadata.generation &&
      s.updatedReplicas === 1 &&
      s.availableReplicas === 1 &&
      s.replicas === 1
    if (rolledOut) return
    await sleep(1000)
  }
  throw new Error(`The ${w.env} pod of app ${w.appId} did not become ready in ${timeoutMs / 1000}s`)
}

/**
 * Watch a pod that has just taken over for a little while. False if it stops answering its
 * health check in that time, which is what a version that crashes under real use does.
 */
export async function staysUp(kube: Kube, appId: string, env: Env, forMs: number) {
  const deployment = { apiVersion: 'apps/v1', kind: 'Deployment', metadata: { name: env, namespace: namespaceOf(appId) } }
  for (const until = Date.now() + forMs; Date.now() < until; await sleep(2000)) {
    const now = await kube.get<DeploymentStatus & { spec?: { replicas?: number } }>(deployment)
    // Asleep is not down: nobody called it, so it was stopped on purpose.
    if (now?.spec?.replicas === 0) return true
    if (!now?.status?.availableReplicas) return false
  }
  return true
}

/** Whether an environment's pod is up: running, starting, or stopped (paused, asleep, or never started). */
export async function workloadState(kube: Kube, appId: string, env: Env): Promise<'running' | 'starting' | 'stopped'> {
  const now = await kube.get<DeploymentStatus & { spec?: { replicas?: number } }>({
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: { name: env, namespace: namespaceOf(appId) },
  })
  if (!now || now.spec?.replicas === 0) return 'stopped'
  return now.status?.availableReplicas ? 'running' : 'starting'
}

/** Remove everything the app has in Kubernetes and wait until the namespace is gone. */
export async function deleteTenant(kube: Kube, app: { appId: string; slug: string; platformNamespace: string }) {
  await kube.delete(edgeAlias(app))
  const namespace = { apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespaceOf(app.appId) } }
  await kube.delete(namespace)
  for (let i = 0; i < 120 && (await kube.get(namespace)); i++) await sleep(1000)
}
