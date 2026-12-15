# Spanish Vocab 🎮

A premium, zero-build website of games for memorizing the **spelling and accents** of the
Spanish vocabulary sheets, one unit at a time:

| Unit | Sheet | Words |
| --- | --- | --- |
| **Unidad 1** | *Prepositions, estar and the classroom*: prepositions, the verb estar and classroom nouns | 41 |
| **Unidad 2** | *Adjectives, ser and describing people*: adjectives, the verb ser, questions about people (¿Cómo eres tú?) and other useful words | 41 |

Each unit lives in its own file under `js/units/` (`unidad-1.js`, `unidad-2.js`), with its words in the
sheet's order and cut into six groups of seven. `js/data.js` picks the active unit: the one chosen on this
device, else the newest sheet. Switch units with the **Unidad** pill in the header (or the tabs at the top of
the home page); the page reloads on the other sheet. Every unit keeps its own progress, XP, game bests and
group filter (Unidad 1 under the original `pq.progress.v1` key, Unidad 2 under `pq.u2.progress.v1`), while
sound settings and game preferences are shared. Gendered adjectives accept either form (*artístico* or
*artística*), verb forms accept the bare verb (*soy*, *eres*), and questions are checked without their ¿? marks.

The groups are the site's word filter: pick one or more on the home page, the Words page or the progress page and every game draws only from them. Progress, XP and per-word mastery are stored
in your browser (`localStorage`), and weak words are served more often until they stick.

To add a unit, copy `js/units/unidad-2.js`, give it the next `n` and a new `storage` suffix (e.g. `u3`), add its
`<script>` tag before `js/data.js` in `index.html`, and bump the `?v=` cache-bust.

## Games

| Game | What it trains |
| --- | --- |
| **Energy Run** (platformer) | Running drains energy; answering spelling questions recharges it. Word gates block the path, sliding platforms and lifts carry you across, and a level select lets you replay any level you have unlocked. |
| **Spell Forge** | Type the Spanish word from the English prompt. Accent-only mistakes are diffed letter by letter. |
| **Accent Hunter** | Timed rounds: tap the letters that need an accent or ñ. |
| **Memory Deck** | Spaced-repetition flashcards with pronunciation. |
| **Word Rain** | Arcade typing defense: destroy falling words by spelling them correctly. |
| **Word Highway** | Open-world 3D driving: an endless procedural world of roads and five blocky biomes (plains, forest, desert, snow, badlands), villages and cities, coins, trees, rocks, lava and frozen pools, plus landmarks of each biome (windmills, barns and water towers on the plains; watchtowers, campfires and mushrooms in the forest; pyramids, palms and adobe houses in the desert; igloos, lodges and cabins in the snow; volcanoes, mines and obelisks in the badlands; fountains, bus shelters, radio masts and billboards in cities). A day/night cycle (about eight minutes per day) moves the sun and moon, warms the dawn and dusk sky, brings out the stars, and at night lights the windows, street lamps and the car's headlights. Full car control (gas, brake, reverse, steering, handbrake, nitro) with a speedometer. The world is cut into walled districts; the gates between them sit on the roads and open only when you answer a word question, so you can roam off-road but never skip a gate. Drawn with a perspective projection on canvas, no libraries. |
| **Final Quiz** | The test paper: all 41 words of the unit on one page, each typed from the English with its accents, and a single Submit button that grades the whole paper at once. No multiple choice, no accent tiles, no hints, and the group filter does not apply. Shuffled or in sheet order; blank answers count as missed (a dialog points them out before submitting). The result (correct out of 41, with accent slips counted apart) is kept as best, last and a short history, and the missed words can be practised straight after on a shorter paper. Sits under the games on the home page. |

**Hidden extra:** triple-click the logo on the home page and a blank tab opens with a Playgama car game (Extreme Car Driving Simulator, served from Playgama's partner embed endpoint). The slug and an optional partner id live in `PQ.Garage` in `js/core.js`.

Typing tip: type a vowel or `n`, then press <kbd>`</kbd> to add its accent (a → á, n → ñ). There is
also an on-screen accent bar in every typing game.

## Higgsfield API example

`index.ts` shows the official SDK (`@higgsfield/client`, v2 client) generating a video with
`bytedance/seedance-2.5/text-to-video`. Put your API credentials in `.env.local` as
`HF_CREDENTIALS=key-id:key-secret` (the file is ignored by Git; the SDK reads the variable at
runtime and the value is never printed), then run `npm run higgsfield:example`. It waits for the
request, prints the video URL on success, and exits non-zero on failed, canceled or moderated
requests. Each run is a billable generation. `npm install` is only needed for this example; the
site itself still has no build step.

The home page plays “Vibing” by Pufino and every other page plays “Downtown” by Moavii (both
from freetouse.com, trimmed to the musical part and level-matched, in `assets/music/`). Each
track resumes where it left off when you come back to it. If a recording fails to load, that
page falls back to a generated 40-bar lofi loop (slow swung drums, warm seventh-chord pads, an
electric-piano melody and a vinyl crackle bed, synthesized in the browser). Music starts at 20% so it sits under the
effects; master and effects start at 100%. The effects themselves are built to match the
recordings: soft marimba-like plucks, muted thumps and puffs of filtered air through a shared
lowpass, light compression and a small darkened room, no square or sawtooth bleeps. The 🔊
button at the top of every page opens a quick panel with master, effects and music volume
sliders plus music and mute switches; the same controls sit in the game dock (with a fullscreen button) and under
Progress → Settings.

## Deploying on Cloudflare Pages

This is a static site with **no build step**.

1. Push this repo to GitHub.
2. In Cloudflare → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* → pick the repo.
3. Build settings: **Framework preset:** None · **Build command:** *(leave empty)* · **Build output directory:** `/`
4. Deploy. Every push to the production branch redeploys.

Routing uses URL hashes (`#/play/platformer`), so no `_redirects` rules are needed.
`_headers` adds a few security headers.

## Local development

Just open `index.html`, or serve the folder:

```
npx http-server . -p 8080
```

## Tests

```
node tests/run-all.js            # everything below, in order
node tests/core.test.js          # pure logic tests (normalization, accent checks, SRS)
node tests/quizui.test.js        # the shared question widget in a real browser
node tests/<game>.test.js        # one Playwright test per game / page module
node tests/units.test.js         # the unit switcher and the Unidad 2 sheet (per-unit progress, every route)
node tests/browser.test.js       # whole-site test: every route, every game, leaks, overflow
```

Browser tests use the globally installed Playwright (`npm i -g playwright` + Chromium). They run against
Unidad 1 unless a test asks `launch()` for another unit (`unit: 'u2'`, or `unit: null` for a first visit).
