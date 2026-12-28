/* global THREE */
window.createKitchenStudio = function ({ host, status, reset, contour, stoneUV, accessories, runs }) {
  const T = THREE;
  const mobile = matchMedia('(pointer: coarse)').matches;
  const scene = new T.Scene();
  scene.background = new T.Color(0xc1c1b8);
  const camera = new T.PerspectiveCamera(44, 1, .035, 150);
  camera.up.set(0, 0, 1);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'default' });
  } catch {
    throw new Error('Этот браузер не запустил WebGL. Выберите «Объёмный вид» или «Эскиз с размерами».');
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.4 : 1.75));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.physicallyCorrectLights = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', 'Интерактивный интерьер кухни');
  host.replaceChildren(renderer.domElement);
  const control = new T.OrbitControls(camera, renderer.domElement);
  control.maxPolarAngle = Math.PI * .49;
  control.rotateSpeed = .66;
  control.zoomSpeed = .86;
  control.screenSpacePanning = true;
  control.minDistance = .78;
  control.enableDamping = false;
  // Own desktop right-button panning instead of OrbitControls' mouse state.
  control.mouseButtons.RIGHT = -1;
  const canvas = renderer.domElement;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  let rightPan = null;
  function stopRightPan(e) {
    if (!rightPan || (e && e.pointerId != null && e.pointerId !== rightPan.id)) return;
    const id = rightPan.id;
    rightPan = null;
    try { if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch (_) {}
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 2) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stopRightPan();
    rightPan = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }, true);
  window.addEventListener('pointermove', e => {
    if (!rightPan || e.pointerId !== rightPan.id) return;
    if (!(e.buttons & 2)) { stopRightPan(e); return; }
    e.preventDefault();
    const dx = e.clientX - rightPan.x, dy = e.clientY - rightPan.y;
    rightPan.x = e.clientX; rightPan.y = e.clientY;
    camera.updateMatrixWorld();
    const scale = 2 * camera.position.distanceTo(control.target) *
      Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / Math.max(1, host.clientHeight);
    const offset = new T.Vector3();
    offset.addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), -dx * scale * .48);
    offset.addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), dy * scale * .48);
    camera.position.add(offset); control.target.add(offset);
    control.update(); request();
  }, { capture: true, passive: false });
  window.addEventListener('pointerup', stopRightPan, true);
  window.addEventListener('pointercancel', stopRightPan, true);
  window.addEventListener('mouseup', e => { if (e.button === 2 || !(e.buttons & 2)) stopRightPan(); }, true);
  canvas.addEventListener('lostpointercapture', stopRightPan);
  window.addEventListener('blur', () => stopRightPan());
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopRightPan(); });
  let root, frame, stoneURL, stoneReady, last;
  let walls = [], pending = false;
  let sceneKey, fitKey;
  let cameraInitialized = false;
  const color = (c, roughness = .65, metalness = 0) => new T.MeshStandardMaterial({ color: c, roughness, metalness });
  const stone = new T.MeshPhysicalMaterial({ color: 0xe4daca, side: T.DoubleSide });
  const finishes = {
    acrylic: { roughness: .48, reflectivity: .37, clearcoat: .075, clearcoatRoughness: .48, envMapIntensity: .48 },
    quartz: { roughness: .40, reflectivity: .44, clearcoat: .12, clearcoatRoughness: .40, envMapIntensity: .56 }
  };
  // The directional daylight casts shadows through the window opening.
  // Keep that shadow on the diffuse stone without a hard-edged specular patch.
  const stoneDaylightGlare = { value: .15 };
  stone.onBeforeCompile = shader => {
    shader.uniforms.stoneDaylightGlare = stoneDaylightGlare;
    shader.fragmentShader = 'uniform float stoneDaylightGlare;\n' + shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>\nreflectedLight.directSpecular *= stoneDaylightGlare;'
    );
  };
  stone.userData.stonePhysicalUV = true;

  const plaster = color(0xc8bcac, .91);
  const ceiling = color(0xe7e0d4, .95);
  const floor = color(0x9e795c, .66);
  const graphite = color(0x292c2a, .58, .18);
  const blackTrim = color(0x080808, .95, 0);
  const lower = color(0x8f6446, .52);
  const upper = color(0xb8b0a3, .69);
  const walnut = color(0x645039, .53);
  const dining = color(0xb18455, .52);
  const backsplash = color(0xc1b39e, .77);
  const diffuser = new T.MeshBasicMaterial({ color: 0xffdeb0, toneMapped: false });
  const ledDiffuser = new T.MeshBasicMaterial({ color: 0xfff1e4, toneMapped: false });
  const glass = new T.MeshPhysicalMaterial({ color: 0xb4d8e8, metalness: .18, roughness: .10,
    transparent: true, opacity: .075, depthWrite: false, clearcoat: 1, side: T.DoubleSide });
  const hob = color(0x080808, 1, 0);
  const burner = color(0x484848, 1, 0);
  for (const material of [hob, burner]) {
    material.envMapIntensity = 0;
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);'
      );
    };
  }
  const steel = color(0xc6cac9, .27, .84);
  const sharedMaterials = new Set([floor, plaster, ceiling, graphite, blackTrim, lower, upper, walnut,
    backsplash, diffuser, ledDiffuser, glass, hob, burner, steel, stone, dining]);

  const hemi = new T.HemisphereLight(0xfff9f2, 0x9b938b, .70); scene.add(hemi);
  let presentation = false;
  const photoFill = new T.DirectionalLight(0xfff5e8,0); scene.add(photoFill,photoFill.target);
  const bounce = new T.DirectionalLight(0xf3f6ff, .26);
  bounce.position.set(3, -4, 4);
  scene.add(bounce);
  const sun = new T.DirectionalLight(0xffffff, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  sun.shadow.normalBias = .013;
  sun.shadow.bias = -.00012;
  sun.shadow.camera.near = .12;
  scene.add(sun, sun.target);

  const stage = new URL('assets/showroom-studio/', location.href);
  const hd = new URL('assets/showroom-hd/', location.href);
  const rooms = new URL('assets/rooms/', location.href);
  const patterns = new T.TextureLoader();
  const gltf = new T.GLTFLoader();
  const fixtureNames = ['LowerDoor', 'DrawerBank', 'UpperDoor', 'Oven', 'Fridge', 'Tap', 'Pendant',
    'WorktopDecor', 'Ceramics', 'Books', 'DiningTable', 'DiningChair'];
  const fixtures = new Map();
  const props = new Map();
  const loadTexture = (url, srgb = false) => patterns.loadAsync(url).then(map => {
    if (srgb) map.encoding = T.sRGBEncoding;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return map;
  });

  function report(message) {
    status.textContent = message;
  }

  function render() {
    pending = false;
    if (!root || !host.clientWidth) return;
    for (const { group, axis, value, sign } of walls) {
      group.visible = (camera.position[axis] - value) * sign < .02;
    }
    const hidden=[];
    if(presentation) root.traverse(o=>{if(o.userData.presentationHide && o.visible){hidden.push(o);o.visible=false;}});
    try { renderer.render(scene, camera); } finally { for(const o of hidden)o.visible=true; }
  }

  function request() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(render);
    }
  }

  function fit() {
    if (!frame || !host.clientWidth) return;
    const { width, depth, side } = frame;
    const horizontal = 2 * Math.atan(Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const distance = Math.max(3.35, (width + .42) / (2 * Math.tan(horizontal / 2)) * 1.03);
    const targetX = width * .50 - .05;
    const targetY = -Math.min(depth * .24, .76);
    control.target.set(targetX, targetY, 1.23);
    camera.position.set(targetX + distance * .31 * side, targetY - distance * .95, 1.60 + Math.min(depth * .125, .55));
    control.maxDistance = Math.max(distance * 2.25, depth * 1.7);
    control.update();
    cameraInitialized = true;
    request();
  }

  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    const size = renderer.getSize(new T.Vector2());
    if (size.x === host.clientWidth && size.y === host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.fov = camera.aspect < 1 ? 56 : 43;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    if (!cameraInitialized) fit();
    else request();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  reset.addEventListener('click', fit);
  control.addEventListener('change', request);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    report('3D-контекст прерван браузером. Эскиз и объёмный вид доступны.');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    report('Мышь или касание — поворот. Колесо или два пальца — масштаб.');
    request();
  });

  const model = fetch(new URL('fixtures.glb.gz', stage)).then(response => {
    if (!response.ok || !response.body) throw new Error('GLB');
    return response.arrayBuffer();
  }).then(buffer => {
    if (new Uint8Array(buffer)[0] !== 0x1f) return buffer;
    return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }).then(buffer => new Promise((resolve, reject) => gltf.parse(buffer, stage.href, resolve, reject))).then(asset => {
    for (const name of fixtureNames) {
      const part = asset.scene.getObjectByName(name);
      if (!part) throw new Error(name);
      fixtures.set(name, part);
    }
    for (const part of fixtures.values()) part.traverse(obj => {
      if (!obj.isMesh) return;
      obj.castShadow = obj.receiveShadow = true;
      if (['Oak', 'Dining oak'].includes(obj.material.name)) {
        obj.material = obj.material.name === 'Oak' ? lower : dining;
        const pos = obj.geometry.attributes.position;
        const uv = new T.BufferAttribute(new Float32Array(pos.count*2), 2);
        obj.geometry.setAttribute('uv', uv);
        for (let i = 0; i < pos.count; i++) {
          const across = obj.material === dining ? pos.getZ(i) : pos.getY(i);
          uv.setXY(i, pos.getX(i) + .5, across + .5);
        }
      } else if (obj.material.name === 'Paint') obj.material = upper;
    });
    // Replace only the tabletop; preserve the original wooden legs and chair finishes.
    const table = fixtures.get('DiningTable');
    table.updateMatrixWorld(true);
    const tableBounds = new T.Box3().setFromObject(table);
    const tableHeight = tableBounds.max.y - tableBounds.min.y;
    table.traverse(obj => {
      if (!obj.isMesh) return;
      const bounds = new T.Box3().setFromObject(obj);
      const size = bounds.getSize(new T.Vector3());
      if (bounds.max.y < tableBounds.max.y - .025 || size.y > tableHeight * .22 ||
          size.x < .35 || size.z < .35) return;
      const geo = obj.geometry.clone();
      const pos = geo.attributes.position;
      const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
      const p = new T.Vector3();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
        uv.setXY(i, p.x - tableBounds.min.x, p.z - tableBounds.min.z);
      }
      geo.setAttribute('uv', uv);
      obj.geometry = geo;
      obj.material = stone;
    });
  });

  const assets = [
    model,
    new T.RGBELoader().setDataType(T.HalfFloatType).loadAsync(new URL('studio.hdr', hd).href).then(map => {
      const pmrem = new T.PMREMGenerator(renderer);
      scene.environment = pmrem.fromEquirectangular(map).texture;
      map.dispose();
      pmrem.dispose();
    }),
    loadTexture(new URL('wood_floor.jpg', rooms).href,true).then(albedo => {
      floor.color.setHex(0xe5d9cd);
      floor.map = albedo;
      floor.bumpMap = albedo;
      floor.bumpScale = .0014;
      floor.roughness = .79;
      floor.needsUpdate = true;
    }),
    loadTexture(new URL('kitchen_wood.jpg', rooms).href,true).then(veneer => {
      lower.color.setHex(0xe0c7aa);
      lower.map = veneer;
      lower.bumpMap = veneer;
      lower.bumpScale = .00065;
      lower.roughness = .58;
      lower.needsUpdate = true;
      dining.map = veneer;
      dining.bumpMap = veneer;
      dining.bumpScale = .00075;
      dining.roughness = .62;
      dining.color.setHex(0xe0c7aa);
      dining.needsUpdate = true;
    }),
    loadTexture(new URL('white_plaster_02.jpg', rooms).href,true).then(map => {
      // Real plaster microstructure, not a flat color or noisy simulated texture.
      plaster.map = map; plaster.bumpMap = map; plaster.bumpScale = .0014;
      plaster.color.setHex(0xe2d9cd); plaster.roughness=.91;
      backsplash.map=map; backsplash.bumpMap=map; backsplash.bumpScale=.0009;
      backsplash.color.setHex(0xd4cabe); backsplash.roughness=.78;
      plaster.needsUpdate=backsplash.needsUpdate=true;
    }),
    ...['plant'].map(name => gltf.loadAsync(new URL(name + '/model.gltf', hd).href).then(asset => {
      props.set(name, asset.scene);
      asset.scene.traverse(obj => {
        if (obj.isMesh) obj.castShadow = obj.receiveShadow = true;
      });
    }))
  ];
  // Virtual residential district: 1 scene unit = approximately 5 exterior metres.
  // The ray is reconstructed per fragment from the actual camera and window aperture.
  const cityEye=new T.Vector3(),cityOpeningSize=new T.Vector2(1,1);
  const panorama = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, toneMapped: false });
  panorama.onBeforeCompile=shader=>{
    shader.uniforms.cityEye={value:cityEye};
    shader.uniforms.cityOpeningSize={value:cityOpeningSize};
    shader.vertexShader='varying vec2 cityApertureUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncityApertureUV=uv;');
    shader.fragmentShader=`
      varying vec2 cityApertureUV;
      uniform vec3 cityEye;
      uniform vec2 cityOpeningSize;
      float cityHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      vec3 citySky(vec3 d){
        float h=clamp(d.z*2.4+.12,0.0,1.0);
        return mix(vec3(.71,.77,.79),vec3(.29,.49,.68),h);
      }
      vec3 cityDistrict(vec2 uv){
        vec2 aperture=(uv-.5)*cityOpeningSize;
        vec3 ro=vec3(cityEye.x,-cityEye.y,14.8+cityEye.z);
        vec3 rd=normalize(vec3(aperture.x-cityEye.x,max(.012,cityEye.y),aperture.y-cityEye.z));
        vec3 sky=citySky(rd);
        vec3 safeDir=vec3(rd.x<0.0?-max(abs(rd.x),.0001):max(abs(rd.x),.0001),
          max(rd.y,.0001),rd.z<0.0?-max(abs(rd.z),.0001):max(abs(rd.z),.0001));
        vec3 inv=1.0/safeDir;
        float groundT=rd.z<-.0001?-ro.z/rd.z:10000.0;
        float limit=min(groundT,190.0);
        float t=max(0.0,(.015-ro.y)/safeDir.y);
        vec3 groundColor=sky;
        if(groundT<190.0){
          vec2 g=(ro+rd*groundT).xy;
          vec2 f=abs(fract(g/8.0)-.5);
          float road=step(.39,max(f.x,f.y));
          float curb=step(.36,max(f.x,f.y))*(1.0-road);
          float grass=cityHash(floor(g*2.0));
          groundColor=mix(vec3(.19,.29,.14),vec3(.25,.36,.19),grass);
          groundColor=mix(groundColor,vec3(.34,.35,.34),curb);
          groundColor=mix(groundColor,vec3(.22,.24,.25),road);
          float lane=step(.485,max(f.x,f.y))*step(.5,fract((g.x+g.y)*.8));
          groundColor=mix(groundColor,vec3(.66,.62,.51),lane*.65);
          groundColor=mix(groundColor,sky,1.0-exp(-groundT*.008));
        }
        for(int k=0;k<34;k++){
          if(t>=limit)break;
          vec3 p=ro+rd*t;
          vec2 cell=floor(p.xy/8.0);
          vec2 boundary=(cell+step(vec2(0.0),rd.xy))*8.0;
          vec2 crossing=(boundary-ro.xy)/safeDir.xy;
          float leave=min(crossing.x,crossing.y);
          float h1=cityHash(cell+vec2(4.7,9.2));
          float h2=cityHash(cell+vec2(19.1,2.3));
          float h3=cityHash(cell+vec2(1.5,41.0));
          if(cell.y>=2.0 && h3>.12){
            vec2 center=(cell+.5)*8.0+vec2(h1-.5,h2-.5)*.65;
            vec2 halfSize=vec2(2.15+1.05*h2,1.65+.95*h3);
            float floors=12.0+floor(h1*14.0);
            float height=floors*.59;
            vec3 lo=vec3(center-halfSize,0.0),hi=vec3(center+halfSize,height);
            vec3 a=(lo-ro)*inv,b=(hi-ro)*inv;
            vec3 mn=min(a,b),mx=max(a,b);
            float nearT=max(max(mn.x,mn.y),mn.z);
            float farT=min(min(mx.x,mx.y),mx.z);
            if(farT>=nearT && nearT>=t-.005 && nearT<=min(leave,limit)){
              vec3 hit=ro+rd*nearT;
              vec3 facade=mix(vec3(.48,.52,.53),vec3(.78,.70,.59),h2);
              if(h3>.68)facade=mix(facade,vec3(.61,.67,.72),.65);
              vec3 col=facade;
              if(mn.z>=max(mn.x,mn.y)){
                col=vec3(.30,.33,.34)+h2*.15;
                vec2 roofUV=(hit.xy-center)/halfSize;
                float parapet=step(.90,max(abs(roofUV.x),abs(roofUV.y)));
                col=mix(col,facade*.82,parapet);
                if(abs(roofUV.x)<.28 && abs(roofUV.y)<.34)col=facade*.75;
              }else{
                float along=mn.x>mn.y?hit.y-lo.y:hit.x-lo.x;
                vec2 panel=vec2(along/.65,hit.z/.59);
                vec2 f=fract(panel);
                float glass=step(.16,f.x)*step(f.x,.83)*step(.23,f.y)*step(f.y,.88);
                float frame=step(.465,f.x)*step(f.x,.535);
                float w=cityHash(cell*37.0+floor(panel));
                vec3 pane=mix(vec3(.12,.19,.24),vec3(.37,.48,.54),w);
                col=mix(col,pane,glass*(1.0-frame));
                col=mix(col,facade*.78,step(.91,f.y)*.65);
                if(mn.x>mn.y)col*=.77;
              }
              return mix(col,sky,1.0-exp(-nearT*.009));
            }
          }
          t=max(t+.004,leave+.004);
        }
        return groundColor;
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb*=cityDistrict(cityApertureUV);');
  };
  const ready = Promise.allSettled(assets).then(results => {
    sceneKey = null;
    if (last) update(...last);
    const missing = results.flatMap((result, i) =>
      result.status === 'rejected' ? [['мебель и техника', 'HDRI', 'пол', 'фасады', 'отделка стен', 'растение'][i]] : []);
    report(missing.length ? 'Часть ресурсов не загрузилась: ' + missing.join(', ') + '.'
      : 'Мышь или касание — поворот. Колесо или два пальца — масштаб.');
    host.dataset.assets = missing.length ? 'partial' : 'ready';
    request();
  });

  const plasterCanvas = document.createElement('canvas');
  plasterCanvas.width = plasterCanvas.height = 128;
  const grain = plasterCanvas.getContext('2d');
  const grainPixels = grain.createImageData(128, 128);
  let seed = 743;
  for (let i = 0; i < grainPixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = 130 + (seed >>> 29) * 10;
    grainPixels.data.set([value, value, value, 255], i);
  }
  grain.putImageData(grainPixels, 0, 0);
  const wallGrain = new T.CanvasTexture(plasterCanvas);
  wallGrain.wrapS = wallGrain.wrapT = T.RepeatWrapping;
  wallGrain.repeat.set(7, 7);
  plaster.bumpMap = wallGrain;
  plaster.bumpScale = .004;
  backsplash.bumpMap = wallGrain;
  backsplash.bumpScale = .003;

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 3, 64, 64, 64);
  grad.addColorStop(0, 'rgba(35,24,15,.67)');
  grad.addColorStop(.45, 'rgba(35,24,15,.33)');
  grad.addColorStop(1, 'rgba(35,24,15,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const occlusion = new T.MeshBasicMaterial({ map: new T.CanvasTexture(shadowCanvas), transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  sharedMaterials.add(occlusion);
  sharedMaterials.add(panorama);

  function mesh(parent, geo, mat, x, y, z, cast = true) {
    const result = new T.Mesh(geo, mat);
    result.position.set(x, y, z);
    result.castShadow = cast;
    result.receiveShadow = cast;
    parent.add(result);
    return result;
  }
  function box(parent, mat, x, y, z, w, d, h, cast = true) {
    if (!(w > .0002 && d > .0002 && h > .0002)) return;
    const geometry=new T.BoxGeometry(w,d,h);
    if (mat===plaster || mat===backsplash || mat===lower) {
      const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv;
      const scale=mat===lower?.85:1.20;
      for(let i=0;i<p.count;i++){
        const xx=p.getX(i)+x,yy=p.getY(i)+y,zz=p.getZ(i)+z;
        const nx=Math.abs(n.getX(i)),nz=Math.abs(n.getZ(i));
        uv.setXY(i,(nx>.5?yy:xx)/scale,(nz>.5?yy:zz)/scale);
      }
      uv.needsUpdate=true;
    }
    return mesh(parent,geometry,mat,x,y,z,cast);
  }
  // Test scene: under-cabinet lighting disabled to preserve material colors.
  function underCabinetLed(parent, from, to, bottom) {}
  function plane(parent, mat, x, y, z, w, h) {
    return mesh(parent, new T.PlaneGeometry(w, h), mat, x, y, z, false);
  }
  function fixture(parent, name, x, y, z, angle = 0, scale = [1, 1, 1]) {
    const source = fixtures.get(name);
    if (!source) return false;
    const mount = new T.Group();
    const asset = source.clone(true);
    asset.rotation.x = Math.PI / 2;
    mount.add(asset);
    mount.position.set(x, y, z);
    mount.rotation.z = angle;
    mount.scale.set(...scale);
    mount.userData.sharedAsset = true;
    mount.userData.presentationHide = ['DiningTable','DiningChair','Pendant'].includes(name);
    parent.add(mount);
    return true;
  }

  function prop(parent, name, x, y, z, height, angle = 0) {
    const source = props.get(name);
    if (!source) return;
    const mount = new T.Group();
    const asset = source.clone(true);
    asset.rotation.x = Math.PI / 2;
    const bounds = new T.Box3().setFromObject(asset);
    const scale = height / (bounds.max.z - bounds.min.z);
    const mid = bounds.getCenter(new T.Vector3());
    asset.position.set(-mid.x, -mid.y, -bounds.min.z);
    mount.add(asset);
    mount.position.set(x, y, z);
    mount.rotation.z = angle;
    mount.scale.setScalar(scale);
    mount.userData.sharedAsset = true;
    parent.add(mount);
  }

  function removeRoom() {
    if (!root) return;
    const geometries = new Set(), materials = new Set();
    root.traverseVisible(obj => { if (obj.isLight) obj.dispose?.(); });
    function collect(obj) {
      if (obj.userData.sharedAsset) return;
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material && !sharedMaterials.has(obj.material)) materials.add(obj.material);
      obj.children.forEach(collect);
    }
    collect(root);
    geometries.forEach(geo => geo.dispose());
    materials.forEach(mat => mat.dispose());
    scene.remove(root);
  }

  function setStone(cfg) {
    Object.assign(stone, finishes[cfg.materialType] || finishes.acrylic);
    stoneDaylightGlare.value = cfg.materialType === 'quartz' ? .26 : .15;
    if (cfg.texture === stoneURL && cfg.loaded === stoneReady) {
      stone.map?.repeat.set(1000 / cfg.tileW, 1000 / cfg.tileH);
      return;
    }
    stoneURL = cfg.texture;
    stoneReady = cfg.loaded;
    stone.map?.dispose();
    stone.map = null;
    stone.color.setHex(0xe4daca);
    stone.needsUpdate = true;
    if (!cfg.loaded || !cfg.texture) return;
    const url = cfg.texture;
    loadTexture(url, true).then(map => {
      if (url !== stoneURL || !stoneReady) { map.dispose(); return; }
      const active = last[1];
      map.flipY = false;
      map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
      map.repeat.set(1000 / active.tileW, 1000 / active.tileH);
      stone.map?.dispose();
      stone.map = map;
      stone.color.setHex(0xffffff);
      stone.needsUpdate = true;
      request();
    }).catch(() => request());
  }

  function roomShell(room, w, d, end, leftReturn, enclosedReturns, cfg) {
    const rightPanel = cfg.wallRuns.find(([a,b]) => a[0] === cfg.w && b[0] === cfg.w);
    const H = Math.max(2.72, .90 + (cfg.wallRuns.length ? cfg.wallHeight/1000 : 0) + .12), L = -.08;
    const R = w + (enclosedReturns || (cfg.form === 'L' && cfg.rightWing) ? .08 : .88), F = end + 2.8;
    const width = R - L, length = F + .16, center = (R + L) / 2, roomMidY = (F-.16)/2;
    // Solid rear wall; the window is on the left side of the kitchen.
    const lo = Math.min(1.20, Math.max(.99, d + .3)), hi = 2.38;
    const pr = new T.Group();
    room.add(pr);
    walls.push({ group: pr, axis: 'y', value: 0, sign: 1 });
    box(pr, plaster, center, -.1045, H/2, width, .21, H);
    const windowStart = Math.max(.48, leftReturn + .22, d + .22);
    const windowEnd = Math.min(F-.38, windowStart+2.05);
    const ww = windowEnd-windowStart, wy = (windowStart+windowEnd)/2;
    const side = new T.Group();
    room.add(side);
    walls.push({ group: side, axis: 'x', value: L-.07, sign: -1 });
    const sideWall = (y,z,len,h) => box(side,plaster,L,y,z,.16,len,h);
    sideWall(roomMidY,lo/2,length,lo);
    sideWall(roomMidY,(hi+H)/2,length,H-hi);
    sideWall((windowStart-.16)/2,(lo+hi)/2,windowStart+.16+.002,hi-lo+.002);
    sideWall((windowEnd+F)/2,(lo+hi)/2,F-windowEnd+.002,hi-lo+.002);
    box(side,upper,L+.085,roomMidY,.045,.016,length,.09);
    const window = new T.Group();
    window.position.set(L,wy,0);
    window.rotation.z = -Math.PI/2;
    side.add(window);
    const windowMat = graphite;
    for (const x of [-ww/2,ww/2,ww*.085]) {
      box(window,windowMat,x,-.025,(lo+hi)/2,.045,.098,hi-lo);
      box(window,windowMat,x+.012,.028,(lo+hi)/2,.016,.052,hi-lo);
    }
    for (const z of [lo+.019,hi-.019]) {
      box(window,windowMat,0,-.025,z,ww,.099,.044);
      box(window,windowMat,0,.028,z+(z<1.5?.018:-.018),ww,.051,.019);
    }
    box(window,steel,ww*.085-.044,.065,1.58,.015,.037,.107);
    const pane=plane(window,glass,0,-.075,(lo+hi)/2,ww-.035,hi-lo-.04);
    pane.rotation.x=Math.PI/2;
    const outside=plane(window,panorama,0,-.115,(lo+hi)/2,ww+.025,hi-lo+.025);
    outside.rotation.x=Math.PI/2;
    // Stable uniforms shared across room rebuilds; no stale camera closure.
    outside.onBeforeRender=(_renderer,_scene,eye)=>{
      window.worldToLocal(cityEye.setFromMatrixPosition(eye.matrixWorld));
      cityEye.z-=(lo+hi)/2; cityEye.y+=.115;
      cityOpeningSize.set(ww+.025,hi-lo+.025);
    };
    const sillMaterial=color(0xe2ddd3,.53);
    const radiatorMaterial=color(0x202124,.91,.02);
    box(window,sillMaterial,0,.065,lo-.017,ww+.12,.29,.034);
    // A thin recessed perimeter and proper jamb lining give the opening depth.
    for (const x of [-ww/2+.011,ww/2-.011]) box(window,plaster,x,.025,(lo+hi)/2,.018,.15,hi-lo-.045,false);
    box(window,plaster,0,.025,hi-.012,ww-.035,.15,.018,false);
    const radW=Math.min(1.48,ww*.77),radH=.49,radZ=.17+radH/2;
    box(window,radiatorMaterial,0,.155,radZ,radW,.088,radH);
    const ribs=Math.max(8,Math.round(radW/.048));
    for(let i=0;i<ribs;i++){
      const x=-radW/2+(i+.5)*radW/ribs;
      box(window,radiatorMaterial,x,.208,radZ,radW/ribs*.72,.022,radH-.032);
    }
    box(window,radiatorMaterial,0,.155,radZ+radH/2,radW,.086,.021);
    const rightWall = new T.Group();
    room.add(rightWall);
    walls.push({ group:rightWall,axis:'x',value:R+.07,sign:1 });
    box(rightWall,plaster,R,roomMidY,H/2,.16,length,H,false);
    box(rightWall,upper,R-.085,roomMidY,.045,.016,length,.09);
    // Back a right panel in the tall unit recess without moving the room wall.
    if (rightPanel && R > w + .1) {
      const depth = Math.max(...rightPanel.map(p => p[1]))/1000;
      box(rightWall, plaster, w+.4, depth/2, H/2, .8, depth, H);
    }
    const roof = new T.Group();
    room.add(roof);
    walls.push({ group: roof, axis: 'z', value: H+.01, sign: 1 });
    box(roof, ceiling, center, roomMidY, H, width, length, .11, false);
    for (const x of [w*.24, w*.64, w+.41]) {
      box(roof, graphite, x, .92, H-.057, .116, .114, .012, false);
      box(roof, diffuser, x, .92, H-.064, .071, .069, .003, false);
    }
    const ground = plane(room, floor, center, roomMidY, 0, width, length);
    ground.receiveShadow = true;
    const uvFloor = ground.geometry.attributes.uv;
    for (let i=0; i<uvFloor.count; i++) uvFloor.setXY(i, uvFloor.getX(i) * width / 2.05, uvFloor.getY(i) * length / 2.05);
    sun.position.set(L-2.6, -wy, 3.8);
    sun.target.position.set(Math.min(w*.65, L+2.4), -Math.max(.3,wy-.8), .65);
    const range = Math.max(width, Math.min(length, 12))*.68;
    Object.assign(sun.shadow.camera, { left: -range, right: range, top: range, bottom: -range, far: Math.max(12, width*2) });
    sun.shadow.camera.updateProjectionMatrix();
    const daylight = new T.SpotLight(0xe4edff, 0, 6.5, .90, .87, 2);
    daylight.position.set(L-.09, wy, 2.17);
    daylight.target.position.set(L+2.1, Math.max(.25,wy-.75), .83);
    room.add(daylight, daylight.target);
    return roof;
  }

  function cabinetry(room, cfg, top, topBase) {
    const w = cfg.w/1000;
    const d = cfg.d/1000;
    const cabinetHeight = Math.max(.32, topBase-.095);
    const modules = cfg.cabinetPlan || [];
    const cooker = cfg.items.find(item => item.prefix === 'hob');
    const showOven = cooker ? null : modules.filter(m => m.run.main && !m.corner && m.width >= 590 &&
      m.run.depth > .45 && cfg.items.every(item => item.x + item.bw <= m.start || item.x >= m.start+m.width)).at(-1);
    const clearance = .600, trim = .038;
    const hasBackPanel = cfg.wallRuns.some(([a, b]) => a[1] === 0 && b[1] === 0);
    if (!hasBackPanel) box(room, backsplash, w/2, .007, top+clearance/2, w, .013, clearance);
    const baseRuns = runs(cfg);
    const rail = .031, plinthH = .095;
    const front = r => (r.main ? r.centerY : r.centerX) +
      (r.side === 'right' ? -1 : 1)*(r.depth/2-.065);
    const mainRun = baseRuns.find(r => r.main);
    const wing = baseRuns.find(r => !r.main);
    for (const run of baseRuns) {
      const horizontal = run.main, right = run.side === 'right';
      let start = run.start/1000, end = (run.start+run.length)/1000;
      // Butt the shorter rail against the visible face of the continuous one.
      if (horizontal && cfg.form === 'L' && wing) {
        if (wing.side === 'left') start = front(wing)+rail/2;
        else end = front(wing)-rail/2;
      }
      if (!horizontal && cfg.form === 'U') start = front(mainRun)+rail/2;
      const length = end-start, center = (start+end)/2;
      if (length <= 0) continue;
      const x = horizontal ? center : front(run);
      const y = horizontal ? front(run) : center;
      box(room, blackTrim, x, y, plinthH/2, horizontal ? length : rail, horizontal ? rail : length, plinthH);
      if (!horizontal) {
        // Return under the exposed end panel, recessed from its edge.
        const back = run.centerX + (right ? 1 : -1)*run.depth/2;
        const inside = x + (right ? 1 : -1)*rail/2;
        box(room, blackTrim, (back+inside)/2, end-.045, plinthH/2,
          Math.abs(inside-back), rail, plinthH);
      }
      const contact = plane(room, occlusion, x, y, .001, horizontal ? length+.22 : .58, horizontal ? .58 : length+.22);
      contact.renderOrder = 1;
    }
    for (const m of modules) {
      const { run } = m;
      const a = m.width/1000, b = run.depth, along = (m.start + m.width/2)/1000;
      const guide = new T.Group();
      const main = run.main, left = run.side === 'left';
      guide.position.set(main ? along : run.centerX, main ? run.centerY : along, 0);
      guide.rotation.z = main ? 0 : left ? -Math.PI/2 : Math.PI/2;
      room.add(guide);
      for (const side of [-1, 1]) {
        box(guide, walnut, side*(a/2-.009), 0, .095+cabinetHeight/2, .018, Math.max(.04,b-.050), cabinetHeight);
      }
      box(guide, walnut, 0, -b/2+.009, .095+cabinetHeight/2, a-.035, .018, cabinetHeight);
      box(guide, walnut, 0, 0, .105, a-.035, Math.max(.04,b-.050), .018);
      const blind = m.corner ? Math.min(a-.09, (m.corner === 'left' ? cfg.a : cfg.b)/1000) : 0;
      const faceW = a - blind, faceX = m.corner === 'left' ? blind/2 : m.corner === 'right' ? -blind/2 : 0;
      const hobAlong = cooker && (main ? cooker.x+cooker.bw/2 : cooker.y+cooker.bh/2);
      const ovenHere = m === showOven || (cooker && !m.corner && m.width >= 590 && b > .45 &&
        cooker.zone === (main ? 'main' : run.side) && hobAlong >= m.start && hobAlong < m.start+m.width);
      const faceY = b/2-.011;
      const faceZ = .095+cabinetHeight/2;
      if (ovenHere) {
        const ovenW = Math.min(.60, faceW);
        const ovenHeight = Math.min(.595, cabinetHeight-.028);
        const shelf = topBase-.018-ovenHeight;
        fixture(guide, 'Oven', faceX, faceY+.002, shelf+ovenHeight/2, 0, [ovenW/.60, 1, ovenHeight/.595]);
        const panelHeight = shelf-.095;
        box(guide, lower, faceX, faceY, .095+panelHeight/2, faceW-.003, .025, panelHeight-.003);
        box(guide, lower, faceX, faceY, topBase-.008, faceW-.003, .025, .014);
        for (const side of [-1, 1]) {
          box(guide, lower, faceX+side*(faceW+ovenW)/4, faceY, faceZ, (faceW-ovenW)/2-.002, .025, cabinetHeight-.003);
        }
      } else {
        const bottom = .095, rail = .028, frontTop = topBase-rail;
        box(guide, blackTrim, faceX, faceY-.012, topBase-rail/2, faceW-.003, .022, rail);
        if (m.drawer) {
          const gap = .025, h = (frontTop-bottom-2*gap)/3;
          for(let i=0;i<3;i++){
            const z=bottom+h/2+i*(h+gap);
            box(guide, lower, faceX, faceY, z, faceW-.003, .022, h-.002);
            if(i<2) box(guide, blackTrim, faceX, faceY-.012, z+h/2+gap/2, faceW-.003, .022, gap);
          }
        } else {
          box(guide, lower, faceX, faceY, (frontTop+bottom)/2, faceW-.004, .022, frontTop-bottom-.003);
        }
        // The blind part of a U-kitchen corner module is closed with a matching lower-front insert.
        if (m.corner && blind > .02) {
          const fillerX = m.corner === 'left' ? -faceW/2 : faceW/2;
          box(guide, lower, fillerX, faceY, faceZ, blind-.004, .025, cabinetHeight-.003);
        }
      }
    }

    // Close residual module-fit gaps with full-height inserts in the lower-front colour.
    for (const run of runs(cfg)) {
      const occupied = modules.filter(m => m.run === run).sort((a,b) => a.start-b.start);
      const gaps = [];
      let cursor = run.start;
      for (const m of occupied) {
        if (m.start - cursor > 18) gaps.push([cursor, m.start]);
        cursor = Math.max(cursor, m.start + m.width);
      }
      if (run.start + run.length - cursor > 18) gaps.push([cursor, run.start + run.length]);
      for (const [from, to] of gaps) {
        const horizontal = !!run.main;
        const along = (from + to) / 2000;
        const filler = new T.Group();
        filler.position.set(horizontal ? along : run.centerX, horizontal ? run.centerY : along, 0);
        filler.rotation.z = horizontal ? 0 : run.side === 'left' ? -Math.PI/2 : Math.PI/2;
        room.add(filler);
        box(filler, lower, 0, run.depth/2-.011, .095+cabinetHeight/2,
          (to-from)/1000-.004, .025, cabinetHeight-.003);
      }
    }

    // Wall cupboards leave the glazing open. Their reveals align to the kitchen wall.
    const upperStart = 0;
    const upperWidth = w-upperStart;
    const height = .900;
    const bottom = top + clearance + trim;
    const topUpper = bottom + height;
    if (upperWidth > .36) {
      const count = Math.max(1, Math.round(upperWidth/.55));
      const panelW = upperWidth/count;
      box(room, upper, (upperStart+w)/2, .158, bottom+height/2, upperWidth, .316, height);
      for (let i = 0; i < count; i++) box(room, upper, upperStart+(i+.5)*panelW,.327,bottom+height/2,panelW-.003,.022,height);
      box(room, walnut, (upperStart+w)/2, .152, bottom-trim/2, upperWidth, .31, trim);
      underCabinetLed(room, upperStart + .038, upperStart + upperWidth - .038, bottom);
    }
    // Continue the upper cabinets along the right return, up to the tall unit.
    const rightRun = runs(cfg).find(run => run.side === 'right');
    if (rightRun) {
      // Meet the main upper face independently of the deeper base cabinets.
      const start = .316 + .022;
      const trimStart = .152 + .31/2;
      const finish = (rightRun.start+rightRun.length)/1000;
      const span = finish-start;
      if (span > .10) {
        const g = new T.Group();
        g.position.set(w,0,0);
        g.rotation.z = Math.PI/2;
        room.add(g);
        const count = Math.max(1,Math.round(span/.55)), pw = span/count;
        box(g,upper,(start+finish)/2,.158,bottom+height/2,span,.316,height);
        for(let i=0;i<count;i++) box(g,upper,start+(i+.5)*pw,.327,bottom+height/2,pw-.003,.022,height);
        box(g,walnut,(trimStart+finish)/2,.152,bottom-trim/2,finish-trimStart,.31,trim);
        underCabinetLed(g, start + .038, finish - .038, bottom);
      }
    }
    if (cfg.form !== 'U' || w >= 1.44) tallUnit(room, cfg, topUpper);
    box(room, backsplash, w/2, .006, 2.58, w, .02, .11);
  }

  function tallUnit(room, cfg, topUpper = 2.46) {
    const width = cfg.w/1000;
    const unit = new T.Group();
    const rightPanel = cfg.wallRuns.find(([a,b]) => a[0] === cfg.w && b[0] === cfg.w);
    const rightRun = runs(cfg).find(run => run.side === 'right');
    // A right wall panel replaces the tall unit on straight and left-return kitchens.
    if (rightPanel && !rightRun) return;
    if (rightRun || rightPanel) {
      // Keep the tall cabinet inside the right wall, beyond the worktop/panel.
      const end = Math.max(rightRun ? (rightRun.start+rightRun.length)/1000 : cfg.d/1000,
        rightPanel ? Math.max(...rightPanel.map(p=>p[1]))/1000 : 0);
      unit.position.set(width+.0225, end+.36, 0);
      unit.rotation.z = Math.PI/2;
    } else {
      unit.position.x = width+.36;
    }
    room.add(unit);
    const h=topUpper, base=.095, split=h-.365, depth=cfg.d/1000, face=depth-.011;
    box(unit, walnut, 0, (depth-.045)/2, (h+base)/2, .714, depth-.045, h-base);
    box(unit, blackTrim, 0, (depth-.065)/2, .045, .714, depth-.065, .09);
    box(unit, lower, 0, face, (base+split)/2, .717, .022, split-base-.003);
    box(unit, upper, 0, face, (split+h)/2, .717, .022, h-split-.003);
  }

  function backPanel(room, from, to, bottom, top, thickness) {
    if(to<=from || top<=bottom) return;
    const x=(from+to)/2,y=thickness/2,z=(bottom+top)/2;
    const geo=new T.BoxGeometry(to-from,thickness,top-bottom);
    stoneUV(geo,[x,y,z]);
    mesh(room,geo,stone,x,y,z);
  }

  function worktop(room, points, cfg, top, base) {
    const shape = new T.Shape(points.map(([x,y]) => new T.Vector2(x/1000,y/1000)));
    shape.closePath();
    for (const item of cfg.items.filter(i => i.prefix !== 'hob' && !i.vessel)) {
      const hole = new T.Path(contour(item, item.under ? 6 : 0).map(([x,y]) => new T.Vector2(x,y)));
      hole.closePath();
      shape.holes.push(hole);
    }
    const topGeo = new T.ExtrudeGeometry(shape, { depth: top-base, bevelEnabled: false, steps: 1 });
    stoneUV(topGeo, [0, 0, base]);
    mesh(room, topGeo, stone, 0, 0, base);
    const backPanels = [];
    const sidePanels = [];
    for (const run of cfg.wallRuns) {
      const [a,b] = run;
      (a[1] === 0 && b[1] === 0 ? backPanels : sidePanels).push(run);
    }
    accessories(room, { ...cfg, wallRuns: sidePanels }, top,
      { hob, burner, steel, basin: steel, basinInner: graphite }, stone);
    for (const [[start], [end]] of backPanels) {
      backPanel(room, Math.min(start,end)/1000, Math.max(start,end)/1000,
        top, top+cfg.wallHeight/1000, cfg.wallThick/1000);
    }
    for (const item of cfg.items) {
      if (item.prefix === 'hob') continue;
      const x = (item.x+item.bw/2)/1000, y = (item.y+item.bh/2)/1000;
      const left = item.zone === 'left', right = item.zone === 'right';
      const px = left ? Math.max(.036, item.x/1000-.044)
        : right ? Math.min(cfg.w/1000-.036, (item.x+item.bw)/1000+.044) : x;
      const py = left || right ? y : Math.max(.036, item.y/1000-.048);
      fixture(room, 'Tap', px, py, top, left ? -Math.PI/2 : right ? Math.PI/2 : 0);
    }
  }

  function update(points, cfg) {
    last = [points, cfg];
    setStone(cfg);
    const key = JSON.stringify([points,cfg.thickness,cfg.wallRuns,cfg.wallHeight,cfg.wallThick,
      cfg.items,cfg.cabinetPlan?.map(({start,width,corner,drawer}) => [start,width,corner,drawer])]);
    if (sceneKey === key) { resize(); request(); return; }
    sceneKey = key;
    removeRoom();
    root = new T.Group();
    root.scale.y = -1;
    scene.add(root);
    walls = [];
    const width = cfg.w/1000, depth = cfg.d/1000, end = Math.max(...points.map(p => p[1]))/1000;
    const enclosedReturns = cfg.form === 'U';
    const left = enclosedReturns || cfg.form === 'L' && !cfg.rightWing;
    const right = enclosedReturns || cfg.form === 'L' && cfg.rightWing;
    const leftReturn = left ? cfg.h/1000 : 0;
    const topBase = Math.max(.60, .90-cfg.thickness/1000), top = topBase+cfg.thickness/1000;
    const roof = roomShell(root, width, depth, end, leftReturn, enclosedReturns, cfg);
    cabinetry(root, cfg, top, topBase);
    worktop(root, points, cfg, top, topBase);
    if (width >= 2.3 && end < 4.1) {
      const x = Math.max(1.25, width*(enclosedReturns ? .50 : .29)), y = end+(enclosedReturns ? 1.85 : 1.46);
      fixture(root, 'DiningTable', x, y, 0);
      fixture(root, 'DiningChair', x-.64, y, 0, -Math.PI/2);
      fixture(root, 'DiningChair', x, y+.53, 0, Math.PI);
      if (!enclosedReturns) {
        fixture(roof, 'Pendant', x-.33, y, 1.89);
        fixture(roof, 'Pendant', x+.32, y, 1.89);
      }
      const diningShadow=plane(root, occlusion, x, y, .002, 2.05, 1.40); diningShadow.renderOrder=1; diningShadow.userData.presentationHide=true;
    }
    frame = {
      width: width + (enclosedReturns ? .16 : .84),
      depth: end+2.8,
      side: enclosedReturns ? .26 : right&&!left ? -1 : 1
    };
    const nextFit = [cfg.form,cfg.rightWing,width,end].join(':');
    fitKey = nextFit;
    resize();
    if (!cameraInitialized) fit();
    else request();
  }
  report('Загружаются материалы и 3D-модели кухни…');
  const toolbar=document.createElement('div');
  toolbar.style.cssText='position:absolute;bottom:8px;left:8px;z-index:3;display:flex;gap:6px;flex-wrap:wrap';
  function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='background:#262422;color:white;border:1px solid #ddd;border-radius:6px;padding:8px 10px;font:12px system-ui;cursor:pointer';b.addEventListener('pointerdown',e=>e.stopPropagation());b.onclick=fn;toolbar.append(b);return b;}
  let saved=null;
  const mode=button('Быстрый фоторежим',()=>{
    if(!root||!last)return;
    presentation=!presentation;
    if(presentation){
      saved={position:camera.position.clone(),target:control.target.clone(),fov:camera.fov};
      const [points,cfg]=last,w=cfg.w/1000,end=Math.max(...points.map(p=>p[1]))/1000;
      const targetX=w*.50,targetY=-Math.min(.55,end*.25);
      const distance=Math.max(2.8,(w+.8)/(2*Math.tan(Math.PI/180*24)*Math.max(.65,camera.aspect)));
      control.target.set(targetX,targetY,1.25);
      camera.position.set(targetX+Math.min(.85,w*.20)*(frame.side<0?-1:1),targetY-distance,1.58);
      camera.fov=48; camera.updateProjectionMatrix();
      hemi.intensity=.78;bounce.intensity=.32;
      photoFill.position.set(w*.25,-3,3.2);photoFill.target.position.set(w*.5,-.3,1);photoFill.intensity=.65;
      mode.textContent='Обычный интерьер';
    }else{
      if(saved){camera.position.copy(saved.position);control.target.copy(saved.target);camera.fov=saved.fov;camera.updateProjectionMatrix();}
      hemi.intensity=.68;bounce.intensity=.22;photoFill.intensity=0;mode.textContent='Быстрый фоторежим';
    }
    control.update();request();
  });
  button('Сохранить PNG',()=>{if(!root)return;render();try{const a=document.createElement('a');a.download='azbuka-akrila-fast.png';a.href=renderer.domElement.toDataURL('image/png');a.click();}catch(e){report('Ошибка сохранения: '+e.message);}});
  host.append(toolbar);
  return { update, ready };
};

