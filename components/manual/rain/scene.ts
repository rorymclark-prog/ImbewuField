import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide,
  Float32BufferAttribute, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LineBasicMaterial,
  LineSegments, MathUtils, Mesh, MeshStandardMaterial, Object3D, OrthographicCamera, PCFShadowMap,
  PlaneGeometry, RepeatWrapping, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
  type Material, type Texture,
} from 'three';
import {
  BERM_OFFSET, CONTOUR_HALF_LENGTH, contourCenter, DOWNHILL_EXIT, DOWNHILL_HEAD, downhillCenter,
  naturalGround, rainAt, rainTerrain, type RainLayout,
} from '@/lib/swale-practice';
import { contourWaterLevel, cutSample, EDGE, profileCrossX, SOIL_BASE, waterEdge } from './terrain-profile';

export type RainView = { layout: RainLayout; section: boolean; seconds: number };
const mix = MathUtils.lerp;
const smooth = MathUtils.smoothstep;
const fieldWidth = 13.5;
const depthOfSlice = 1.75;

function generator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function paintedGround(photo: Texture, normal: Texture, wet: { value: number }) {
  const material = new MeshStandardMaterial({ map: photo, normalMap: normal, vertexColors: true, roughness: .94, side: DoubleSide });
  material.normalScale.set(.59, .59);
  material.onBeforeCompile = shader => {
    shader.uniforms.dampness = wet;
    shader.vertexShader = 'attribute float soak; varying float vSoak;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSoak = soak;');
    shader.fragmentShader = 'uniform float dampness; varying float vSoak;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.50, dampness * vSoak);');
  };
  return material;
}

function wetnessAt(layout: RainLayout, x: number, z: number) {
  if (layout === 'contour') {
    return (1 - smooth(Math.abs(z - contourCenter(x)), .38, 1.12)) * (1 - smooth(Math.abs(x), 5.65, 6.11));
  }
  return (1 - smooth(Math.abs(x - downhillCenter(z)), .30, 1.09)) * smooth(z, DOWNHILL_HEAD - .60, DOWNHILL_HEAD);
}

function groundGrid(layout: RainLayout, section: boolean, material: MeshStandardMaterial) {
  const geometry = new PlaneGeometry(section ? 2 * EDGE : fieldWidth, section ? depthOfSlice : 2 * EDGE, 155, section ? 32 : 142);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = [], soak = [];
  const green = new Color('#a8a975'), earth = new Color('#a77951'), berm = new Color('#b3a271');
  for (let i = 0; i < position.count; i++) {
    const displayX = position.getX(i), displayZ = position.getZ(i);
    const depth = depthOfSlice / 2 - displayZ;
    const x = section ? layout === 'contour' ? profileCrossX + depth : downhillCenter(displayX) + depth : displayX;
    const z = section ? layout === 'contour' ? contourCenter(profileCrossX) + displayX : displayX : displayZ;
    const height = rainTerrain(layout, x, z);
    const grade = naturalGround(x, z);
    const shade = green.clone().lerp(earth, smooth(grade - height, .02, .37))
      .lerp(berm, .75 * smooth(height - grade, .02, .38))
      .multiplyScalar(.92 + .11 * Math.sin(x * 1.15 + z * .9) ** 2);
    colors.push(shade.r, shade.g, shade.b);
    soak.push(wetnessAt(layout, x, z));
    position.setY(i, height);
    uv.setXY(i, x / 2.7, -z / 2.7);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('soak', new Float32BufferAttribute(soak, 1));
  geometry.computeVertexNormals();
  const ground = new Mesh(geometry, material);
  ground.castShadow = ground.receiveShadow = true;
  return ground;
}

type Point = readonly [number, number, number];
function strip(columns: number, material: MeshStandardMaterial) {
  const position = new BufferAttribute(new Float32Array((columns + 1) * 6), 3);
  const geometry = new BufferGeometry();
  const indices = [];
  const uv = [];
  for (let i = 0; i <= columns; i++) {
    uv.push(i * .095, 0, i * .095, 1);
    if (i === columns) continue;
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    update(edges: (fraction: number) => readonly [Point, Point]) {
      for (let i = 0; i <= columns; i++) {
        const [a, b] = edges(i / columns);
        position.setXYZ(i * 2, ...a);
        position.setXYZ(i * 2 + 1, ...b);
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}

function soilWall(material: MeshStandardMaterial, a: readonly [number, number], b: readonly [number, number],
  top: (x: number, z: number) => number) {
  const wall = strip(155, material);
  wall.update(u => {
    const x = mix(a[0], b[0], u), z = mix(a[1], b[1], u);
    return [[x, top(x, z), z], [x, SOIL_BASE, z]];
  });
  wall.mesh.receiveShadow = true;
  return wall.mesh;
}

function plants(layout: RainLayout) {
  const random = generator(48523);
  const group = new Group();
  const stemShape = new BufferGeometry();
  stemShape.setAttribute('position', new Float32BufferAttribute([
    -.018,0,0,.018,0,0,.072,.27,.01,
    -.014,0,0,.014,0,0,-.061,.24,.105,
    -.016,0,0,.018,0,0,.025,.28,-.087,
  ], 3));
  stemShape.computeVertexNormals();
  const stems = new InstancedMesh(stemShape, new MeshStandardMaterial({ roughness: .95, side: DoubleSide }), 2350);
  const marker = new Object3D();
  const greens = ['#87964f', '#688045', '#969b52', '#b9a568'];
  for (let i = 0; i < stems.count; i++) {
    const x = mix(-6.70, 6.70, random()), z = mix(-4.98, 4.98, random());
    const inChannel = wetnessAt(layout, x, z) > .67 || (layout === 'contour' && z < contourCenter(x) - .25 &&
      [-3.3, 0, 3.15].some(column => Math.abs(x - column) < .34));
    marker.position.set(x, rainTerrain(layout, x, z) - .012, z);
    marker.rotation.y = random() * Math.PI * 2;
    const size = (.31 + 1.16 * random() ** 1.6) * (inChannel ? 0 : 1);
    marker.scale.set(size, size * (random() * .52 + .63), size);
    marker.updateMatrix();
    stems.setMatrixAt(i, marker.matrix);
    stems.setColorAt(i, new Color(greens[Math.floor(random() * greens.length)]));
  }
  stems.receiveShadow = true;
  group.add(stems);

  const gravel = new InstancedMesh(new IcosahedronGeometry(1, 1),
    new MeshStandardMaterial({ color: '#a59472', roughness: .97 }), 131);
  for (let i = 0; i < gravel.count; i++) {
    const x = mix(-6.61, 6.61, random()), z = mix(-4.91, 4.91, random());
    const scale = .021 + .127 * random() ** 3;
    marker.position.set(x, rainTerrain(layout, x, z) + scale * .11, z);
    marker.rotation.y = random() * Math.PI * 2;
    marker.scale.set(scale * 1.31, scale * .48, scale);
    marker.updateMatrix();
    gravel.setMatrixAt(i, marker.matrix);
    gravel.setColorAt(i, new Color(['#f1e2ba', '#cdc3a6', '#cc9562'][i % 3]));
  }
  gravel.castShadow = gravel.receiveShadow = true;
  group.add(gravel);

  const shrub = new MeshStandardMaterial({ color: '#fff8df', roughness: 1 });
  const canopies = new InstancedMesh(new IcosahedronGeometry(1, 2), shrub, 7 * 10);
  let leaf = 0;
  for (const [x,z] of [[-5.84,3.43],[-3.5,3.65],[4.35,3.42],[-5.52,-3.66],[5.51,-3.98],[5.75,1.46],[-5.2,4.08]]) {
    const base = rainTerrain(layout,x,z);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.399;
      const radius = i === 0 ? 0 : .13 + random() * .28;
      marker.position.set(x + Math.cos(angle) * radius, base + .25 + random() * .16, z + Math.sin(angle) * radius);
      marker.rotation.y = angle;
      marker.scale.set(.2 + .17 * random(), .18 + .12 * random(), .24 + .14 * random());
      marker.updateMatrix();
      canopies.setMatrixAt(leaf, marker.matrix);
      canopies.setColorAt(leaf++, new Color(['#57643a', '#708246', '#849256'][i % 3]));
    }
  }
  canopies.castShadow = canopies.receiveShadow = true;
  group.add(canopies);
  return group;
}

function layeredField(layout: RainLayout, section: boolean, paint: MeshStandardMaterial, soil: MeshStandardMaterial) {
  const group = new Group();
  const w = section ? EDGE : fieldWidth / 2, d = section ? depthOfSlice / 2 : EDGE;
  function top(x: number, z: number) {
    return section ? cutSample(layout, x, d - z) : rainTerrain(layout, x, z);
  }
  group.add(groundGrid(layout, section, paint));
  group.add(soilWall(soil, [-w, d], [w, d], top), soilWall(soil, [w, d], [w, -d], top),
    soilWall(soil, [w, -d], [-w, -d], top), soilWall(soil, [-w, -d], [-w, d], top));
  if (!section) {
    group.add(plants(layout));
  } else if (layout === 'contour') {
    const spoil = soil.clone();
    spoil.color.set('#f1bf92');
    spoil.emissive.set('#ba8459');
    spoil.emissiveIntensity = .31;
    const originalGround = strip(87, spoil);
    originalGround.update(u => {
      const x = mix(.43, 2.26, u);
      const y = naturalGround(profileCrossX, contourCenter(profileCrossX) + x);
      return [[x, Math.max(y, top(x,d)), d + .004], [x, y, d + .004]];
    });
    group.add(originalGround.mesh);
  }
  return group;
}

function waterMaterial(clock: { value: number }) {
  const material = new MeshStandardMaterial({
    color: '#58acaf', roughness: .25, metalness: .16, side: DoubleSide,
    transparent: true, opacity: .91, depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.rainClock = clock;
    shader.vertexShader = 'varying vec2 ripple;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nripple = position.xz;');
    shader.fragmentShader = 'varying vec2 ripple; uniform float rainClock;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        float wave = sin(ripple.y * 13.0 + sin(ripple.x * 3.2) - rainClock * 5.4);
        float glint = sin(ripple.x * 14.0 + ripple.y * 14.0 - rainClock * 9.0);
        diffuseColor.rgb *= 0.94 + wave * 0.079;
        diffuseColor.rgb += vec3(0.125,0.16,0.15) * pow(max(wave,0.0),8.0) * smoothstep(0.28,0.9,glint);
      `);
  };
  return material;
}

type Flow = ReturnType<typeof rainAt>;
function standingWater(surface: MeshStandardMaterial, where: Group, section: boolean, face: MeshStandardMaterial) {
  const pool = strip(105, surface);
  pool.mesh.renderOrder = 4;
  where.add(pool.mesh);
  const edge = section ? strip(90, face) : null;
  if (edge) {
    edge.mesh.renderOrder = 5;
    where.add(edge.mesh);
  }
  return (storm: Flow) => {
    const visible = storm.pool > .014;
    pool.mesh.visible = visible;
    if (edge) edge.mesh.visible = visible;
    if (!visible) return;
    const level = contourWaterLevel(storm.pool);
    if (section && edge) {
      const center = contourCenter(profileCrossX);
      pool.update(t => {
        const x = profileCrossX + t * depthOfSlice;
        const depth = depthOfSlice * (.5 - t);
        return [[waterEdge(x, level, -1) - center, level, depth], [waterEdge(x, level, 1) - center, level, depth]];
      });
      edge.update(t => {
        const x = mix(waterEdge(profileCrossX, level, -1), waterEdge(profileCrossX, level, 1), t) - center;
        const z = depthOfSlice / 2 + .002;
        return [[x, level, z], [x, cutSample('contour', x) + .002, z]];
      });
    } else {
      const extent = mix(2.1, CONTOUR_HALF_LENGTH, storm.front);
      pool.update(t => {
        const x = (t * 2 - 1) * extent;
        const center = contourCenter(x);
        const cap = .16 + .84 * smooth(Math.min(t, 1 - t), 0, .057);
        return [[x, level, mix(center, waterEdge(x, level, -1), cap)],
          [x, level, mix(center, waterEdge(x, level, 1), cap)]];
      });
    }
  };
}

function wetRills(surface: MeshStandardMaterial, where: Group) {
  return [-3.3, 0, 3.15].map(column => {
    const flow = strip(62, surface);
    flow.mesh.renderOrder = 6;
    where.add(flow.mesh);
    return (storm: Flow, seconds: number) => {
      const progress = smooth(seconds, .70, 2.70);
      const tail = smooth(seconds, 4.10, 6.45);
      flow.mesh.visible = storm.inflow > .012 && progress - tail > .01;
      if (!flow.mesh.visible) return;
      flow.update(t => {
        const end = contourCenter(column) - .10;
        const z = mix(-4.48, end, mix(tail, progress, t));
        const x = column + Math.sin(z * 1.32 + column * .5) * .17 + Math.cos(z * 2.23) * .08;
        const width = (.067 + .027 * Math.sin(t * 11 + seconds * 2)) * (.31 + storm.inflow * .69);
        const level = contourWaterLevel(storm.pool);
        const top = (a: number) => Math.max(rainTerrain('contour', a, z) + .032,
          z > contourCenter(x) - .74 && storm.pool > .014 ? level + .011 : SOIL_BASE);
        return [[x - width, top(x - width), z], [x + width, top(x + width), z]];
      });
    };
  });
}

function drainingWater(surface: MeshStandardMaterial, where: Group, section: boolean, face: MeshStandardMaterial) {
  const flow = strip(101, surface);
  flow.mesh.renderOrder = 4;
  where.add(flow.mesh);
  const opening = section ? strip(101, face) : null;
  if (opening) {
    opening.mesh.renderOrder = 5;
    where.add(opening.mesh);
  }
  const falling = section ? null : strip(65, surface);
  if (falling) {
    falling.mesh.renderOrder = 6;
    where.add(falling.mesh);
  }
  return (storm: Flow, seconds: number) => {
    const tail = smooth(seconds, 4.36, 8.41);
    const front = Math.min(1.068, storm.front + .069 * smooth(seconds, 3.87, 4.85));
    flow.mesh.visible = front - tail > .008 && seconds < 8.40;
    if (opening) opening.mesh.visible = flow.mesh.visible;
    if (flow.mesh.visible) {
      const path = (t: number) => Math.min(EDGE, mix(DOWNHILL_HEAD, DOWNHILL_EXIT, mix(tail, front, t)));
      flow.update(t => {
        const z = path(t);
        const x = downhillCenter(z);
        const width = (.138 + .032 * Math.sin(t * 16 + seconds * 4)) * (1 - .36 * tail);
        const height = rainTerrain('downhill', x, z) + .044;
        if (section) return [[z, height, depthOfSlice / 2], [z, height, depthOfSlice / 2 - width]];
        return [[x - width, height, z], [x + width, height, z]];
      });
      opening?.update(t => {
        const x = path(t);
        const z = depthOfSlice / 2 + .003, y = cutSample('downhill', x);
        return [[x, y + .043, z], [x, y + .003, z]];
      });
    }
    if (falling) {
      falling.mesh.visible = storm.outlet > .018 && front >= 1.03;
      if (falling.mesh.visible) {
        falling.update(t => {
          const x = downhillCenter(EDGE), z = EDGE + .015 + .24 * t;
          const width = (.138 + t * .045) * storm.outlet;
          const height = rainTerrain('downhill', x, EDGE) + .02 - t * (0.75 + t * .42);
          return [[x - width, height, z], [x + width, height, z]];
        });
      }
    }
  };
}

function shower() {
  const random = generator(852042);
  const rain = Array.from({ length: 146 }, () => [mix(-6.4, 6.4, random()), mix(-4.96, 4.15, random()), random()]);
  const positions = new BufferAttribute(new Float32Array(rain.length * 6), 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', positions);
  const material = new LineBasicMaterial({ color: '#98c4c5', transparent: true, depthWrite: false });
  const drops = new LineSegments(geometry, material);
  drops.frustumCulled = false;
  drops.renderOrder = 8;
  return {
    drops,
    update(state: RainView, storm: Flow) {
      drops.visible = !state.section && storm.rainfall > .015;
      if (!drops.visible) return;
      material.opacity = .69 * storm.rainfall;
      rain.forEach(([x,z,offset],i) => {
        const travel = (offset + state.seconds * 1.77) % 1;
        // Identical seed, velocity and absolute rain positions in both hillside layouts.
        const y = naturalGround(x, z) + .25 + (1 - travel) * 2.85;
        positions.setXYZ(i * 2, x, y, z);
        positions.setXYZ(i * 2 + 1, x - .07, y + .22, z - .032);
      });
      positions.needsUpdate = true;
    },
  };
}

export async function createRainScene(canvas: HTMLCanvasElement, signal: AbortSignal) {
  // Share the photographs already used by the other field exercise.
  const loader = new TextureLoader();
  const requests = ['ground', 'ground-normal', 'soil'].map(name =>
    loader.loadAsync('/manual/exercises/contour/v1/' + name + '.webp'));
  const results = await Promise.allSettled(requests);
  const assets = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  if (signal.aborted || assets.length !== requests.length) {
    assets.forEach(texture => texture.dispose());
    throw new Error('The field textures could not be loaded.');
  }
  const [ground, normal, soilTexture] = assets;
  ground.colorSpace = soilTexture.colorSpace = SRGBColorSpace;
  for (const texture of assets) texture.wrapS = texture.wrapT = RepeatWrapping;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  } catch (error) {
    assets.forEach(texture => texture.dispose());
    throw error;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.55));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const camera = new OrthographicCamera(-10, 10, 6, -6, .03, 75);
  const scene = new Scene();
  scene.background = new Color('#e1e5d7');
  const sun = new DirectionalLight('#fff0ce', 2.62);
  sun.position.set(-6, 11, -3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left:-11, right:11, bottom:-9, top:9, near:.5, far:36 });
  sun.shadow.normalBias = .028;
  sun.shadow.bias = -.00032;
  scene.add(sun, new HemisphereLight('#e7f3f3', '#a3946d', 2.25));
  const worldGround = new Mesh(new PlaneGeometry(80,80), new MeshStandardMaterial({ color: '#d2d8c7', roughness: 1 }));
  worldGround.rotation.x = -Math.PI / 2;
  worldGround.position.y = SOIL_BASE - .04;
  worldGround.receiveShadow = true;
  scene.add(worldGround);
  const dampness = { value:0 };
  const clock = { value:0 };
  const paint = paintedGround(ground, normal, dampness);
  const soil = new MeshStandardMaterial({ map: soilTexture, color:'#dbb28e', emissive:'#a27751', emissiveIntensity:.17, side: DoubleSide, roughness: .96 });
  const surface = waterMaterial(clock);
  const face = new MeshStandardMaterial({ color:'#388e99', side:DoubleSide, roughness:.44, transparent:true, opacity:.91, depthWrite:false });
  const uphill = layeredField('contour', false, paint, soil), across = layeredField('contour', true, paint, soil);
  const descending = layeredField('downhill', false, paint, soil), along = layeredField('downhill', true, paint, soil);
  scene.add(uphill, across, descending, along);

  const fullPool = standingWater(surface, uphill, false, face);
  const sectionPool = standingWater(surface, across, true, face);
  const rills = wetRills(surface, uphill);
  const fullRunoff = drainingWater(surface, descending, false, face);
  const sectionRunoff = drainingWater(surface, along, true, face);
  const rain = shower();
  scene.add(rain.drops);
  let state: RainView = { layout:'contour', section:false, seconds:0 };
  let scheduled = 0;
  let width = 0, height = 0;
  let key = '';
  let closed = false;
  const pin = new Vector3();

  function render() {
    scheduled = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || closed) return;
    if (width !== w || height !== h) {
      renderer.setSize(w, h, false);
      width = w;
      height = h;
    }
    const aspect = width / height;
    if (state.section) {
      const height = Math.max(5.4, 12.1 / aspect);
      camera.top = height / 2;
      camera.position.set(-.43, 3.70, 11.4);
      camera.lookAt(0, -.40, .03);
    } else {
      const height = Math.max(11.46, 18.25 / aspect);
      camera.top = height / 2;
      camera.position.set(7.65, 10.25, 11.55);
      camera.lookAt(0, -.3, .08);
    }
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (state.section && state.layout === 'contour') {
      pin.set(BERM_OFFSET, cutSample('contour', BERM_OFFSET), depthOfSlice / 2).project(camera);
      const stage = canvas.parentElement;
      stage?.style.setProperty('--berm-x', (50 + 50 * pin.x) + '%');
      stage?.style.setProperty('--berm-y', (50 - 50 * pin.y) + '%');
    }

    const mode = state.layout + String(state.section);
    if (mode !== key) {
      key = mode;
      uphill.visible = state.layout === 'contour' && !state.section;
      across.visible = state.layout === 'contour' && state.section;
      descending.visible = state.layout === 'downhill' && !state.section;
      along.visible = state.layout === 'downhill' && state.section;
      renderer.shadowMap.needsUpdate = true;
    }
    const flow = rainAt(state.seconds);
    dampness.value = flow.wetness;
    clock.value = state.seconds;
    if (uphill.visible) {
      fullPool(flow);
      rills.forEach(update => update(flow, state.seconds));
    } else if (across.visible) sectionPool(flow);
    else if (descending.visible) fullRunoff(flow, state.seconds);
    else sectionRunoff(flow, state.seconds);
    rain.update(state, flow);
    renderer.render(scene, camera);
  }

  function drawSoon() {
    if (!scheduled && !closed) scheduled = requestAnimationFrame(render);
  }
  const resizing = new ResizeObserver(drawSoon);
  resizing.observe(canvas);
  return {
    update(next: RainView) {
      state = next;
      drawSoon();
    },
    dispose() {
      if (closed) return;
      closed = true;
      resizing.disconnect();
      cancelAnimationFrame(scheduled);
      const shapes = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      scene.traverse(object => {
        if (object instanceof Mesh || object instanceof LineSegments) {
          shapes.add(object.geometry);
          for (const instance of Array.isArray(object.material) ? object.material : [object.material]) materials.add(instance);
        }
        if (object instanceof InstancedMesh) object.dispose();
      });
      shapes.forEach(shape => shape.dispose());
      materials.forEach(material => material.dispose());
      assets.forEach(texture => texture.dispose());
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
