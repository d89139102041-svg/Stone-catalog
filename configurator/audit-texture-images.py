"""Read-only texture audit. Pixel statistics are screening, not physical calibration."""
import json, re, math
from pathlib import Path
from collections import Counter
import numpy as np
from PIL import Image, ImageOps, ImageFilter, ImageDraw
cfg=Path('configurator')
html=(cfg/'right-samples-test.html').read_text()
profiles=json.loads(re.search(r'const textureProfiles=(\{[^\n]+\});',html).group(1))
manifest=json.loads((cfg/'fast-previews/manifest.json').read_text())
out=cfg/'texture-audit';out.mkdir(exist_ok=True)
def stats(path):
    with Image.open(path) as raw:
        im=ImageOps.exif_transpose(raw).convert('RGB')
        w,h=im.size
        im.thumbnail((256,256))
        a=np.asarray(im,dtype=float)
        g=a.mean(axis=2)
        gy,gx=np.gradient(g)
        xx=float(np.mean(gx*gx));yy=float(np.mean(gy*gy));xy=float(np.mean(gx*gy))
        anis=math.sqrt((xx-yy)**2+4*xy*xy)/(xx+yy+1e-9)
        coarse=np.asarray(im.filter(ImageFilter.GaussianBlur(5)),dtype=float).mean(axis=2)
        fine=float(np.std(g-coarse));low=float(np.std(coarse))
        color=float(np.sqrt(np.mean(np.var(a,axis=(0,1)))))
        return {'pixels':[w,h],'bytes':path.stat().st_size,'contrast':round(color,2),'coarse':round(low,2),'fine':round(fine,2),'directionality':round(anis,3),'angle_deg':round(math.degrees(.5*math.atan2(2*xy,xx-yy))+90,1)}
def classify(s):
    if s['contrast']<2.5 and s['fine']<1.5:return 'solid_candidate'
    if s['coarse']>2 and s['directionality']>.27 and s['coarse']>s['fine']*.75:return 'directional_candidate'
    if s['fine']>2 and s['directionality']<.17 and s['coarse']<s['fine']*.85:return 'grain_candidate'
    return 'manual_review'
defaults={'GRANDEX':[3680,760],'HANEX':[3680,760],'STARON':[3680,760],'HI-MACS':[3680,760],'AVANT':[3050,1440],'AVARUS':[3050,1440],'CAESARSTONE':[3050,1440],'NOBLLE':[3200,1600],'VICOSTONE':[3050,1440]}
records=[];errors=[];catalog={}
for f in list(Path('acrylic').glob('*/catalog.json'))+list(Path('quartz').glob('*/catalog.json')):
    d=json.loads(f.read_text())
    for item in d['items']:
        catalog[d['brand']+'|'+item['sku'].strip()]=item
for key,entry in sorted(manifest.items()):
    brand,code=key.split('|',1);p=profiles.get(key,{})
    item=catalog.get(key,{})
    rec={'brand':brand,'code':code,'name':item.get('name',''),'previous_kind':p.get('kind','unknown'),'physical_size_source':'catalog' if item.get('sheet_dimensions_mm') else 'brand_default_unverified','sheet_dimensions_mm':item.get('sheet_dimensions_mm') or defaults.get(brand),'texture_dimensions_mm':item.get('texture_dimensions_mm'),'sample':entry.get('sample'),'slab':entry.get('slab'),'flags':[]}
    try:
        rec['sample_stats']=stats(cfg/entry['sample'])
        rec['pixel_candidate']=classify(rec['sample_stats'])
    except Exception as e:
        errors.append(key+': sample '+str(e));rec['flags'].append('sample_error');rec['pixel_candidate']='manual_review'
    if entry.get('slab'):
        try:
            rec['slab_stats']=stats(cfg/entry['slab'])
            w,h=rec['slab_stats']['pixels'];sw,sh=rec['sheet_dimensions_mm']
            rec['photo_aspect']=round(w/h,3);rec['expected_sheet_aspect']=round(sw/sh,3)
            if abs(w/h/(sw/sh)-1)>.12:rec['flags'].append('slab_face_crop_or_ratio_review')
        except Exception as e:errors.append(key+': slab '+str(e));rec['flags'].append('slab_error')
    else:rec['flags'].append('no_sheet_photo')
    if not rec['texture_dimensions_mm']:rec['flags'].append('texture_scale_unverified')
    if rec['physical_size_source']!='catalog':rec['flags'].append('sheet_scale_unverified')
    if p.get('kind')=='unknown' or rec['pixel_candidate']=='manual_review' or rec['pixel_candidate'].replace('_candidate','')!=p.get('kind'):rec['flags'].append('pattern_review')
    records.append(rec)
# CS-501: visually inspected full sheet photo, normalized visible face rectangle;
# physical dimensions still need supplier confirmation.
for rec in records:
    if rec['brand']=='HANEX' and rec['code']=='CS-501':
        rec['observed_face_norm']=[40/1170,126/497,1131/1170,368/497]
        rec['visual_note']='Diagonal veins; exclude wall and supports. No mirrored repeat.'
summary={'materials':len(records),'errors':errors,'pixel_candidates':dict(Counter(r['pixel_candidate'] for r in records)),'flags':dict(Counter(f for r in records for f in r['flags'])),'note':'Automated pixel screening only. Not a visual or physical-scale certification.'}
(out/'report.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
(out/'materials.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
# contact sheets for comparing samples and sheet photographs in priority order
ordered=sorted(records,key=lambda r:(not ('pattern_review' in r['flags']),not ('slab_face_crop_or_ratio_review' in r['flags']),r['brand'],r['code']))
for n in range(0,len(ordered),24):
    batch=ordered[n:n+24];board=Image.new('RGB',(1200,180*math.ceil(len(batch)/4)),'white');draw=ImageDraw.Draw(board)
    for i,r in enumerate(batch):
        x=(i%4)*300;y=(i//4)*180
        draw.text((x+6,y+4),r['brand']+' '+r['code'],fill='black')
        for field,pos,size in [('sample',(x+6,y+25),(105,100)),('slab',(x+119,y+25),(175,100))]:
            if r.get(field):
                try:
                    with Image.open(cfg/r[field]) as im:
                        im=ImageOps.contain(im.convert('RGB'),size);board.paste(im,pos)
                except Exception:pass
        draw.text((x+6,y+130),r['previous_kind']+' / '+r['pixel_candidate'],fill='black')
    board.save(out/f'contact-{n//24+1:02}.webp','WEBP',quality=83)
print(json.dumps(summary,ensure_ascii=False))
if len(records)!=len(profiles) or errors:raise SystemExit('Audit found missing or invalid files')
