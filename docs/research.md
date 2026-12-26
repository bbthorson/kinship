# Research behind Kinship

Peer-reviewed evidence, verified numbers, caveats, and product mappings behind Kinship's three-beat `#research` narrative on the landing page ([`landing-page.md`](landing-page.md)) and its design decisions.

Last verified: 2026-12-26.

## Mortality and social connection context

- **Holt-Lunstad, Smith, & Layton (2010)** — *PLoS Medicine* 7, e1000316 ([doi.org/10.1371/journal.pmed.1000316](https://doi.org/10.1371/journal.pmed.1000316)).
  - **Finding:** Meta-analysis of 148 studies and 308,849 participants over an average follow-up of 7.5 years found a 50% higher likelihood of survival for people with stronger social relationships, comparable to well-established risk factors for early death.
  - **Caveat:** Observational link, not proof that friendship—or any app—causes longer life.

## Beat 1: The attention budget

### Lindenfors, Wartel, & Lind (2021) — *Biology Letters* (Primary anchor)
- **Empirical finding:** Bayesian and GLS phylogenetic extrapolations from primate brain size to humans produce 95% confidence intervals of **4–520** and **2–336**.
- **Takeaway:** Brain-size regressions cannot pin down a single hard biological limit like 150. Frame Kinship's rings as a deliberate time budget, not a ceiling or score.
- **Caveat:** Refutes statistical precision of deriving 150 from primate brain ratios; does not refute that finite time forces prioritization.
- **Source:** [doi.org/10.1098/rsbl.2021.0158](https://doi.org/10.1098/rsbl.2021.0158)

### Saramäki et al. (2014) — *PNAS* (Behavioral proof)
- **Empirical finding:** Tracking mobile phone calls across three intervals over 18 months, only **42%** of top-ranked contacts kept their exact rank from I1 to I2 (**54%** from I2 to I3), yet each person preserved a stable "social signature" dividing finite calling time across alters.
- **Takeaway:** Supports capped ring slots that keep their shape even as individual friends move in and out.
- **Caveat:** Call logs capture voice effort rather than messaging or in-person time.
- **Source:** [doi.org/10.1073/pnas.1308540110](https://doi.org/10.1073/pnas.1308540110)

### Zhou et al. (2005), Roberts et al. (2009), & Dunbar (2020) — Structure baseline
- **Empirical finding:** Layered human groups roughly triple in size (3–5, 9–15, 30–45). Christmas card list mean was **153.5** (n = 43), and Dunbar (2020) reports a ~3.0 mean scaling ratio across 11 layered human datasets.
- **Takeaway:** Supports `5 / 15 / 50` as practical starting defaults (50 rounds up slightly from 30–45).
- **Caveat:** Population averages mask wide individual variation.
- **Sources:**
  - Zhou W-X, Sornette D, Hill RA, Dunbar RIM (2005). *Proc. R. Soc. B* 272, 439–444. [doi.org/10.1098/rspb.2004.2970](https://doi.org/10.1098/rspb.2004.2970)
  - Roberts SGB, Dunbar RIM, Pollet TV, Kuppens T (2009). *Social Networks* 31(2), 138–146. [Semantic Scholar](https://www.semanticscholar.org/paper/Exploring-variation-in-active-network-size%3A-and-ego-Roberts-Dunbar/409bbe9ea26c80fde25d7ad5a950e0544bf30761)
  - Dunbar RIM (2020). *Proc. R. Soc. A* 476, 20200446. [doi.org/10.1098/rspa.2020.0446](https://doi.org/10.1098/rspa.2020.0446)

## Beat 2: The decay problem

### Wrzus, Hänel, Wagner, & Neyer (2013) — *Psychological Bulletin* (Primary anchor)
- **Empirical finding:** Meta-analysis of **277 studies and 177,635 participants** from adolescence to old age. Global networks grow until young adulthood and shrink afterward; personal and friendship networks decrease across adulthood (especially around moves, new jobs, and parenthood), while family network size stays remarkably stable.
- **Takeaway:** Relationship drift is a predictable life-stage pressure, not a personal failing.
- **Caveat:** Synthesizes both cross-sectional and longitudinal studies; period effects also showed shrinking personal/friendship networks over the prior 35 years.
- **Source:** [doi.org/10.1037/a0028601](https://doi.org/10.1037/a0028601)

### Roberts & Dunbar (2015) — *Human Nature* (Asymmetric decay)
- **Empirical finding:** **25 participants analyzed** in multilevel modeling (**1,291 network ties** over **18 months**; 30 started at T1, 29 completed). Across the move from school to university or work, friendships decayed faster than family ties. Decline was buffered most by increased talking for women and shared activities for men.
- **Takeaway:** Keep Kinship open to logging calls, messages, and in-person time together alike rather than only one channel.
- **Caveat:** Narrow UK cohort aged 17–19; small sample.
- **Source:** [doi.org/10.1007/s12110-015-9242-7](https://doi.org/10.1007/s12110-015-9242-7)

### Levin, Walter, & Murnighan (2011) — *Organization Science* (Dormant-tie value)
- **Empirical finding:** Executive MBA field study comparing dormant vs. current ties consulted on important work projects (`22(4):923–939`). Reconnecting previously strong ties delivered both weak-tie novelty/efficiency and strong-tie trust/shared perspective.
- **Takeaway:** Supports Kinship's "resting, not dead" plant state and re-entry without penalty.
- **Caveat:** Studied professional advice on work projects (encouraged by phone or in person), not casual personal friendships—avoid overclaiming identical emotional-support effects.
- **Source:** [doi.org/10.1287/orsc.1100.0576](https://doi.org/10.1287/orsc.1100.0576)

## Beat 3: The reach-out gap and maintenance friction

### Aknin & Sandstrom (2024) — *Communications Psychology* (Behavioral anchor)
- **Empirical finding:** When participants picked an old friend they wanted to reconnect with, had their contact details at hand, and were given time to write, only **27.8% (n = 453)** in Experiment 1 and **36.8% (n = 604)** in Experiment 2 actually sent the message (rounded to **28%** and **37%**). Warming up with a quick note to a current friend made reaching out to someone quiet easier.
- **Caveat:** Western samples; Experiment 2 excluded friendships ended by a falling-out.
- **Source:** [doi.org/10.1038/s44271-024-00075-8](https://doi.org/10.1038/s44271-024-00075-8)

### Liu, Rim, Min, & Min (2023; online 2022) — *J. Pers. Soc. Psychol.* (Primary anchor)
- **Empirical finding:** Across 13 studies, initiators underestimated how much recipients appreciated an unexpected check-in—especially when it came out of the blue (Study 1: predicted M = 5.50, SD = 1.28 vs. actual M = 5.87, SD = 1.27; difference −0.37).
- **Caveat:** Both groups generally rated appreciation above the midpoint, so the gap is reliable but modest rather than dramatic.
- **Source:** [doi.org/10.1037/pspi0000402](https://doi.org/10.1037/pspi0000402)

### Kumar & Epley (2021) — *J. Exp. Psychol. Gen.* (Medium choice)
- **Empirical finding:** People misunderstand how communication media shape connection (`150(3):595–607`), underestimating how warm and connecting voice calls feel compared with text.
- **Takeaway:** Keep **Call** visible right beside **Message**.
- **Source:** [doi.org/10.1037/xge0000962](https://doi.org/10.1037/xge0000962)

### Sandstrom & Boothby (2020) — *Self and Identity* (Supporting context)
- **Empirical finding:** Mini meta-analysis identifying three social fears (enjoyment, liking, conversational ability) that exceed actual experience when initiating conversation.
- **Caveat:** Studied strangers rather than old friends, so used only as supporting context here (not cited as direct old-friend evidence on the landing page).
- **Source:** [doi.org/10.1080/15298868.2020.1816568](https://doi.org/10.1080/15298868.2020.1816568)

## Beat-to-product mapping

| Narrative beat | Product mechanic | Status | Strongest citations | Copy guardrail |
| :--- | :--- | :--- | :--- | :--- |
| **1. Attention budget** | Capped rings (`5`, `15`, `50`) forcing conscious trade-offs | Built | Lindenfors (2021); Saramäki (2014); Zhou (2005); Dunbar (2020) | Never claim 150 is a hard biological limit |
| **2. Decay problem** | Resting vs. bloom states ("resting, not dead"), evergreen "Never fades", custom per-label/per-person rhythms, logging calls/messages/in-person time | Built | Wrzus (2013); Roberts & Dunbar (2015); Levin (2011) | Note Roberts & Dunbar (2015) analyzed `n = 25` and Levin (2011) studied work projects |
| **3. Reach-out gap** | Home nudges, **Call** right beside **Message**, "ask next time" note | Built | Aknin & Sandstrom (2024); Liu (2023); Kumar & Epley (2021) | Frame reminder gaps as design defaults, not clinical rules |
| **3. Warm-up prompt** | Optional low-stakes warm-up note to a current friend before reaching out to someone quiet | Future candidate | Aknin & Sandstrom (2024) | Keep out of claims about current app behavior until built |

## Verification notes (2026-12-26)

- Original landing-page references (Holt-Lunstad 2010, Zhou 2005, Lindenfors 2021, Aknin & Sandstrom 2024 Methods/Results, Liu 2023 APA PDF pp. 1–7 / Tables 1–2) were checked on 2026-12-26.
- Newly added three-beat citations (Saramäki 2014 `42%`/`54%`, Dunbar 2020 `20200446`, Wrzus 2013 `277` studies / `177,635` participants, Roberts & Dunbar 2015 `25` participants / `1,291` ties, Levin 2011 `22(4):923–939`, Kumar & Epley 2021 `150(3):595–607`) were spot-checked against primary publisher/PubMed/PMC records on 2026-12-26.
- Aknin & Sandstrom (2024) Study 7 (`53%` vs. `31%`, `n = 194`) is omitted from the landing page to keep Finding 03 focused.
- On the public landing page, avoid the words "network", "engagement", "CRM", and "relationship management" in prose (exact published paper titles remain unchanged in `#references`).
