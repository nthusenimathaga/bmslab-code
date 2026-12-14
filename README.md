<div align="center">

# BMS Lab

**An AI app builder for South African small businesses: describe the app you need, and an AI agent builds it in a locked-down sandbox while code checks every release.**

<br>

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Kubernetes](https://img.shields.io/badge/k3s-FFC61C?logo=k3s&logoColor=black)
![Postgres](https://img.shields.io/badge/Postgres_17-4169E1?logo=postgresql&logoColor=white)
![Claude Agent SDK](https://img.shields.io/badge/Claude_Agent_SDK-D97757?logo=anthropic&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-000000?logo=fastify&logoColor=white)
![TanStack Start](https://img.shields.io/badge/TanStack_Start-FF4154?logo=reactquery&logoColor=white)
![Caddy](https://img.shields.io/badge/Caddy-1F88C0?logo=caddy&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)

</div>

---

## Walk through it

From brief to Live in eight steps. **Click a step to open it.** Every screen is from the running platform.

<details open>
<summary><b>1 · Describe the app</b> · An owner says what they need in a sentence. The AI asks the rest.</summary>
<br>
<img src="docs/portfolio/slides/01.jpg" alt="Step 1: Describe the app" width="100%">
</details>

<details>
<summary><b>2 · Choose a look</b> · Six styles, fonts and colours, previewed on a real dashboard.</summary>
<br>
<img src="docs/portfolio/slides/02.jpg" alt="Step 2: Choose a look" width="100%">
</details>

<details>
<summary><b>3 · Approve a costed plan</b> · The brief becomes build steps, each with a credit budget.</summary>
<br>
<img src="docs/portfolio/slides/03.jpg" alt="Step 3: Approve a costed plan" width="100%">
</details>

<details>
<summary><b>4 · The AI builds it in a sandbox</b> · One step at a time, in an isolated pod, against a Test database.</summary>
<br>
<img src="docs/portfolio/slides/04.jpg" alt="Step 4: The AI builds it in a sandbox" width="100%">
</details>

<details>
<summary><b>5 · Nine gates check every version</b> · A step that fails is stopped, explained, and costs nothing.</summary>
<br>
<img src="docs/portfolio/slides/05.jpg" alt="Step 5: Nine gates check every version" width="100%">
</details>

<details>
<summary><b>6 · A working app, in Test</b> · Real sign-in, data and rand totals, ready to try and share.</summary>
<br>
<img src="docs/portfolio/slides/06.jpg" alt="Step 6: A working app, in Test" width="100%">
</details>

<details>
<summary><b>7 · Publish to Live</b> · Code checks the release; a person reviews the first one.</summary>
<br>
<img src="docs/portfolio/slides/07.jpg" alt="Step 7: Publish to Live" width="100%">
</details>

<details>
<summary><b>8 · Run it safely</b> · Admin console: safety flags, reviews and a tamper-proof audit log.</summary>
<br>
<img src="docs/portfolio/slides/08.jpg" alt="Step 8: Run it safely" width="100%">
</details>

---

## The project in brief

Most small businesses in South Africa run on WhatsApp, paper and spreadsheets. Custom software is out of reach, and no-code tools still expect the owner to think like a developer. BMS Lab lets an owner type *"a pickup app where my dispatchers book orders and drivers update the status"* and get a working app with sign-in, a database, payments and SMS, on its own address.

Letting an AI write and ship code for paying customers is only safe if **the platform, not the model, decides what is allowed.** That idea shaped the whole design:

> **Code enforces, the agent proposes.** Every guardrail is code: a sandbox, a gate, a database role. None of them relies on an instruction to the model.

### What I did

I took this from a blank page to a beta running on real servers, on my own:

- **Product and design.** The product, its pricing and every screen: around 50 boards covering the studio, app dashboard, admin console and a component kit.
- **Architecture.** A written plan with locked decisions, a four-node topology, the security model and costings. The diagrams below come from it.
- **Build.** About 52,000 lines of TypeScript across 13 packages, a component kit, Kubernetes manifests, Ansible and CI. The build plan had nine phases, and each one ended with an end-to-end check that had to pass before the next started.
- **Operations and launch.** A beta on four servers in Cape Town, backups, uptime monitoring, the marketing site, and terms, privacy and PAIA pages written for South African law.

| Built | |
|---|---|
| **52k** lines of TypeScript | studio, API, gateway, agent runner, SDK, app template |
| **359** unit tests · **62** end-to-end checks | one Playwright suite per build phase |
| **9** build gates | run on every version the AI produces |
| **22** API feature modules · **32** studio pages | one source of truth behind every screen |
| **4** server nodes | beta on AWS `af-south-1`, designed to move to HostAfrica |

---

## Architecture

<img src="docs/portfolio/diagrams/architecture.png" alt="Four-node architecture: platform and runtime nodes are public on ports 80 and 443; sandbox and data nodes are private; nightly and WAL backups go to Backblaze B2" width="100%">

The platform runs as **one k3s cluster across four nodes, joined by a WireGuard mesh**. Tenant code never shares a node with the control plane or the data.

| Node | Runs | Why it's separate |
|---|---|---|
| **Platform** | Studio, API, admin console, capability gateway, egress proxy, billing, metrics | The control plane. It holds the keys, so it never runs tenant code. |
| **Runtime** | Caddy edge with on-demand TLS, Sablier scale-to-zero, Live app pods under **gVisor** | Serves customers' traffic. Sleeping apps wake on the first request. |
| **Sandbox** | AI build sandboxes (4 GB each), Test preview pods, Verdaccio npm mirror | Untrusted, AI-written code. No public ports, and npm traffic only reaches the mirror. |
| **Data** | Postgres 17 + PgBouncer, Garage (S3), app git repos | Each app gets its own Test DB, Live DB and buckets. No public ports. |

**Decisions I'd point to:**

- **Standard interfaces only:** Postgres, the S3 API, OCI images and Kubernetes. The beta runs on four EC2 instances, but the platform uses no AWS service. Moving providers means changing one inventory script (`deploy/servers/aws.sh`).
- **Fake drivers for every outside service.** Email (Resend), SMS (BulkSMS), PayFast, DNS, the domain registrar, and even the model each have a recording stand-in. The full test suite runs offline and doesn't depend on how the model words things.
- **A ~R2,000/month budget at launch**, met with fixed workload sizes and scale-to-zero. Server size only decides how many workloads run at once.

---

## How an AI build stays safe

<img src="docs/portfolio/diagrams/build-run-states.png" alt="Build run states: queued, running in sandbox, version saved; or waiting for answer, paused for credits, needs attention" width="100%">

Each step of a plan is a **run**. The run gets its own Kubernetes Job in an isolated namespace, and a network policy lets it reach only the run API, the model proxy, the package mirror and PgBouncer. Inside, the [Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview) works on a git bundle of the app, wrapped in guardrails that are code:

- **`apps/runner/src/guards.ts`** sets which files the agent may write and which shell commands it may run. Every tool call passes a hook.
- **The model never sees a secret.** Sandboxes reach Claude through the gateway's model proxy, which adds the API key on the way out.
- **Nine gates run on every version** (`packages/gates`): code check, screen and design rules, safe add-ons, password scan, data protection, app settings check, feature tests, app packaging and a start-up check. If they fail, the agent gets one more try. If it fails again, the run stops, the owner sees why, and **no credits are charged**.
- **A run never waits while holding a sandbox.** If the agent has a question or the step runs over budget, the work is saved and the pod is released. The owner's answer starts a fresh sandbox that carries the same session on.

---

## How a release reaches Live

<img src="docs/portfolio/diagrams/publish-flow.png" alt="Publish flow: publish from Test, preflight checks, review if needed, rollout, Live; blockers and change requests send the owner back to Test" width="100%">

Every app has **Test and Live environments with separate databases, buckets, keys, messages and logs**. The AI only ever works in Test, and Live changes only through a publish. The rollout (`apps/api/src/features/apps/service.ts`) is built so that **nothing reaches Live that can fail on start**:

1. **Schema guard.** It plans the migration with `pg-schema-diff`, allows only additive changes, rehearses them on a shadow database built from Live's schema, then runs risky statements against Live's real rows in a transaction that is rolled back. Only then does it apply them, each with its own lock timeout.
2. **Blue/green pod.** The new version starts beside the old one, and the Service moves only once the health check passes.
3. **Watched for 20 seconds.** If the new pod stops answering, Live rolls back to the previous version on its own.
4. **Human review where it matters.** A person on the BMS Lab team reviews first publishes, and any change that adds payments, file uploads or a custom domain.

The studio reads Live through a **SELECT-only Postgres role and a read-only bucket key**. So when a write aimed at Live is refused, the refusal comes from Postgres and storage, not from application code.

---

## Trust, safety and compliance

| | |
|---|---|
| **Tamper-evident audit log** | An append-only table: a trigger refuses UPDATE, DELETE and TRUNCATE from any role, superuser included. Hourly exports are **hash-chained** (each one starts with the SHA-256 of the one before it), and `audit:verify` proves none has been altered. |
| **Automatic safety checks** | Flags on the brief (activities that need a licence), at publish (a business posing as a bank or SARS, card-security-code fields) and on sending (spam patterns, bounces). A serious flag holds the whole workspace until a person has looked at it. |
| **Messaging rules in code** | Per-app daily caps, a global hourly cap, STOP opt-outs, marketing consent and legal sending hours. All enforced in the gateway (`apps/gateway/src/messages.ts`). |
| **Payments** | Through the client's own PayFast account. A payment counts only when PayFast's signed notification passes its checks, and the money never passes through BMS Lab. |
| **Privacy (POPIA)** | Every app must have a privacy notice before it can publish. People can ask for a copy of their data or its deletion, and the platform finds every row that points at them. |
| **Admin console** | Protected by TOTP as a second factor, reachable only through a WireGuard tunnel, and every operator action is audited. |

<table>
  <tr>
    <td><img src="docs/portfolio/shots/plan.jpg" alt="Build plan with a credit budget for each step"><br><sub><b>Costed plan.</b> The owner approves each step and its credit budget.</sub></td>
    <td><img src="docs/portfolio/shots/app.jpg" alt="The finished delivery app in the builder"><br><sub><b>Built app.</b> A courier's pickup manager with real sign-in, data and rand totals.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/portfolio/shots/safety.jpg" alt="Admin console Safety page"><br><sub><b>Safety.</b> A brief to lend money without a licence was flagged and the workspace held.</sub></td>
    <td><img src="docs/portfolio/shots/audit.jpg" alt="Admin console audit log"><br><sub><b>Audit log.</b> Every action by people and the system. It can't be edited or deleted.</sub></td>
  </tr>
</table>

---

## Tech stack

| Layer | Choices |
|---|---|
| **Frontend** | TanStack Start (React), a hand-built component kit (`@app/ui`) that generated apps must use, six themes with dark mode, voice input (AssemblyAI) |
| **Backend** | Fastify, Drizzle ORM, Zod, server-sent events over Postgres `LISTEN/NOTIFY` |
| **AI** | Claude Agent SDK in the build sandboxes; Claude for the briefing chat, which asks one question at a time and fills in the brief |
| **Client apps** | React + Fastify template, `@bmslab/sdk` with Better Auth (email, SMS code, Google, Facebook), locked SDK copies |
| **Infrastructure** | k3s, gVisor, Caddy (custom build with Cloudflare DNS-01 and Sablier), Postgres 17 + PgBouncer, Garage S3, VictoriaMetrics/Logs |
| **Ops** | Ansible, SOPS + age secrets, WAL-G and rclone backups to Backblaze B2 with object lock, a Cloudflare Worker uptime monitor, GitHub Actions |
| **Local dev** | The whole platform runs on a laptop in k3d with `make up`, on `.localhost` domains with trusted local TLS |

## Repo tour

```
apps/studio        TanStack Start studio: brief, plan, builder, dashboard, admin console
apps/api           Fastify API: 22 feature modules (auth, billing, publish, safety, audit, ...)
apps/gateway       capability gateway: email, SMS, payments, egress proxy, model proxy
apps/runner        the agent runner inside every build sandbox (Claude Agent SDK + guards)
packages/gates     the nine build gates and the schema guard
packages/orchestrator  the only code that talks to Kubernetes, Postgres admin and S3 admin
template/          the app every client app starts from, with its component kit
skills/            what the build agent reads: platform rules, security, reliability, testing
deploy/            Kubernetes manifests, overlays, Ansible, server scripts
e2e/               one Playwright suite per build phase
```

## What's next

From the build plan:

- **Build quality.** Make the first build right first time, using the strongest models and a fuller component kit.
- **Business modules.** Customers, billing, staff, fleet and dispatch modules, and the first full template built from them (removals).
- **Try before you sign up.** Use a template without an account, in a simpler four-tab editor.
- **Move to HostAfrica.** Rehearsed as a restore drill, then cut over behind a maintenance page.

## Running it

```bash
pnpm install
make up        # creates a local k3s cluster in Docker, builds the images and deploys
```

The full guide to running and operating the platform is in **[docs/DEVELOPING.md](docs/DEVELOPING.md)**: invites, the admin console, building, publishing, domains and billing.

---

<div align="center">

Designed and built by **Nthuseni Mathaga** · [GitHub](https://github.com/nthusenimathaga)

</div>
