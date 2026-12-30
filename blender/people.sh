#!/bin/sh
# Rebuild the characters. PYTHON must have Blender's `bpy` package.
set -e
cd "$(dirname "$0")/.."
for who in ${@:-dez pilar vern}; do
  "${PYTHON:-python3}" blender/people.py "$who"
  npx gltfpack -i "blender/out/$who-raw.glb" -o "src/assets/$who.glb" -cz -kn -vp 16 -vn 10 -vt 14
done
