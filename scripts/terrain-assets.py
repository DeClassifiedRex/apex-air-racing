"""Build the local terrain library from CC0 Poly Haven source files.
Source layout: test-results/terrain/<id>-<pass>.jpg and <id>/<id>.gltf + .bin.
The runtime needs only the resulting WebP images and indexed geometry.
"""
from pathlib import Path
import json, struct
from PIL import Image
import numpy as np

source=Path('test-results/terrain')
target=Path('public/world/materials')
target.mkdir(exist_ok=True)
catalog=json.loads((source/'assets.json').read_bytes())
scans=dict(
    granite='rock_face_03', limestone='marble_cliff_03', sandstone='sandstone_cracks',
    basalt='dark_rock_02', moss='mossy_rock', scree='rocky_terrain_02', gravel='gravel_ground_01',
    soil='dry_ground_01', mud='brown_mud_02', sand='coast_sand_02', grass='grass_ground',
    floor='forest_ground_04', snow='snow_02', ice='snow_field_aerial', bark='pine_bark',
    asphalt='asphalt_snow', meadow='aerial_grass_rock', weathered='aerial_rocks_02')
for name,asset in scans.items():
    size=1024 if name in ('granite','limestone','sandstone','basalt','grass','snow','floor','ice') else 512
    def read(key):
        return Image.open(source/f'{asset}-{key}.jpg').resize((size,size),Image.Resampling.LANCZOS)
    color=read('Diffuse').convert('RGB')
    normal=read('nor_gl')
    arm=read('arm')
    height=read('Displacement').convert('L')
    # AO is stored separately in the color alpha, linear data in the detail image.
    color.putalpha(arm.getchannel(0))
    packed=Image.merge('RGBA',(normal.getchannel(0),normal.getchannel(1),arm.getchannel(1),height))
    color.save(target/(name+'.webp'),quality=86,method=5,alpha_quality=85)
    packed.save(target/(name+'-detail.webp'),quality=91,method=5,alpha_quality=90)


def geometry(asset):
    path=source/asset
    doc=json.loads((path/(asset+'.gltf')).read_bytes())
    buf=np.memmap(path/(asset+'.bin'),dtype=np.uint8,mode='r')
    def get(accessor):
        desc=doc['accessors'][accessor]
        view=doc['bufferViews'][desc['bufferView']]
        start=view.get('byteOffset',0)+desc.get('byteOffset',0)
        types={5126:'<f4',5123:'<u2',5125:'<u4'}
        cols={'SCALAR':1,'VEC2':2,'VEC3':3}[desc['type']]
        return np.frombuffer(buf,types[desc['componentType']],desc['count']*cols,start).reshape(-1,cols)
    return [(get(p['attributes']['POSITION']),get(p['attributes']['NORMAL']),
             get(p['attributes']['TEXCOORD_0']),get(p['indices']).reshape(-1,3))
            for m in doc['meshes'] for p in m['primitives']]


def simplify(p,n,faces,resolution):
    # Preserve the scanned silhouette while welding interior vertices in local space.
    cell=np.floor((p-p.min(0))/np.ptp(p,axis=0)*resolution).astype('i')
    _,inverse,counts=np.unique(cell,axis=0,return_inverse=True,return_counts=True)
    inverse=inverse.ravel()
    def mean(a):
        return np.stack([np.bincount(inverse,x)/counts for x in a.T],axis=1)
    positions=mean(p)
    normals=mean(n)
    normals/=np.maximum(.0001,np.linalg.norm(normals,axis=1,keepdims=True))
    f=inverse[faces]
    f=f[(f[:,0]!=f[:,1])&(f[:,0]!=f[:,2])&(f[:,1]!=f[:,2])]
    f=f[np.unique(np.sort(f,axis=1),axis=0,return_index=True)[1]]
    return positions,normals,f


def cliff_shape(points,resolution):
    # Sample the depth of the actual cliff face on a regular lattice. Close
    # the sides and back so simplification cannot open holes in an overhang.
    from scipy.ndimage import gaussian_filter, distance_transform_edt
    w=resolution*2
    h=resolution
    x,y,z=points.T
    col=np.clip(np.rint((x+.5)*w).astype(int),0,w)
    row=np.clip(np.rint((y+.5)*h).astype(int),0,h)
    depth=np.full((h+1,w+1),-1.)
    np.maximum.at(depth,(row,col),z)
    missing=depth<-.6
    nearest=distance_transform_edt(missing,return_distances=False,return_indices=True)
    depth=depth[tuple(nearest)]
    depth=gaussian_filter(depth,.46)
    gridX,gridY=np.meshgrid(np.linspace(-.5,.5,w+1),np.linspace(-.5,.5,h+1))
    # Fractured strata and a recessed base. Preserve the scanned surface
    # relief at both resolutions using a common continuous deformation.
    edge=np.maximum(0,1-abs(gridX*2)**6)
    shelf=.08*np.sin(14*gridY+gridX*3)+.12*np.cos(gridY*22+gridX*4)
    depth=(depth*.74+.11+shelf)*edge-.18*(1-edge)
    depth-=.13*np.exp(-((gridY+.31)/.09)**2)
    front=np.stack([gridX,gridY,depth],axis=-1).reshape(-1,3)
    back=front.copy()
    back[:,2]=-.54
    pos=np.concatenate([front,back])
    idx=[]
    count=len(front)
    for j in range(h):
        for i in range(w):
            a=j*(w+1)+i
            b=a+1
            c=a+w+1
            d=c+1
            idx.extend([(a,b,c),(c,b,d)])
            if j==0:idx.extend([(a,a+count,b),(b,a+count,b+count)])
            if j==h-1:idx.extend([(c,d,c+count),(d,d+count,c+count)])
            if i==0:idx.extend([(a,c,a+count),(c,c+count,a+count)])
            if i==w-1:idx.extend([(b,b+count,d),(d,b+count,d+count)])
    for a,b,c in [(0,w,count-1),(0,count-1,count-w-1)]:
        idx.append((a+count,c+count,b+count))
    faces=np.asarray(idx)
    normals=np.zeros_like(pos)
    triangles=pos[faces]
    n=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
    for k in range(3):np.add.at(normals,faces[:,k],n)
    normals/=np.maximum(.00001,np.linalg.norm(normals,axis=1,keepdims=True))
    return pos,normals,faces


with (target/'stone.bin').open('wb') as output:
    for asset in ('rock_07','rock_moss_set_01','coastal_cliff_02'):
        for p,n,uv,faces in geometry(asset):
            p=(p-(p.min(0)+p.max(0))*.5)/np.ptp(p,axis=0)
            for resolution in ([36,12] if asset=='coastal_cliff_02' else [10,4]):
                pos,norm,idx=cliff_shape(p,resolution) if asset=='coastal_cliff_02' else simplify(p,n,faces,resolution)
                assert len(pos)<65536
                output.write(struct.pack('<II',len(pos),idx.size))
                output.write(np.concatenate((pos,norm),axis=1).astype('<f4').tobytes())
                output.write(idx.astype('<u2').tobytes())
                print(asset,resolution,len(pos),len(idx))

# Store the fern's actual leaf outlines and UVs, not a rectangular approximation.
p,n,uv,faces=geometry('fern_02')[0]
with (target/'fern.bin').open('wb') as output:
    output.write(struct.pack('<II',len(p),faces.size))
    output.write(np.concatenate((p,n,uv),axis=1).astype('<f4').tobytes())
    output.write(faces.astype('<u2').tobytes())
Image.open(source/'fern_02/textures/fern_02_diff_1k.jpg').save(target/'fern.webp',quality=88)

manifest=['# APEX terrain library','','All source scans and models are [Poly Haven CC0](https://polyhaven.com/license). The game includes only locally processed derivatives. Source textures are 2K, reduced to 512 or 1024 px. RGB stores albedo or normal XY and roughness, alpha stores AO or displacement. Stone meshes are rescaled, decimated and mapped using the local terrain materials.','','| Game asset | Source | Credits |','| --- | --- | --- |']
manifest.insert(3,'\nThe canopy atlas combines projected views of the pine and fir models with original procedural foliage, palms, grass and branch cards. The fern retains its original UVs. Collision-independent relief, plant placement, trunks and additional vegetation geometry are original to APEX.')
for name,asset in list(scans.items())+[(a,a) for a in ['rock_07','rock_moss_set_01','coastal_cliff_02','fern_02','pine_tree_01','fir_tree_01']]:
    authors=', '.join(catalog[asset]['authors'])
    manifest.append(f'| {name} | [{asset}](https://polyhaven.com/a/{asset}) | {authors} |')
(target/'LICENSES.md').write_text('\n'.join(manifest)+'\n',encoding='utf-8')
