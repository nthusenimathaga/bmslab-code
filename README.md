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
| `make gates APP=examples/salon` | Runs the nine build gates on an app |
| `make gallery` | Opens every kit component on one page, at http://localhost:5199 |

## Layout

```
apps/api           Fastify API, the setup job and the operator commands
apps/gateway       capability gateway: email, SMS, file storage and bundles for client apps
apps/app-runner    the one program every client app's pod runs
apps/studio        TanStack Start studio
packages/db        platform schema and migrations
packages/orchestrator  the only code that talks to Kubernetes, Postgres admin and Garage admin
packages/providers email and SMS drivers; fake ones until phase 7
packages/gates     the nine build gates and the schema guard
packages/sdk       @platform/sdk, what an app's server uses
packages/shared    config loading and small helpers
template           the blank app every client app starts from, with the component kit in packages/ui
examples/salon     a hand-written app, used as the test fixture
deploy/base        Kubernetes manifests, the same for every environment
deploy/overlays    what differs per environment
deploy/images      Dockerfiles
scripts            what the Makefile runs
e2e                phase checks
```

## Client apps

An app is a copy of `template/` plus a locked copy of `packages/sdk`. Its builder writes only `apps/web`, `apps/server`, `packages/schema`, `packages/shared`, `tests` and `manifest.json`; `examples/salon` holds just those. `pnpm sync-app examples/salon` copies the locked parts in.

Until the studio drives it, an app is created and deployed from the API pod:

```bash
kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs app:create salon --name "Lerato's Hair Studio"
```

```bash
tar -czf - -C examples/salon/.bundle . | kubectl --context k3d-bmslab -n bmslab exec -i deployment/api -- node api/ops.cjs app:deploy salon
```

Its Test version is then at https://salon.preview.apps.localhost. `app:messages salon` prints what it sent; `app:delete salon` removes it.
