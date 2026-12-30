# Moving 2nd Shift to Unity

The browser version is kept in full on the branch `backup/threejs-browser-version`. That branch includes an unfinished
whole-map graphics pass: it builds and renders, but its full test run was never done.

## Status

| Part | State |
| --- | --- |
| Game rules in C# (`Assets/Scripts/Core`) | Ported. Checked against the original outside Unity, never run inside Unity |
| Save reading and repair | Ported. Same checks |
| Rigged Dez, Pilar, Vern (`Assets/Art/People/*.fbx`) | Exported and re-read in Blender. Not imported into Unity yet |
| City, interiors, street, park (`Assets/Art/City/*.fbx`) and surface textures (`Assets/Art/Surfaces`) | Same |
| Everything below that says "to do" | Not started |

There is no Unity project here yet, only scripts. The editor creates `ProjectSettings` and `Packages` for its own version.

## Next session: start here

This runs on Mike's PC, with Unity 6000.3.10f1 plus its Web and Windows build modules.

1. Look at what is really installed (Unity editor and license, any Unity plugin or MCP server, Blender, Blood Code). Do not invent results
   for a missing tool. Blood Code could not be found earlier.
2. Create a URP project in this `unity/` folder without losing `Assets/Scripts/Core`, `Assets/Art` or `CoreTests`.
   Add `com.unity.nuget.newtonsoft-json`, which the save code needs. Commit the `.meta` files.
3. Import one neighborhood: the apartment, its street, the shop (Pilar), the court (Dez) and the park (Vern). The art is in `Assets/Art`,
   exported by `blender/fbx.py` and `blender/unity_surfaces.py`. What the importer needs to know:
   - City meshes have no UVs. Their surface type is in the vertex colour alpha, stored as (id * 8 + 4) / 255. The table is
     `src/world/surfaces.json` and `src/render/surfaces.js` shows how a shader turns it into textures. Vertex colours are linear.
   - `surfaces.png` is a 1 x 9 flipbook for a Texture2DArray, linear: R normal x, G normal y, B roughness, A tint.
   - `<who>_mask.png` is linear: R metallic, G occlusion, B skin thinness, A smoothness. `<who>_normal.png` is an OpenGL normal map.
   - `Parts.fbx` holds the front door and a pigeon, which move, so they are not placed in the city.
4. Make the whole loop work there: place light and pots, plant, water, harvest, pack, sell, buy, sleep, save and load.
5. Test in play mode and in real Windows and web builds. Measure FPS on the real graphics card and report what was not tested.
6. Show Mike the result and wait for approval before migrating the rest of the world.

What Mike asked for: the 12 graphics techniques (procedural noise, normal maps, roughness/smoothness maps, ambient occlusion, HDRI
environment lighting, soft shadows, planar reflections, subsurface scattering approximation, particles, volumetric light, optional motion
blur, cinematic color grading), better movement, physics and animation, adjustable graphics settings, 60 FPS, GitHub as the source,
a web build for GitHub Pages if it fits, and a Windows build. Low-poly cartoon look throughout.

Known limits to check early: GitHub rejects single files over 100 MB, and Pages cannot set compression headers, so a web build needs
Unity's "Decompression Fallback" setting or no compression.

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
