import type { Kube, Resource } from './kube'

/**
 * Build sandboxes. Each run of the builder gets a Job of its own in one closed-off namespace:
 * a fixed-size pod that can reach the platform's run API, the model proxy, the package mirror
 * and PgBouncer, and nothing else.
 */

export const SANDBOX_NAMESPACE = 'bmslab-sandbox'

/** The namespace and its guards. Safe to apply at every start. */
export function sandboxNamespaceResources(platformNamespace: string): Resource[] {
  const meta = (name: string) => ({ name, namespace: SANDBOX_NAMESPACE })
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
      metadata: { name: SANDBOX_NAMESPACE, labels: { 'pod-security.kubernetes.io/enforce': 'restricted' } },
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
        policyTypes: ['Egress'],
        egress: [
          // Events, transcripts and code, with the run's own token.
          inPlatform('api', 3001),
          // The model, through the proxy that adds the key.
          inPlatform('gateway', 3002),
          // The only package registry a sandbox can reach.
          inPlatform('verdaccio', 4873),
          // The app's Test database, read only, for Plan mode.
          inPlatform('pgbouncer', 6432),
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

const APP_LABEL = 'bmslab.co.za/app'

export type Sandbox = {
  /** Unique per launch, such as run-3f2a9c1b-2. */
  name: string
  /** The app being built, so its sandboxes can be found when the app is deleted. */
  appId: string
  image: string
  /** Postgres for the scratch databases the build gates create and drop. */
  scratchImage: string
  /** What the runner needs to know: where the platform is and its token for this run. */
  env: Record<string, string>
  /** The longest a sandbox may live, in seconds. */
  deadlineSeconds: number
}

const SCRATCH_PASSWORD = 'scratch'

/**
 * One sandbox. Requests equal limits, so it is never squeezed or evicted mid-build; a server's
 * size only decides how many run at once.
 */
export function sandboxJob(s: Sandbox): Resource {
  const hardened = { allowPrivilegeEscalation: false, capabilities: { drop: ['ALL'] } }
  return {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: { name: s.name, namespace: SANDBOX_NAMESPACE, labels: { [APP_LABEL]: s.appId } },
    spec: {
      // An attempt that dies is reported as failed; the run service decides what happens next.
      backoffLimit: 0,
      activeDeadlineSeconds: s.deadlineSeconds,
      ttlSecondsAfterFinished: 600,
      template: {
        metadata: { labels: { app: 'sandbox' } },
        spec: {
          restartPolicy: 'Never',
          // gVisor in production; the normal runtime on a local cluster.
          runtimeClassName: 'sandboxed',
          nodeSelector: { 'bmslab.co.za/sandbox': 'true' },
          automountServiceAccountToken: false,
          enableServiceLinks: false,
          terminationGracePeriodSeconds: 10,
          securityContext: { runAsNonRoot: true, seccompProfile: { type: 'RuntimeDefault' } },
          // A sidecar: it starts before the runner and is stopped when the runner exits.
          initContainers: [
            {
              name: 'scratch-db',
              image: s.scratchImage,
              restartPolicy: 'Always',
              args: ['-c', 'fsync=off', '-c', 'listen_addresses=127.0.0.1'],
              env: [
                { name: 'POSTGRES_PASSWORD', value: SCRATCH_PASSWORD },
                { name: 'PGDATA', value: '/var/lib/postgresql/data/pgdata' },
              ],
              securityContext: { ...hardened, runAsUser: 999, runAsGroup: 999 },
              startupProbe: { exec: { command: ['pg_isready', '-h', '127.0.0.1', '-U', 'postgres'] }, periodSeconds: 1, failureThreshold: 60 },
              resources: {
                requests: { cpu: '100m', memory: '256Mi', 'ephemeral-storage': '1Gi' },
                limits: { cpu: '1', memory: '512Mi', 'ephemeral-storage': '1Gi' },
              },
              volumeMounts: [
                { name: 'scratch', mountPath: '/var/lib/postgresql/data' },
                { name: 'scratch-run', mountPath: '/var/run/postgresql' },
              ],
            },
          ],
          containers: [
            {
              name: 'runner',
              image: s.image,
              env: [
                ...Object.entries(s.env).map(([name, value]) => ({ name, value })),
                { name: 'SCRATCH_DATABASE_URL', value: `postgres://postgres:${SCRATCH_PASSWORD}@127.0.0.1:5432/postgres` },
              ],
              securityContext: { ...hardened, runAsUser: 1000, runAsGroup: 1000 },
              resources: {
                requests: { cpu: '2', memory: '4Gi', 'ephemeral-storage': '10Gi' },
                limits: { cpu: '2', memory: '4Gi', 'ephemeral-storage': '10Gi' },
              },
            },
          ],
          volumes: [
            { name: 'scratch', emptyDir: { sizeLimit: '1Gi' } },
            { name: 'scratch-run', emptyDir: {} },
          ],
        },
      },
    },
  }
}

type JobStatus = { status?: { succeeded?: number; failed?: number; active?: number } }

const jobRef = (name: string) => ({ apiVersion: 'batch/v1', kind: 'Job', metadata: { name, namespace: SANDBOX_NAMESPACE } })

/** Stop a sandbox and remove it. Does nothing if it is already gone. */
export const removeSandbox = (kube: Kube, name: string) => kube.delete(jobRef(name))

/** Stop and remove every sandbox working on an app. */
export const removeAppSandboxes = (kube: Kube, appId: string) => kube.deleteLabelled({ apiVersion: 'batch/v1', kind: 'Job' }, SANDBOX_NAMESPACE, APP_LABEL, appId)

/** Whether a sandbox is still going. A Job that is gone counts as ended. */
export async function sandboxState(kube: Kube, name: string): Promise<'running' | 'ended'> {
  const job = await kube.get<JobStatus>(jobRef(name))
  if (!job) return 'ended'
  return job.status?.succeeded || job.status?.failed ? 'ended' : 'running'
}
