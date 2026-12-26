# 0004: A standalone Android app comes first

Status: accepted (2026-12-25). Replaces the earlier plan of having no Kinship app and only adopting these
packages into Vox Pop's mobile app. That can still happen: the packages stay free of React Native.

Kinship's first client is an Android app that replaces the phone's **contacts app, not its contacts**. It
shows and, later, edits the contacts already in Android's database, so Google sync, the dialer and caller
ID keep working, and uninstalling Kinship loses no contacts.

## Order

1. **Everyday basics.** Browse, search, call, message; then add and edit.
2. **Rings, interaction logging and the garden walk** (`packages/dunbar`).
3. **Private notes**, with an encrypted backup of everything Kinship itself stores.
4. **Contact actions from other apps**, such as "add to contacts".
5. **Live sharing through Spaces** (decisions 0002 and 0003). This is the first step that needs the broker,
   a live PDS or a settled name.

## Read-only first

Done. Decision 0011 replaced this section on 2026-12-25.

The first version can't change contacts. `app.json` blocks `WRITE_CONTACTS`, so Android itself refuses a
write even if the code has a bug. Editing arrives by removing that line, as a deliberate change.

## Consequences

- iOS is out of scope for now, so the PRD's iOS-specific requirements wait.
- The PRD's dedicated "Kinship" contacts account is only needed at step 5.
- `app.kinship.mobile` is a working package name. Changing it makes Android treat Kinship as a different
  app, which matters once it stores data (step 2).
