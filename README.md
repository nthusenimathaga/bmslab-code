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
| `make builds` | Lists build sandboxes that are running |
| `make build-log` | Tails the build sandbox that is running |
| `make gallery` | Opens every kit component on one page, at http://localhost:5199 |

## Layout

```
apps/api           Fastify API (sign-in, teams, briefs, plans, credits, the run service), the setup job and the operator commands
apps/gateway       capability gateway: email, SMS, file storage and bundles for client apps, and the model proxy for build sandboxes
apps/app-runner    the one program every client app's pod runs
apps/runner        the agent runner, the one program every build sandbox runs
apps/studio        TanStack Start studio: sign-in, apps, the brief, the plan, the workspace, team and account
packages/db        platform schema and migrations
packages/orchestrator  the only code that talks to Kubernetes, Postgres admin and Garage admin
packages/providers email and SMS drivers; fake ones until phase 7
packages/gates     the nine build gates and the schema guard
packages/sdk       @bmslab/sdk, what an app's server uses
packages/shared    config loading, small helpers, and the brief's fields and questions
template           the blank app every client app starts from, with the component kit in packages/ui
skills             what the build agent reads: the platform's fixed rules and the bar for security, reliability and testing
examples/salon     a hand-written app, used as the test fixture
deploy/base        Kubernetes manifests, the same for every environment
deploy/overlays    what differs per environment
deploy/images      Dockerfiles
scripts            what the Makefile runs
e2e                phase checks
```

Inside the API, `server.ts`, `setup.ts` and `ops.ts` are the entrypoints and the rest is `core/` plus one folder per feature:

```
apps/api/src/core/              what every feature uses: settings, refusals and sessions, mail, storage
apps/api/src/features/<name>/   routes.ts holds the HTTP; service.ts holds the database work and the rules
```

Inside the studio, each page is a file in `routes/` that lays out components:

```
apps/studio/src/routes/                     the pages, one file per address
apps/studio/src/features/<name>/components/ what one feature's pages are made of, with its own hooks beside the folder
apps/studio/src/components/                 what more than one feature uses
apps/studio/src/lib/                        the API client, hooks and formatting; no markup
apps/studio/src/styles/                     the stylesheet, in parts, in the order index.css imports them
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

The same setting decides who builds. With `anthropic`, build sandboxes reach Claude through the gateway's model proxy, which adds the key; Sonnet builds and Haiku answers in Plan mode (`BUILD_MODEL` and `PLAN_MODEL` change that), and every build costs real money on that key.

Without those lines the driver is `fake`: one scripted question for each thing the brief still needs, and a scripted builder that writes the salon example whatever the brief says. The phase checks need `fake` and say so if they find Claude switched on; remove the `AI_DRIVER` line and deploy again before running them.

Until the admin console exists, a Safety flag that blocks a plan is listed and dismissed from the API pod with `flag:list` and `flag:dismiss <id>`, run the same way as the app commands below.

## Building

Approving a plan gives the app its address and queues its first step. A run is one piece of work for the builder: a plan step, a change asked for in chat, a question in Plan mode, or bringing an old version back. One run at a time per app, and one sandbox at a time on the local cluster (`MAX_SANDBOXES`); the rest wait in the queue.

Each run gets a Job in the `bmslab-sandbox` namespace, which can reach the API's run endpoints, the model proxy, the package mirror and PgBouncer, and nothing else. Inside it the runner fetches the app's code as a git bundle, lets the Claude Agent SDK work on it, runs the nine gates (the builder gets one more try if they fail), and hands back a commit and a built app. The API stores them, applies the schema change to Test, starts the Test pod on the new version and charges the credits. A question for the owner, or a step that runs out of credits, ends the sandbox with the work saved; the answer starts a new one that carries the same session on.

What the builder may do is decided by code in `apps/runner/src`: `guards.ts` (which files and shell commands), `agent.ts` (the hook every tool call passes, the tools each mode has, and the tools Plan mode is denied), and the gates.

```bash
kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs run:events <app id>
```

prints what an app's builds reported, newest first.

## Client apps

An app is a copy of `template/` plus a locked copy of `packages/sdk`. Sign-in comes from the SDK, built on Better Auth: email and password, a code by SMS, Google and Facebook, each off until the app's manifest lists it under `signIn`. Its builder writes only `apps/web`, `apps/server`, `packages/schema`, `packages/shared`, `tests` and `manifest.json`; `examples/salon` holds just those. `pnpm sync-app examples/salon` copies the locked parts in.

Apps the studio builds are created when their plan is approved. One can also be created and deployed by hand from the API pod, as the phase 2 check does:

```bash
kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs app:create salon --name "Lerato's Hair Studio"
```

```bash
tar -czf - -C examples/salon/.bundle . | kubectl --context k3d-bmslab -n bmslab exec -i deployment/api -- node api/ops.cjs app:deploy salon
```

Its Test version is then at https://salon.preview.apps.localhost. `app:messages salon` prints what it sent; `app:delete salon` removes it.

## Test and Live

Every app has two environments, each with its own database, bucket and pod. A Test version is private: Caddy asks the API before it serves any request to a preview address. The team's browsers carry a pass the studio gives them; anyone else needs the app's test link, switched on in Share (`app:test-link salon` prints one). In Test the gateway sends messages only to the team and to the testers listed on the dashboard's Messages page; the rest are recorded as not sent.

Until publishing is built, a version reaches Live by hand:

```bash
make release APP=salon
```

The published app is then at https://salon.apps.localhost.

The studio's dashboard reads an app's own stores: its database, its bucket, the gateway's message log and its logs. In Test it uses the app's own database role and bucket key; in Live a role that can only SELECT and a key that can only read, so a change aimed at Live is refused by Postgres or by storage, not by the API. `app:probe-live salon` tries each kind of change as that role and prints the refusals. Every look at Live is written to the Live read log (`app:live-reads salon`).

Logs come from VictoriaLogs, which keeps what every pod prints for 30 days; vlagent on each node sends it there. An app's server writes a line for the owner with the SDK's `record(type, text)`, and the edge's access log is where visits are counted from.
