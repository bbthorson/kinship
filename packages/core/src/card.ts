import { z } from 'zod';
import { NSID } from './nsid';

/**
 * Zod schemas matching `lexicons/app/kinship/card/{profile,channel,context}.json`.
 * Lexicon `knownValues` stay open bounded strings so future values parse cleanly.
 */
export const CardLinkSchema = z.object({
  url: z.string().min(1).max(2048),
  label: z.string().max(640).optional(),
});
export type CardLink = z.infer<typeof CardLinkSchema>;

export const CardPhoneSchema = z.object({
  $type: z.literal(`${NSID.cardChannel}#phone`),
  e164: z.string().min(1).max(16),
  kind: z.string().min(1).max(64).optional(),
});
export type CardPhone = z.infer<typeof CardPhoneSchema>;

export const CardEmailSchema = z.object({
  $type: z.literal(`${NSID.cardChannel}#email`),
  address: z.string().min(1).max(320),
});
export type CardEmail = z.infer<typeof CardEmailSchema>;

export const CardAddressSchema = z.object({
  $type: z.literal(`${NSID.cardChannel}#address`),
  street: z.string().max(512).optional(),
  locality: z.string().max(128).optional(),
  region: z.string().max(128).optional(),
  postalCode: z.string().max(32).optional(),
  country: z.string().max(2).optional(),
});
export type CardAddress = z.infer<typeof CardAddressSchema>;

export const CardBirthdaySchema = z.object({
  $type: z.literal(`${NSID.cardChannel}#birthday`),
  year: z.number().int().optional(),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
});
export type CardBirthday = z.infer<typeof CardBirthdaySchema>;

export const CardMessagingSchema = z.object({
  $type: z.literal(`${NSID.cardChannel}#messaging`),
  service: z.string().min(1).max(64),
  handle: z.string().min(1).max(256),
});
export type CardMessaging = z.infer<typeof CardMessagingSchema>;

export const CardChannelValueSchema = z.discriminatedUnion('$type', [
  CardPhoneSchema,
  CardEmailSchema,
  CardAddressSchema,
  CardBirthdaySchema,
  CardMessagingSchema,
]);
export type CardChannelValue = z.infer<typeof CardChannelValueSchema>;

export const CardChannelRecordSchema = z.object({
  $type: z.literal(NSID.cardChannel).optional(),
  label: z.string().max(640).optional(),
  value: CardChannelValueSchema,
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});
export type CardChannelRecord = z.infer<typeof CardChannelRecordSchema>;

const CardBlobRefSchema = z.unknown();

export const CardContextRecordSchema = z.object({
  $type: z.literal(NSID.cardContext).optional(),
  name: z.string().min(1).max(640),
  nickname: z.string().max(640).optional(),
  role: z.string().max(1280).optional(),
  organization: z.string().max(1280).optional(),
  avatarOverride: CardBlobRefSchema.optional(),
  links: z.array(CardLinkSchema).max(12).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});
export type CardContextRecord = z.infer<typeof CardContextRecordSchema>;

export const CardProfileRecordSchema = z.object({
  $type: z.literal(NSID.cardProfile).optional(),
  displayName: z.string().min(1).max(640),
  pronouns: z.string().max(320).optional(),
  bio: z.string().max(3000).optional(),
  avatar: CardBlobRefSchema.optional(),
  links: z.array(CardLinkSchema).max(12).optional(),
});
export type CardProfileRecord = z.infer<typeof CardProfileRecordSchema>;
