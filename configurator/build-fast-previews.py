from pathlib import Path
import json, re, hashlib
from PIL import Image, ImageOps
root=Path('.')
cfg=root/'configurator'
out=cfg/'fast-previews'
out.mkdir(exist_ok=True)
html=(cfg/'right-samples-test.html').read_text()
def mapping(name):
    return json.loads(re.search(r'const '+name+r'=(\{[^\n]+\});',html).group(1))
def fnmap(name):
    return json.loads(re.search(r'function '+name+r'\(m\)\{return m\?\.brand===\x27HANEX\x27\?\((\{[^\n]+?\})\)\[m.code\]',html).group(1))
old=mapping('stonePreviews')
sheets=mapping('slabFiles')
oldslabs=mapping('slabPreviews')
hanex=fnmap('hanex3DTexture')
external=fnmap('externalHanexSheet')
dirs=['acrylic/Grandex','acrylic/Hanex','acrylic/Staron','acrylic/Hi-Macs','quartz/Avant','quartz/Ceasarstone','quartz/Noblle','quartz/Аварус','quartz/Vicostone']
def first(*paths):
    return next((p for p in paths if p and p.is_file()),None)
def encode(src,kind,key,crop=False):
    name=kind+'-'+hashlib.sha256(key.encode()).hexdigest()[:20]+'.webp'
    target=out/name
    with Image.open(src) as source:
        im=ImageOps.exif_transpose(source).convert('RGB')
        if crop:
            w,h=im.size
            cw=min(w*.48,h*.48*4/3); ch=cw*3/4
            im=im.crop(((w-cw)/2,(h-ch)/2,(w+cw)/2,(h+ch)/2))
        if kind=='s':
            im.thumbnail((256,256),Image.Resampling.LANCZOS)
            limit=18000; quality=80
        else:
            im.thumbnail((1280,1280),Image.Resampling.LANCZOS)
            limit=180000; quality=78
        while True:
            im.save(target,'WEBP',quality=quality,method=5)
            if target.stat().st_size<=limit: break
            if quality>45: quality-=7
            else:
                im.thumbnail((max(1,int(im.width*.8)),max(1,int(im.height*.8))),Image.Resampling.LANCZOS)
    return 'fast-previews/'+name
manifest={}; missing=[]; errors=[]; total=0
for d in dirs:
    folder=root/d
    catalog=folder/'catalog.json'
    if not catalog.is_file():
        errors.append('Missing catalog '+d); continue
    data=json.loads(catalog.read_text())
    brand=data['brand']
    for item in data['items']:
        code=item['sku'].strip()
        if brand=='HI-MACS' and code=='S100': continue
        total+=1
        key=brand+'|'+code
        original=folder/item['image']
        rel=original.as_posix()
        tex=folder/'textures'/item['texture_image'] if item.get('texture_image') else None
        verified=first(cfg/hanex[code] if brand=='HANEX' and code in hanex else None,tex)
        ext=cfg/external[code] if brand=='HANEX' and code in external else None
        prior=cfg/old[rel] if rel in old else None
        if brand in ('HANEX','STARON'):
            sample=first(verified,ext,original,prior)
            crop=verified is None
        elif brand=='GRANDEX':
            sample=first(prior,original,tex); crop=False
        else:
            sample=first(tex,original,prior); crop=False
        entry={}
        try:
            if sample: entry['sample']=encode(sample,'s',key,crop)
            else: missing.append(key)
        except Exception as exc: errors.append(key+' sample: '+str(exc))
        slabpath=None
        if brand=='VICOSTONE' and code in ('BQ8560','BQ8660'):
            slabpath='configurator/assets/vicostone-test/'+code+'-Fullslab.jpg'
        elif code in {'HANEX':['CC-001','CC-005'],'HI-MACS':['M601','M603','M605','M612','M614','M615','M617']}.get(brand,[]):
            slabpath='configurator/assets/sheet-catalog/'+code+'.jpg'
        elif item.get('slab_image'):
            slabpath=d+'/'+item['slab_image']
        elif not (brand=='GRANDEX' and code=='A-411'):
            slabpath=sheets.get(rel)
        slab=first(ext,root/slabpath if slabpath else None,cfg/oldslabs[slabpath] if slabpath in oldslabs else None)
        try:
            if slab: entry['slab']=encode(slab,'l',key)
        except Exception as exc: errors.append(key+' slab: '+str(exc))
        if entry: manifest[key]=entry
(out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':')))
report={'catalog_items':total,'samples':sum('sample' in x for x in manifest.values()),'sheets':sum('slab' in x for x in manifest.values()),'missing':missing,'errors':errors,'total_bytes':sum(p.stat().st_size for p in out.glob('*.webp'))}
(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False))
if not manifest: raise SystemExit('No previews generated')
