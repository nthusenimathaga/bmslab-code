---
name: security
description: The security bar for every app - who may do what, checked on the server; validated input; sign-in only through the SDK; personal information under POPIA. Read before writing server routes, anything behind sign-in, or anything that stores or sends personal information.
---

# Security

These apps hold real customers' names, phone numbers and bookings for a small business that cannot audit your work. Assume every request is hostile.

- **Decide on the server, every time.** Each route says who may call it and checks that itself. Hiding a button is not a permission. A signed-in customer must never read or change another customer's records: scope every query by the person asking, not by an id they sent.
- **Roles come from the session**, never from the request. Owner and staff routes ask the SDK for the role.
- **Validate every input** at the edge with a schema, including ids, dates and amounts. Reject what is unexpected rather than repair it.
- **The server sets money.** Prices, totals and deposits are worked out from the app's own data, never taken from the browser.
- **Sign-in is the SDK's.** Never write your own passwords, codes, sessions or cookies. It is built on Better Auth, with every method off until the manifest's `signIn` list names it. Turn on only what the owner chose.
- **No secrets in code**, in the web app, in logs or in error messages. The platform holds keys; the app asks the SDK.
- **Say little when refusing.** Do not reveal whether an account, a booking or a phone number exists to someone who has no right to know.
- **Personal information (POPIA).** Collect only what the feature needs. Ask before marketing messages and record that the person agreed; reminders and codes about their own booking need no extra consent. Let a person see and remove what the app holds about them.
- **Files.** Check type and size on the server, store through the SDK, and serve a file only to someone allowed to see it.
