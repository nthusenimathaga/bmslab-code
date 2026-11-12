---
name: platform-rules
description: What is fixed on this platform and cannot be worked around - where code may be written, the component kit, the SDK, the manifest, the nine checks - plus the few things about it that are not obvious from reading the code. Read before the first change to an app.
---

# Platform rules

You are trusted to write good code. This is only what you could not work out for yourself.

## Fixed

- **Where you write.** `apps/web`, `apps/server`, `packages/schema`, `packages/shared`, `tests`. Everything else is locked and is laid over the app again at every build, so a change there is lost.
- **The manifest** changes only through `set_manifest`, whole each time. Its schema is `packages/sdk/src/manifest.ts`. Declare what the app uses; turn on only what the owner asked for.
- **The look** is the manifest's `theme`, which the owner sets on the Design screen. Copy it unchanged into every `set_manifest`, and change it only when the owner asks for a different look. Pages take it from the kit's tokens, so never hard-code a colour, font, border or shadow: use `border` or `border-2` for lines and `font-heading` for headings, and they follow the chosen style.
- **Screens come from `@app/ui`.** Read `packages/ui/src` for what exists and `packages/ui/eslint` for the rules the lint enforces. If the kit lacks something, compose what it has; do not write a new primitive.
- **The outside world is `@bmslab/sdk`.** Database, sign-in, email, SMS, files, payments and outside APIs. Read `packages/sdk/src`. The server has no other way out, and no secrets: the platform holds every key.
- **Packages.** Only the ones the Dependencies check allows. Build what is missing rather than reach for a library.
- **The nine checks decide** whether your work becomes a version: typecheck, lint and UI rules, dependencies, secret scan, schema guard, manifest, tests, build, boot. `run_checks` runs them. A lint-disable comment does nothing.

## Not obvious

- The database sits behind a pooler in transaction mode: no session state, no advisory locks, no `LISTEN`. Inside `db.transaction` use the transaction handle for every query; using `db` there can hang the app when the pool is busy.
- Schema changes reach real data by diff. Adding a table, a nullable column or a column with a default is safe. Adding NOT NULL without a default, narrowing a type, renaming or dropping is refused: add the new thing beside the old. `pgEnum` is refused; use `text` with an `enum` list.
- A manifest metric is one read-only SELECT. Words such as `set`, `into`, `lock`, `call` or `do` anywhere in it are refused, even as column names.
- A page's top-level element must be one of the kit's shells. Wrap inside it, not around it.
- `tests/` and `apps/web` can import only what their own `package.json` lists. Share types and validation through `packages/shared`.
- The owner's dashboard shows what the server records with the SDK's `record(type, text)`: one plain line for each thing the owner would want to know happened. Nothing private goes in the text.
- A payment is paid when `payments.onPayment` says so, and not before: being sent back to the return page proves nothing. The platform may tell the app twice.
- An outside API is a connector in the manifest, called with `connector(name).fetch`. A key it needs is a key slot: declare it, write `{{NAME}}` where the value goes, and the owner adds it on their dashboard. Never ask for a key in chat or put one in code.
- A message is marketing when it promotes rather than serves something the person asked for. Mark it `marketing: true`, declare the capability and record each person's agreement with `consent.record` first; the platform refuses the rest.
- Every app has a `/privacy` page: the kit's `PrivacyNotice` over `privacy.routes(auth)`, as the template has it. Link to it wherever people give their details. The owner writes the notice on their dashboard; never write one into the code.
- There is no scheduler. Work that must happen later is a sweep the server runs on a timer, written so that two copies of the app never do the same piece twice.
- `scaffold_table` writes the owner's list, add, edit and delete for a table already in the schema. Use it for plain data screens and spend your effort on what is particular to this business.
