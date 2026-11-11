---
name: reliability
description: What keeps an app correct when real people use it at once - rules enforced in the database, safe retries, honest failures, South African time and money. Read before writing anything that books, pays, counts or sends.
---

# Reliability

The owner will not notice a race condition; their customers will.

- **Put the rule where it cannot be skipped.** If two people must never hold the same slot, stock item or number, a constraint or a single atomic statement in the database enforces it. A check followed by a write is not enough.
- **One change, one transaction.** What must happen together happens in one transaction, and nothing slow or outside the database (sending a message, calling a provider) happens inside it.
- **Expect everything twice.** Double clicks, retries and repeated webhooks happen. Make writes safe to repeat, and send a message only once the change it reports is saved.
- **Fail plainly.** When something cannot be done, say so in words the customer can act on, keep what they typed, and never show a blank page or a stack trace. Handle the empty, the loading and the offline case on every screen.
- **Time is South African.** Store moments as timestamps with time zone, work out days and opening hours in Africa/Johannesburg, show dates as DD/MM/YYYY and 24-hour time.
- **Money is whole cents** in integers, shown as rand with the kit's formats. Never floating point.
- **Lists grow.** Page or limit anything a business will accumulate, and index what you filter by.
- **Keep it small.** The simplest design that meets the brief is the one that keeps working. Do not add settings, layers or features nobody asked for.
