# 0011: Changing the phone's contacts

Status: accepted (2026-12-25). Ends the read-only stage of decision 0004.

Kinship can now add contacts and edit them. They stay in Android's own database, so the dialer, caller ID and
Google sync see every change, and uninstalling Kinship loses nothing.

## Rules

- **Only what was edited is written.** Each phone number, email, address or date is its own entry in Android, and
  an entry that wasn't changed is never touched. The same goes for parts of an entry: a new surname leaves the
  middle name alone.
- **What can't be read is left alone.** A date in an unusual format is counted on the edit screen and kept as it is.
- **All or nothing.** One save is one batch. If any part fails, none of it is saved.
- **Never over a newer change.** Each account's copy of a person has a version. If a sync changed it while someone was
  typing, the save is refused and they're shown the new version.
- **Checked afterwards.** The contact is read back and compared with what was asked for.
- **Other apps' copies aren't written.** WhatsApp and others keep their own copy of a person and undo changes to it. The
  screen says who keeps a number that can't be changed, and when an old one will still show.
- **New contacts go where Android says**, or else to the account that holds the most contacts. The screen says where.
- **A number someone else already has is pointed out** before saving, so fewer duplicates are made.

## Our own Android code

`expo-contacts` still does the reading. It isn't used for writing, because it:

- deletes every entry it didn't get back when a list is saved, including ones it couldn't read;
- can't say which account an entry belongs to, so an edit can land on WhatsApp's copy;
- can't refuse to overwrite a newer change, choose an account, or join two contacts, which merging needs.

`apps/mobile/modules/contact-store` is a small module that reads and writes single entries. It accepts only the kinds
of entry the edit screen knows and refuses copies it may not change. What to write is decided in `form.ts`, which is
tested without a phone. The module's own tests run against Android's real contacts database on an emulator.

Checked there on 2026-12-25, on Android 16: the database refuses a query for `is_read_only`, although the SDK documents
it. So whether a copy can be changed is judged from its account. Making a copy's name the main one is enough for Android
to show it over the name WhatsApp keeps. A new contact with the same name and number as another is joined to it at once.

## Permission

Android has separate permissions for reading and changing contacts, and shows them to people as one. Once reading is
allowed, it usually grants changing without asking again. So the permission screen says what Kinship does: it changes a
contact only when you save an edit or tap Merge. `expo-contacts` reports no access unless both are granted, which would hide
everyone's contacts after an update, so `permission.ts` checks them apart.

## Starring and deleting (2026-12-26)

- The star is Android's own, so every contacts app shows it.
- Deleting removes every copy in one batch, but only if the contact is still exactly what was on screen: the same copies,
  none changed since. The question names the accounts it goes from, and says Kinship can't undo it.
- A contact that only an app such as WhatsApp keeps can't be deleted here. An app's own copy is deleted with the rest, but
  the app may list the person again.
- Someone deleted here leaves their ring, so their place is free. Talks and notes stay in Kinship in case they come back.

## Photos, nicknames, related people and websites (2026-12-26)

- Photos use Android's Photo Picker (or the system document picker on older versions), so no storage permission is
  needed. Picked images are decoded and scaled down into app cache before saving as a contact photo.
- Nicknames, related people and websites use the same per-entry diffing, version checks and read-only copy rules as
  phones, emails, addresses and dates.
- The new photo and field cases in `ContactStoreTest.kt` should be run on an emulator on the next Android build.

## Not yet

Nothing from the original contact editing list. Merging duplicates is decision 0012.
