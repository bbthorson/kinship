# Mobile client

There is no separate Kinship app. **Kinship replaces Vox Pop's contact management**, and its
client is Vox Pop's `apps/mobile` (Expo + op-sqlite), which adopts the packages here:

| From here | Replaces in Vox Pop's `apps/mobile` |
|---|---|
| `@kinship/dunbar` (rings, garden walk, algorithm catalogue) | the CRM's score / cadence / lifecycle |
| Sealed vault records (`app.kinship.vault.contact`) | CRM notes, tags and labels held by the BFF (`/api/v1/people/*`, `crm_enrichment_mirror`) |
| Channel/context spaces + the broker | nothing yet: contacts are device-only today |
| Shadow contacts (`sourceOfTruth = 'native'`) | the existing `expo-contacts` import |

## Migration, in outline

1. **Packages first.** Vox Pop's mobile app depends on `@kinship/dunbar` and runs it alongside the
   current CRM, read-only, to compare garden-walk output with today's scores.
2. **Vault.** Generate the vault key on device and seal existing CRM notes into
   `app.kinship.vault.contact`. Then stop writing them to the BFF and delete the server copy. This is
   the step that moves private notes off Vox Pop's servers.
3. **Spaces.** Channel/context spaces, bundles and the broker (Phase 2). See below.

## Talking to spaces

Use `@atproto/lex-space`; none of this is built yet.

- **Create** each channel and context space with `managedspace.policy`, `managingApp` =
  `<broker DID>#kinship_broker` (decision 0003).
- **Subscribe** to a contact's spaces: `POST /api/v1/watches` with this install's random device id, then open
  each space with the returned endpoint and token as its `notifyRegistrationProvider` (decision 0002).
- **Update** on a push or on app open: `GET /api/v1/changes`, pull each space, then
  `POST /api/v1/changes/ack` with the items exactly as listed.
- **Revoke** with `POST /api/v1/revocations`. No PDS call is needed. The other person can keep reading for
  about 10 minutes, so don't say "immediately".
- **`SpaceNotFound`** on a contact's space means it was revoked or deleted: stop updating that contact.

The packages stay free of React Native and op-sqlite imports, so they can be used inside Vox
Pop's repo or anywhere else. Where this code finally lives (this repo, or folded into Vox Pop) is
open, with the naming question in `docs/open-questions.md`.
