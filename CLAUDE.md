# 2nd Shift

First-person, stylized low-poly city business sim. Moving from the browser version (Three.js) to Unity.

- **Unity**: engine, rendering (URP), physics, gameplay, lighting, animation, UI. Project lives in `unity/`.
- **Blender**: every model, rig, texture and prop. Editable sources are the scripts in `blender/`.
- **Do not use Pixelwright here.** This game is 3D, not pixel art. (It stays installed for other projects.)
- Art style: low-poly cartoon. No pixel art, no photorealism, no primitive placeholder models in finished work.
- All production and trading mechanics are fictional: invented strains, arcade timers. Never add real-world instructions.
- Game rules go in `unity/Assets/Scripts/Core` with no Unity types. After changing them run `unity/CoreTests` (see `unity/MIGRATION.md`).
- Do not delete the browser version (`src/`, `index.html`, `tests/`) until Mike approves the finished migration.
- Do not merge to `main` or publish without Mike's approval.
