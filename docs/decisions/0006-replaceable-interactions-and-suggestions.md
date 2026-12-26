# 0006: Interaction types and suggestions are replaceable too

Status: accepted (2026-12-25). Extends decision 0001.

We don't know yet which kinds of contact are worth logging, or what Kinship should recommend. So neither is
fixed, and trying something else must never cost anyone their history.

## What can be swapped

| Part | Where | To change it |
|---|---|---|
| Interaction types: name, weight, whether it counts as talking, how to start one | `packages/dunbar/src/interactions.ts` | Add an entry |
| Suggestions: who, why, and which ways to get in touch | `packages/dunbar/src/suggestions.ts` | Add a `Suggester`, or change the params of the current one |
| Scoring: who has gone quiet | decision 0001 | Add an algorithm |
| What this app uses: log buttons, ring names, intervals, number of suggestions | `apps/mobile/src/journal/setup.ts` | Edit the value |

Suggesters and algorithms share one `Catalog` (`replaceable.ts`). A `Choice { id, params }` is plain data, so it
can later be a setting the user changes, saved in the vault. There is no settings screen yet: we'd be guessing
which choices matter.

## What stays fixed

- **The log.** It stores the id of what happened and when, never its meaning. An id is permanent once logged.
  An unknown id still counts as talking, and an unknown event type is kept and backed up.
- **The user's decisions.** `suggestFrom` drops anyone outside the rings, snoozed or evergreen, whatever a
  suggester returns.
- **Ring caps** (decision 0001).
- **On device only**, for the reasons in decision 0001: a suggester sees the whole log.

Starting a new way of talking (`start.via`) also needs the app to know how to open it. It knows `call` and `message`.
