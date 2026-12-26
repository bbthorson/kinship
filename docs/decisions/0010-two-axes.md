# 0010: Closeness, and what you share

Status: accepted and built (2026-12-25), except where it says otherwise.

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

| Part | Where |
|---|---|
| A label: `{ id, name, flower, rhythmDays?, breaks }`. Renaming one touches nothing else | `packages/core/src/vault-ground.ts` |
| A person's labels: ids, main one first. An unknown id is kept and ignored | `VaultContact.grounds` |
| What scoring and suggestions see: each person's main label | `packages/dunbar/src/ground.ts` |
| Flowers, stages, seasons and where plants stand | `apps/mobile/src/garden` |

- Only the main label sets the flower, the rhythm and breaks. The others are for you to read.
- A break keeps its start and end after it's over, so that time never counts as going quiet.
- A score now also says whether someone is `resting`: quiet for four times their usual gap, in the current algorithm.
- Backups include labels. A version from before this can restore such a backup, but drops the labels.
- Deleting a label leaves its id behind, so an older backup doesn't bring it back.

## The plant

- **Place:** each circle has its own bed, but moves nearer while the beds in front are empty and it fits. The order of
  the circles never changes.
- **Flower:** the main label's. Someone with no label grows a plain wildflower, so labeling them visibly changes
  something. Ten flowers are offered, each always with its name or its label in words.
- **Growth:** from the days you've logged a talk on: 1, 5 and 15. Time apart never lowers it. An old friend starts as a
  sprout, because it's what Kinship has seen, not how long you've known them.
- **Season:** in bloom, green, or resting, by the scoring algorithm. A sprout never rests.
- **Never fades:** an evergreen plant stays in bloom once it has flowered (without mulch) and isn't suggested.
- **Mulch:** its clock is stopped, by "Not now" or a break.
- **Birthday:** a warm sparkle around the crown when a birthday is within the next week, also stated in words.
- **In words too:** the garden list says everything the picture does.

## Still open

1. **Is family a ground or something more?** One study of 25 students (Roberts and Dunbar, 2011; see also the 2015
   follow-up on 25 analyzed participants and Wrzus et al., 2013's meta-analysis of 277 studies in
   [`../research.md`](../research.md)) found family ties remain steadier across adulthood and less sensitive to a drop
   in contact than friendships. Read the paper, not only its summary, before giving family a longer default. Today no
   label has a default rhythm.
2. **The numbers.** The ring intervals (7, 30 and 90 days), four times for resting, and 1, 5 and 15 days for growth
   are all guesses, to be changed after living with them.
3. **Built 2026-12-26:** one person's own rhythm (`half_life_set`), evergreen (`evergreen_set`), and a birthday on the plant.
