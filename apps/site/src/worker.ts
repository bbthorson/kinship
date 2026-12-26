import figtreeNormal from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2';
import literataItalic from '@fontsource-variable/literata/files/literata-latin-wght-italic.woff2';
import literataNormal from '@fontsource-variable/literata/files/literata-latin-wght-normal.woff2';
import { createSiteHandler } from './app';
import metadata from './oauth-client-metadata.json';
import { D1WaitlistStore } from './waitlist';

const oauthMetadataJson = JSON.stringify(metadata);
const fonts = { literataNormal, literataItalic, figtreeNormal };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const handler = createSiteHandler({
      waitlist: new D1WaitlistStore(env.WAITLIST_DB),
      oauthMetadataJson,
      fonts,
      assetVersion: '20261226',
    });
    return handler(request);
  },
} satisfies ExportedHandler<Env>;
