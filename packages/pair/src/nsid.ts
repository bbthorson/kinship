/**
 * Pair NSIDs. Working names, independent of Kinship's namespace on purpose:
 * this package imports nothing from @kinship/core (decision 0004). No lexicon
 * JSON is published until the topology question there is answered.
 */
export const PAIR_NS = 'app.pair';

export const PAIR_NSID = {
  link: `${PAIR_NS}.link`,
  object: `${PAIR_NS}.object`,
  patch: `${PAIR_NS}.patch`,
  seal: `${PAIR_NS}.seal`,
  unseal: `${PAIR_NS}.unseal`,
} as const;
