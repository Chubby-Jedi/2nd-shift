"""Repack src/assets/surfaces.webp for Unity: 9 tiles stacked top to bottom (a 1 x 9 flipbook Texture2DArray).
R normal x, G normal y, B roughness, A tint (0.5 = unchanged). Import as linear, not sRGB. Needs Pillow and numpy."""
import os
import numpy as np
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); N = 512
src = np.asarray(Image.open(os.path.join(here, '..', 'src', 'assets', 'surfaces.webp')).convert('L'))
out = np.stack([src[:, k * N:(k + 1) * N] for k in range(4)], -1)
dst = os.path.join(here, '..', 'unity', 'Assets', 'Art', 'Surfaces'); os.makedirs(dst, exist_ok=True)
Image.fromarray(out, 'RGBA').save(os.path.join(dst, 'surfaces.png'))
print(out.shape, out.reshape(9, -1, 4).mean(1).round().astype(int).tolist())
