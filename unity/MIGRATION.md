# Moving 2nd Shift to Unity

The browser version is kept in full on the branch `backup/threejs-browser-version`. That branch includes an unfinished
whole-map graphics pass: it builds and renders, but its full test run was never done.

## Status

| Part | State |
| --- | --- |
| Game rules in C# (`Assets/Scripts/Core`) | Ported. Checked against the original outside Unity, never run inside Unity |
| Save reading and repair | Ported. Same checks |
| Everything below that says "to do" | Not started. No Unity editor has been available yet |

There is no Unity project here yet, only scripts. The editor creates `ProjectSettings` and `Packages` for its own version.

## Audit of the browser version

| System | Original | Unity plan |
| --- | --- | --- |
| Economy, growing, packing, selling, shop, objectives | `src/core/state.js`, `src/config.js` | Done: `GameState.cs`, `Balance.cs` |
| Saves (versions 1 and 2) | `src/core/save.js` | Done: `SaveData.cs`, `SaveCodec.cs`. Storage itself: to do |
| Bag-filling minigame | `src/systems/filler.js` | Rules done: `Filler.cs`. Screen and sound: to do |
| Walking, sprinting, collision | `src/entities/player.js`, `src/world/collision.js` | To do: CharacterController (walk 3.6 m/s, sprint 6.4, eye 1.62 m, radius 0.32) |
| Looking at and using things | `src/systems/interaction.js` | To do (reach 2.7 m, not through walls) |
| Placing pots and lights | `src/systems/placement.js` | To do (0.1 m grid, snaps to light slots) |
| Pouring, harvesting, trading animations | `src/systems/actions.js` | To do. State must still change only when the animation ends |
| Conversations | `src/systems/conversations.js` | To do |
| HUD and panels | `src/ui` | To do |
| Day/night, weather, sound, pigeons, flicker | `src/world/sky.js`, `src/render/weather.js`, `src/core/audio.js` | To do |
| 12 graphics techniques | `src/render` | To do in URP. The shaders do not carry over |

Reusable art: the city, interiors and props (`blender/build.py`, `interiors.py`), rigged Dez, Pilar and Vern with idle and wave clips,
plus a walk clip for Dez (`blender/people.py`), and the tiling surface textures (`blender/textures.py`).
Plants, pots, cans, bags and scissors are built in code (`src/world/growmodels.js`) and need modelling in Blender.

## Saves

- The C# version reads and writes the same JSON as the browser version.
- A Unity web build on the same GitHub Pages address can read the old save from the browser's `localStorage`, key `2nd-shift/save`,
  through a small browser plugin. Copy it to a new key first so the old game keeps working. To do.
- A Windows build cannot see browser storage. It needs an export/import step (copy and paste the save text). To do.
- Coordinates: Three.js is right-handed and Unity is left-handed, so one axis flips. Saves keep the original coordinates and the
  flip happens where the scene is drawn.

## Checking the rules

`trace.mjs` plays random games with the original JavaScript and records every result. The C# program replays them and compares.

    cd unity/CoreTests && node trace.mjs && dotnet run
