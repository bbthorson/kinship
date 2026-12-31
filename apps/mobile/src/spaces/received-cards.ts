import { CardChannelRecordSchema, CardContextRecordSchema, DidSchema, ShareableSpaceRefSchema } from '@kinship/core';
import { z } from 'zod';
import { type Db, Json } from '../journal/store';
import type { PulledChanges } from './sync-engine';

const rowShape = {
  space_ref: ShareableSpaceRefSchema,
  cid: z.string(),
  updated_at: z.number().int(),
  revoked_at: z.number().int().nullable(),
};
const Row = z
  .discriminatedUnion('kind', [
    z.object({ ...rowShape, kind: z.literal('channel'), json: Json.pipe(CardChannelRecordSchema) }),
    z.object({ ...rowShape, kind: z.literal('context'), json: Json.pipe(CardContextRecordSchema) }),
  ])
  .transform(({ space_ref: spaceRef, updated_at: updatedAt, revoked_at: revokedAt, json, ...rest }) =>
    rest.kind === 'channel'
      ? { kind: rest.kind, cid: rest.cid, spaceRef, updatedAt, revokedAt, record: CardChannelRecordSchema.parse(json) }
      : { kind: rest.kind, cid: rest.cid, spaceRef, updatedAt, revokedAt, record: CardContextRecordSchema.parse(json) },
  );
export type ReceivedCard = z.infer<typeof Row>;

/**
 * Cards other people share with an account, as last read. `ownerDid` is always the
 * account they were shared with, so signing in as someone else never shows them.
 *
 * Every write is one statement that's safe to repeat. A save that stops halfway isn't
 * acked, so the next pull does it again.
 */
export class ReceivedCards {
  private constructor(private readonly db: Db) {}

  static async open(db: Db): Promise<ReceivedCards> {
    await db.exec(
      `CREATE TABLE IF NOT EXISTS card (
         owner_did TEXT NOT NULL, space_ref TEXT NOT NULL, kind TEXT NOT NULL, cid TEXT NOT NULL,
         json TEXT NOT NULL, updated_at INTEGER NOT NULL, revoked_at INTEGER,
         PRIMARY KEY (owner_did, space_ref))`,
    );
    return new ReceivedCards(db);
  }

  /** A card that's no longer shared is kept and marked, because it's still the last number they gave you. */
  async save(ownerDid: string, { updated, vitality, revoked }: PulledChanges, now: number): Promise<void> {
    // Nothing links other apps' spaces to contacts yet. Failing here stops those changes being acked unsaved.
    if (vitality.length > 0) throw new Error('activity from other spaces has nowhere to be saved');
    const owner = DidSchema.parse(ownerDid);
    for (const card of updated) {
      await this.db.run(
        `INSERT INTO card (owner_did, space_ref, kind, cid, json, updated_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT (owner_did, space_ref) DO UPDATE SET kind = excluded.kind, cid = excluded.cid, json = excluded.json, updated_at = excluded.updated_at, revoked_at = NULL`,
        [owner, card.spaceRef, card.kind, card.cid, JSON.stringify(card.record), now],
      );
    }
    for (const spaceRef of revoked) {
      await this.db.run('UPDATE card SET revoked_at = ? WHERE owner_did = ? AND space_ref = ? AND revoked_at IS NULL', [now, owner, spaceRef]);
    }
  }

  async list(ownerDid: string): Promise<ReceivedCard[]> {
    const rows = await this.db.all('SELECT space_ref, kind, cid, json, updated_at, revoked_at FROM card WHERE owner_did = ? ORDER BY space_ref', [ownerDid]);
    return rows.flatMap((r) => {
      const row = Row.safeParse(r);
      return row.success ? [row.data] : [];
    });
  }

  clear(ownerDid: string): Promise<void> {
    return this.db.run('DELETE FROM card WHERE owner_did = ?', [ownerDid]);
  }
}
