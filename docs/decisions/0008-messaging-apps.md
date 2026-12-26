# 0008: The user picks the messaging app for each person

Status: accepted (2026-12-25).

"Message" opened the phone's texting app for everyone. People talk to different people in different apps.

## Decision

- **Kinship opens the conversation in another app.** It never sends or reads messages.
- **It asks once per person, then remembers.** The first tap on Message lists the ways that could work. The pick
  is `messageWith` on `VaultContact`, so it's encrypted and backed up. The contact page has a Change button.
- **Channels are replaceable** (`apps/mobile/src/messaging/channels.ts`), like suggestions (0006) and places to
  look for accounts (0007): text message, Signal, WhatsApp, Telegram and Germ.
- **Only installed apps are offered.** Android answers that only for link schemes declared in the app, listed in
  `apps/mobile/message-app-schemes.json`. It isn't a permission.
- **Kinship can't tell whether the person uses the app.** Signal, WhatsApp or Telegram says so when it opens.
  The exception is Germ, which people declare on their profile.

## Phone numbers

These apps need a country code. A number saved without one is read as being from the phone's own region. If it
still isn't a possible number, only texting is offered.

## Germ

Germ conversations start from AT Protocol accounts, so the contact must be linked to one. Kinship follows the
rules of Bluesky's own Germ button (read from `social-app` on 2026-12-25): it's shown only to people the profile
allows, and the link carries both DIDs. The profile's owner sets the link, so only `landing.ger.mx` is opened.

## To confirm on a phone

- That each app opens at the right conversation. Signal's and WhatsApp's link schemes come from third-party write-ups, not
  their own documentation.
