# 2nd Shift

A small first-person business sim. The city went quiet, nobody can sleep, and you own a machine that bottles background noise.

This is the first prototype: one city block, one production loop, three people to talk to. Everything runs in the browser. There is no backend, and saves stay in that browser's local storage.

## Play it locally

```bash
npm install
npm run dev
```

Then open the address Vite prints, usually http://localhost:5173.

| Key | Does |
| --- | --- |
| WASD, mouse | Move, look |
| Shift | Sprint |
| E | Interact |
| Tab | Inventory |
| Esc | Pause |

## The loop

1. Load empty jars into the condenser in your apartment and stop the needle in the band three times.
2. Wait for it to run, then collect the Hum. Better timing makes better Hum.
3. Sell it to Dez at the basketball court. He pays 25% more from 8 PM to 5 AM.
4. Buy more jars from Pilar at Mostly Open, and save up for a bigger condenser.

## Where things are

| Path | Holds |
| --- | --- |
| `src/config.js` | Every price, timer and upgrade |
| `src/core/state.js` | The rules, with no graphics code, so they can be tested alone |
| `src/core/save.js` | Saving, and repairing damaged saves |
| `src/world/kit.js`, `props.js`, `buildings.js` | Reusable 3D parts |
| `src/world/city.js`, `apartment.js`, `store.js` | Where those parts go |
| `src/entities/` | Player and NPCs |
| `src/systems/` | Interaction, conversations, tuning minigame |
| `src/ui/` | HUD and panels |

## Tests

```bash
npm test
```

`npm run test:world` checks for holes in the map, and `npm run test:e2e` plays the full loop with real input (a few minutes on a machine with no GPU). Both need Playwright: `npm i -D playwright && npx playwright install chromium`.

## Publishing

`.github/workflows/deploy.yml` tests, builds and deploys to GitHub Pages. It only runs when someone starts it:

1. In the repository, set Settings > Pages > Source to **GitHub Actions**.
2. Open Actions > Deploy to GitHub Pages > **Run workflow**.

`npm run build:single` makes `dist-single/2nd-shift.html`, the whole game in one file that opens without a server.
