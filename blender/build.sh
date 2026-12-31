#!/bin/sh
# Rebuild the city model, in full and in the light version. PYTHON must have Blender's `bpy` package (pip install bpy).
set -e
cd "$(dirname "$0")/.."
PY="${PYTHON:-python3}"
"$PY" blender/build.py "$@"
LITE=1 "$PY" blender/build.py "$@"
npx gltfpack -i blender/out/city-raw.glb -o src/assets/city.glb -cz -kn -km -vp 16 -vn 8
npx gltfpack -i blender/out/city-lite-raw.glb -o src/assets/city-lite.glb -cz -kn -km -vp 16 -vn 8 -si 0.4 -se 0.0015
npx gltfpack -i blender/out/rooms-lite-raw.glb -o src/assets/rooms-lite.glb -cz -kn -km -vp 16 -vn 8 -si 0.7 -se 0.0004
npx gltfpack -i blender/out/city-seams-raw.glb -o src/assets/city-seams.glb -cz -kn -km -vp 16 -vn 8
ls -l src/assets/*.glb
