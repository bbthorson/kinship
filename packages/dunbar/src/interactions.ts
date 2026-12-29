import type { InteractionKind } from './model';

/**
 * What a kind of interaction means. The log stores only the id, so types can be
 * added, renamed for display or reweighted without touching saved data.
 */
export interface InteractionType {
  /** Permanent once logged. */
  id: string;
  /** What you did, as in "Called". */
  label: string;
  /** How much it adds, 0-100, for algorithms that weigh interactions. */
  weight: number;
  /** A passing signal, such as a like, that shouldn't count as talking. */
  light?: boolean;
  /** How to start one from the app, and what the button says. Without it, it can only be logged. */
  start?: { via: 'call' | 'message'; label: string };
}

export class InteractionTypes {
  private readonly types = new Map<string, InteractionType>();

  constructor(types: readonly InteractionType[]) {
    for (const t of types) {
      if (this.types.has(t.id)) throw new Error(`duplicate interaction type ${t.id}`);
      this.types.set(t.id, t);
    }
  }

  /** A kind this build doesn't know, from a newer version or since removed, still counts as talking. */
  get(id: InteractionKind): InteractionType {
    return this.types.get(id) ?? { id, label: 'Talked', weight: 15 };
  }

  list(): InteractionType[] {
    return [...this.types.values()];
  }
}

/** Adding a type is adding it here. */
export const builtInInteractions = new InteractionTypes([
  { id: 'call', label: 'Called', weight: 20, start: { via: 'call', label: 'Call' } },
  { id: 'dm_thread', label: 'Messaged', weight: 15, start: { via: 'message', label: 'Message' } },
  { id: 'in_person', label: 'Met up', weight: 45 },
  /** Over 10 minutes. Nothing measures that yet, so it isn't logged. */
  { id: 'call_long', label: 'Had a long call', weight: 30 },
  { id: 'atproto_reply', label: 'Replied on Bluesky', weight: 8 },
  /** Also covers reposts. */
  { id: 'atproto_like', label: 'Liked a post', weight: 2, light: true },
  /** Content-free activity notice from an opted-in external ATProto Space. */
  { id: 'space_activity', label: 'Shared space activity', weight: 15 },
]);
