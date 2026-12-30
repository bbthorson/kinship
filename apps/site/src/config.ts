import { z } from 'zod';

export const SiteConfigSchema = z.object({
  brandName: z.string().min(1).max(60),
  tagline: z.string().min(1).max(120),
  siteUrl: z.string().url().transform((u) => u.replace(/\/+$/, '')),
  repoUrl: z.string().url().transform((u) => u.replace(/\/+$/, '')),
  robotsNoIndex: z.boolean(),
  contactEmail: z.string().email().optional(),
});

export type SiteConfig = z.infer<typeof SiteConfigSchema>;

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  brandName: 'Kinship',
  tagline: 'Your contacts, closer',
  siteUrl: 'https://kinship.voxpop.audio',
  repoUrl: 'https://github.com/phonicfactory/kinship',
  robotsNoIndex: true,
};

export interface SiteConfigVars {
  SITE_URL?: string;
  REPO_URL?: string;
  ROBOTS_NOINDEX?: string;
  CONTACT_EMAIL?: string;
}

export function resolveSiteConfig(vars?: SiteConfigVars): SiteConfig {
  const email = vars?.CONTACT_EMAIL?.trim();
  return SiteConfigSchema.parse({
    brandName: DEFAULT_SITE_CONFIG.brandName,
    tagline: DEFAULT_SITE_CONFIG.tagline,
    siteUrl: vars?.SITE_URL?.trim() || DEFAULT_SITE_CONFIG.siteUrl,
    repoUrl: vars?.REPO_URL?.trim() || DEFAULT_SITE_CONFIG.repoUrl,
    robotsNoIndex: vars?.ROBOTS_NOINDEX === undefined ? DEFAULT_SITE_CONFIG.robotsNoIndex : vars.ROBOTS_NOINDEX.trim().toLowerCase() !== 'false',
    contactEmail: email && email.length > 0 ? email : undefined,
  });
}
