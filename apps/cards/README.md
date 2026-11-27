# Between Us

A card game for two people in a relationship to get to know each other. Working name. Built on
`packages/pair` (decision 0004). Both partners have an atproto account; there is no
single-device mode.

## Cards

Four original decks in `src/decks.ts`, each mixing three kinds of card:

- **talk**: an open prompt to discuss together. Either partner marks it done.
- **reveal**: each writes an answer, sealed until both have answered.
- **guess**: each picks their own answer and guesses the other's. Sealed until both have answered,
  then scored ("you know Bob 3/5").

Card ids are permanent once shipped: records reference `deck/card`, never the wording.

## Records

| What | Record | From `packages/pair` |
|---|---|---|
| A drawn card | `pair.object`, kind `app.cards.round`, fields `{ deck, card }` | shared objects |
| "We talked about it" | `pair.patch` with `archived: true` | shared objects |
| An answer | `pair.seal` (digest), then `pair.unseal` (answer + salt) | sealed answers |

The answer and salt stay in the sealing device's localStorage until the partner seals. Then that
device reveals on its next open. An answer sealed on one device can only be revealed from that
device.

## Running it

```bash
npm run dev -w @kinship/cards
```

Until the Spaces beta SDK is out, the app runs on `DevStore` (`src/store.ts`): every record goes
in one localStorage list shared by all tabs. Open `?as=alice` and `?as=bob` side by side to play
both partners.

## To do once the beta lands

- A `PairStore` backed by Spaces: browser OAuth sign-in, reading both partners' records, writing
  to your own repo in the pair space.
- Pairing: the invite link and handshake from decision 0004, instead of the hard-coded dev pair.
- Static hosting with `client-metadata.json`.
