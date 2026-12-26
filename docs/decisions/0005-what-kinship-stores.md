# 0005: What Kinship stores, and how it's backed up

Status: accepted (2026-12-25).

From step 2 of decision 0004, the app keeps data of its own: rings, logged talks and what to ask next time.
Contacts stay in Android's database. Decision 0011 covers changing them.

## Storage

- One SQLite file, encrypted by SQLCipher with a random 256-bit key. The key is in `expo-secure-store`, so
  Android's Keystore protects it. The app refuses to store anything if a build lacks SQLCipher.
- `expo-sqlite` rather than the PRD's op-sqlite: it's maintained with Expo and includes SQLCipher.
- Two kinds of record, in the plaintext shapes that will later be sealed into the vault space:
  `VaultContact` (`packages/core`) and `DunbarEvent` (`packages/dunbar`).
- Events are append-only, except that a mistaken entry can be undone. Its id stays, empty, so an older
  backup can't bring it back.
- Records from a newer version, including event types this one doesn't know, are kept and backed up unread.
- If Android loses the key, the data can't be read. The app says so and deletes it only when asked.

## Finding people again

Android's contact ids change when contacts merge, re-sync or move to a new phone. So each person has
Kinship's own id, plus the name, numbers and emails last seen. A person is matched by id, then by a shared
number or email with the same name. Anything ambiguous counts as not found, because showing a private note
on the wrong contact is worse. Nothing is deleted, so they return when the contact does.

## Rings and suggestions

- Everyone starts outside the rings (`dormant`), even after a logged talk. Only people in a ring are suggested.
- Closest, Close friends and Friends are `support`, `sympathy` and `affinity`. `clan` isn't offered, and
  only fills with people moved out of a full Friends ring.
- The app uses the cadence algorithm: how long since you talked, with no score. Decision 0006 makes this a setting.
- Talks are logged by hand. The app doesn't ask for the call log.

## Backup

- A file sealed with XChaCha20-Poly1305 (`packages/core/src/backup.ts`). The key is derived with HKDF from a
  generated 24-character recovery code. The code has 120 random bits, so it needs no slow password hashing.
- The user sends the file to an app such as Drive, or saves it in a folder. Neither needs a permission.
- Restoring merges: the newer version of a person wins, and nothing is deleted.
- Backups are made by hand. Home says so when something has changed and the last backup is over two weeks old. Android's own backup stays off, because it would copy the file without its key.
- Kinship can't recover a lost code.
