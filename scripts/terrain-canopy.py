"""Bake tree views from the local Poly Haven models and generate branch cards.
Run after terrain-assets.py with the same local source directory.
"""
from pathlib import Path
import json
import math
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

source=Path('test-results/terrain')
target=Path('public/world/materials')
rng=np.random.default_rng(942)
atlas=Image.new('RGBA',(2048,2048))
size=512


def tile(i):
    return (i%4*size,i//4*size)


def conifer(name,index):
    root=source/name
    doc=json.loads((root/(name+'.gltf')).read_bytes())
    binary=np.memmap(root/(name+'.bin'),dtype='u1',mode='r')
    def read(key,columns):
        accessor=doc['accessors'][key]
        view=doc['bufferViews'][accessor['bufferView']]
        return np.frombuffer(binary,'<f4',accessor['count']*columns,view.get('byteOffset',0)).reshape(-1,columns)
    mesh=doc['meshes'][0]
    positions=[]
    colors=[]
    for part in mesh['primitives']:
        attrs=part['attributes']
        xyz=read(attrs['POSITION'],3)
        stride=max(1,len(xyz)//1800000)
        p=xyz[::stride]
        uv=read(attrs['TEXCOORD_0'],2)[::stride]
        if part['material']==3:
            color=np.full_like(p,[85,64,49])
        else:
            material=doc['materials'][part['material']]['name']
            tex=np.asarray(Image.open(root/f'textures/{material}_diff_1k.jpg'))
            u,v=(uv*tex.shape[0]).astype('i').T%tex.shape[0]
            color=tex[v,u].astype('f')
            if part['material']==2 and name=='pine_tree_01':
                color=color*.47+np.array([34,59,31])
            elif part['material']==2:
                color=color*.66+np.array([9,21,12])
        shade=np.clip(.55+.5*p[:,1]/20+.16*p[:,2]/3,.45,1.15)
        positions.append(p)
        colors.append(np.clip(color*shade[:,None]*1.14,0,255).astype('u1'))
    p=np.concatenate(positions)
    c=np.concatenate(colors)
    p[:,1]-=p[:,1].min()
    p/=p[:,1].max()
    for k in range(3):
        a=k*math.pi*.5
        x=p[:,0]*math.cos(a)+p[:,2]*math.sin(a)
        y=p[:,1]
        depth=p[:,2]*math.cos(a)-p[:,0]*math.sin(a)
        if k==2:
            x,y,depth=p[:,0],p[:,2]+.5,p[:,1]
        col=np.clip((x*1.9+.5)*490+11,1,510).astype('i')
        row=np.clip(501-y*490,1,510).astype('i')
        order=np.argsort(depth)
        image=np.zeros((size,size,4),'u1')
        image[row[order],col[order],:3]=c[order]
        image[row[order],col[order],3]=255
        # Fill sampling holes, retain the fine silhouettes and gaps.
        mask=Image.fromarray(image[:,:,3]).filter(ImageFilter.MaxFilter(3))
        blurred=Image.fromarray(image).filter(ImageFilter.GaussianBlur(1.3))
        rgb=np.array(blurred).astype('f')
        rgb[:,:,:3]*=255/np.maximum(1,rgb[:,:,3,None])
        rgb[:,:,3]=np.asarray(mask)
        atlas.paste(Image.fromarray(np.clip(rgb,0,255).astype('u1')),tile(index+k))


def branch(index,kind):
    img=Image.new('RGBA',(size,size))
    d=ImageDraw.Draw(img)
    for i in range(12 if kind!='palm' else 1):
        base=np.array([256,487])
        angle=(i-5.5)*.17 if kind!='palm' else 0
        length=rng.uniform(226,455) if kind!='palm' else 455
        tip=base+length*np.array([math.sin(angle),-math.cos(angle)])
        v=(tip-base)/length
        normal=np.array([-v[1],v[0]])
        d.line([tuple(base),tuple(tip)],fill=(99,85,60,255),width=5)
        for j in range(54):
            t=j/54
            dist=(1-t**2)*rng.uniform(14,65) if kind!='palm' else (math.sin(t*math.pi)**.6)*118
            for side in (-1,1):
                origin=base+v*length*t
                end=origin+normal*side*dist+v*rng.uniform(10,55)
                shade=rng.uniform(.7,1.3)*(.68+t*.44)
                color=np.array([88,110,56] if kind!='pine' else [51,78,45])*shade
                if kind=='leaf':
                    d.line([tuple(origin),tuple(end)],fill=(75,62,43,255),width=2)
                    for k in range(4):
                        xy=origin+(end-origin)*k*.25
                        r=rng.uniform(4,9)
                        d.ellipse([tuple(xy-r),tuple(xy+r)],fill=tuple(np.clip(color*rng.uniform(.6,1.3),0,255).astype(int))+(255,))
                else:
                    d.line([tuple(origin),tuple(end)],fill=tuple(np.clip(color,0,255).astype(int))+(255,),width=5 if kind=='palm' else 3)
    atlas.paste(img,tile(index))


def broadleaf(start):
    for k in range(3):
        img=Image.new('RGBA',(size,size))
        d=ImageDraw.Draw(img)
        if k!=2:
            d.line([(246,495),(252,320),(238,190)],fill=(75,61,43,255),width=21)
        for _ in range(34):
            angle=rng.uniform(0,math.tau)
            radius=rng.uniform(30,160)
            x=256+math.cos(angle)*radius
            y=(256+math.sin(angle)*radius) if k==2 else rng.uniform(118,310)
            if k!=2:
                d.line([(252,355),(x,y)],fill=(89,67,45,255),width=6)
            for j in range(200):
                a=rng.uniform(0,math.tau)
                r=rng.uniform(2,62)
                bx=x+r*math.cos(a)
                by=y+r*math.sin(a)
                color=np.array([78,100,47])*rng.uniform(.45,1.4)*(1.15-by/1024)
                d.ellipse([bx-4,by-6,bx+5,by+6],fill=tuple(np.clip(color,0,255).astype(int))+(255,))
        atlas.paste(img,tile(start+k))


conifer('pine_tree_01',0)
conifer('fir_tree_01',3)
broadleaf(6)
branch(9,'pine')
branch(10,'leaf')
branch(11,'palm')
for index in (12,13,14,15):
    img=Image.new('RGBA',(size,size))
    d=ImageDraw.Draw(img)
    for _ in range(230):
        x=256+rng.normal(0,68)
        y=475
        dy=rng.uniform(50,380)
        dx=(x-256)*.8+rng.normal(0,55)
        color=np.array([113,126,65] if index<14 else [149,121,66])*rng.uniform(.64,1.3)
        d.line([(x,y),(x+dx*.34,y-dy*.62),(x+dx,y-dy)],width=4,fill=tuple(color.astype(int))+(255,))
    atlas.paste(img,tile(index))
atlas.save(target/'canopy.webp',quality=89,method=5)
atlas.resize((768,768)).save(source/'canopy.png')
