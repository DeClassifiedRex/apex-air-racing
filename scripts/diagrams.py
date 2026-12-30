"""Plot the surveyed routes from scripts/validate.ts, with a common scale."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

folder = Path('test-results')
routes = json.loads((folder/'routes.json').read_text())['routes']
font = lambda size: ImageFont.truetype('arial.ttf', size)
ink, line, dim = '#f2f4ea', '#d1f789', '#9eb2a7'
for profile in [False, True]:
    width, height = (740, 275) if profile else (540, 410)
    canvas=Image.new('RGB',(width*2,height*5+90),'#0a1b1d')
    pen=ImageDraw.Draw(canvas)
    title='Elevation by distance' if profile else 'Flight paths'
    pen.text((26,18),title,font=font(34),fill=ink)
    pen.text((26,60),'Distance in kilometres · Height above sea level' if profile else 'Shared scale · White dot marks the start',font=font(17),fill=dim)
    for i,route in enumerate(routes):
        x,y=(i%2)*width+12,(i//2)*height+92
        detail=route['details']
        points=route['points']
        pen.rounded_rectangle((x,y,x+width-23,y+height-10),radius=8,fill='#122b2c')
        pen.text((x+18,y+12),detail['name'],font=font(21),fill=ink)
        pen.text((x+18,y+39),f"{detail['length']/1000:.2f} km   ·   {round(detail['min'])}–{round(detail['max'])} m",font=font(16),fill=dim)
        if profile:
            base=y+height-42
            for m in range(0,2001,500):
                at=base-m*.069
                pen.line((x+72,at,x+680,at),fill='#274144')
                pen.text((x+17,at-8),str(m),fill=dim,font=font(14))
            for km in range(0,21,5):
                pen.text((x+65+km*27,base+6),str(km),fill=dim,font=font(14))
            curve=[(x+72+n*detail['length']*.027/400,base-p[1]*.069) for n,p in enumerate(points)]
        else:
            center=(x+width/2-12,y+height*.55)
            curve=[(center[0]+p[0]*.044,center[1]+p[2]*.044) for p in points]
            pen.line((x+22,y+height-33,x+110,y+height-33),fill=dim,width=2)
            pen.text((x+118,y+height-42),'2 km',font=font(15),fill=dim)
        pen.line(curve,fill=line,width=4,joint='curve')
        a,b=curve[0]
        pen.ellipse((a-5,b-5,a+5,b+5),fill=ink)
    canvas.save(folder/('elevation.png' if profile else 'routes.png'))


