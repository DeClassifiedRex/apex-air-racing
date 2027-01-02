"""Bake a seamless four-channel landscape field with Blender's mathutils.

Run Blender in background mode with --python scripts/blender-terrain.py.
The game reads linear bytes, avoiding color management and alpha premultiplication.
"""
from pathlib import Path
import numpy as np
from mathutils import noise

SIZE = 512
OUT = Path('public/world/materials/landforms.bin')


def sample(u, v):
    # Warp the coordinates first, then evaluate each material at a different scale.
    p = (u*4, v*4, 3.17)
    dx = noise.fractal(p, .88, 2.1, 4)
    dy = noise.fractal((p[0]+5.6, p[1]-9.3, 7.6), .88, 2.1, 4)
    x, y = u+.047*dx, v+.047*dy
    rock = noise.ridged_multi_fractal((x*8, y*6, 1.77), .81, 2.1, 5, 1., 1.8)
    wind = noise.fractal((x*3, y*16, 6.23), .92, 2.07, 4)
    cells = noise.voronoi((x*12, y*12, 8.71))[0]
    fractures = cells[1]-cells[0]
    canopy = noise.fractal((x*5, y*5, 4.18), .74, 2.04, 6)
    return rock, wind, fractures, canopy


# Wrap both axes with a smooth overlap, keeping adjacent derivatives continuous.
def tile():
    layer = np.empty((SIZE, SIZE, 4), dtype=np.float32)
    for j in range(SIZE):
        v = j/SIZE
        for i in range(SIZE):
            layer[j,i] = sample(i/SIZE, v)
    overlap = SIZE//4
    blend = np.linspace(0, 1, overlap, endpoint=False)
    blend = blend*blend*(3-2*blend)
    for j in range(SIZE):
        for i in range(overlap):
            layer[j,i] = (1-blend[i])*np.array(sample(i/SIZE+1,j/SIZE))+blend[i]*layer[j,i]
    for j in range(overlap):
        for i in range(SIZE):
            row = np.array(sample(i/SIZE,j/SIZE+1))
            if i<overlap:
                row = (1-blend[i])*np.array(sample(i/SIZE+1,j/SIZE+1))+blend[i]*row
            layer[j,i] = (1-blend[j])*row+blend[j]*layer[j,i]
    return layer


field = tile()
for k in range(4):
    channel = field[:,:,k]
    low, high = np.percentile(channel,[1,99])
    channel[:] = np.clip((channel-low)/(high-low),0,1)
    print('Layer',k,'mean',round(float(channel.mean()),3),'variance',round(float(channel.var()),3))
OUT.write_bytes(np.rint(field*255).astype(np.uint8).tobytes())
print('Baked',OUT,OUT.stat().st_size,'bytes')
