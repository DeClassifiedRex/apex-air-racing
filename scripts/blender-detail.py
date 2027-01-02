"""Build fitted, static airframe hardware from the game's unscaled GLBs.

Run node scripts/blender-jet.mjs --fleet, then pass its output directory
after -- to this Blender script. Only the new parts are exported for play.
"""
from pathlib import Path
from math import sin, cos, pi
import json
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

folder = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
assets = Path('public/aircraft/detail').resolve()
assets.mkdir(exist_ok=True)


def paint(name, color, metal, rough):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return material


class Parts:
    def __init__(self):
        self.vertices, self.faces = [], []

    def strip(self, rows, cap=True):
        # Rings run around the long axis, with consistent winding.
        n = len(rows[0])
        start = len(self.vertices)
        for row in rows:
            self.vertices.extend(row)
        for k in range(len(rows)-1):
            a = start+k*n
            for i in range(n):
                j = (i+1) % n
                self.faces.append((a+i, a+i+n, a+j+n, a+j))
        if cap:
            self.faces.append(tuple(range(start, start+n)))
            self.faces.append(tuple(range(a+2*n-1, a+n-1, -1)))

    def pod(self, x, y, z, stations, count=12):
        self.strip([[(x+w*cos(a), y+offset, z+h*sin(a)) for a in angles(count)]
                    for offset, w, h in stations])

    def patch(self, corners):
        i = len(self.vertices)
        self.vertices.extend(corners)
        self.faces.append(tuple(range(i, i+len(corners))))

    def mesh(self, name, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(material)
        # Smooth the machined profiles but retain the edges of plates.
        for face in mesh.polygons:
            face.use_smooth = face.loop_total == 4
        return obj


def angles(n):
    return (2*pi*i/n for i in range(n))


def surfaces():
    points, faces = [], []
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        start = len(points)
        points.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        faces.extend(tuple(start+i for i in p.vertices) for p in obj.data.polygons)
    return BVHTree.FromPolygons(points, faces)


def build(path):
    data = json.loads(path.read_text())
    spec, layout = data['spec'], data['layout']
    key = spec['id']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(path.with_suffix('.glb')))
    bpy.context.view_layer.update()
    hull = surfaces()
    # Blender X is lateral, Y points forward and Z is up.
    def skin(x, y, side=1):
        p = hull.ray_cast((x, y, 6*side), (0, 0, -side), 12)[0]
        return p.z if p is not None else None

    coat, rubber, hardware, optic = Parts(), Parts(), Parts(), Parts()
    body = layout['body']
    seat = -layout['cockpit']
    tail = -layout['tail']
    wing = layout['wing']
    stealth = spec['shape'] == 'stealth'
    twin = spec['engines'] == 2

    def panel(part, x, y, width, length, side=1, lift=.012):
        points = []
        for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]:
            px, py = x+a*width/2, y+b*length/2
            z = skin(px, py, side)
            if z is None:
                return
            points.append((px, py, z+lift*side))
        if max(p[2] for p in points)-min(p[2] for p in points)>.16:
            return
        if side<0:
            points.reverse()
        part.patch(points)

    def fastener(x, y, radius=.022):
        z = skin(x,y)
        if z is None:
            return
        hardware.patch([(x+radius*cos(a),y+radius*sin(a),z+.017) for a in angles(8)])

    # Fitted canopy coaming, canopy locks and rain seals.
    for sign in (-1,1):
        for i in range(11):
            y = seat - .97 + i*.18
            x = sign*(.55 if key!='fulcrum' else .58)
            z = skin(x,y)
            if z is None or z>.81:
                continue
            fastener(x,y,.025)
            if i in (2,7):
                panel(rubber,x,y,.056,.085,lift=.009)
        # The inlet shoulders carry flush inspection covers and louvres.
        for i in range(6):
            x = sign*body*(.72 if stealth else .91)
            y = -layout['intake']-.56-.104*i
            panel(rubber,x,y,.29,.062,lift=.013)
            panel(hardware,x,y+.038,.29,.018,lift=.018)

    # Dorsal inspection hatches; the panels and rows of screws follow
    # the real fuselage rather than a flat, shared projection.
    for y in (seat-2.13, -.58, tail+2.05):
        for x in (-.25,.25):
            for i in range(5):
                panel(coat,x,y+.12*i,.38,.121)
            for edge in (-.18,.18):
                for i in range(5):
                    fastener(x+edge,y+.12*i)

    # Distinctive radio aerials and low-observable flush antennas.
    for y, width, height in [(seat-2.1,.15,.22), (tail+2.3,.2,.29)]:
        z = skin(0,y)
        if z is None:
            continue
        if stealth:
            panel(rubber,0,y,.28,.52)
        else:
            coat.strip([[(-.045,y-width,z-.08),(.045,y-width,z-.08),(.045,y+width,z-.08),(-.045,y+width,z-.08)],
                        [(-.013,y-width-.13,z+height),(.013,y-width-.13,z+height),
                         (.013,y-.08,z+height),(-.013,y-.08,z+height)]])

    for sign in (-1,1):
        # The wing hardware follows the stations of this specific aircraft.
        # Avoid moving flaps and any skin beneath the wing root or fuselage.
        for j in range(1,len(wing)):
            a,b = wing[j-1],wing[j]
            for i in range(1,12):
                t = i/12
                x,front,back,_ = [p+(q-p)*t for p,q in zip(a,b)]
                if x<1.6*body:
                    continue
                y = -front-(back-front)*.23
                fastener(sign*x,y,.018)
                fastener(sign*x,-front-(back-front)*.67,.018)
        for fraction in (.46,.73):
            x = wing[0][0]+(wing[-1][0]-wing[0][0])*fraction
            a,b = next((a,b) for a,b in zip(wing,wing[1:]) if a[0]<=x<=b[0])
            t = (x-a[0])/(b[0]-a[0])
            front,back = [a[i]+(b[i]-a[i])*t for i in (1,2)]
            y = -front-.67*(back-front)
            z = skin(sign*x,y,-1)
            if z is not None and not stealth:
                coat.pod(sign*x,y,z+.035,[(-.72,.018,.018),(-.37,.1,.09),(.03,.13,.14),(.34,.08,.074),(.5,.02,.024)])
                hardware.pod(sign*x,y,z-.025,[(-.66,.016,.018),(-.48,.055,.055)],8)
            if key=='hornet' and fraction>.7:
                for i in range(7):
                    panel(hardware,sign*x,y+.15*i,.105,.068)

        # Navigation light housings sit on each wingtip, with a dark gasket.
        x,front,back,_ = wing[-1]
        y = -(front+back)/2
        if key=='fulcrum':
            x,y = 5.54,-3.93
        while x>wing[0][0] and skin(sign*(x-.05),y) is None:
            x-=.05
        z = skin(sign*(x-.05),y)
        if z is not None:
            coat.pod(sign*(x-.04),y,z-.04,[(-.33,.03,.03),(-.17,.086,.076),(.17,.085,.08),(.3,.025,.03)])
            rubber.pod(sign*(x-.04),y,z-.04,[(-.13,.089,.08),(.09,.089,.081)])
            optic.pod(sign*(x-.04),y,z-.04,[(.17,.085,.08),(.25,.063,.061),(.29,.023,.023)])
        if key in ('gripen','mirage','rafale','typhoon','flanker','berkut'):
            # Tapered wingtip rails on the delta and swept-wing types.
            coat.pod(sign*x,y,.06,[(-.91,.04,.03),(-.73,.095,.085),(.62,.093,.071),(.95,.018,.018)])

    # Flush side panels, pitot vanes and intake splitter fasteners. Fit
    # them from the side so the screws follow the changing cross-section.
    for sign in (-1,1):
        def flank(y,z):
            point = hull.ray_cast((sign*3,y,z),(-sign,0,0),3)[0]
            return point.x if point is not None else None

        for y in (seat+1.22,seat-.85,-layout['intake']-1.45,tail+2.26):
            for z in (.04,.24):
                for i in range(8):
                    py = y+i*.076
                    x = flank(py,z)
                    if x is None or abs(x)>body*1.6:
                        continue
                    points = [(x+sign*.016,py+.017*cos(a),z+.017*sin(a)) for a in angles(8)]
                    hardware.patch(points if sign>0 else points[::-1])
        if not stealth and key!='fulcrum':
            y = seat+1.61
            x = flank(y,.08)
            if x is not None:
                hardware.pod(x,y,.08,[(-.125,.024,.026),(-.06,.054,.045),(.06,.055,.043),(.13,.019,.014)])
                coat.pod(x+sign*.038,y+.025,.08,[(-.062,.01,.012),(.07,.021,.022),(.21,.006,.007)])
        # Paired intake vents sit on the outer walls rather than in the opening.
        if layout['inlet']!='chin' and key!='fulcrum':
            for index in range(5):
                y = -layout['intake']-.38-index*.105
                z = -.24 if layout['inlet']=='under' else -.08
                corners = []
                for dy,dz in [(-.028,-.14),(.028,-.14),(.028,.14),(-.028,.14)]:
                    x = flank(y+dy,z+dz)
                    if x is not None:
                        corners.append((x+sign*.013,y+dy,z+dz))
                if len(corners)==4 and max(p[0] for p in corners)-min(p[0] for p in corners)<.18:
                    rubber.patch(corners if sign>0 else corners[::-1])

    # Optical sensor on the port side of the windscreen or under the nose.
    if key in ('rafale','typhoon','flanker','berkut','fulcrum','lightning'):
        x = -.21 if key!='lightning' else 0
        y = seat+1.78
        side = -1 if key=='lightning' else 1
        z = skin(x,y,side)
        if z is not None:
            coat.pod(x,y,z,[(-.45,.05,.045),(-.18,.18,.14),(.14,.17,.17),(.29,.13,.13)])
            rubber.pod(x,y,z,[ (.245,.143,.14),(.315,.135,.128)])
            optic.pod(x,y,z,[ (.31,.125,.121),(.39,.09,.09),(.425,.012,.012)],20)

    # Distinguish the paired rectangular exhaust shrouds from the round
    # turbine collars. The engine aperture stays clear for the live plume.
    for x in ([-layout['engine'],layout['engine']] if twin else [0]):
        z = -.53 if key=='fulcrum' else -.14 if twin else -.08
        radius = .41 if key=='fulcrum' else .48 if twin else .5 if key=='tigershark' else .59
        if key=='raptor':
            for sign in (-1,1):
                for i in range(6):
                    dx = (i-2.5)*.152
                    pts = [(x+dx-.071,tail+.58,z+sign*.32),(x+dx+.071,tail+.58,z+sign*.32),
                           (x+dx+.061,tail-.08,z+sign*.23),(x+dx-.06,tail-.13,z+sign*.23)]
                    hardware.patch(pts if sign<0 else pts[::-1])
        else:
            for angle in angles(24):
                def point(rad, offset, around):
                    return (x+rad*radius*cos(around),tail+offset,z+rad*radius*sin(around))
                hardware.patch([point(1.15,.77,angle-.094),point(1.15,.77,angle+.094),
                                point(1.09,.56,angle+.085),point(1.09,.56,angle-.085)])
                rubber.patch([point(1.16,.775,angle-.023),point(1.16,.775,angle+.023),
                              point(1.13,.62,angle+.023),point(1.13,.62,angle-.023)])

    bpy.ops.object.select_all(action='DESELECT')
    for part,name,color,metal,rough in [
        (coat,'Airframe fairings',(.24,.29,.33),.32,.52),
        (rubber,'Seals and vents',(.026,.034,.04),.22,.67),
        (hardware,'Titanium fasteners',(.36,.39,.41),.65,.34),
        (optic,'Sensor glass',(.036,.096,.124),.4,.18)]:
        if not part.faces:
            continue
        obj = part.mesh(name,paint(name,color,metal,rough))
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
    assert 'FINISHED' in bpy.ops.export_scene.gltf(filepath=str(assets/(key+'.glb')),
        export_format='GLB', use_selection=True, export_yup=True, export_materials='EXPORT')
    assert 'FINISHED' in bpy.ops.wm.save_as_mainfile(filepath=str(folder/(key+'.blend')),compress=True)
    print('Finished',key)


for path in sorted(folder.glob('*.json')):
    build(path)
