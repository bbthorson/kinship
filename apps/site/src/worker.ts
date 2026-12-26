import figtreeNormal from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2';
import literataItalic from '@fontsource-variable/literata/files/literata-latin-wght-italic.woff2';
import literataNormal from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2';
import { createSiteHandler } from './app';
import { resolveSiteConfig } from './config';
import metadata from './oauth-client-metadata.json';
import ogImage from './og-image.png';
import { D1WaitlistStore } from './waitlist';

const oauthMetadataJson = JSON.stringify(metadata);
const fonts = { literataNormal, literataItalic, figtreeNormal };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const config = resolveSiteConfig({
      SITE_URL: env.SITE_URL,
      REPO_URL: env.REPO_URL,
      ROBOTS_NOINDEX: env.ROBOTS_NOINDEX,
    });
    const handler = createSiteHandler({
      waitlist: new D1WaitlistStore(env.WAITLIST_DB),
      oauthMetadataJson,
      fonts,
      ogImage,
      config,
    });
    return handler(request);
  },
} satisfies ExportedHandler<Env>;
