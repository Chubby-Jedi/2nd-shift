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
| Space | Jump |
| 1 to 0, mouse wheel | Pick a hotbar slot |
| E | Interact, or put down what you're holding or carrying |
| F | Pick up a pot, a grow light or furniture to move it |
| B | Building view: see the room from above and arrange it with the mouse |
| R, Q | While carrying: turn, or put it away |
| Tab | Phone and character. Tab or Esc closes it |
| Q | Stop watering, filling or harvesting |
| Esc | Pause |

## The loop

1. Pick the grow light in your hotbar (3) and press E to put it down, then a pot under it. Each light fits three pots.
2. Press E on a pot to plant a seed, then again to water it: hold E or the mouse button and follow the ring round the pot. Pouring beside it washes a little back out, so parking in one spot doesn't work. Plants only grow while lit and watered. Refill the can at the kitchen sink.
3. Harvest when it's mature: click each marked bud, or hold and sweep across them. Every plant gives 10, whatever the strain. Stop halfway and you keep what you cut; the rest stays on the plant.
4. Pack at the workbench: drag the buds into the open bag and it closes itself. No aiming, no clock, no grades. E packs without dragging.
5. Sell to Dez at the court or Vern in the park. Each wants a particular strain and pays extra for it, and each only takes so many bags at a time. They pay 20% more during Night Watch, from 9 PM.
6. Spend it at Mostly Open on seeds, pots, lights, better cans, better packing gear and a storage cabinet.
7. At 3 AM the clock stops. Walk home and sleep: that starts the next shift at 8 AM and pays out the XP you earned.

## Shifts, XP and levels

The day runs from 8 AM to 3 AM. From 9 PM it's Night Watch: officers walk the block and pay is a little better. For now they only watch. At 3 AM the clock, the plants and every deadline stop until you sleep, however long you take.

Phone orders earn XP: 20 for turning up plus 4 a bag, and a quarter more during Night Watch. It waits until you sleep, then the End of Shift summary adds it up. Each level asks for more than the last. Nothing depends on your level yet; `state.level.level` is there for when something does.

Times, bonuses and the XP table are at the top of `src/config.js` (`SHIFT`, `NIGHT_WATCH`, `PROGRESSION`).

## Storage

The cabinet ($50) has 20 slots, set by `GEAR.cabinet.slots`. Put it anywhere at home and press E. Drag things between it and your hotbar, shift-click or double-click to send a stack across, right-click to split. What's in it belongs to that property and moves with the cabinet. Empty it before putting it away.

## Phone orders

Press Tab. After your first harvest people start texting orders: say yes, bring the bags to their building, and press E at the door. The map in the phone shows where everyone is, and the marker leads you there once you have enough bags. Pick any place on the map to be pointed there instead; it also shows on the compass along the top (Graphics has a switch for that). Turn up with half the time left for a tip. Missing a promise costs reputation; ignoring a text costs nothing. Reputation brings more customers and more orders at once.

People, ranks and prices are in `src/config.js` (`CLIENTS`, `RANKS`, `ORDERS`), the rules in `src/core/orders.js`, the phone in `src/ui/phone.js`, and the doors in `src/world/doors.js`. To add a customer, add an entry to `CLIENTS` with the id of a building in `src/world/layout.json`.

## Arranging a place

Press B at home. The roof comes off and a grid appears: thin lines are squares (0.6 m), which is what things snap to and what every count means. Thick lines are floor tiles, four squares each. The view always fits the whole room, also while you turn it, until you zoom or drag it yourself. Click something to pick it up, R turns it, click again to put it down, X puts it in storage. Green fits, red doesn't, and the label by the mouse says why. You can't cover the front door, stack things on each other, or wall off the sink, the bed, the workbench or your plants. A yellow FRONT arrow shows which way furniture faces, here and when you carry it on foot.

Ctrl Z and Ctrl Y undo and redo. The strip along the bottom shows how many squares are used, as a bar and in numbers, and the label by the mouse says why something won't fit. History lasts until you close the page (`src/core/history.js`).

### Where you put it matters

Pilar sells three things that only help from the right spot. While you arrange, the floor shows what each one reaches and the label says what you'd get.

- **Water barrel:** pots within 2.2 m stay wet twice as long. While you place it, blue rings mark the pots and plant spots it reaches and pale ones those it misses. You can fill the can there too.
- **Fan:** blows in a straight lane, 4.2 m long. Plants in it grow 35% faster and dry out 40% faster. Furniture and walls stop the breeze; lights and pots don't.
- **Supply shelf:** flush against the workbench, it adds two bags to every fill.

## Where things are

| Path | Holds |
| --- | --- |
| `src/config.js` | Every price, timer, strain and upgrade |
| `src/core/state.js` | The rules, with no graphics code, so they can be tested alone |
| `src/core/grid.js` | The building grid's rules: floor plans, footprints, overlaps, keeping paths clear |
| `src/core/layout.js` | What barrels, fans and shelves do for the things around them |
| `src/world/properties.json` | Every property's size, shape, fixed parts and starting furniture. Only the apartment is built so far |
| `src/world/items.json` | Every placeable thing and its real size |
| `src/core/save.js` | Saving, and repairing damaged saves |
| `blender/` | The scripts that model the city in Blender |
| `src/world/layout.json` | Where every prop, fence and building stands. Blender and the game's collisions both read it |
| `src/assets/city.glb` | The finished model, built from the two above |
| `src/world/model.js` | Loads the model and gives it the game's materials |
| `src/world/city.js`, `apartment.js`, `store.js` | Collisions, signs, lights and the door |
| `src/world/kit.js` | Small 3D parts made in code, for plants and signs |
| `src/world/growmodels.js`, `greenhouse.js` | Plant and gear models, and showing what you've placed |
| `src/entities/` | Player and NPCs |
| `src/systems/` | Interaction, placement, the building view, hands-on animations, packing, conversations |
| `src/core/levels.js`, `storage.js` | XP and levels, and the storage cabinet's slots |
| `src/core/hotbar.js`, `jobs.js`, `journal.js` | Rules for the ten slots, the three minigames, and the phone's journal |
| `src/systems/hands.js`, `jobs.js` | Your hands on screen, and watering, filling and harvesting up close |
| `src/render/sight.js` | Works out what can't be seen, so it isn't drawn |
| `src/ui/` | HUD, hotbar, phone, packing and other panels |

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

These drive the real game in a browser: `npm run test:world` checks for holes in the map and that the apartment fits every light you can buy, `npm run test:e2e` plays a full cycle at real speed (a few minutes), and `npm run test:upgrades` covers upgrades, moving furniture and old saves. `npm run test:build` rearranges the apartment with a mouse and reloads it. `npm run test:layout` checks the gear that cares where it stands. `npm run test:lights` looks at every streetlight and checks for broken pixels. `npm run test:startup` starts from nothing on a machine with no graphics card and checks that menus draw nothing, `npm run test:shop` hammers every purchase and sale, `npm run test:feel` covers the hotbar, the phone and calling off every hands-on job, `npm run test:polish` covers settings changes, the hotbar, steady menus and waypoints, `npm run test:moves` covers jumping, the mouse, the building view's markings, the first shift done from above, quick clicks at a few frames a second and whether anything piles up, `npm run test:shift` plays an evening through 3 AM to bed, then the cabinet, pins and the map, `npm run test:orders` delivers to every front door, and `npm run test:playtest` plays for fifteen minutes and checks the books (add `-- 3` for three). Put `SITE=https://...` in front of any of them to play a finished build instead of the source. They need Playwright: `npm i -D playwright && npx playwright install chromium`.

## Publishing

`.github/workflows/deploy.yml` tests, builds and deploys to GitHub Pages. It only runs when someone starts it:

1. In the repository, set Settings > Pages > Source to **GitHub Actions**.
2. Open Actions > Deploy to GitHub Pages > **Run workflow**.

`npm run build:single` makes `dist-single/2nd-shift.html`, the whole game in one file that opens without a server.

## Graphics

New players get a preset picked from the name of their graphics card: Bare minimum without one, Low for older built-in graphics, Medium for the rest. Names can lie, so while the title is up the game draws a few pictures and times them, and starts lower if it has to. If it runs under 28 FPS for a while it first gives up some pixels, then steps down a preset, and remembers. A preset you pick yourself is only overruled below 8 FPS, and only for that visit. The title is a still picture (`src/assets/title.webp`) unless "Moving title" is on, and nothing is drawn while paused. Graphics, Show FPS has frame times and draw counts.

`src/render/` draws the frame: `quality.js` (presets), `surfaces.js` (textured materials), `pipeline.js` (contact shading, bloom, fog, light shafts, motion blur, colour), `mirror.js` (puddle and shop window reflections), `effects.js` (rain, dust, leaves, moths, steam, lamp beams), `weather.js` (scenery only, never affects prices).

- `python blender/textures.py` makes `src/assets/surfaces.webp`. These tiles are computed noise, not baked from models.
- `npm run build:people` models, unwraps, bakes, rigs and animates Dez, Pilar and Vern (`blender/people.py`), and saves an editable `blender/out/<who>.blend` for each.
- `src/world/surfaces.json` says how each surface looks. `blender/build.py` tags every face on the map with one, from the tables near the top of that file.
- Only two streetlights cast shadows at a time. The pair moves to whichever lamps are nearest (`passShadows` in `src/game.js`).
