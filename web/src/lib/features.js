// Feature registry: which features belong to which edition. Everything is on for now (personal build);
// when editions arrive, `has()` is the one switch, and Premium features live under web/src/premium/.
export const FEATURES = {
  namedScreens: { tier: "premium", name: "Named screens", blurb: "Name every connected screen and manage them from Status." },
};

/** Is a feature available in this build? */
export const has = (id) => !!FEATURES[id];
export const isPremium = (id) => FEATURES[id]?.tier === "premium";
