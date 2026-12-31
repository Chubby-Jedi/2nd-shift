#!/bin/sh
# Rebuild the characters. PYTHON must have Blender's `bpy` package.
set -e
cd "$(dirname "$0")/.."
for who in ${@:-dez pilar vern officer you}; do
  "${PYTHON:-python3}" blender/people.py "$who"
  if [ "$who" = you ]; then "${PYTHON:-python3}" -c "from PIL import Image; Image.open('blender/out/you.png').save('src/assets/you.webp', quality=86, method=6)"; continue; fi
  npx gltfpack -i "blender/out/$who-raw.glb" -o "src/assets/$who.glb" -cz -kn -vp 16 -vn 10 -vt 14
done
