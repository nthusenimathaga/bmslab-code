# BMS Lab

The platform's code. What it is: `../docs/BMS Lab - Design & Architecture Plan.docx`. The order it is built in: `../docs/BUILD-PLAN.md`.

## Run it locally

Needs Docker (8GB of memory or more), Node 24, pnpm, k3d and kubectl.

```bash
pnpm install
make up
```

Then open https://build.bmslab.localhost in Chrome. Run `make trust` once so Chrome accepts the local certificate.

BMS Lab is invite only, so make yourself an invite, then sign in with that email and the code it prints:

```bash
make invite EMAIL=you@example.co.za BUSINESS="Your business"
```

Locally the platform's email is recorded instead of sent. Read the sign-in code it "sent" you with:

```bash
make mail TO=you@example.co.za
```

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
| `make invite EMAIL=… BUSINESS=…` | Creates an invite code for a new owner |
| `make mail TO=…` | Shows the newest email the platform sent to an address |
| `make gallery` | Opens every kit component on one page, at http://localhost:5199 |

## Layout

```
apps/api           Fastify API (sign-in, teams, briefs, plans, credits), the setup job and the operator commands
apps/gateway       capability gateway: email, SMS, file storage and bundles for client apps
apps/app-runner    the one program every client app's pod runs
apps/studio        TanStack Start studio: sign-in, apps, the brief, the plan, team and account
packages/db        platform schema and migrations
packages/orchestrator  the only code that talks to Kubernetes, Postgres admin and Garage admin
packages/providers email and SMS drivers; fake ones until phase 7
packages/gates     the nine build gates and the schema guard
packages/sdk       @platform/sdk, what an app's server uses
packages/shared    config loading, small helpers, and the brief's fields and questions
template           the blank app every client app starts from, with the component kit in packages/ui
examples/salon     a hand-written app, used as the test fixture
deploy/base        Kubernetes manifests, the same for every environment
deploy/overlays    what differs per environment
deploy/images      Dockerfiles
scripts            what the Makefile runs
e2e                phase checks
```

## The studio

Its pages only render in the browser and talk to the API under `/api` on the same address. To work on them without rebuilding the image, forward the cluster's API and run the dev server, then open http://localhost:3000:

```bash
kubectl --context k3d-bmslab -n bmslab port-forward svc/api 3001:3001
```

```bash
pnpm --filter @bms/studio dev
```

The briefing chat is where an owner is helped to work out what to build. With `AI_DRIVER=anthropic` it is Claude, acting as a product engineer: it asks one question at a time, offers answers to pick from, and fills in the brief. To turn it on for this machine, add two lines to `deploy/overlays/local/secrets.env` and deploy:

```
AI_DRIVER=anthropic
ANTHROPIC_API_KEY=sk-ant-api03-...
```

```bash
make deploy ENV=local
```

Without those lines the driver is `fake`: one scripted question for each thing the brief still needs. The phase 3 check needs `fake` and says so if it finds Claude switched on; remove the `AI_DRIVER` line and deploy again before running it.

Until the admin console exists, a Safety flag that blocks a plan is listed and dismissed from the API pod with `flag:list` and `flag:dismiss <id>`, run the same way as the app commands below.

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
