# Kinship lexicons

Record lexicons, and the space types that hold them (`space/`):

| Space type | Policy | Holds |
|---|---|---|
| `app.kinship.space.channel` | `com.atproto.managedspace.policy` (decision 0003) | one `app.kinship.card.channel` |
| `app.kinship.space.context` | same | one `app.kinship.card.context` |
| `app.kinship.space.vault` | `com.atproto.personalspace.policy`, skey `self` | sealed `app.kinship.vault.*` and `app.kinship.dunbar.event` |

The policy isn't part of a space-type lexicon: the phone passes it to `createSpace`. `title` is what
people see on the OAuth consent screen. Channel and context skeys are random (TIDs), never slugs (PRD § 1.2).

**The namespace is a working name.** Publishing makes an NSID permanent, and needs DNS control of
the authority domain (`_lexicon.<domain>` TXT). Decide the name first (`docs/open-questions.md`
§ Naming). Every id here must also be in `packages/core/src/nsid.ts`, and a test enforces it.
