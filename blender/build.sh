#!/bin/sh
# Rebuild the city model. PYTHON must have Blender's `bpy` package (pip install bpy).
set -e
cd "$(dirname "$0")/.."
"${PYTHON:-python3}" blender/build.py "$@"
npx gltfpack -i blender/out/city-raw.glb -o src/assets/city.glb -cz -kn -km -vp 16 -vn 8
# Fewer triangles for the Low setting
npx gltfpack -i blender/out/city-raw.glb -o src/assets/city-low.glb -cz -kn -km -vp 16 -vn 8 -si 0.35 -sa
ls -l src/assets/*.glb
