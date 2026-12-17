// Experimental offline-camera rendering of the existing configurator scene.
// Modern Three.js is intentionally isolated from the r128 editor.
import * as T from 'https://esm.sh/three@0.181.1';
import { WebGLPathTracer, DenoiseMaterial } from 'https://esm.sh/three-gpu-pathtracer@0.0.24?deps=three@0.181.1,three-mesh-bvh@0.9.5,xatlas-web@0.1.0';
import { HDRLoader } from 'https://esm.sh/three@0.181.1/examples/jsm/loaders/HDRLoader.js';

export async function renderKitchenPhoto({host, source, eye, excluded, walls=[], isCurrent}) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const overlay = document.createElement('div');
  overlay.style.cssText='position:absolute;inset:0;background:#282522;z-index:5;display:flex;flex-direction:column;align-items:stretch;color:white';
  const bar=document.createElement('div');
  bar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:8px;font:12px system-ui;background:#292724';
  const label=document.createElement('span'); label.textContent='Подготовка фоторендера…';
  const actions=document.createElement('div'); actions.style.cssText='display:flex;gap:6px';
  const button=(title,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=title;b.style.cssText='padding:6px 9px;border-radius:5px;background:#fff;color:#222;border:0;cursor:pointer';b.onclick=fn;actions.appendChild(b);return b;};
  const viewport=document.createElement('div');viewport.style.cssText='flex:1;min-height:0;display:grid;place-items:center;overflow:hidden';
  bar.append(label,actions);overlay.append(viewport,bar);host.append(overlay);
  let renderer,tracer,hdr,denoise,raf,closed=false;
  const scene=new T.Scene();
  const textures=new Map(), materials=new Map(), geometries=new Set();
  const close=()=>{if(closed)return;closed=true;cancelAnimationFrame(raf);overlay.remove();tracer?.dispose();denoise?.dispose();renderer?.dispose();renderer?.forceContextLoss();hdr?.dispose();for(const t of textures.values())t.dispose();for(const m of materials.values())m.dispose();for(const g of geometries)g.dispose();};
  button('Закрыть',close);
  const save=button('Сохранить PNG',()=>{if(!renderer||closed)return;const a=document.createElement('a');a.download='azbuka-akrila-interior.png';a.href=renderer.domElement.toDataURL('image/png');a.click();});save.disabled=true;
  const rgb=c=>new T.Color().setRGB(c?.r??1,c?.g??1,c?.b??1);
  function texture(old){
    if(!old?.image)return null;
    if(textures.has(old))return textures.get(old);
    // Use original stone and furniture pixels, not generated replacements.
    const t=new T.Texture(old.image);
    t.colorSpace=old.encoding===3001?T.SRGBColorSpace:T.NoColorSpace;
    t.wrapS=old.wrapS;t.wrapT=old.wrapT;t.flipY=old.flipY;
    t.repeat.set(old.repeat.x,old.repeat.y);t.offset.set(old.offset.x,old.offset.y);
    t.center.set(old.center.x,old.center.y);t.rotation=old.rotation;
    t.anisotropy=4;t.needsUpdate=true;textures.set(old,t);return t;
  }
  function material(old){
    if(materials.has(old))return materials.get(old);
    const m=new T.MeshPhysicalMaterial({color:rgb(old.color),side:old.side,
      roughness:old.roughness??.8,metalness:old.metalness??0,
      clearcoat:old.clearcoat??0,clearcoatRoughness:old.clearcoatRoughness??0,
      opacity:old.opacity??1,transparent:old.transparent??false});
    for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap'])m[key]=texture(old[key]);
    if(old.normalScale)m.normalScale.set(old.normalScale.x,old.normalScale.y);
    if(old.emissive)m.emissive.copy(rgb(old.emissive));
    m.emissiveIntensity=old.emissiveIntensity??1;
    if(old.isMeshBasicMaterial){m.emissive.copy(rgb(old.color));m.emissiveIntensity=.8;m.emissiveMap=m.map;}
    m.alphaTest=old.alphaTest??0;materials.set(old,m);return m;
  }
  function geometry(old,matrix){
    const g=new T.BufferGeometry();
    for(const [name,a] of Object.entries(old.attributes)){
      if(!['position','normal','uv','uv1','uv2','tangent','color'].includes(name))continue;
      // GLTF assets may use interleaved attributes.
      if(a.isInterleavedBufferAttribute){
        const arr=new a.data.array.constructor(a.count*a.itemSize);
        for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)arr[i*a.itemSize+j]=a.data.array[i*a.data.stride+a.offset+j];
        g.setAttribute(name,new T.BufferAttribute(arr,a.itemSize,a.normalized));
      }else g.setAttribute(name,new T.BufferAttribute(a.array.slice(),a.itemSize,a.normalized));
    }
    if(old.index)g.setIndex(new T.BufferAttribute(old.index.array.slice(),1));
    for(const group of old.groups)g.addGroup(group.start,group.count,group.materialIndex);
    g.setDrawRange(old.drawRange.start,old.drawRange.count);
    g.applyMatrix4(matrix);
    // The original showroom uses a mirrored room coordinate system.
    if(matrix.determinant()<0){
      if(g.index){const a=g.index.array;for(let i=0;i+2<a.length;i+=3)[a[i+1],a[i+2]]=[a[i+2],a[i+1]];}
      else for(const a of Object.values(g.attributes))for(let i=0;i+2<a.count;i+=3)for(let j=0;j<a.itemSize;j++){
        const p=(i+1)*a.itemSize+j,q=(i+2)*a.itemSize+j;[a.array[p],a.array[q]]=[a.array[q],a.array[p]];
      }
    }
    if(!g.hasAttribute('normal'))g.computeVertexNormals();
    if(!g.hasAttribute('uv'))g.setAttribute('uv',new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
    geometries.add(g);return g;
  }
  try{
    renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('GPU не поддерживает float-буферы WebGL2');
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(1);
    const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);
    const ratio=Math.min(1,(mobile?640:1200)/Math.max(w,h)); // Limit GPU workload; accumulate more samples instead.
    renderer.setSize(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)),false);
    renderer.domElement.style.cssText='width:100%;height:100%;object-fit:contain;display:block';
    viewport.append(renderer.domElement);
    source.updateMatrixWorld(true);
    const camera=new T.PerspectiveCamera(eye.fov,w/h,.035,150);
    camera.up.set(0,0,1); camera.position.fromArray(eye.position);
    camera.lookAt(new T.Vector3().fromArray(eye.target)); camera.updateMatrixWorld(true);
    // Determine wall visibility using the photo camera rather than the orbit camera.
    const wallVisibility=new Map(walls.map(({group,axis,value,sign})=>[group,(camera.position[axis]-value)*sign < .02]));
    function visit(o){
      if(!(wallVisibility.has(o)?wallVisibility.get(o):o.visible))return;
      for(const child of o.children)visit(child);
      if(!o.isMesh||!o.geometry?.attributes?.position)return;
      const list=Array.isArray(o.material)?o.material:[o.material];
      if(list.some(m=>!m||excluded.includes(m)))return;
      const matrix=new T.Matrix4().fromArray(o.matrixWorld.elements);
      const g=geometry(o.geometry,matrix);
      const m=Array.isArray(o.material)?list.map(material):material(list[0]);
      scene.add(new T.Mesh(g,m));
    }
    visit(source);
    // No disabled legacy spot/directional lights are re-enabled.
    // Real light transport uses an HDR environment through the open glazing.
    hdr=await new HDRLoader().loadAsync(new URL('../showroom-hd/studio.hdr',import.meta.url).href);
    if(closed){hdr.dispose();return;}
    hdr.mapping=T.EquirectangularReflectionMapping;
    scene.environment=hdr;scene.background=new T.Color(0xe9e7e2);
    scene.environmentIntensity=.85;
    // Broad off-camera fill, exclusive to the photo renderer. No legacy lights restored.
    const fill=new T.RectAreaLight(0xfff7ec,3.0,Math.max(1.6,eye.width*.68),1.45);
    fill.position.set(camera.position.x,camera.position.y-.45,2.05);
    fill.up.set(0,0,1);fill.lookAt(eye.width*.5,-.25,1.1);scene.add(fill);
    // Daylight originates just outside the actual left window aperture.
    if(eye.window){
      const a=eye.window;
      const daylight=new T.RectAreaLight(0xf5f8ff,4.0,Math.max(.1,a.width-.06),Math.max(.1,a.height-.06));
      daylight.position.set(-.22,a.y,a.z);daylight.up.set(0,0,1);daylight.lookAt(1,a.y,a.z);scene.add(daylight);
    }
    tracer=new WebGLPathTracer(renderer);
    tracer.bounces=8;tracer.filterGlossyFactor=.45;tracer.tiles.set(2,2);
    tracer.renderDelay=0;tracer.minSamples=1;tracer.dynamicLowRes=false;
    tracer.fadeDuration=0;
    denoise=new DenoiseMaterial({sigma:2.0,kSigma:1.5,threshold:.10});
    let clean=true;
    const filter=button('Шумоподавление: вкл',()=>{clean=!clean;filter.textContent=clean?'Шумоподавление: вкл':'Шумоподавление: выкл';
      if(tracer.samples>=8){const q=tracer._quad;if(q){q.material.map=tracer.target.texture;tracer.renderToCanvasCallback(tracer.target,renderer,q);}}
    });
    const originalDraw=tracer.renderToCanvasCallback;
    tracer.renderToCanvasCallback=(target,r,quad)=>{
      if(!clean||tracer.samples<8){originalDraw(target,r,quad);return;}
      const old=quad.material;denoise.map=target.texture;quad.material=denoise;
      try{originalDraw(target,r,quad);}finally{quad.material=old;}
    };
    tracer.setScene(scene,camera);
    const target=mobile?96:320;
    let paused=false;
    const toggle=button('Пауза',()=>{paused=!paused;toggle.textContent=paused?'Продолжить':'Пауза';if(!paused)tick();});
    function tick(){
      if(closed||paused)return;
      if(!isCurrent()){close();return;}
      try{
        tracer.renderSample();
        const samples=Math.floor(tracer.samples);
        label.textContent='Path Tracing · '+samples+' / '+target+' проходов';
        if(samples>=4)save.disabled=false;
        if(samples>=target){label.textContent='Фоторендер готов · '+samples+' проходов';toggle.disabled=true;return;}
        raf=requestAnimationFrame(tick);
      }catch(error){label.textContent='Ошибка GPU: '+error.message;toggle.disabled=true;}
    }
    tick();
  }catch(error){if(!closed)label.textContent='Фоторендер недоступен: '+error.message;}
}
