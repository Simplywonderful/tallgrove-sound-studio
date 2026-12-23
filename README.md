# Tallgrove Sound Studio

Makes music, songs and sound effects for Tallgrove, on your own computer.

**To open it:** double-click `Start Sound Studio.cmd`, or run `npm start` and go to http://localhost:4310. Close the black window to stop it. Needs Node.js 24.

| engine | sings | cost | speed |
| --- | --- | --- | --- |
| Built-in composer | no, it plays the tune | free, no limits, offline | seconds |
| AI, free and slow | yes | free public host | can be hours |
| AI, fast | yes | free Hugging Face token, daily allowance | not tested yet |

**To get a sound into Tallgrove:** open the sound, choose *Prepare for Tallgrove*, download the file and copy the text into Studio, Media library. A second person approves it there.

- Sounds and the library are in `data/`. Copy that folder to back up.
- `node scripts/starter-pack.js` makes a first set of sounds (it skips ones you have).
- Tests: `npm test` and `npm run test:e2e`.
- Plans, research and results are in `replica/`.
- Libraries: lamejs (LGPL-3.0) and mpg123-decoder (MIT). AI model: ACE-Step 1.5 (MIT).
