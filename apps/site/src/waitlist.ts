import { z } from 'zod';

export const WaitlistInputSchema = z.object({
  email: z.string().trim().min(3, 'Enter an email address.').max(254, 'That email address is too long.').email('Enter a valid email address.'),
  website: z.string().max(200).optional(),
});

export type WaitlistInput = z.infer<typeof WaitlistInputSchema>;

export interface WaitlistEntry {
  email: string;
  emailNormalized: string;
  createdAt: number;
}

export interface WaitlistStore {
  add(entry: WaitlistEntry): Promise<{ created: boolean }>;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class D1WaitlistStore implements WaitlistStore {
  constructor(private readonly db: D1Database) {}

  async add(entry: WaitlistEntry): Promise<{ created: boolean }> {
    const result = await this.db
      .prepare('INSERT OR IGNORE INTO waitlist (email_normalized, email, created_at) VALUES (?, ?, ?)')
      .bind(entry.emailNormalized, entry.email, entry.createdAt)
      .run();
    return { created: (result.meta.changes ?? 0) > 0 };
  }
}

export class MemoryWaitlistStore implements WaitlistStore {
  private readonly rows = new Map<string, WaitlistEntry>();

  async add(entry: WaitlistEntry): Promise<{ created: boolean }> {
    if (this.rows.has(entry.emailNormalized)) return { created: false };
    this.rows.set(entry.emailNormalized, entry);
    return { created: true };
  }

  getAll(): WaitlistEntry[] {
    return [...this.rows.values()];
  }
}
