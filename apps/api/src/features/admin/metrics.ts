import type { NodeState } from '@bms/shared/admin'
import type { FastifyBaseLogger } from 'fastify'

/**
 * What the admin overview shows about each server, read from VictoriaMetrics: how busy its
 * CPU and memory are (from the node exporter on every node) and whether Kubernetes counts it
 * as ready and what it is for (from kube-state-metrics).
 */

type Sample = { metric: Record<string, string>; value: [number, string] }

/** The node labels the manifests schedule by, and what each means on the overview. */
const ROLES: [string, string][] = [
  ['platform', 'Studio, API'],
  ['runtime', 'Client apps'],
  ['data', 'Postgres, storage'],
  ['sandbox', 'Builds'],
  ['edge', 'Edge'],
]

export function createMetrics(url: string, log: FastifyBaseLogger) {
  async function query(promql: string): Promise<Sample[]> {
    const res = await fetch(`${url}/api/v1/query?query=${encodeURIComponent(promql)}`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`metrics answered ${res.status}`)
    return ((await res.json()) as { data: { result: Sample[] } }).data.result
  }

  return {
    /** Every node, or null when the metrics cannot be read. */
    async nodes(): Promise<NodeState[] | null> {
      try {
        // The node exporter reports its node's own name; it joins the two sources.
        const named = (metric: string) => `${metric} * on (instance) group_left (nodename) node_uname_info`
        const [labels, ready, cpu, memory] = await Promise.all([
          query('kube_node_labels'),
          query('kube_node_status_condition{condition="Ready",status="true"}'),
          query(named('(1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))')),
          query(named('(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)')),
        ])
        const share = (samples: Sample[], node: string) => {
          const sample = samples.find((s) => s.metric.nodename === node)
          return sample ? Math.min(1, Math.max(0, Number(sample.value[1]))) : null
        }
        return labels
          .map(({ metric }) => ({
            name: metric.node!,
            roles: ROLES.filter(([label]) => metric[`label_bmslab_co_za_${label}`] === 'true').map(([, means]) => means).join(' · ') || 'No role',
            cpu: share(cpu, metric.node!),
            memory: share(memory, metric.node!),
            ready: ready.some((s) => s.metric.node === metric.node && s.value[1] === '1'),
          }))
          .sort((a, b) => a.name.localeCompare(b.name))
      } catch (err) {
        log.warn({ err }, 'the metrics could not be read')
        return null
      }
    },

    /** How full each node's main disk is, 0 to 1, or null when the metrics cannot be read. */
    async disks(): Promise<{ node: string; used: number }[] | null> {
      try {
        const samples = await query(
          '(1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"}) * on (instance) group_left (nodename) node_uname_info',
        )
        return samples.map((s) => ({ node: s.metric.nodename ?? s.metric.instance ?? 'a server', used: Number(s.value[1]) }))
      } catch (err) {
        log.warn({ err }, 'the metrics could not be read')
        return null
      }
    },
  }
}

export type Metrics = ReturnType<typeof createMetrics>
