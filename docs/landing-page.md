# Landing page copy

Status: live preview (2026-12-26). Built in `apps/site` and deployed at `kinship.voxpop.audio` with `noindex`
until the name and research review below are settled. Brand and voice are in [`brand.md`](brand.md).

Numbers in brackets point to the references.

## Opening

**Friendship, studied and put into practice**

Plenty of apps are built to keep you scrolling. Kinship is a contacts app built on research into how friendships last.
It helps you notice who's gone quiet, then sends you off to talk to them.

Button: **Read the research**. Beside it: In development for Android

### Plate 1. A friendship, as it grows in Kinship

- *a* **The flower** is what you share. Everyone from work grows the same kind, and so does everyone from rugby.
- *b* **Its height** is history. It grows with the days you've talked, and never shrinks.
- *c* **Its bloom** is how recently you talked. After a long gap the plant rests, and a call brings it back.
- *d* **Where it stands** is closeness. Your closest people are at the front.

## 50% higher odds of survival for people with stronger social relationships

That's the average across 148 studies and 308,849 people, over an average follow-up of 7.5 years. [1] It's a link, not proof
that friendship lengthens a life. The authors found it comparable to well-established risks for early death.

## Three findings behind the app

### Closeness comes in layers

Across many kinds of human groups, people gather in sizes that roughly triple: 3 to 5, then 9 to 15, then 30 to 45. [2]

**In Kinship:** you place people in rings of about those sizes. A full ring asks you to choose, because time is limited
too.

| Ring | Up to, in Kinship | Groups found |
|---|---|---|
| Closest | 5 | 3 to 5 |
| Close friends | 15 | 9 to 15 |
| Friends | 50 | 30 to 45 |

### Even close friendships fade without contact

Researchers followed 25 students for 18 months as they left school for university or work. On average they grew closer to
family and less close to friends, even their closest ones. Friendships given more time held up better. [3]

**In Kinship:** a plant goes from bloom to green to resting as time passes. Nothing dies, and nothing you've grown is
lost.

Picture captions: Talked lately / A while ago / Long quiet

### We hold back, and it's more welcome than we think

In two experiments, people picked an old friend they wanted to reconnect with, had their details at hand, and were given
time to send a message. Only 28% and 37% sent it. [4] In other experiments, people underestimated how much an unexpected
hello would be appreciated—especially when it came out of the blue. [5]

**In Kinship:** home suggests a person or two, with call and message buttons right there. The distance between meaning
to and doing it is one tap.

Chart, "People asked to write to an old friend": first experiment, 453 people, 28% sent it. Second, 604 people, 37%
sent it.

## A contacts app you're meant to put down

There's no feed to keep up with, and there are no likes and no followers. Kinship suggests someone, opens the calling or
messaging app you already use, and gets out of the way.

- **It replaces your contacts app.** Add, edit and merge the contacts already on your phone, from all your accounts.
- **It remembers what you'd forget.** Birthdays, when you last talked, and what to ask next time.
- **It's private.** No account needed. Your rings, talks and notes are encrypted on your phone, and Kinship never reads
  your messages or call log.

## What the research doesn't settle

- **There's no magic number of friends.** You may have heard that people can keep up with 150. A 2021 study found the
  method behind that figure can't support any single number. [6] Our rings are there to help you choose. They don't
  measure you.
- **How often to talk is our guess.** Kinship starts with a week, a month and three months for the first three rings.
  Those gaps are ours, not from a study.
- **Some of these studies are small.** The one on fading friendships followed 25 students at one point in their lives.
  Yours may work differently.
- **Kinship itself hasn't been studied.** It's built on research about friendship. Nobody has tested yet whether the app
  strengthens one.

## References

1. Holt-Lunstad J, Smith TB, Layton JB (2010). Social relationships and mortality risk: a meta-analytic review.
   *PLoS Medicine* 7, e1000316. [doi.org/10.1371/journal.pmed.1000316](https://doi.org/10.1371/journal.pmed.1000316)
2. Zhou W-X, Sornette D, Hill RA, Dunbar RIM (2005). Discrete hierarchical organization of social group sizes.
   *Proceedings of the Royal Society B* 272, 439–444.
   [doi.org/10.1098/rspb.2004.2970](https://doi.org/10.1098/rspb.2004.2970)
3. Roberts SGB, Dunbar RIM (2015). Managing relationship decay: network, gender, and contextual effects.
   *Human Nature* 26, 426–450. [doi.org/10.1007/s12110-015-9242-7](https://doi.org/10.1007/s12110-015-9242-7)
4. Aknin LB, Sandstrom GM (2024). People are surprisingly hesitant to reach out to old friends.
   *Communications Psychology* 2, 34. [doi.org/10.1038/s44271-024-00075-8](https://doi.org/10.1038/s44271-024-00075-8)
5. Liu PJ, Rim S, Min L, Min KE (2023). The surprise of reaching out: Appreciated more than we think.
   *Journal of Personality and Social Psychology* 124, 754–771.
   [doi.org/10.1037/pspi0000402](https://doi.org/10.1037/pspi0000402)
6. Lindenfors P, Wartel A, Lind J (2021). 'Dunbar's number' deconstructed. *Biology Letters* 17, 20210158.
   [doi.org/10.1098/rsbl.2021.0158](https://doi.org/10.1098/rsbl.2021.0158)

## Footer

**Your contacts, closer**. Kinship is in development for Android

---

## Before it goes live

- **Settle the name**, and keep the page out of search engines (`ROBOTS_NOINDEX = "true"`) until then.
- **Finalize the privacy policy.** Draft privacy notes are live at `/privacy`; review and add a direct removal email (`CONTACT_EMAIL` in `apps/site/wrangler.jsonc`) before launch.
- **Re-check app claims against the release build** before public Android launch (audited against `apps/mobile` 0.8.0 on 2026-12-26).

## Verification notes (2026-12-26)

- **Citations:** References 1, 2, and 6 were read in full; reference 4 Methods 1–7 and Results 1–4 were verified; reference 5 was verified via APA PDF pp. 1–7 (including Tables 1–2 covering all 13 studies) and the APA summary. Copy was tightened for references 1 (`social relationships`, `average follow-up of 7.5 years`), 4 (`wanted to reconnect with, had their details at hand`), and 5 (`unexpected hello`). Reference 4's Study 7 (`53%` vs. `31%`, `n = 194`) was intentionally omitted to keep Finding 03 focused.
- **App claims:** `/` and `/privacy` were audited against `apps/mobile` 0.8.0 (SQLCipher/Keystore, XChaCha20-Poly1305 backups, Android permissions, and Bluesky public API lookups for follows, handle lookups, Germ availability, and optional recent posts). `/privacy` wording was updated for recovery codes and public Bluesky API lookups.
