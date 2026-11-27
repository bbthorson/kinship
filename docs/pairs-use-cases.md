# Pairs: use cases for couples

Status: brainstorm (2026-11-27). What people in a relationship could do with pairs (decision
0004), and what each use needs from the primitive. Other pair types (roommates, co-parents,
siblings caring for a parent, business partners) come later.

**Legend:** **O** = shared objects with latest-write-wins fields (built). **C** = counter or
running-total ops. **P** = propose/confirm. **R** = sealed until both answer (commit-reveal).
**E** = needs encryption between the two partners. **B** = blobs (photos, files).
**T** = time-based (reminders, recurrence). **3P** = a third person needs access.

## 1. Money
| Use | Needs |
|---|---|
| Rewards points and card sign-up bonus coordination (the original household-ledger PRD) | O, C |
| Bill splitting and settle-up ("you owe me $42") | C, E |
| Joint budget against envelopes or categories | C, E |
| Subscriptions inventory (who pays for what, renewal dates) | O, T |
| Big-purchase approval ("I want to spend over $500") | P |
| Savings goals: a house deposit, a trip | C |
| Net-worth or retirement view across two people's accounts | C, E (sensitive) |

## 2. Running a home
| Use | Needs |
|---|---|
| Grocery and shopping list (high concurrency, check items off) | O, one object per item |
| Chore rotation and who did what | O, C, T |
| Home maintenance log (filters, warranties, contractor notes) | O, B, T |
| Pantry or household inventory, and merging two inventories when moving in | O |
| Recipes and a meal plan for the week | O, B |

## 3. Time
| Use | Needs |
|---|---|
| Calendar overlay: each keeps their own calendar and shares busy/free plus joint events | O, P |
| Date nights, and whose turn it is to plan one | O, T |
| Trip itineraries: bookings, confirmations, packing lists | O, B |
| Important dates (anniversaries, in-laws' birthdays) | O, T |
| Countdowns and time zones for long-distance couples | O |

## 4. Kids, pets, dependents
| Use | Needs |
|---|---|
| Baby log (feeds, sleep, nappies) | O, C, high write rate |
| Kids' admin (school forms, pickups, activities) | O, T, B |
| Pet care (meds, vet, walks) | O, T |
| **Co-parenting after a breakup**: custody schedule, expenses, handovers | O, C, P, and must survive the romantic pair ending |
| Caring for an ageing parent together | O, T, 3P |

## 5. Health and care
| Use | Needs |
|---|---|
| Medication schedule when one partner is ill | O, T, E |
| Fertility or cycle tracking shared with a partner | E (very sensitive) |
| Emergency card (allergies, doctors, insurance) | O, E |
| Mood or capacity check-ins ("low-energy day") | O, E |

## 6. The relationship itself
| Use | Needs |
|---|---|
| Shared memory journal and photos | O, B, E |
| "Things to talk about" queue, and notes from repairing after a conflict | O, E |
| Gratitude log, love-language check-ins | O |
| Bucket list; restaurants, films and places to try | O |
| Joint taste: merging two people's ratings to pick a film, restaurant or drink | O, built on each partner's own data |
| "Would you rather", vacation rankings, intimacy yes-no-maybe lists, where only matches are revealed | R, E |
| Wishlists, and surprise or gift planning | The partner must *not* see these (see point 4 below) |

## 7. Admin and identity
| Use | Needs |
|---|---|
| Documents vault (passports, insurance, leases) | B, E |
| Inventory of household accounts (which bank, who holds the login; not the passwords) | O, E |
| "If something happens to me" instructions | E, T, needs a server (dead man's switch) |

## 8. Social life together
| Use | Needs |
|---|---|
| "Our friends": a joint contact set, holiday card list, who hosted whom | O, a natural Kinship link |
| Joint RSVPs and gift-giving to others | O, P |
| Wedding planning: vendors, guests, budget | O, C, B, 3P |

## 9. Poor fits
- **Live location or "on my way".** Needs real-time updates; pull-on-open is the wrong model.
- **Alerts that must fire while the app is closed.** Reminders work if the device schedules
  local OS notifications from the data. Anything that must reach the partner promptly needs a
  server.

## What this tells us about the primitive

1. **Encryption between the partners can't stay deferred.** Health, intimacy, documents, money
   detail and the journal all need it. This is most of the emotionally valuable list. The
   plain-text tier fits groceries, chores and itineraries, but the reasons to pick pairs over a
   mainstream shared calendar are mostly in the E rows.
2. **The primitive needs a sealed-until-both-answer mode.** Only reveal matches, or only reveal
   answers once both have committed. Each partner commits a hash, then both reveal. It's
   unusually well suited to exactly two people, and deserves its own op type next to counters
   and propose/confirm.
3. **Several pairs per couple, scoped by purpose.** Co-parenting has to continue after the
   romantic sharing ends. So the same two people should be able to hold several pairs, each
   dissolved independently, with apps referencing a `pairId`. That points to one pairing that
   many apps share: the link lives in its own space type, and each app's data lives in its own
   space type, which keeps OAuth consent per app.
4. **"Mine only" needs to be as easy as "ours".** Gift lists and surprise plans must stay in the
   owner's personal space. The SDK should make the private-or-shared choice explicit for each
   object, so private data never ends up in the pair space by default.
5. **Counters come up in more places than goals**: bills, chores, baby logs, savings. That makes
   counters the most-needed op after what's already built, ahead of propose/confirm.
6. **A pair needs a way to share with a third person** without becoming a group: a caregiver, a
   nanny, a wedding planner. A read-only grant from the pair to one outside person covers it
   without the multi-admin problem.
7. **Safety design: assume coercive control is possible.** Shared spending and location data can
   be used to control a partner. Choices to make deliberately:
   - **Can leaving look like being offline?** Today `forbidden` produces `dissolved`, which tells
     the other partner immediately. That may not be what someone leaving safely wants.
   - **No activity tracking:** no read receipts and no "last opened".
   - **An always-visible list of what is shared.**
   - **Honest wording about cached copies.** Revoking access doesn't erase what the other device
     already downloaded.

## Suggested order

1. Encryption between the partners, and the per-purpose pair model. Both change record shapes,
   so settle them before any lexicons exist.
2. Counter ops.
3. Sealed-until-both-answer.
4. Propose/confirm.
