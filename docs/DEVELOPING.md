# Developing BMS Lab

How to run, operate and change the platform. For what it is and why it is built this way, start with the [README](../README.md).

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
| `make operator EMAIL=…` | Makes someone who has signed in one of the BMS Lab team, who run the admin console |
| `make release APP=…` | Puts an app's Test version in Live without a review |
| `make mail TO=…` | Shows the newest email the platform sent to an address |
| `make builds` | Lists build sandboxes that are running |
| `make build-log` | Tails the build sandbox that is running |
| `make gallery` | Opens every kit component on one page, at http://localhost:5199 |

## Layout

```
apps/api           Fastify API (sign-in, teams, briefs, plans, credits, the run service, publishing, domains, the edge's routes, the admin console, Safety, the audit log), the setup job and the operator commands
apps/gateway       capability gateway: email, SMS, payments, outside calls, file storage and bundles for client apps; providers' webhooks; and the model proxy for build sandboxes
apps/app-runner    the one program every client app's pod runs
apps/runner        the agent runner, the one program every build sandbox runs
apps/studio        TanStack Start studio: sign-in, apps, the brief, the plan, the workspace, team and account
packages/db        platform schema and migrations
packages/orchestrator  the only code that talks to Kubernetes, Postgres admin and Garage admin
packages/providers email (Resend), SMS (BulkSMS), PayFast, DNS and registrar drivers, each with a fake stand-in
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

A Safety flag that blocks a plan is looked at on the admin console's Safety page.

## The admin console

How the BMS Lab team runs the platform, at https://build.bmslab.localhost/admin. It opens for someone on the team (`make operator EMAIL=…`) whose browser has also given a code from an authenticator app in the last twelve hours. The first visit shows the key to put in that app, as a QR code; `operator:reset <email>` forgets it when a phone is lost.

| Page | Does |
|---|---|
| Overview | Live apps, builds, reviews waiting and credits used today; each server's CPU, memory and state; email this hour against the cap; the builds under way |
| Review | The queue of first publishes and flagged changes |
| Workspaces | Each workspace's owner, apps, credits and state; adjust credits with a reason, write to the owner, suspend |
| Invites | Create an invite (emailed), revoke one that is waiting, and see who asked for access |
| Builds | One build's steps, log and the builder's summary; cancel, retry, and open the app in Test when the build failed or the owner allowed it |
| Help | What owners wrote, and the team's answers |
| Safety | Flags from the automatic checks and from "Report a problem"; dismiss, ask the client for proof, take the app offline |
| Audit log | Every action by the team, clients and the system; filter, search, download as CSV |

The server figures come from VictoriaMetrics (`deploy/base/metrics.yaml`), which collects from a node exporter on every node and from kube-state-metrics.

**The audit log** is a table that only grows: the platform's database role has no right to change it, and a trigger refuses a change, a delete or a truncate from any role, a superuser included. Every hour the API writes an export for each day that has ended, to `audit/<day>.jsonl` in the platform bucket; each export starts with the SHA-256 of the one before it. `audit:verify` reads them all back and says if one does not follow from the last or no longer matches the database. An operator command that changes something is written to the log too.

**Safety.** Three automatic checks raise flags: on the brief (activities that need a licence), at publish (a name or wording that passes itself off as a bank or SARS, a form that asks for a card's security code or a banking password) and on sending (many different people written to within an hour; too many bounces, which also stops the app's sending). An open flag holds its app back: no plan is made and its next publish is reviewed. An open flag of high severity holds the whole workspace back, as a suspension does, until someone has looked; dismissing it lifts that. Anyone can report an app at https://build.bmslab.localhost/report, which the "Nothing here yet" page links to; a report arrives as a flag. Taking an app offline stops its Live pod, stops what it sends, shows visitors a neutral "unavailable" page and tells its owners why.

**Privacy.** An app's owner writes its privacy notice under Settings on the dashboard, starting from a draft, and cannot publish without one. The app shows it at `/privacy`, where a signed-in person can ask for a copy of their data or for its deletion. The request waits in Settings for the owner; on approval the platform finds the person's row in the app's sign-in table and every row that points at it, and writes them to a zip or deletes them. The terms, the acceptable use policy and the operator agreement people accept at first setup are at https://build.bmslab.localhost/terms.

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

A version reaches Live by being published. An operator can also put one there without a review:

```bash
make release APP=salon
```

The published app is then at https://salon.apps.localhost.

The studio's dashboard reads an app's own stores: its database, its bucket, the gateway's message log and its logs. In Test it uses the app's own database role and bucket key; in Live a role that can only SELECT and a key that can only read, so a change aimed at Live is refused by Postgres or by storage, not by the API. `app:probe-live salon` tries each kind of change as that role and prints the refusals. Every look at Live is written to the Live read log (`app:live-reads salon`).

Logs come from VictoriaLogs, which keeps what every pod prints for 30 days; vlagent on each node sends it there. An app's server writes a line for the owner with the SDK's `record(type, text)`, and the edge's access log is where visits are counted from.

## Publishing

Publish, in the workspace's top bar, releases the Test version as it is at that moment. The dialog shows a checklist: the version's build checks, errors logged in Test, a Live value for every key the app needs, and whether Live's data can take the version. A line that blocks stops the publish and says why; a warning only informs.

A first publish, and a later one that adds file uploads, payments or an own domain or that has an open Safety flag, waits for someone on the BMS Lab team. The owner sees where it stands and keeps building in Test; the review is of the version that was submitted. The reviewer works on the admin console's Review page, and can open that version, approve it, ask for changes or reject it. Make a signed-in person one of the team with:

```bash
make operator EMAIL=you@example.co.za
```

Any other publish goes straight out. Either way the rollout (`rollout` in `apps/api/src/features/apps/service.ts`) runs in this order, and anything that stops it leaves Live as it was, with a reason the owner can read:

1. The version's web files go to the `bms-web` bucket under `<app>/<version>/`. The edge serves them from there, so pages load whether or not the app's pod is awake.
2. The schema guard plans the change to Live's database. A publish only ever adds to Live: a table or column the version no longer has stays where it is, which is also what keeps the version before it working after a roll back. Every other statement must be one the guard allows, must run on a shadow database built from Live's own schema, and, where it could fail on existing rows (a new unique index, say), must go through on Live's real rows in a transaction that is rolled back. Then it is applied, each statement with its own lock timeout.
3. A pod of the new version starts beside the current one. Kubernetes moves the app's Service to it only when it answers its health check; until then the old pod serves.
4. The edge's route moves to the new version.
5. The new pod is watched for 20 seconds. If it stops answering, Live goes back to the version before by itself.

Roll back, in History, points Live at the version it ran before in one step; `app:rollback <name>` does the same. Going further back means restoring an older version in Test and publishing it.

## The edge

Caddy starts from `deploy/overlays/<env>/Caddyfile`, which knows the studio and the Test previews. The API fills the same file in with one route for every live address, from its database, and loads the result into every Caddy through its admin port (2019, inside the cluster only): whenever something changes and every ten seconds besides, so a Caddy that restarted has its routes back at once. `edge:routes` prints them.

A live address routes `/api/*` to the app's pod and everything else to its web files in storage. Sablier sits in front of the pod: it stops a pod nobody has called for a while (`APP_SLEEP_AFTER`, one minute locally, half an hour by default) and starts it again on the next call, which waits for it. Any other name under the apps domain gets a page from the platform: "taking a short break" with the business's contact details for a paused app, "Nothing here yet" otherwise.

## Domains

The dashboard's Domain page lists an app's addresses. An owner connects a domain they have by adding one DNS record where they bought it (a CNAME for a subdomain, an A record for a bare domain); the platform looks for it every few minutes in the first hour, then hourly for three days, and on "Check again". Once it is seen the domain is verified, gets a route and a certificate, and can be made the primary address; the app's other addresses then redirect to it. Buying a domain charges the workspace's card first; once PayFast says the money moved, the domain is registered in the business's name through the registrar driver and pointed at the app, so it is verified at once. The owner is reminded a month before it runs out, and it is renewed on the saved card in its last week.

DNS and the registrar are drivers, fake until the real ones exist. The fake ones keep what "exists" in the `fake_dns` table. To stand in for an owner adding their record:

```bash
kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs dns:fake book.example.localhost CNAME salon.apps.localhost
```

Deleting an app, in the dashboard's Settings, takes it offline at once and removes it from the studio. Its databases, files and code are kept for 30 days and then purged (`apps:purge` runs the purge by hand).

## What an app sends, and takes

An app reaches the outside world only through the gateway, with its own token. The gateway decides what goes (`apps/gateway/src/messages.ts`):

- An app BMS Lab has stopped sends nothing. `app:stop salon "<reason>"` is the kill switch and `app:resume salon` lifts it; the gateway also stops an app itself when too many of its emails bounce or are marked as spam.
- A Test version reaches only the team and its testers.
- Nobody who opted out is written to again. A reply of STOP opts a number out for that app and gets one confirmation; marketing mail carries an unsubscribe link.
- A message marked as marketing needs the app to declare it in its manifest, the person's consent recorded through the SDK, and an hour the law allows.
- Each app has a daily limit on texts and on emails, from its workspace's plan (`plan:set starter --sms 100 --emails 200`). All apps together may send 200 emails an hour (`EMAIL_HOURLY_CAP`); the rest wait their turn.

Payments go through the business's own PayFast account. The owner saves the keys on the dashboard's Payments page, a Test set (PayFast sandbox keys) and a Live set; they are stored encrypted and reach neither the app nor the builder. The app asks for a checkout and sends the payer to the address it gets back, a page on the gateway that posts PayFast's signed form. PayFast then notifies the gateway, and a payment counts as paid only when that notification passes its checks (`apps/gateway/src/payments.ts`). The gateway tells the app with a signed event, again until the app answers. `app:payments salon` lists them.

An outside API is a connector in the app's manifest. The app calls it through the gateway's egress proxy (`apps/gateway/src/egress.ts`), which lets a call through only to a host the connector lists, and puts the owner's key in where the app wrote `{{KEY_NAME}}`. Keys are added on the dashboard's Connections page; a first build that needs one waits there until it is added.

Providers call the gateway at `/hooks`: `/hooks/payfast/<payment>`, `/hooks/resend` (signed with `RESEND_WEBHOOK_SECRET`) and `/hooks/bulksms?secret=<BULKSMS_WEBHOOK_SECRET>`. On the local cluster nothing outside can call in, so the phase 7 check plays those notifications in by hand, signed the way each provider signs them.

## Billing and help

A workspace pays BMS Lab through PayFast. Everything paid for starts as an invoice (`apps/api/src/features/billing/service.ts`): with a saved card it is charged at once, without one the owner goes to PayFast's page and that payment saves the card. An invoice is marked paid only when PayFast says so, and credits or a domain follow from that. The plan is charged on the 1st of each month, from the month after a workspace was made; a charge that fails gives a week of reminders before building pauses, and published apps keep running.

```bash
# run the monthly charge now, or as if on a date, for everyone or for one workspace
kubectl --context k3d-bmslab -n bmslab exec deployment/api -- node api/ops.cjs billing:run --date 2026-12-01 --workspace lerato@example.co.za
```

Locally `BILLING_DRIVER=fake` charges no card, the platform's own PayFast keys are PayFast's published sandbox keys, and `PAYFAST_ONLINE=false` keeps the platform from calling PayFast at all.

Owners write to the team from the Help page, from a failed build and from a domain that is waiting for its record. The team reads and answers them on the admin console's Help page. Notices to owners (a question from the builder, a failed charge, a reviewer's decision) go by email and SMS as each owner chose on their account page; `make mail TO=<address or phone number>` shows the newest one.
