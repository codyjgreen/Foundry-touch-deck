// Preloaded into the relay and the demo bridge during visual tests (node --import): every "now" is
// the same instant, so timestamps they send to the deck never change between runs. Timers are not
// affected; only Date is.
const FIXED = Number(process.env.FTD_VISUAL_NOW);
if (Number.isFinite(FIXED)) {
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(FIXED); }
    static now() { return FIXED; }
  }
  globalThis.Date = FrozenDate;
}
