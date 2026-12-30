"""Assemble visual and numerical evidence from the development review server."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
from zipfile import ZipFile, ZIP_DEFLATED

folder = Path("test-results")
data = json.loads((folder / "routes.json").read_text())
rows = [row["details"] for row in data["routes"]]
def table(name, columns, cells, w=420):
    h=int(w*9/16)
    image=Image.new("RGB", (len(columns)*(w+6)+6, len(cells)*(h+40)+50), "#102627")
    pen=ImageDraw.Draw(image)
    font=ImageFont.truetype("arial.ttf",18)
    for i,col in enumerate(columns):
        pen.text((12+i*(w+6),14),col,fill="#dcfac2",font=font)
    for j,(label,images) in enumerate(cells):
        y=50+j*(h+40)
        pen.text((10,y),label,fill="white",font=font)
        for i,path in enumerate(images):
            image.paste(Image.open(folder/(path+".jpg")).resize((w,h)),(6+i*(w+6),y+26))
    image.save(folder/(name+".jpg"),quality=95)

table("lighting",["08:00","12:00","17:30","18:30","00:00"],
    [(row["name"],["final-"+row["id"]+suffix for suffix in ["-480","-720","","-1110","-0"]]) for row in rows],340)
table("comparison",["Original","Rebuilt"],[(name,["before-"+key,"final-"+key])
    for key,name in [("flight","Chase"),("low","Low altitude"),("high","High altitude"),("sky","Sky and horizon"),("aircraft","Airframe"),("water","Water")]],600)
table("interactions",["Approach","Entry","Exit"],[("Alpine Passage",["final-cloud0","final-cloud40","final-cloud100"]),
    ("Pacific Archipelago",["final-wake40","final-wake90","final-wake-side"])],520)
table("worlds",["Before","After"],[(row["name"],["before-"+("dolomite" if row["id"]=="metro" else row["id"]),"final-"+row["id"]]) for row in rows])
files=["routes.png","elevation.png","lighting.jpg","comparison.jpg","interactions.jpg","worlds.jpg","routes.json","before-stats.json","after-stats.json","final-stats.json","tune-stats.json","pass-passes.json","final-passes.json","final-shutter.jpg","performance.md"]
with ZipFile(folder/"world-review.zip","w",ZIP_DEFLATED) as archive:
    for file in files:
        archive.write(folder/file,file)
    for row in rows:
        for suffix in ["-480","-720","","-1110","-0"]:
            path="final-"+row["id"]+suffix+".jpg"
            archive.write(folder/path,"lighting/"+path)
    archive.write("public/world/bake.json","bake.json")
    archive.write("src/lap-times.json","lap-times.json")


