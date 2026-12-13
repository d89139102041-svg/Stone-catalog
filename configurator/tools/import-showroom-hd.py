import json, pathlib, urllib.request, urllib.parse, hashlib
root=pathlib.Path("configurator/assets/showroom-hd")
root.mkdir(parents=True,exist_ok=True)
def get(url):
    req=urllib.request.Request(url,headers={"User-Agent":"Azbuka-Acrila-Showroom/1.0 (asset import)"})
    with urllib.request.urlopen(req,timeout=90) as r: return r.read()
def save(info,path):
    data=get(info["url"])
    if info.get("md5"): assert hashlib.md5(data).hexdigest()==info["md5"],path
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(data)
def catalog(id):
    return json.loads(get("https://api.polyhaven.com/files/"+id))
manifest={}
for key,ids in {"table":["wooden_table_02","WoodenTable_02"],"chair":["wooden_chair_01","WoodenChair_01","painted_wooden_chair_01"],"plant":["potted_plant_02"]}.items():
    errors=[]
    for id in ids:
        try:
            info=catalog(id)["gltf"]["1k"]["gltf"]
            folder=root/key
            save(info,folder/"model.gltf")
            for name,dep in info.get("include",{}).items():
                p=pathlib.PurePosixPath(name)
                assert not p.is_absolute() and ".." not in p.parts
                save(dep,folder/pathlib.Path(name))
            model=json.loads((folder/"model.gltf").read_text())
            for entry in model.get("buffers",[])+model.get("images",[]):
                uri=entry.get("uri","")
                if uri and not uri.startswith("data:"): assert (folder/urllib.parse.unquote(uri)).is_file(),uri
            manifest[key]={"id":id,"url":key+"/model.gltf"}
            break
        except Exception as e: errors.append(str(e))
    if key not in manifest: print(key,errors)
try:
    info=catalog("poly_haven_studio")["hdri"]["1k"]["hdr"]
    save(info,root/"studio.hdr")
    manifest["hdri"]={"id":"poly_haven_studio","url":"studio.hdr"}
except Exception as e: print("HDRI",e)
try:
    files=catalog("wooden_floor_01")
    for key in ["diff","nor_gl","rough","ao"]:
        options=files.get(key,{}).get("1k",{})
        info=options.get("jpg") or options.get("png")
        if info:
            ext="jpg" if "jpg" in options else "png"
            save(info,root/("floor_"+key+"."+ext))
            manifest["floor_"+key]={"id":"wooden_floor_01","url":"floor_"+key+"."+ext}
except Exception as e: print("floor",e)
(root/"manifest.json").write_text(json.dumps(manifest,indent=2))
(root/"LICENSE.txt").write_text("Poly Haven assets: CC0 1.0. Source IDs are recorded in manifest.json. https://polyhaven.com/license")
print(json.dumps(manifest,indent=2))
assert "table" in manifest and "chair" in manifest and "hdri" in manifest, "Required assets missing"
