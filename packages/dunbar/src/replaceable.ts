import type { z } from 'zod';

/** One option in a catalogue: identity, parameter schema, and a factory. */
export interface Definition<Built, Params = unknown> {
  /** Reverse-DNS, like an NSID, so third-party options can't collide. */
  readonly id: string;
  /** Bump when the same params would give different results. */
  readonly version: number;
  readonly label: string;
  readonly description: string;
  /** Every field defaulted, so `{}` is a valid configuration. */
  readonly params: z.ZodType<Params, unknown>;
  create(params: Params): Built;
}

/** Which option to use, and how. Plain data, so it can be saved and synced. */
export interface Choice {
  id: string;
  params?: unknown;
}

export interface Picked<Built> {
  value: Built;
  definition: Definition<Built>;
  /** Set when the choice's params were invalid and the default is used instead. */
  problem?: string;
}

/** The interchangeable options for one job, with a default. */
export class Catalog<Built> {
  private readonly defs = new Map<string, Definition<Built>>();
  private readonly fallback: Definition<Built>;

  // `create` is a method, so TypeScript checks it bivariantly and any concrete
  // definition is assignable here without a cast.
  constructor(definitions: readonly Definition<Built>[], defaultId: string) {
    for (const d of definitions) {
      if (this.defs.has(d.id)) throw new Error(`duplicate id ${d.id}`);
      this.defs.set(d.id, d);
    }
    const fallback = this.defs.get(defaultId);
    if (!fallback) throw new Error(`default ${defaultId} is not in the catalogue`);
    this.fallback = fallback;
  }

  list(): Definition<Built>[] {
    return [...this.defs.values()];
  }

  /**
   * Build the chosen option. An id this build doesn't know (chosen on a newer
   * version on another device) gives the default. So do bad params, with the reason.
   */
  pick(choice: Choice | null | undefined): Picked<Built> {
    const useDefault = () => ({ value: this.fallback.create(this.fallback.params.parse({})), definition: this.fallback });
    const definition = choice ? this.defs.get(choice.id) : undefined;
    if (!definition) return useDefault();
    const params = definition.params.safeParse(choice?.params ?? {});
    return params.success ? { value: definition.create(params.data), definition } : { ...useDefault(), problem: params.error.message };
  }
}
