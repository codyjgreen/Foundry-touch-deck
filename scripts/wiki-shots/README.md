# Wiki screenshots

The pictures in `docs/wiki/images` come from a demo world with no real Foundry behind it:
a four-person party, drawn portraits and a made-up world called The Sunken Keep.

1. Start the demo relay and bridge (leave it running):

   ```sh
   FTD_VISUAL_PORT=39301 FTD_VISUAL_FIXTURE=scripts/wiki-shots/fixture FTD_VISUAL_BRIDGE=scripts/wiki-shots/demo.mjs node test/visual/serve.mjs
   ```

2. In another terminal, take the pictures:

   ```sh
   node scripts/wiki-shots/shoot.mjs
   ```

   To retake only some, list them: `ONLY=deck-tablet,sketch-tablet node scripts/wiki-shots/shoot.mjs`.

For the Trapwright pictures (`traps-tablet`), start the demo with `WIKI_TRAPS=1` as well, and
shoot with `WIKI_TRAPS=1 ONLY=traps-tablet`.

The demo signs in with the test PIN 424242. Nothing here is used by the module, the relay or the tests.
