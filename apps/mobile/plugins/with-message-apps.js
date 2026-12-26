const { withAndroidManifest } = require('expo/config-plugins');
const schemes = require('../message-app-schemes.json');

/** Lets Kinship ask Android whether these apps are installed. It isn't a permission. */
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const { manifest } = c.modResults;
    manifest.queries ??= [];
    const known = JSON.stringify(manifest.queries);
    const intent = schemes
      .filter((scheme) => !known.includes(`"android:scheme":"${scheme}"`))
      .map((scheme) => ({ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }], data: [{ $: { 'android:scheme': scheme } }] }));
    const [first] = manifest.queries;
    if (first) first.intent = [...(first.intent ?? []), ...intent];
    else manifest.queries.push({ intent });
    return c;
  });
