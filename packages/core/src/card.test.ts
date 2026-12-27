import { describe, expect, it } from 'vitest';
import { CardChannelRecordSchema, CardContextRecordSchema, CardProfileRecordSchema } from './card';
import { NSID } from './nsid';

describe('card schemas', () => {
  it('parses all five channel variants and accepts unknown open knownValues', () => {
    const records = [
      { $type: NSID.cardChannel, label: 'Cell', value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000001', kind: 'mobile' } },
      { $type: NSID.cardChannel, label: 'Pager', value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000002', kind: 'pager' } },
      { $type: NSID.cardChannel, value: { $type: `${NSID.cardChannel}#email`, address: 'alice@example.test' } },
      { $type: NSID.cardChannel, value: { $type: `${NSID.cardChannel}#address`, street: '1 Main St', locality: 'Portland', region: 'OR', postalCode: '97201', country: 'US' } },
      { $type: NSID.cardChannel, value: { $type: `${NSID.cardChannel}#birthday`, month: 5, day: 14, year: 1990 } },
      { $type: NSID.cardChannel, value: { $type: `${NSID.cardChannel}#messaging`, service: 'matrix', handle: '@alice:example.test' } },
    ];
    for (const r of records) expect(CardChannelRecordSchema.safeParse(r).success).toBe(true);
  });

  it('rejects invalid birthdays and unknown channel value $types', () => {
    expect(CardChannelRecordSchema.safeParse({ value: { $type: `${NSID.cardChannel}#birthday`, month: 13, day: 1 } }).success).toBe(false);
    expect(CardChannelRecordSchema.safeParse({ value: { $type: `${NSID.cardChannel}#fax`, num: '123' } }).success).toBe(false);
  });

  it('parses context and profile records with optional links and timestamps', () => {
    expect(
      CardContextRecordSchema.parse({
        $type: NSID.cardContext,
        name: 'Rugby',
        nickname: 'Ace',
        role: 'Fly-half',
        organization: 'Port City RFC',
        links: [{ url: 'https://example.test', label: 'Club' }],
        updatedAt: '2026-12-27T18:00:00Z',
      }).name,
    ).toBe('Rugby');
    expect(
      CardProfileRecordSchema.parse({
        $type: NSID.cardProfile,
        displayName: 'Alice',
        pronouns: 'she/her',
        bio: 'Hello',
      }).displayName,
    ).toBe('Alice');
    expect(CardContextRecordSchema.safeParse({ name: '' }).success).toBe(false);
  });
});
