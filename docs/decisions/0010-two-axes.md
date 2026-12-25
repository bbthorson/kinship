# 0010: Closeness, and what you share

Status: proposed (2026-12-25). Nothing here is built.

Today one value, the ring, decides everything: who is suggested, how often, and where they stand. But a teammate
seen every week and an old friend called twice a year aren't different amounts of the same thing.

## Two axes

| | Closeness | What you share |
|---|---|---|
| Asks | How much does this person matter to me? | What does this friendship run on? |
| Values | The rings | Labels the user writes: Rugby, Family, Work, College |
| How many | One per person, with caps | Any number. The first is the main one. No caps |
| Changes | Rarely | When life does |

They're independent. Moving someone along one never moves them along the other, and a person can have either
without the other. A label alone never puts someone in a ring, so it never makes them suggested.

In code and docs, one thing shared is a **ground**, short for common ground. "Context" is taken.

## Not the same as a context

A context (`app.kinship.card.context`) is a version of *your* details that you share with people. A ground is a
private label about *a friendship*. Rugby can be both, and a ground could later suggest a context to share, but
sharing something must always be its own choice.

## What a ground can change

- **Rhythm.** The usual gap between talks comes from the most specific thing known: the person's own rhythm
  (`half_life_set`), then their main ground's, then the ring's.
- **Quiet spells.** A ground can be paused, like a sport out of season. Its people's clocks stop, as with a snooze.
- **Suggestions.** A suggester can see grounds, so a reason can be "Rugby starts again" and not only "it's been a while".
- **The garden.** Closeness is how near the front a plant stands. The main ground is the kind of flower.

## What stays true

- **The user writes the labels.** Kinship never works them out from messages, employers, names or accounts.
  Labels can say something sensitive, such as a faith or an illness.
- **Private.** Sealed with everything else, never in a lexicon, never shared.
- **Optional.** With no grounds, everything works as it does now.
- **Rings, caps and the log don't change.** Existing data needs no migration.

## Shape

- The list: `{ id, name, flower, rhythmDays?, pausedUntil? }`, in the user's preferences. Renaming one touches nothing else.
- `VaultContact.grounds`: ids, main one first. An unknown id is kept and ignored.
- Algorithms and suggesters receive grounds as input. They're opinions about the log, so they can ignore them.
- Backups have to include the list. The format has no place for it today.

## To settle first

1. **Someone with no ground.** Either a plain flower that means "not said", or a random one that means nothing. A
   plain one is more honest, but a new garden would all look the same.
2. **More grounds than flowers.** Five kinds are drawn. Colors could double that. Past about ten they stop being
   recognizable, so the label always has to be readable too.
3. **Is family a ground or something more?** One study of 25 students (Roberts and Dunbar, 2011) found family ties
   less sensitive to a drop in contact than friendships. Read the paper, not only its summary, before giving
   family a longer default.
4. **Default rhythms.** The ring intervals (7, 30 and 90 days) are guesses. Try both axes on a handful of real
   friendships before choosing defaults.
