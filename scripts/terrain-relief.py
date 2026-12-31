"""Bake visual relief over the original survey. Requires NumPy and SciPy.
Run from repository root after npx tsx scripts/terrain-survey.ts.
Only the additive visual layers are written. Heights in the game data are authoritative.
"""
from pathlib import Path
import gzip
import json
import numpy as np
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

world = Path("public/world")
size = 1921
step = 15000 / (size - 1)
grid = np.arange(size, dtype="f") / 4
z, x = np.meshgrid(grid, grid, indexing="ij")


def bake(course):
    name = course["id"]
    source = (world / (name + ".bin")).read_bytes()
    heights = np.frombuffer(source, "<f4", 481**2).reshape(481, 481)
    def field(offset):
        raw = np.frombuffer(source, "u1", 481**2, offset*481**2).reshape(481, 481)
        return map_coordinates(raw.astype("f") / 255, [z,x], order=1)

    # Same NW-SE triangle interpolation as the collision sampler.
    ix, iz = np.minimum(x.astype("i"),479), np.minimum(z.astype("i"),479)
    u, v = x-ix, z-iz
    a, b = heights[iz,ix], heights[iz,ix+1]
    c, d = heights[iz+1,ix], heights[iz+1,ix+1]
    base = np.where(u+v<=1, a+u*(b-a)+v*(c-a), d+(1-u)*(c-d)+(1-v)*(b-d)).astype("f")
    flow, hollow, slope = field(7), field(8), field(9)
    rng = np.random.default_rng(course["seed"])
    desert = course["biome"]=="desert"
    glacial = course["biome"] in ("alpine","arctic")
    basalt = name=="volcano"
    alpine = name=="midnight"
    angle = rng.uniform(0, np.pi)
    across = (x*np.cos(angle)+z*np.sin(angle))*31.25
    along = (z*np.cos(angle)-x*np.sin(angle))*31.25

    def rock(width, length, offset=0):
        # Anisotropic fields follow the bedding direction across the entire survey.
        coordinates = [(along+offset)/length, (across+offset)/width]
        shape = (int(22000/length)+12, int(22000/width)+12)
        return map_coordinates(rng.normal(0,1,shape).astype("f"), coordinates, order=3, mode="wrap")

    warp = rock(170, 460)*21 + rock(64, 120)*6
    hardness = np.clip(.54 + rock(140, 420)*.18, .15, .9)
    ridge = np.zeros_like(base)
    weight = 1
    for scale in (145, 68, 32, 16):
        line = rock(scale, scale*2.3, warp)
        value = (1-np.minimum(1,np.abs(line)))**2
        ridge += (value-.36)*weight
        weight = .32+.58*value
    strata = base + warp*.36 + across*(.014 if desert else .08) + along*.015
    seam = np.sin(strata*.113 + np.sin(strata*.04)*.9)
    joints = np.maximum(0,1-np.abs(rock(35,180,warp))*3.4)
    fissures = np.maximum(0,1-np.abs(rock(100,24,warp))*4)
    bedrock = np.clip(slope*3.2 + (1-hollow)*.35, .1, 1)
    crust = (ridge*13 + seam*(6 if desert else 2.2) - joints*6 - fissures*3)
    crust *= (.6+hardness)*bedrock*(1.4 if alpine else 1)
    if basalt:
        crust += 5*rock(21,45,warp)
    if glacial:
        crust += 5*rock(38,220,warp)*bedrock
    if name=="dunes":
        crust += np.sin((across+warp)*.095)*3*(1-bedrock)
    grain = rock(18,35)*.8+rock(11,14)*.45
    # Smooth the triangulated base while keeping sharper ridges and fault lines.
    smooth = map_coordinates(heights, [z,x], order=3, mode="nearest")
    offset = np.clip(smooth-base,-16,16)*.85 + crust + grain
    # Drainage incises softer stone. Transport loose sediment downhill to talus.
    offset -= flow*(1-hardness)*np.maximum(0, hollow-.42)*21
    offset += (hollow-.5)*5*(1-bedrock)
    for _ in range(2):
        h = base+offset
        for axis in (0,1):
            diff = np.diff(h,axis=axis)
            transport = np.sign(diff)*np.maximum(0,np.abs(diff)-step*(.78+hardness.take(range(size-1),axis=axis)))*.07
            if axis==0:
                offset[:-1]+=transport
                offset[1:]-=transport
            else:
                offset[:,:-1]+=transport
                offset[:,1:]-=transport
    # Protect all gate rims, the road grid, coast and original collision surface.
    points=np.array(course["points"])
    tree=cKDTree(points[:,[0,2]])
    dist=tree.query(np.stack([x[::8,::8],z[::8,::8]],axis=-1)*31.25-7500)[0]
    clearance=map_coordinates(dist,[z*.5,x*.5],order=1)
    limit=2.5+np.clip((clearance-300)/450,0,1)*21
    if name=="metro":
        limit*=np.clip((np.maximum(np.abs(x-240),np.abs(z-240))-140)/22,0,1)
    limit*=np.clip((base-5)/45,0,1)
    height=base+np.clip(offset,-limit,limit)
    # 10 cm quantization. Delta coding keeps the static downloads compact.
    encoded=np.rint(height*10).astype("<i2")
    delta=np.diff(encoded,axis=1,prepend=np.zeros((size,1),dtype="<i2"))
    packed=gzip.compress(delta.tobytes(),compresslevel=6,mtime=0)
    (world/("relief-"+name+".bin")).write_bytes(packed)
    print(name,len(packed),np.min(height),np.max(height),flush=True)


for course in json.loads(Path("test-results/terrain/survey.json").read_text()):
    bake(course)
