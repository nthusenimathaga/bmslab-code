---
name: testing
description: What tests an app needs before its work can become a version, and the few facts about how tests run here. Read before writing or changing tests, and when the Tests check fails.
---

# Testing

Tests are how the owner, who cannot read code, is protected from the next change. Write the ones that would catch a real mistake.

- **Test the business's rules**, one test per rule from the brief: the deposit, the cancellation window, the closed day, the double booking that must be refused.
- **Test every permission both ways**: the person who may, and the person who may not. Include a signed-out caller and a customer reaching for someone else's record.
- **Test through the API**, as a browser would use it, against the real database the test run provides. Do not mock the database or the SDK.
- **Test the unhappy path** of anything that takes input or money: bad values, missing values, the same request twice, two requests at once.
- **Keep the smoke test passing.** It proves the app starts.

How tests run here:

- `@bmslab/sdk/testing` starts the app for a test and gives access to the stand-in gateway, where the messages the app "sent" can be read, sign-in codes included.
- All test files share one database for a run. Give each file its own phone numbers and email addresses, or sign-in limits and leftover rows from another file will fail it.
- Tests cannot depend on the clock or on order. Build the dates you need from now.
