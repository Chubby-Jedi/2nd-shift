# 2nd Shift

A small first-person business sim. You have a tiny apartment, one grow light, and customers who already know your name.

One city block, one loop: buy supplies, plant, water, wait, harvest, package, sell, reinvest. It's a cartoon version of the trade with made-up strains and arcade timers, not growing advice. Everything runs in the browser. There is no backend, and saves stay in that browser's local storage.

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
| E | Interact, or put down what you're carrying |
| F | Pick up a pot or grow light to move it |
| R, Q | While carrying: turn, or put it away |
| Tab | Inventory |
| Esc | Pause |

## The loop

1. Press Tab and place your grow light, then a pot under it. Each light fits three pots.
2. Press E on a pot to plant a seed, then again to water it. Plants only grow while lit and watered. Refill the can at the kitchen sink.
3. Harvest when it's mature. A plant that never ran dry gives an extra bud.
4. Pack buds at the workbench: hold to fill, let go in the gold band. Those bags are Crisp and sell for more.
5. Sell to Dez at the court or Vern in the park. Each wants a particular strain and pays extra for it, and each only takes so many bags at a time. Prices go up from 8 PM to 5 AM.
6. Spend it at Mostly Open on seeds, pots, lights, better cans and better packing gear.

## Where things are

| Path | Holds |
| --- | --- |
| `src/config.js` | Every price, timer, strain and upgrade |
| `src/core/state.js` | The rules, with no graphics code, so they can be tested alone |
| `src/core/save.js` | Saving, and repairing damaged saves |
| `blender/` | The scripts that model the city in Blender |
| `src/world/layout.json` | Where every prop, fence and building stands. Blender and the game's collisions both read it |
| `src/assets/city.glb` | The finished model, built from the two above |
| `src/world/model.js` | Loads the model and gives it the game's materials |
| `src/world/city.js`, `apartment.js`, `store.js` | Collisions, signs, lights and the door |
| `src/world/kit.js` | Small 3D parts made in code, for plants and signs |
| `src/world/growmodels.js`, `greenhouse.js` | Plant and gear models, and showing what you've placed |
| `src/entities/` | Player and NPCs |
| `src/systems/` | Interaction, furniture placement, hands-on animations, packing, conversations |
| `src/ui/` | HUD and panels |

## Changing the city

The city is modelled by Python scripts that run inside Blender 5.3. You only need this to change how the world looks; the finished model is in the repository.

```bash
pip install bpy==5.3.1   # Blender as a Python 3.13 package
npm run build:city
```

To move something, edit `src/world/layout.json` and rebuild. That moves both the model and what you bump into. Shapes live in `blender/props.py`, `buildings.py`, `interiors.py` and `ground.py`. `npm run build:city -- --fast` bakes rougher shading for quick looks.

The build also writes `blender/out/city.blend`, with every object separate and named, for looking around in Blender. It's a copy: edits made there don't reach the game.

## Tests

```bash
npm test
```

These drive the real game in a browser: `npm run test:world` checks for holes in the map and that the apartment fits every light you can buy, `npm run test:e2e` plays a full cycle at real speed (a few minutes), and `npm run test:upgrades` covers upgrades, moving furniture and old saves. `npm run test:lights` looks at every streetlight and checks for broken pixels. They need Playwright: `npm i -D playwright && npx playwright install chromium`.

## Publishing

`.github/workflows/deploy.yml` tests, builds and deploys to GitHub Pages. It only runs when someone starts it:

1. In the repository, set Settings > Pages > Source to **GitHub Actions**.
2. Open Actions > Deploy to GitHub Pages > **Run workflow**.

`npm run build:single` makes `dist-single/2nd-shift.html`, the whole game in one file that opens without a server.

## Graphics

`src/render/` draws the frame: `quality.js` (presets), `surfaces.js` (textured materials), `pipeline.js` (contact shading, bloom, fog, light shafts, motion blur, colour), `mirror.js` (puddle and shop window reflections), `effects.js` (rain, dust, leaves, moths, steam, lamp beams), `weather.js` (scenery only, never affects prices).

- `python blender/textures.py` makes `src/assets/surfaces.webp`. These tiles are computed noise, not baked from models.
- `npm run build:people` models, unwraps, bakes, rigs and animates Dez, Pilar and Vern (`blender/people.py`), and saves an editable `blender/out/<who>.blend` for each.
- `src/world/surfaces.json` says how each surface looks. `blender/build.py` tags every face on the map with one, from the tables near the top of that file.
- Only two streetlights cast shadows at a time. The pair moves to whichever lamps are nearest (`passShadows` in `src/game.js`).
