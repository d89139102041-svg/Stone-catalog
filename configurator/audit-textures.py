"""Conservative image audit; metrics are screening signals, not physical calibration."""
import json,re,math
from pathlib import Path
import numpy as np
from PIL import Image,ImageOps,ImageFilter
cfg=Path('configurator')
html=(cfg/'right-samples-test.html').read_text()
profiles=json.loads(re.search(r'const textureProfiles=(\{[^\n]+\});',html).group(1))
manifest=json.loads((cfg/'fast-previews/manifest.json').read_text())
def analyze(path):
    with Image.open(cfg/path) as src:
        im=ImageOps.exif_transpose(src).convert('RGB')
        w,h=im.size
        # Analyze central surface; a photograph may still contain background.
        a=np.asarray(im.resize((min(w,512),max(12,round(h*min(w,512)/w))),Image.Resampling.LANCZOS),dtype=float)
    H,W=a.shape[:2]
    a=a[int(H*.2):max(int(H*.8),int(H*.2)+1),int(W*.08):max(int(W*.92),int(W*.08)+1)]
    g=a@np.array([.2126,.7152,.0722])
    if min(g.shape)<3: raise ValueError('image too small')
    gy,gx=np.gradient(g)
    energy=float(np.mean(gx*gx+gy*gy))
    xx,yy,xy=np.mean(gx*gx),np.mean(gy*gy),np.mean(gx*gy)
    coherence=float(np.hypot(xx-yy,2*xy)/(xx+yy+1e-9))
    blur=np.asarray(Image.fromarray(np.uint8(np.clip(g,0,255))).filter(ImageFilter.GaussianBlur(5)),float)
    return {'width':w,'height':h,'ratio':round(w/h,3),'contrast':round(float(np.std(g)),3),'rgb_variation':round(float(np.mean(np.std(a,axis=(0,1)))),3),'coherence':round(coherence,3),'gradient_energy':round(energy,3),'large_scale_contrast':round(float(np.std(blur)),3)}
items={}; errors=[]
for k,p in manifest.items():
    try:
        sample=analyze(p['sample'])
        slab=analyze(p['slab']) if p.get('slab') else None
        q=slab or sample
        if sample['rgb_variation']<2 and q['rgb_variation']<3: guess='solid'
        elif q['coherence']>.32 and q['contrast']>3: guess='directional_candidate'
        elif q['large_scale_contrast']>max(3,q['contrast']*.55): guess='cloud_or_large_pattern_candidate'
        else: guess='grain_or_uncertain'
        prior=profiles.get(k,{})
        items[k]={'sample':sample,'slab':slab,'candidate':guess,'prior_kind':prior.get('kind'),'visual_reviewed':prior.get('basis')=='visual_sheet_preview_review','physical_scale':'unverified','needs_visual_review':prior.get('basis')!='visual_sheet_preview_review'}
    except Exception as e: errors.append({'key':k,'error':str(e)})
from collections import Counter
summary={'expected':len(manifest),'analyzed':len(items),'with_sheet':sum(v['slab'] is not None for v in items.values()),'candidates':dict(Counter(v['candidate'] for v in items.values())),'visual_reviewed':sum(v['visual_reviewed'] for v in items.values()),'physical_scale_verified':0,'errors':errors}
out=cfg/'texture-audit'
out.mkdir(exist_ok=True)
(out/'report.json').write_text(json.dumps({'summary':summary,'items':items},ensure_ascii=False,indent=2))
(out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print(json.dumps(summary))
if errors or len(items)!=len(manifest): raise SystemExit(1)
