# 0012: Merging duplicates

Status: accepted (2026-12-26). Builds on decision 0011.

## Joined, not rewritten

A merge asks Android to show several contacts as one. It uses the phone's own record of which copies belong together
(`AggregationExceptions`), so no entry is changed, copied or deleted, except to mark whose name is shown. The dialer
and every other contacts app show the one contact.

The cost: each account still holds its separate entries. Google Contacts on the web, and a new phone, may show them
apart. The alternative, copying everything into one entry and deleting the others, can't be undone and is easy to
get wrong, so it isn't offered.

## Nothing happens unseen

- Kinship suggests; it never merges by itself, and there is no "merge all".
- Contacts with the same number, email or full name are suggested. They start ticked only if their names also agree. A
  shared number with different names is often a family line, so those are listed apart and start unticked.
- A detail on more than five contacts is ignored: it's a switchboard, not a person.
- The screen shows everything the merged contact will have before anything changes, including its ring, last talk and
  labels in Kinship. Where Android decides, such as which photo is shown, it says so.
- "Different people" is remembered, and that pair isn't suggested again.

## Undo

The merge is written down before it's made: which copies belonged to which contact, whose name each showed, and which of
Kinship's people were on each. Undoing it separates the copies the same way, keeping a WhatsApp copy with the contact it
came with. If one was deleted in the meantime, the rest are still separated. Edits made after the merge stay with the
copy they were made on. When merges are stacked, the newest is undone first.

These records hold Android's ids, so they mean nothing on another phone. They stay in the encrypted database and are
left out of backups (decision 0005).

## Kinship's own records

Nothing is combined there either. Each person keeps their own record, and they're read together while their contacts
are one. The latest ring counts, except that being introduced to Kinship doesn't: logging a first talk with one
duplicate would otherwise take the other out of their ring.

## Checked

On Android 16's contacts database (2026-12-26): joining three contacts changes no entry, the chosen name is shown,
separating them brings back the same names and entries, and the same merge can be made again.

## Manual merging (2026-12-26)

Any two contacts can be merged from a contact's page ("Merge with another contact") or from the Duplicates screen
("Choose two contacts to merge"), using the same preview, undo record and 30-copy limit.

## Not yet

Contacts with more than 30 copies between them.
