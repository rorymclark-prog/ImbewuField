// The 3D view of a simulated site. Plain three.js; the panel and the tour drive it through setView.
import {
  ACESFilmicToneMapping, BackSide, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DodecahedronGeometry, Fog,
  Group, HemisphereLight, IcosahedronGeometry, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Raycaster, RepeatWrapping,
  Scene, ShaderMaterial, SphereGeometry, Sprite, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, DoubleSide,
  BufferGeometry, Float32BufferAttribute, type Material, type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SimEngine, SimObject, SimScene, SimView, StageId } from '../../lib/sim/types';
import { buildObject, classify, makeTree, nearLine, pickProxy, type BuildCtx, type Built } from './engine-build';
import { makeGround, type Carve } from './engine-ground';
import { makeMaps } from './engine-maps';
import { bladeGeo, leafMaterial, rosetteGeo, sprigGeo, tuftGeo, type TreeForm, type TreeTemplate } from './engine-plants';
import { label, makeSectors, sunPosition } from './engine-sectors';
import { bearing, clamp, freeGeometry, hashStr, inRing, lerp, mat, Pool, rng, smooth, walk, type Inst, type Pt } from './engine-util';

export interface SimEngineOptions {
  reducedMotion: boolean;
  onPick?(id: string): void;
  /** When each object is built, in months from the start of work. Without it, stages follow one a month. */
  schedule?: Record<string, { start: number; end: number }>;
}

const STAGE_ORDER: StageId[] = ['today', 'earthworks', 'water', 'access', 'structures', 'trees', 'beds'];
const SEASONAL = new Set(['tree', 'banana', 'pawpaw', 'bed', 'staple', 'vegplot', 'lawn']);

/** How green the ground is on a day of the year, from the rain of the weeks before. */
export function greenness(monthlyRainMm: number[], day: number): number {
  if (monthlyRainMm.length !== 12) return 0.55;
  const at = (d: number) => { const m = (((d - 15) / 30.44) % 12 + 12) % 12, i = Math.floor(m); return lerp(monthlyRainMm[i], monthlyRainMm[(i + 1) % 12], m - i); };
  const r = at(day) * 0.25 + at(day - 25) * 0.4 + at(day - 55) * 0.35;
  return 0.14 + 0.8 * smooth(12, 100, r);
}

export function createSimEngine(host: HTMLElement, sim: SimScene, opts: SimEngineOptions): SimEngine {
  const reduced = opts.reducedMotion;
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'none' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `3D view of the design for ${sim.name}. Drag to turn, pinch or scroll to zoom.`);
  host.appendChild(canvas);

  const scene = new Scene();
  const ground = makeGround(sim, renderer.capabilities.getMaxAnisotropy());
  const E = ground.extent;
  scene.add(ground.mesh);
  scene.fog = new Fog('#c9d8df', E * 4, E * 11);

  /* ---------- sky and light ---------- */
  const skyU = { top: { value: new Color() }, low: { value: new Color() }, sun: { value: new Vector3(0, 1, 0) }, glow: { value: new Color() }, cloud: { value: 0 } };
  const sky = new Mesh(new SphereGeometry(E * 14, 32, 18), new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top,low,sun,glow;uniform float cloud;varying vec3 d;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){float y=max(d.y,0.);vec3 c=mix(low,top,pow(y,.55));c+=glow*pow(max(dot(normalize(d),sun),0.),24.)*.35;vec2 p=d.xz/(y+.18)*1.7;float k=smoothstep(.52-cloud*.3,.85-cloud*.3,n(p)*.6+n(p*2.7)*.3+n(p*7.)*.1)*smoothstep(.02,.14,y);c=mix(c,mix(vec3(.9),vec3(.33,.37,.43),cloud),k*(.4+.55*cloud));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  sky.frustumCulled = false; scene.add(sky);
  const hemi = new HemisphereLight('#cfe2f5', '#8a6a48', 1.3);
  const sun = new DirectionalLight('#fff2dc', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -E * 1.15; sc.right = sc.top = E * 1.15; sc.near = 1; sc.far = E * 8;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.5;
  scene.add(hemi, sun, sun.target);

  /* ---------- shared plant shapes, instanced ---------- */
  const sectors = makeSectors(sim, ground, reduced);
  scene.add(sectors.group);
  const maps = makeMaps(sim, ground, reduced);
  scene.add(maps.group);
  const swayU = { uTime: { value: 0 }, uWind: { value: new Vector2(0, 1) }, uAmp: { value: 0 }, uShelter: { value: sectors.shelter }, uE: { value: E } };
  const sways = <T extends MeshStandardMaterial>(m: T, amount: number, leafy: boolean, burns = false): T => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, swayU, { uBurn: ground.uniforms.uBurn });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime,uAmp,uE;uniform vec2 uWind;uniform sampler2D uShelter,uBurn;')
        .replace('#include <project_vertex>', `vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
{vec3 o=instanceMatrix[3].xyz;float sh=texture2D(uShelter,o.xz/(2.*uE)+.5).r;float a=uAmp*sh*sh*${amount.toFixed(3)};
${burns ? 'mvPosition.y=mix(mvPosition.y,o.y,.85*texture2D(uBurn,o.xz/(2.*uE)+.5).r);' : ''}
float g=sin(uTime*1.6+o.x*.5+o.z*.4)+.5*sin(uTime*3.7+o.x*1.7+o.y);mvPosition.xz+=uWind*a*(1.+g*.6);mvPosition.y+=a*.35*sin(uTime*7.+o.x*9.+transformed.x*5.);}
mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;`);
      if (leafy) s.fragmentShader = s.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal*=faceDirection;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.09;');
    };
    m.customProgramCacheKey = () => `sway${amount}${leafy}${burns}`;
    return m;
  };
  const materials = {
    solid: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: DoubleSide }),
    metal: new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.22 }),
    plastic: new MeshStandardMaterial({ color: '#f4faf8', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide }),
    shade: new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, transparent: true, opacity: 0.9, side: DoubleSide }),
    wood: new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    glass: new MeshStandardMaterial({ color: '#33495a', roughness: 0.1, metalness: 0.4 }),
  };
  // the weave of the shade cloth
  {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff';
    for (let i = 0; i < 64; i += 8) { g.fillRect(i, 0, 5, 64); g.fillRect(0, i, 64, 5); }
    const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping;
    materials.shade.alphaMap = t; materials.shade.alphaTest = 0.3;
    materials.shade.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <alphamap_fragment>', 'diffuseColor.a*=texture2D(alphaMap,vec2(vQ.x+vQ.z*.3,vQ.y+vQ.z)*3.).g;');
    };
  }
  const leafMat = sways(leafMaterial(), 0.16, true);
  const grassMat = sways(leafMaterial(), 0.09, true);
  const plain = new MeshStandardMaterial({ roughness: 0.85 });
  const stoneMat = new MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const poolRoot = new Group(); scene.add(poolRoot);
  const post = new CylinderGeometry(0.72, 1, 1, 8, 1); post.translate(0, 0.5, 0);
  const shapes: Record<string, [BufferGeometry, Material, boolean]> = {
    sprigBig: [sprigGeo(1, 24, 0.72, 0.3), leafMat, true],
    sprigMid: [sprigGeo(2, 32, 0.54, 0.27), leafMat, true],
    sprigFine: [sprigGeo(3, 40, 0.34, 0.17), leafMat, true],
    sprigNeedle: [sprigGeo(4, 42, 0.62, 0.11), leafMat, true],
    tuft: [tuftGeo(7), grassMat, false],
    rosette: [rosetteGeo(8), grassMat, true],
    blade: [bladeGeo(), leafMat, true],
    fruit: [new IcosahedronGeometry(1, 1), plain, true],
    post: [post, plain, true],
    stone: [new DodecahedronGeometry(1, 0), stoneMat, true],
  };
  const pools = new Map(Object.entries(shapes).map(([k, [g, m, sh]]) => [k, new Pool(poolRoot, g, m, sh)]));
  const sharedGeo = new Set<BufferGeometry>(Object.values(shapes).map((s) => s[0]));
  const trees = new Map<string, TreeTemplate>();
  for (const form of ['round', 'upright', 'flat', 'palm'] as TreeForm[]) for (let i = 0; i < 3; i++) { const t = makeTree(form, hashStr(form) + i * 977); trees.set(form + i, t); sharedGeo.add(t.wood); }

  /* ---------- the veld around and between ---------- */
  const wildMat = sways(leafMaterial(), 0.07, true, true), bushMat = sways(leafMaterial(), 0.02, true);
  const wildRoot = new Group(); scene.add(wildRoot);
  const wild = new Pool(wildRoot, shapes.tuft[0], wildMat, false), bush = new Pool(wildRoot, shapes.sprigMid[0], bushMat, true);
  {
    const r = rng(91), far: Inst[] = [];
    // bush clumps and thorn trees well outside the plot, so that the site does not end in nothing
    const tall = (x: number, z: number, w: number) => {
      const y = ground.base(x, z);
      for (let k = 0; k < 16; k++) { const a = r() * 7, d = Math.sqrt(r()) * w * 0.6, s = w * (0.2 + r() * 0.18); far.push({ pool: 'bush', m: mat(x + Math.cos(a) * d, y + w * (0.18 + r() * 0.38) * (1 - d / w), z + Math.sin(a) * d, s, s * 0.75, s, r() * 7), c: new Color('#46602c').multiplyScalar(0.6 + r() * 0.6) }); }
    };
    for (let i = 0; i < 230; i++) { const a = r() * Math.PI * 2, d = E * (1.55 + r() ** 1.5 * 3.6); tall(Math.cos(a) * d, Math.sin(a) * d, 1 + r() ** 2 * 3.4); }
    bush.fill(far);
  }

  /** Plants off: the growing things go, the beds, basins, pipes and buildings stay. */
  const PLANT_POOLS = ['sprigBig', 'sprigMid', 'sprigFine', 'sprigNeedle', 'tuft', 'rosette', 'blade', 'fruit'];
  function showPlants(on: boolean) {
    for (const k of PLANT_POOLS) { const m = pools.get(k)!.mesh; if (m) m.visible = on; }
    for (const c of cache.values()) for (const o of c.built.objects) if (o.userData.shared) o.visible = on;
    wildRoot.children.forEach((m) => { if (m === wild.mesh) m.visible = on; });
  }

  function veld(list: Built[]) {
    const r = rng(17), out: Inst[] = [];
    const taken = (x: number, z: number) => list.some((b) => {
      const n = b.noFuel;
      if (n?.ring && inRing(n.ring, x, z)) return true;
      if (n?.line && nearLine(n.line, x, z) < (n.half ?? 0.5) + 0.3) return true;
      if (n?.r !== undefined && Math.hypot(x - n.x!, z - n.z!) < n.r) return true;
      const c = b.carve;
      if (c?.kind === 'basin' && Math.hypot(x - c.x, z - c.z) < c.r * 1.3) return true;
      return b.closed && !!b.paint && b.outline.length > 2 && inRing(b.outline, x, z);
    });
    const yard = list.filter((b) => b.closed && b.radius > 8);
    for (let i = 0; i < 9000; i++) {
      const near = i < 6500, x = (r() - 0.5) * 2 * E * (near ? 1 : 2.4), z = (r() - 0.5) * 2 * E * (near ? 1 : 2.4);
      if (taken(x, z)) continue;
      const swept = yard.some((b) => inRing(b.outline, x, z));
      if (swept && r() < 0.6) continue;
      const h = (swept ? 0.07 : 0.11) + r() * r() * (swept ? 0.12 : 0.34);
      out.push({ pool: 'tuft', m: mat(x, ground.height(x, z) - 0.02, z, 0.2 + r() * 0.26, h, 0.2 + r() * 0.26, r() * 7), c: new Color('#ffffff').multiplyScalar(0.75 + r() * 0.5) });
    }
    wild.fill(out);
  }

  /* ---------- the design ---------- */
  const design = new Group(); scene.add(design);
  const proxies = new Group();
  const overlay = new Group(); scene.add(overlay);
  const basins: Pt[] = sim.objects.flatMap((o) => (o.type === 'point' && classify(o) === 'basin' ? [[o.x, o.z] as Pt] : []));
  const ctx: BuildCtx = { scene: sim, ground, day: 1, trees, materials, basins };
  const fallback = new Map<StageId, number>();
  { let m = 0; for (const s of STAGE_ORDER.slice(1)) if (sim.objects.some((o) => !o.existing && o.stage === s)) fallback.set(s, m++); }
  const timing = (o: SimObject, month: number) => {
    const s = o.existing ? null : opts.schedule?.[o.id] ?? { start: fallback.get(o.stage) ?? 0, end: (fallback.get(o.stage) ?? 0) + 1 };
    if (!s) return { p: 1, age: month + (o.type === 'point' && o.tree ? o.tree.yearsToMature * 8.4 : 36) };
    if (month >= s.end && month > 0) return { p: 1, age: month - s.end };
    return { p: month <= s.start ? 0 : (month - s.start) / Math.max(1e-6, s.end - s.start), age: 0 };
  };

  // the order the stages begin in, for the phasing map
  const stageStart = (s: StageId) => Math.min(Infinity, ...sim.objects.filter((o) => !o.existing && o.stage === s).map((o) => opts.schedule?.[o.id]?.start ?? fallback.get(s) ?? 0));
  const stageOrder = STAGE_ORDER.slice(1).filter((s) => sim.objects.some((o) => !o.existing && o.stage === s)).sort((a, b) => stageStart(a) - stageStart(b));

  const cache = new Map<string, { key: string; built: Built; proxy: Mesh }>();
  let carveKey = '', layoutKey = '';
  const drop = (id: string) => { const c = cache.get(id); if (!c) return; for (const o of c.built.objects) { design.remove(o); if (!o.userData.shared) freeGeometry(o, sharedGeo); } c.proxy.geometry.dispose(); (c.proxy.material as Material).dispose(); proxies.remove(c.proxy); cache.delete(id); };

  function layout(view: SimView): boolean {
    const month = view.month, dayQ = Math.floor((view.dayOfYear - 1) / 10) * 10 + 5, green = greenness(sim.monthlyRainMm, view.dayOfYear);
    ctx.day = dayQ; ground.uniforms.uGreen.value = green;
    let changed = false;
    const build = () => {
      for (const o of sim.objects) {
        const { p, age } = timing(o, month);
        const kind = classify(o);
        const pq = p >= 1 ? 1 : Math.ceil(p * 10) / 10;
        const aq = pq < 1 ? 0 : age < 36 ? Math.floor(age) : age < 120 ? Math.floor(age / 3) * 3 : Math.floor(Math.min(age, 360) / 12) * 12;
        const key = `${pq}|${aq}|${SEASONAL.has(kind) ? dayQ : ''}|${kind === 'lawn' ? green > 0.45 : ''}`;
        const have = cache.get(o.id);
        if (have?.key === key) continue;
        if (have) { drop(o.id); changed = true; }
        if (pq <= 0) continue;
        const built = buildObject(ctx, o, pq, aq);
        if (kind === 'box') { const l = label(o.name); l.position.set(built.centre[0], ground.height(...built.centre) + built.height + 0.5, built.centre[1]); built.objects.push(l); }
        design.add(...(built.objects.length ? built.objects : [new Group()]));
        const proxy = pickProxy(built, ground, o.id); proxies.add(proxy);
        cache.set(o.id, { key, built, proxy }); changed = true;
      }
    };
    build();
    const carves = [...cache.values()].flatMap((c) => (c.built.carve ? [c.built.carve as Carve] : []));
    const ck = carves.map((c) => (c.kind === 'basin' ? `${c.x},${c.z},${c.p}` : c.kind === 'pond' ? `${c.ring[0]},${c.p}` : `${c.pts[0]},${c.p}`)).sort().join(';');
    if (ck !== carveKey) {
      carveKey = ck; ground.carve(carves);
      for (const id of [...cache.keys()]) drop(id);
      build(); changed = true;
    }
    const gk = `${Math.round(green * 12)}`;
    const all = sim.objects.flatMap((o) => (cache.has(o.id) ? [cache.get(o.id)!] : []));
    const plants = view.plants !== false;
    const lk = all.map((c) => c.key).join('~') + '#' + carveKey;
    const pk = `${lk}|${plants}`;
    if (changed || pk !== layoutKey) {
      layoutKey = pk;
      const lists = new Map<string, Inst[]>([...pools.keys()].map((k) => [k, []]));
      // banana, pawpaw and palm stems share the post shape with the boundary markers
      for (const id of cache.keys()) {
        const c = cache.get(id)!, stem = !plants && /banana|pawpaw|tree/.test(classify(sim.objects.find((o) => o.id === id)!));
        for (const i of c.built.inst) if (!stem || i.pool !== 'post') lists.get(i.pool)?.push(i);
      }
      for (const [k, pool] of pools) pool.fill(lists.get(k)!);
      const built = all.map((c) => c.built);
      ground.paint((c2, px, ppm) => { for (const b of built) b.paint?.(c2, px, ppm); });
      veld(built);
      sectors.setSite(built, lk);
      changed = true;
    }
    showPlants(plants);
    const items = sim.objects.map((o) => ({ o, p: timing(o, month).p, built: cache.get(o.id)?.built }));
    maps.setSite(items, `${layoutKey}|${items.map((i) => (i.p >= 1 ? 2 : i.p > 0 ? 1 : 0)).join('')}`, stageOrder);
    if (wild.mesh) wildMat.color.set('#b39a58').lerp(new Color('#5d8030'), smooth(0.2, 0.9, +gk / 12));
    bushMat.color.setRGB(1, 1, 1).lerp(new Color('#d6c08a'), 1 - smooth(0.2, 0.8, green));
    return changed;
  }

  /* ---------- camera ---------- */
  const camera = new PerspectiveCamera(34, 1, 0.3, E * 40);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduced; controls.dampingFactor = 0.12;
  controls.maxPolarAngle = 1.47; controls.minDistance = 4; controls.maxDistance = E * 4.5;
  controls.screenSpacePanning = false;
  interface Pose { target: Vector3; r: number; polar: number; bear: number }
  const points = (o: SimObject): Pt[] => (o.type === 'area' ? o.ring : o.type === 'line' ? o.pts : [[o.x - o.wM / 2, o.z - o.dM / 2], [o.x + o.wM / 2, o.z + o.dM / 2]]);
  /** Put the things asked for in the middle of the picture, as large as they fit, for any shape of window. */
  function pose(cam: SimView['camera']): Pose {
    const ids = typeof cam === 'object' ? new Set(cam.objectIds) : null;
    let list = sim.objects.filter((o) => (ids ? ids.has(o.id) : classify(o) === 'boundary'));
    if (!list.length) list = sim.objects;
    const pts: Vector3[] = [];
    for (const o of list) for (const [x, z] of points(o)) { const y = ground.height(x, z); pts.push(new Vector3(x, y, z)); if (ids) pts.push(new Vector3(x, y + (cache.get(o.id)?.built.height ?? 0.5), z)); }
    if (!ids) for (const c of cache.values()) if (c.built.height > 1.5) pts.push(new Vector3(c.built.centre[0], ground.height(...c.built.centre) + c.built.height, c.built.centre[1]));
    if (!ids) pts.push(...maps.fit(camMaps));
    if (!pts.length) pts.push(new Vector3(-E / 2, 0, -E / 2), new Vector3(E / 2, 0, E / 2));
    const portrait = camera.aspect < 0.8;
    const polar = cam === 'plan' ? 0.001 : cam === 'low' ? 1.36 : ids ? 0.95 : 0.86;
    const bear = cam === 'plan' ? 180 : cam === 'low' ? (portrait ? 112 : 158) : portrait ? 108 : 156;
    const sky = wide && !ids && cam !== 'plan' && !camMaps.includes('sector');
    const fillX = sky ? 0.66 : ids ? 0.72 : 0.9, fillY = sky ? 0.5 : ids ? 0.68 : 0.8, shift = sky ? -0.2 : 0;
    const target = new Vector3(); for (const p of pts) target.add(p); target.divideScalar(pts.length);
    const b = bearing(bear), eye = new Vector3(b[0] * Math.sin(polar), Math.cos(polar), b[1] * Math.sin(polar));
    const probe = camera.clone(), q = new Vector3(), right = new Vector3(), up = new Vector3();
    const tv = Math.tan(camera.fov * Math.PI / 360);
    let r = E * 2;
    for (let i = 0; i < 14; i++) {
      probe.position.copy(target).addScaledVector(eye, r); probe.lookAt(target); probe.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) { q.copy(p).project(probe); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      right.setFromMatrixColumn(probe.matrixWorld, 0); up.setFromMatrixColumn(probe.matrixWorld, 1);
      target.addScaledVector(right, (x0 + x1) / 2 * r * tv * camera.aspect).addScaledVector(up, ((y0 + y1) / 2 - shift) * r * tv);
      r = clamp(r * lerp(1, Math.max((x1 - x0) / 2 / fillX, (y1 - y0) / 2 / fillY), 0.8), ids ? 9 : 12, E * (camMaps.includes('sector') ? 10 : 5));
    }
    return { target, r, polar, bear };
  }
  const place = (p: Pose) => {
    const b = bearing(p.bear);
    camera.position.set(p.target.x + b[0] * Math.sin(p.polar) * p.r, p.target.y + Math.cos(p.polar) * p.r, p.target.z + b[1] * Math.sin(p.polar) * p.r);
    controls.target.copy(p.target); camera.lookAt(p.target); controls.update();
  };
  const current = (): Pose => { const o = camera.position.clone().sub(controls.target), r = o.length(); return { target: controls.target.clone(), r, polar: Math.acos(clamp(o.y / r, -1, 1)), bear: Math.atan2(o.x, -o.z) * 180 / Math.PI }; };
  let tween: { a: Pose; b: Pose; t: number } | null = null, camKey = '', camView: SimView['camera'] = 'overview';
  let wide = false, camMaps: SimView['maps'] = [];
  function aim(c: SimView['camera'], instant: boolean) {
    const key = (typeof c === 'string' ? c : c.objectIds.join(',')) + (wide ? '+sky' : '') + (camMaps.includes('sector') ? '+sector' : '');
    if (key === camKey) return;
    camKey = key; camView = c;
    const to = pose(c);
    // a narrow screen has to stand further back to take in the sector wedges: let it, and keep the haze off
    controls.maxDistance = Math.max(E * 4.5, to.r * 1.2);
    const haze = scene.fog as Fog; haze.near = Math.max(E * 4, to.r * 1.15); haze.far = Math.max(E * 11, to.r * 2.6);
    if (instant || reduced) { tween = null; place(to); } else { const from = current(); const turn = ((to.bear - from.bear) % 360 + 540) % 360 - 180; tween = { a: from, b: { ...to, bear: from.bear + turn }, t: 0 }; }
  }
  controls.addEventListener('start', () => { tween = null; });
  controls.addEventListener('change', () => { dirty = true; wake(); });

  /* ---------- focus ---------- */
  const glowMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { a: { value: 0.9 } }, vertexShader: 'attribute float e;varying float v;void main(){v=e;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float a;varying float v;void main(){float k=1.-abs(v);gl_FragColor=vec4(mix(vec3(1.,.68,.12),vec3(1.,.97,.82),smoothstep(.6,1.,k)),a*smoothstep(0.,.75,k));\n#include <colorspace_fragment>\n}' });
  let focusKey = '';
  function focus(ids: string[]) {
    const key = ids.join(',') + '#' + layoutKey;
    if (key === focusKey) return;
    focusKey = key;
    freeGeometry(overlay, new Set());
    overlay.traverse((o) => { if (o instanceof Sprite) { o.material.map?.dispose(); o.material.dispose(); } });
    overlay.clear();
    const drawn: number[][] = [];
    for (const id of ids) {
      const o = sim.objects.find((q) => q.id === id); if (!o) continue;
      const built = cache.get(id)?.built;
      let pts: Pt[];
      if (o.type === 'line') pts = o.pts;
      else if (o.type === 'area') pts = [...o.ring, o.ring[0]];
      else { const rad = o.tree ? Math.max(0.9, (built?.radius ?? 1) * 0.9) : Math.hypot(o.wM, o.dM) / 2 + 0.25; pts = Array.from({ length: 33 }, (_, i) => [o.x + Math.cos(i / 32 * 6.283) * rad, o.z + Math.sin(i / 32 * 6.283) * rad] as Pt); }
      // a fence on the plot edge would only draw the same line again
      const bx = [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
      if (o.type !== 'point' && drawn.some((d) => d.every((v, i) => Math.abs(v - bx[i]) < 2.5))) continue;
      drawn.push(bx);
      const run = walk(pts, 0.35), p: number[] = [], e: number[] = [], idx: number[] = [], wide = 0.22;
      run.forEach((q, i) => { for (const s of [-1, 1]) { const x = q.x - q.dz * s * wide, z = q.z + q.dx * s * wide; p.push(x, ground.height(x, z) + 0.07, z); e.push(s); } if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(p, 3));
      g.setAttribute('e', new Float32BufferAttribute(e, 1));
      g.setIndex(idx);
      const m = new Mesh(g, glowMat); m.renderOrder = 12; overlay.add(m);
      if (ids.length <= 3) {
        const cx = run.reduce((s, q) => s + q.x, 0) / run.length, cz = run.reduce((s, q) => s + q.z, 0) / run.length, l = label(o.name, '#fdf1cf');
        l.position.set(cx, ground.height(cx, cz) + (built?.height ?? 0.5) + 0.9, cz); overlay.add(l);
      }
    }
  }

  /* ---------- drawing ---------- */
  let view: SimView | null = null, dirty = true, shadows = true, raf = 0, last = 0, seen = true, dead = false, sunKey = '';
  function lights(v: SimView) {
    const s = sunPosition(sim.latDeg, v.dayOfYear, v.hour), rain = v.mode === 'rain', fire = v.mode === 'fire';
    const day = smooth(-0.09, 0.12, s.el), high = smooth(0.03, 0.55, s.el);
    const d = s.el > 0.04 ? s.dir : new Vector3(s.dir.x, 0.05, s.dir.z).normalize();
    sun.position.copy(d).multiplyScalar(E * 3.5);
    sun.color.set('#ff9a4d').lerp(new Color('#fff1da'), high);
    sun.intensity = 3 * smooth(-0.02, 0.14, s.el) * (rain ? 0.6 : fire ? 0.75 : 1);
    hemi.intensity = lerp(0.3, rain ? 1.6 : 1.15, day);
    hemi.color.set('#54678c').lerp(new Color('#cfe2f5'), day);
    skyU.top.value.set('#0d1630').lerp(new Color(rain ? '#66778a' : '#4b83c4'), day);
    skyU.low.value.set('#1b2440').lerp(new Color('#e8a873'), smooth(-0.12, 0.02, s.el)).lerp(new Color(rain ? '#a3adb4' : fire ? '#cdb9a2' : '#d3e2ea'), high);
    skyU.glow.value.copy(sun.color).multiplyScalar(rain ? 0 : day);
    skyU.sun.value.copy(s.dir); skyU.cloud.value = rain ? 1 : 0;
    scene.fog!.color.copy(skyU.low.value);
    renderer.toneMappingExposure = lerp(0.85, 1.02, day);
    const k = `${d.x.toFixed(3)},${d.y.toFixed(3)},${d.z.toFixed(3)}`;
    if (k !== sunKey) { sunKey = k; shadows = true; }
  }
  const scaleLabels = (o: Object3D, w: number, h: number) => { const k = 2 * Math.tan(camera.fov * Math.PI / 360); o.traverse((c) => { if (c instanceof Sprite && c.userData.aspect) { const y = (w < 600 ? 18 : h < 500 ? 20 : 24) / h * k; c.scale.set(y * c.userData.aspect, y, 1); } }); };
  const lp = new Vector3();
  const shownUp = (c: Object3D) => { for (let p: Object3D | null = c.parent; p; p = p.parent) if (!p.visible) return false; return true; };
  /** Names are kept apart: the important ones take their places first; a map name with no room is left off. */
  function keepLabels(w: number, h: number) {
    camera.updateMatrixWorld();
    const k = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    const placed: Array<[number, number, number, number]> = [];
    // the page's own card over the picture keeps its place, so that no name hides behind it
    const frame = host.closest('[data-view-frame]'), at = frame && host.getBoundingClientRect();
    if (frame && at) for (const el of frame.querySelectorAll('[data-over-view]')) {
      const b = el.getBoundingClientRect();
      if (b.width) placed.push([b.left - at.left, b.top - at.top, b.right - at.left, b.bottom - at.top]);
    }
    const all: Sprite[] = [];
    scene.traverse((c) => { if (c instanceof Sprite && c.userData.aspect && shownUp(c)) all.push(c); });
    all.sort((a, b) => (b.userData.priority ?? 200) - (a.userData.priority ?? 200));
    for (const c of all) {
      if (c.userData.off) { c.visible = false; continue; }
      c.visible = true;
      c.getWorldPosition(lp).project(camera);
      const ax = (lp.x + 1) / 2 * w, ay = (1 - lp.y) / 2 * h, W = c.scale.x * k, Hh = c.scale.y * k;
      if (lp.z > 1 || W <= 0) continue;
      const mayDrop = !!c.userData.mayDrop;
      if (mayDrop && (ax < -W / 2 || ax > w + W / 2 || ay < -Hh || ay > h + Hh)) { c.visible = false; continue; }
      const left0 = clamp(ax - W / 2, 6, Math.max(6, w - W - 6)), top0 = clamp(ay - Hh / 2, 6, Math.max(6, h - Hh - 6));
      const free = (l: number, t: number) => !placed.some((b) => l < b[2] + 2 && l + W > b[0] - 2 && t < b[3] + 2 && t + Hh > b[1] - 2);
      const step = Hh + 3;
      let spot: [number, number] | null = null;
      for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [0.55, 0], [-0.55, 0], [0, 2], [0, -2], [0.55, 1], [-0.55, -1], [-0.55, 1], [0.55, -1], [0, 3], [0, -3]]) {
        const l = clamp(left0 + dx * W, 6, Math.max(6, w - W - 6)), t = clamp(top0 + dy * step, 6, Math.max(6, h - Hh - 6));
        if (free(l, t)) { spot = [l, t]; break; }
      }
      if (!spot) { if (mayDrop) { c.visible = false; continue; } spot = [left0, top0]; }
      const [left, top] = spot;
      placed.push([left, top, left + W, top + Hh]);
      c.center.set((ax - left) / W, (top + Hh - ay) / Hh);
    }
  }
  function render() {
    scaleLabels(scene, host.clientWidth || 800, host.clientHeight || 600);
    keepLabels(host.clientWidth || 800, host.clientHeight || 600);
    if (shadows) { renderer.shadowMap.needsUpdate = true; shadows = false; }
    renderer.render(scene, camera);
  }
  function frame(now: number) {
    // raf stays set while this runs, so that a camera 'change' inside it cannot start a second loop
    if (dead || !seen || document.hidden) { raf = 0; return; }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
    let moving = false;
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / 1.3);
      const k = smooth(0, 1, tween.t), { a, b } = tween;
      place({ target: a.target.clone().lerp(b.target, k), r: lerp(a.r, b.r, k), polar: lerp(a.polar, b.polar, k), bear: lerp(a.bear, b.bear, k) });
      if (tween.t >= 1) tween = null;
      moving = true;
    }
    if (controls.enableDamping && controls.update()) moving = true;
    if (view) {
      if (sectors.step(dt)) moving = true;
      if (maps.step(dt)) moving = true;
      if (!reduced) {
        if (view.mode === 'wind') swayU.uTime.value += dt;
        if (view.focus.length) { glowMat.uniforms.a.value = 0.72 + 0.28 * Math.sin(now / 280); moving = true; }
      }
    }
    if (moving || dirty) { dirty = false; render(); }
    if (moving) raf = requestAnimationFrame(frame); else { raf = 0; last = 0; }
  }
  function wake() { if (!raf && !dead) raf = requestAnimationFrame(frame); }

  function resize() {
    const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight);
    const changed = Math.abs(camera.aspect - w / h) > 0.01;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (changed && camKey) { camKey = ''; aim(camView, true); }
    dirty = true; wake();
  }
  resize();
  const ro = new ResizeObserver(() => resize()); ro.observe(host);
  const io = new IntersectionObserver((e) => { seen = e[0]?.isIntersecting ?? true; if (seen) { dirty = true; wake(); } }); io.observe(host);
  const onVisible = () => { last = 0; dirty = true; wake(); };
  document.addEventListener('visibilitychange', onVisible);

  const ray = new Raycaster(), down = new Vector2();
  const onDown = (e: PointerEvent) => down.set(e.clientX, e.clientY);
  const onUp = (e: PointerEvent) => {
    if (!opts.onPick || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    // the smallest thing under the finger wins, so a bed is not lost inside the plot boundary
    const hit = ray.intersectObjects(proxies.children, false).filter((h) => !['boundary', 'fence', 'orchard'].includes(classify(sim.objects.find((o) => o.id === h.object.userData.id)!)))[0];
    if (hit) opts.onPick(hit.object.userData.id as string);
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp);

  return {
    setView(v) {
      if (dead) return;
      const first = !view;
      const plantsWere = view?.plants !== false;
      view = { ...v, focus: [...v.focus], maps: [...(v.maps ?? [])] };
      if (layout(view) || plantsWere !== (view.plants !== false)) shadows = true;
      sectors.setOverlaid(view.maps.includes('sector'));
      maps.setView(view);
      lights(v);
      sectors.setView(v);
      const wind = sim.winds.find((w) => w.id === v.windId) ?? sim.winds[0];
      if (wind) { const d = bearing(wind.fromDeg); swayU.uWind.value.set(-d[0], -d[1]); }
      swayU.uAmp.value = v.mode === 'wind' && wind ? 1 : 0;
      ground.uniforms.uWet.value = v.mode === 'rain' ? 1 : 0;
      focus(v.focus);
      wide = v.mode === 'sun';
      camMaps = view.maps;
      aim(v.camera, first);
      dirty = true; wake();
    },
    resize,
    snapshot({ format = 'image/png', maxPixels = 3200, quality }: NonNullable<Parameters<SimEngine['snapshot']>[0]> = {}) {
      const w = Math.max(2, host.clientWidth), h = Math.max(2, host.clientHeight), ratio = renderer.getPixelRatio();
      renderer.setPixelRatio(Math.min(maxPixels, renderer.capabilities.maxTextureSize) / Math.max(w, h));
      renderer.setSize(w, h, false);
      try { render(); return canvas.toDataURL(format, quality); }
      finally { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); render(); }
    },
    dispose() {
      if (dead) return;
      dead = true; cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVisible);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp);
      controls.dispose();
      for (const id of [...cache.keys()]) drop(id);
      focusKey = ''; freeGeometry(overlay, new Set()); overlay.traverse((o) => { if (o instanceof Sprite) { o.material.map?.dispose(); o.material.dispose(); } });
      sectors.dispose(); maps.dispose();
      for (const p of [...pools.values(), wild, bush]) p.drop();
      sharedGeo.forEach((g) => g.dispose());
      for (const m of [...Object.values(materials), leafMat, grassMat, wildMat, bushMat, plain, stoneMat, glowMat]) m.dispose();
      materials.shade.alphaMap?.dispose();
      ground.dispose();
      sky.geometry.dispose(); sky.material.dispose(); sun.shadow.map?.dispose();
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
