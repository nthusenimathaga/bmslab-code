# BMS Lab

The platform's code. What it is: `../docs/BMS Lab - Design & Architecture Plan.docx`. The order it is built in: `../docs/BUILD-PLAN.md`.

## Run it locally

Needs Docker (8GB of memory or more), Node 24, pnpm, k3d and kubectl.

```bash
pnpm install
make up
```

Then open https://build.bmslab.localhost in Chrome. Run `make trust` once so Chrome accepts the local certificate.

| Command | Does |
|---|---|
| `make up` | Creates or starts the local cluster, builds the images and deploys |
| `make down` | Stops the cluster and keeps its data |
| `make reset` | Deletes the cluster and its data, then brings it up again |
| `make status` | Lists the platform's pods |
| `make logs APP=api` | Tails one workload |
| `make check` | Lint, typecheck and unit tests |
| `make e2e` | End-to-end checks against the running cluster |

## Layout

```
apps/api           Fastify API and the setup job
apps/studio        TanStack Start studio
packages/db        platform schema and migrations
packages/orchestrator  Postgres and Garage administration
packages/shared    config loading and small helpers
deploy/base        Kubernetes manifests, the same for every environment
deploy/overlays    what differs per environment
deploy/images      Dockerfiles
scripts            what the Makefile runs
e2e                phase checks
```
