import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  cellIndex,
  GRID_SIZE,
  inBounds,
  type WatershedState,
  type WatershedToolId,
  type WeatherMode,
} from '@/lib/watershed-voxel';

export type InteractionMode = 'build' | 'orbit';

export interface SceneCallbacks {
  onHoverCell?: (cell: { x: number; z: number; elevation: number; water: number; moisture: number; frost: number } | null) => void;
  onCellInteract?: (x: number, z: number) => void;
}

export interface WatershedSceneHandle {
  syncState: (state: WatershedState, activeTool: WatershedToolId, contourLock: boolean, xray: boolean) => void;
  triggerBurst: (indices: number[], colorHex: string) => void;
  setInteractionMode: (mode: InteractionMode) => void;
  rotateCameraBy: (deltaAzimuthRad: number) => void;
  zoomCameraBy: (deltaRadius: number) => void;
  resetCamera: () => void;
  getHoverCell: () => { x: number; z: number } | null;
  dispose: () => void;
}

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: Color;
}

const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
const VOXEL_HEIGHT = 0.42;
const HALF_GRID = (GRID_SIZE - 1) * 0.5;
const MAX_SUBVOXELS = TOTAL_CELLS * 5;
const WEATHER_PARTICLE_COUNT = 180;
const WILDLIFE_COUNT = 28;
const BURST_POOL_SIZE = 72;

function toWorldX(gx: number): number {
  return gx - HALF_GRID;
}

function toWorldZ(gz: number): number {
  return gz - HALF_GRID;
}

export async function createWatershedScene(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  callbacks: SceneCallbacks = {},
): Promise<WatershedSceneHandle> {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const skyColor = new Color('#dce8df');
  scene.background = skyColor.clone();

  const camera = new PerspectiveCamera(35, 1, 0.5, 140);
  const target = new Vector3(0, 1.4, 0.5);
  let azimuth = Math.PI * 0.25;
  let polar = 0.88;
  const initParent = canvas.parentElement;
  const initAspect =
    initParent && initParent.clientHeight > 0
      ? initParent.clientWidth / initParent.clientHeight
      : 1.5;
  const defaultRadiusForAspect = (asp: number) =>
    asp < 0.85 ? Math.min(48, 28 + (1 / Math.max(0.42, asp)) * 9.5) : 29;
  let radius = defaultRadiusForAspect(initAspect);
  let targetAzimuth = azimuth;
  let targetPolar = polar;
  let targetRadius = radius;

  const hemiLight = new HemisphereLight('#f4fbff', '#6a533c', 1.45);
  const sunLight = new DirectionalLight('#fff4d8', 2.35);
  sunLight.position.set(14, 24, 12);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1536, 1536);
  Object.assign(sunLight.shadow.camera, {
    left: -16,
    right: 16,
    bottom: -16,
    top: 16,
    near: 2,
    far: 60,
  });
  sunLight.shadow.bias = -0.0005;
  scene.add(hemiLight, sunLight);

  // Diorama plinth base under the 20x20 world
  const plinth = new Mesh(
    new BoxGeometry(GRID_SIZE + 0.7, 0.75, GRID_SIZE + 0.7),
    new MeshStandardMaterial({ color: '#242a26', roughness: 0.92, metalness: 0.05 }),
  );
  plinth.position.set(0, -0.38, 0);
  plinth.receiveShadow = true;
  scene.add(plinth);

  const unitBoxGeo = new BoxGeometry(1, 1, 1);
  const blockGeo = new BoxGeometry(0.97, 1, 0.97);

  // 1. Subsoil column mesh (1 per cell, scaled vertically below surface cap)
  const subsoilMat = new MeshStandardMaterial({ roughness: 0.94, metalness: 0.02 });
  const subsoilMesh = new InstancedMesh(blockGeo, subsoilMat, TOTAL_CELLS);
  subsoilMesh.castShadow = true;
  subsoilMesh.receiveShadow = true;

  // 2. Topsoil cap voxel mesh (1 per cell, also used as clickable raycast target!)
  const capMat = new MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
  const capMesh = new InstancedMesh(blockGeo, capMat, TOTAL_CELLS);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;

  // 3. X-Ray groundwater plume mesh (visible when X-Ray cutaway is toggled)
  const xrayMat = new MeshStandardMaterial({
    color: '#2dd4ff',
    emissive: '#0891b2',
    emissiveIntensity: 0.7,
    roughness: 0.25,
    transparent: true,
    opacity: 0.86,
  });
  const xrayMesh = new InstancedMesh(new BoxGeometry(0.76, 1, 0.76), xrayMat, TOTAL_CELLS);
  xrayMesh.visible = false;

  // 4. Translucent water volume + foam crests
  const waterMat = new MeshStandardMaterial({
    color: '#28a9d6',
    emissive: '#0c4a6e',
    emissiveIntensity: 0.22,
    roughness: 0.16,
    metalness: 0.12,
    transparent: true,
    opacity: 0.78,
  });
  const waterMesh = new InstancedMesh(new BoxGeometry(0.96, 1, 0.96), waterMat, TOTAL_CELLS);

  // 5. Nocturnal katabatic frost mist cubes
  const frostMat = new MeshStandardMaterial({
    color: '#ccecff',
    emissive: '#67e8f9',
    emissiveIntensity: 0.28,
    roughness: 0.35,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const frostMesh = new InstancedMesh(new BoxGeometry(0.94, 0.36, 0.94), frostMat, TOTAL_CELLS);

  // 6. Compound permaculture sub-voxels (trees, trunks, fruit, gabions, rondavel, crops)
  const detailMat = new MeshStandardMaterial({ roughness: 0.84, metalness: 0.03 });
  const detailMesh = new InstancedMesh(unitBoxGeo, detailMat, MAX_SUBVOXELS);
  detailMesh.castShadow = true;
  detailMesh.receiveShadow = true;

  // 7. Ambient particles (rain, frost drift, wind dust, wildlife + click bursts)
  const particleMat = new MeshBasicMaterial({ vertexColors: false });
  const particleMesh = new InstancedMesh(unitBoxGeo, particleMat, WEATHER_PARTICLE_COUNT + WILDLIFE_COUNT + BURST_POOL_SIZE);
  particleMesh.frustumCulled = false;

  // Initialize instanceColor arrays once upfront
  const tmpColor = new Color('#888888');
  for (let i = 0; i < TOTAL_CELLS; i++) {
    subsoilMesh.setColorAt(i, tmpColor);
    capMesh.setColorAt(i, tmpColor);
    xrayMesh.setColorAt(i, tmpColor);
    waterMesh.setColorAt(i, tmpColor);
    frostMesh.setColorAt(i, tmpColor);
  }
  for (let i = 0; i < MAX_SUBVOXELS; i++) {
    detailMesh.setColorAt(i, tmpColor);
  }
  for (let i = 0; i < WEATHER_PARTICLE_COUNT + WILDLIFE_COUNT + BURST_POOL_SIZE; i++) {
    particleMesh.setColorAt(i, tmpColor);
  }

  scene.add(subsoilMesh, capMesh, xrayMesh, waterMesh, frostMesh, detailMesh, particleMesh);

  // Hover selector + contour lock highlight group
  const hoverGroup = new Group();
  const hoverEdges = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1.04, 0.46, 1.04)),
    new LineBasicMaterial({ color: '#fde047', linewidth: 2 }),
  );
  hoverEdges.visible = false;
  hoverGroup.add(hoverEdges);

  const contourHighlightMat = new MeshBasicMaterial({
    color: '#facc15',
    transparent: true,
    opacity: 0.36,
    side: DoubleSide,
    depthWrite: false,
  });
  const contourHighlightMesh = new InstancedMesh(new BoxGeometry(0.92, 0.08, 0.92), contourHighlightMat, 12);
  contourHighlightMesh.count = 0;
  hoverGroup.add(contourHighlightMesh);
  scene.add(hoverGroup);

  // Simulation / visual state mirror
  let currentState: WatershedState | null = null;
  let activeTool: WatershedToolId = 'swale';
  let contourLock = true;
  let xrayMode = false;
  let interactionMode: InteractionMode = 'build';
  let hoveredCell: { x: number; z: number } | null = null;
  const popScaleByCell = new Float32Array(TOTAL_CELLS);
  const lastSeenPopTick = new Int32Array(TOTAL_CELLS);

  const bursts: BurstParticle[] = Array.from({ length: BURST_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    color: new Color('#ffffff'),
  }));
  let burstCursor = 0;

  const weatherMotes = Array.from({ length: WEATHER_PARTICLE_COUNT }, (_, i) => ({
    x: ((i * 37) % 200) / 10 - 10,
    y: ((i * 53) % 140) / 10 + 1,
    z: ((i * 71) % 200) / 10 - 10,
    speed: 0.65 + ((i * 19) % 10) * 0.08,
    phase: i * 0.41,
  }));

  const dummy = new Object3D();
  const identityMat = new Matrix4();
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const palette = {
    subsoilTop: new Color('#8c4f31'),
    subsoilWet: new Color('#5e3522'),
    crust: new Color('#c9874c'),
    bare: new Color('#b5885b'),
    mulch: new Color('#5c3d28'),
    meadow: new Color('#539447'),
    meadowLush: new Color('#3c7d3c'),
    swaleFloor: new Color('#4d4034'),
    waterDeep: new Color('#0e7490'),
    waterShallow: new Color('#38bdf8'),
    foam: new Color('#e0f2fe'),
    xrayWet: new Color('#22d3ee'),
    xrayDry: new Color('#7c2d12'),
    gabionStone: new Color('#7b8186'),
    gabionCage: new Color('#555b61'),
    trunk: new Color('#5e4028'),
    windbreakLeaf1: new Color('#2e5c35'),
    windbreakLeaf2: new Color('#3d7542'),
    guildLeaf: new Color('#4a8c3f'),
    fruitGold: new Color('#f59e0b'),
    blossom: new Color('#fef08a'),
    bananaLeaf: new Color('#65a30d'),
    bananaCenter: new Color('#84cc16'),
    veggieFrame: new Color('#7c5534'),
    veggieCrop: new Color('#4ade80'),
    rondavelWall: new Color('#f3e8d2'),
    rondavelRoof: new Color('#9e7444'),
    windowDay: new Color('#3f2e21'),
    windowNight: new Color('#fbbf24'),
    tankBlue: new Color('#2563eb'),
  };

  function updateSizing() {
    const parent = canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : canvas.clientWidth);
    const height = Math.max(1, parent ? parent.clientHeight : canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  updateSizing();
  const resizeObserver = new ResizeObserver(updateSizing);
  if (canvas.parentElement) resizeObserver.observe(canvas.parentElement);

  function updateHoverVisuals() {
    if (!currentState || !hoveredCell) {
      hoverEdges.visible = false;
      contourHighlightMesh.count = 0;
      return;
    }
    const c = currentState.cells[cellIndex(hoveredCell.x, hoveredCell.z)];
    const wx = toWorldX(c.x);
    const wz = toWorldZ(c.z);
    const topY = c.elevation * VOXEL_HEIGHT;
    hoverEdges.position.set(wx, topY - VOXEL_HEIGHT * 0.5 + 0.02, wz);
    hoverEdges.visible = true;

    if (activeTool === 'swale' && contourLock) {
      const targetElev = c.elevation;
      const visited = new Set<number>([cellIndex(c.x, c.z)]);
      const queue: Array<[number, number]> = [[c.x, c.z]];
      const ringCells: Array<{ x: number; z: number; elevation: number }> = [c];
      while (queue.length > 0 && ringCells.length < 9) {
        const [cx, cz] = queue.shift()!;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (!inBounds(nx, nz)) continue;
          const nIdx = cellIndex(nx, nz);
          if (visited.has(nIdx)) continue;
          visited.add(nIdx);
          const nc = currentState.cells[nIdx];
          if (nc.feature !== 'homestead' && nc.elevation === targetElev) {
            ringCells.push(nc);
            queue.push([nx, nz]);
            if (ringCells.length >= 9) break;
          }
        }
      }
      contourHighlightMesh.count = ringCells.length;
      ringCells.forEach((rc, i) => {
        dummy.position.set(toWorldX(rc.x), rc.elevation * VOXEL_HEIGHT + 0.04, toWorldZ(rc.z));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        contourHighlightMesh.setMatrixAt(i, dummy.matrix);
      });
      contourHighlightMesh.instanceMatrix.needsUpdate = true;
    } else {
      contourHighlightMesh.count = 0;
    }
  }

  function rebuildStaticTerrainAndDetails(state: WatershedState, xray: boolean) {
    // 1. Apply atmosphere lighting for current weather
    const w: WeatherMode = state.weather;
    if (w === 'frost') {
      skyColor.set('#142238');
      sunLight.color.set('#b8d4ff');
      sunLight.intensity = 1.35;
      hemiLight.color.set('#5a7ba6');
      hemiLight.groundColor.set('#1f2937');
      hemiLight.intensity = 1.1;
    } else if (w === 'rain') {
      skyColor.set('#9bb2bd');
      sunLight.color.set('#e2eef7');
      sunLight.intensity = 1.55;
      hemiLight.color.set('#cde0ea');
      hemiLight.groundColor.set('#465947');
      hemiLight.intensity = 1.55;
    } else if (w === 'wind') {
      skyColor.set('#e6d9be');
      sunLight.color.set('#ffdf9e');
      sunLight.intensity = 2.4;
      hemiLight.color.set('#f8ecd1');
      hemiLight.groundColor.set('#75583a');
      hemiLight.intensity = 1.3;
    } else {
      skyColor.set('#dce8df');
      sunLight.color.set('#fff3d4');
      sunLight.intensity = 2.35;
      hemiLight.color.set('#f4fbff');
      hemiLight.groundColor.set('#6a533c');
      hemiLight.intensity = 1.45;
    }
    scene.background = skyColor;

    // X-ray mode alters topsoil cap opacity
    capMat.transparent = xray;
    capMat.opacity = xray ? 0.24 : 1;
    capMat.needsUpdate = true;
    subsoilMat.transparent = xray;
    subsoilMat.opacity = xray ? 0.2 : 1;
    subsoilMat.needsUpdate = true;
    xrayMesh.visible = xray;

    let detailCursor = 0;
    let waterCount = 0;
    let frostCount = 0;

    const pushVoxel = (
      wx: number,
      wy: number,
      wz: number,
      sx: number,
      sy: number,
      sz: number,
      color: Color,
    ) => {
      if (detailCursor >= MAX_SUBVOXELS) return;
      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      detailMesh.setMatrixAt(detailCursor, dummy.matrix);
      detailMesh.setColorAt(detailCursor, color);
      detailCursor++;
    };

    for (let i = 0; i < TOTAL_CELLS; i++) {
      const c = state.cells[i];
      if (c.popTick > lastSeenPopTick[i]) {
        lastSeenPopTick[i] = c.popTick;
        popScaleByCell[i] = reducedMotion ? 0 : 1.0;
      }

      const wx = toWorldX(c.x);
      const wz = toWorldZ(c.z);
      const totalH = c.elevation * VOXEL_HEIGHT;
      const capH = VOXEL_HEIGHT;
      const subH = Math.max(0.05, totalH - capH);

      // Compute neighbor ambient occlusion darkening
      let higherNeighbors = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (inBounds(c.x + dx, c.z + dz)) {
          if (state.cells[cellIndex(c.x + dx, c.z + dz)].elevation > c.elevation) {
            higherNeighbors++;
          }
        }
      }
      const aoFactor = 1 - higherNeighbors * 0.085;

      // Subsoil block
      dummy.position.set(wx, subH * 0.5, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, subH, 1);
      dummy.updateMatrix();
      subsoilMesh.setMatrixAt(i, dummy.matrix);
      tmpColor.copy(palette.subsoilTop).lerp(palette.subsoilWet, c.moisture * 0.72).multiplyScalar(aoFactor);
      subsoilMesh.setColorAt(i, tmpColor);

      // Topsoil cap block
      const capY = subH + capH * 0.5;
      dummy.position.set(wx, capY, wz);
      dummy.scale.set(1, capH, 1);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i, dummy.matrix);

      if (c.feature === 'swale') {
        tmpColor.copy(palette.swaleFloor).lerp(palette.subsoilWet, c.moisture * 0.5);
      } else if (c.cover === 'meadow') {
        tmpColor.copy(palette.meadow).lerp(palette.meadowLush, c.moisture * 0.8);
      } else if (c.cover === 'mulch') {
        tmpColor.copy(palette.mulch).lerp(palette.subsoilWet, c.moisture * 0.35);
      } else if (c.cover === 'crust') {
        tmpColor.copy(palette.crust).lerp(palette.subsoilTop, c.erosion * 0.45);
      } else {
        tmpColor.copy(palette.bare).lerp(palette.mulch, c.moisture * 0.42);
      }
      tmpColor.multiplyScalar(aoFactor);
      capMesh.setColorAt(i, tmpColor);

      // X-ray moisture plume inside column
      if (xray) {
        const plumeH = Math.max(0.18, totalH * (0.28 + c.moisture * 0.78));
        dummy.position.set(wx, plumeH * 0.5, wz);
        dummy.scale.set(1, plumeH, 1);
        dummy.updateMatrix();
        xrayMesh.setMatrixAt(i, dummy.matrix);
        tmpColor.copy(palette.xrayDry).lerp(palette.xrayWet, Math.min(1, c.moisture * 1.15));
        xrayMesh.setColorAt(i, tmpColor);
      }

      // Surface water block
      if (c.water > 0.015) {
        const wH = Math.max(0.08, Math.min(1.15, c.water * 0.36));
        dummy.position.set(wx, totalH + wH * 0.5 - 0.02, wz);
        dummy.scale.set(1, wH, 1);
        dummy.updateMatrix();
        waterMesh.setMatrixAt(waterCount, dummy.matrix);
        tmpColor.copy(palette.waterShallow).lerp(palette.waterDeep, Math.min(1, c.water * 0.55));
        if (c.water > 0.38 && c.elevation >= 6) {
          tmpColor.lerp(palette.foam, 0.25);
        }
        waterMesh.setColorAt(waterCount, tmpColor);
        waterCount++;
      }

      // Nocturnal katabatic frost cushion
      if (c.frost > 0.14 && w === 'frost') {
        const fScaleY = 0.35 + c.frost * 0.9;
        dummy.position.set(wx, totalH + 0.12 + c.water * 0.22, wz);
        dummy.scale.set(1, fScaleY, 1);
        dummy.updateMatrix();
        frostMesh.setMatrixAt(frostCount, dummy.matrix);
        tmpColor.set('#bae6fd').lerp(palette.foam, c.frost * 0.5);
        frostMesh.setColorAt(frostCount, tmpColor);
        frostCount++;
      }

      // Compound permaculture voxel structures above ground
      const surfaceY = totalH;
      if (c.feature === 'gabion') {
        pushVoxel(wx, surfaceY + 0.19, wz, 0.88, 0.38, 0.62, palette.gabionStone);
        pushVoxel(wx - 0.32, surfaceY + 0.34, wz + 0.2, 0.14, 0.5, 0.14, palette.trunk);
        pushVoxel(wx + 0.32, surfaceY + 0.34, wz + 0.2, 0.14, 0.5, 0.14, palette.trunk);
        pushVoxel(wx, surfaceY + 0.42, wz, 0.72, 0.16, 0.48, palette.gabionCage);
      } else if (c.feature === 'windbreak') {
        const tall = 0.78 + c.stage * 0.24;
        pushVoxel(wx, surfaceY + tall * 0.42, wz, 0.24, tall * 0.85, 0.24, palette.trunk);
        pushVoxel(wx, surfaceY + tall * 0.95, wz, 0.84, 0.56, 0.84, palette.windbreakLeaf1);
        pushVoxel(wx, surfaceY + tall * 1.42, wz, 0.56, 0.46, 0.56, palette.windbreakLeaf2);
      } else if (c.feature === 'guild') {
        const scale = 0.68 + c.stage * 0.18;
        pushVoxel(wx, surfaceY + 0.35 * scale, wz, 0.2, 0.7 * scale, 0.2, palette.trunk);
        pushVoxel(wx, surfaceY + 0.8 * scale, wz, 0.82 * scale, 0.48 * scale, 0.82 * scale, palette.guildLeaf);
        pushVoxel(wx + 0.12, surfaceY + 1.12 * scale, wz - 0.08, 0.48 * scale, 0.32 * scale, 0.48 * scale, palette.windbreakLeaf2);
        if (c.stage >= 2) {
          pushVoxel(wx - 0.26, surfaceY + 0.84 * scale, wz + 0.24, 0.16, 0.16, 0.16, palette.fruitGold);
          pushVoxel(wx + 0.24, surfaceY + 0.74 * scale, wz + 0.22, 0.15, 0.15, 0.15, palette.blossom);
        }
      } else if (c.feature === 'banana') {
        const hScale = 0.65 + c.stage * 0.18;
        pushVoxel(wx, surfaceY + 0.14, wz, 0.82, 0.16, 0.82, palette.mulch);
        pushVoxel(wx, surfaceY + 0.38 * hScale, wz, 0.26, 0.45 * hScale, 0.26, palette.bananaCenter);
        pushVoxel(wx - 0.24, surfaceY + 0.58 * hScale, wz, 0.42, 0.14, 0.22, palette.bananaLeaf);
        pushVoxel(wx + 0.24, surfaceY + 0.58 * hScale, wz, 0.42, 0.14, 0.22, palette.bananaLeaf);
        pushVoxel(wx, surfaceY + 0.62 * hScale, wz + 0.24, 0.22, 0.14, 0.42, palette.bananaLeaf);
        if (c.stage >= 3) {
          pushVoxel(wx + 0.12, surfaceY + 0.48 * hScale, wz + 0.12, 0.14, 0.18, 0.14, palette.fruitGold);
        }
      } else if (c.feature === 'veggie') {
        pushVoxel(wx, surfaceY + 0.11, wz, 0.88, 0.22, 0.88, palette.veggieFrame);
        pushVoxel(wx, surfaceY + 0.19, wz, 0.76, 0.12, 0.76, palette.mulch);
        const cropH = 0.1 + c.stage * 0.08;
        pushVoxel(wx - 0.18, surfaceY + 0.24 + cropH * 0.5, wz, 0.2, cropH, 0.64, palette.veggieCrop);
        pushVoxel(wx + 0.18, surfaceY + 0.24 + cropH * 0.5, wz, 0.2, cropH, 0.64, palette.bananaLeaf);
        if (c.stage >= 3) {
          pushVoxel(wx, surfaceY + 0.34, wz + 0.2, 0.14, 0.14, 0.14, palette.fruitGold);
        }
      } else if (c.feature === 'homestead') {
        // Warm rondavel cottage + stepped thatch roof + rainwater tank
        pushVoxel(wx, surfaceY + 0.38, wz, 0.84, 0.76, 0.84, palette.rondavelWall);
        pushVoxel(wx, surfaceY + 0.88, wz, 0.96, 0.24, 0.96, palette.rondavelRoof);
        pushVoxel(wx, surfaceY + 1.12, wz, 0.62, 0.24, 0.62, palette.rondavelRoof);
        pushVoxel(wx, surfaceY + 1.3, wz, 0.26, 0.16, 0.26, palette.rondavelWall);
        pushVoxel(
          wx + 0.22,
          surfaceY + 0.4,
          wz + 0.43,
          0.22,
          0.22,
          0.08,
          w === 'frost' ? palette.windowNight : palette.windowDay,
        );
        pushVoxel(wx - 0.48, surfaceY + 0.28, wz - 0.2, 0.26, 0.52, 0.26, palette.tankBlue);
      }
    }

    subsoilMesh.count = TOTAL_CELLS;
    capMesh.count = TOTAL_CELLS;
    xrayMesh.count = xray ? TOTAL_CELLS : 0;
    waterMesh.count = waterCount;
    frostMesh.count = frostCount;
    detailMesh.count = detailCursor;

    subsoilMesh.instanceMatrix.needsUpdate = true;
    subsoilMesh.instanceColor!.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceColor!.needsUpdate = true;
    if (xray) {
      xrayMesh.instanceMatrix.needsUpdate = true;
      xrayMesh.instanceColor!.needsUpdate = true;
    }
    waterMesh.instanceMatrix.needsUpdate = true;
    waterMesh.instanceColor!.needsUpdate = true;
    frostMesh.instanceMatrix.needsUpdate = true;
    frostMesh.instanceColor!.needsUpdate = true;
    detailMesh.instanceMatrix.needsUpdate = true;
    detailMesh.instanceColor!.needsUpdate = true;

    updateHoverVisuals();
  }

  // Pointer & wheel interaction (supports desktop left-click build + right-drag orbit, touch build/orbit + pinch)
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  const activePointers = new Map<number, { x: number; y: number }>();
  let dragMode: 'none' | 'build' | 'orbit' | 'pinch' = 'none';
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastPinchDist = 0;
  let lastPaintedKey = '';

  function pickCellAtClientPos(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObject(capMesh, false);
    if (hits.length === 0 || hits[0].instanceId === undefined) return null;
    const id = hits[0].instanceId;
    if (id < 0 || id >= TOTAL_CELLS) return null;
    return { x: id % GRID_SIZE, z: Math.floor(id / GRID_SIZE) };
  }

  function emitHover(cell: { x: number; z: number } | null) {
    hoveredCell = cell;
    updateHoverVisuals();
    if (!callbacks.onHoverCell) return;
    if (!cell || !currentState) {
      callbacks.onHoverCell(null);
      return;
    }
    const c = currentState.cells[cellIndex(cell.x, cell.z)];
    callbacks.onHoverCell({
      x: c.x,
      z: c.z,
      elevation: c.elevation,
      water: c.water,
      moisture: c.moisture,
      frost: c.frost,
    });
  }

  const onPointerDown = (e: PointerEvent) => {
    canvas.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragMode = 'pinch';
      return;
    }

    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const wantsOrbit =
      e.button === 2 ||
      e.button === 1 ||
      e.shiftKey ||
      interactionMode === 'orbit';

    if (wantsOrbit) {
      dragMode = 'orbit';
    } else {
      dragMode = 'build';
      const picked = pickCellAtClientPos(e.clientX, e.clientY);
      emitHover(picked);
      if (picked) {
        lastPaintedKey = `${picked.x},${picked.z}`;
        callbacks.onCellInteract?.(picked.x, picked.z);
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (dragMode === 'pinch' && activePointers.size >= 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const delta = dist - lastPinchDist;
      lastPinchDist = dist;
      targetRadius = Math.max(15, Math.min(54, targetRadius - delta * 0.08));
      return;
    }

    if (dragMode === 'orbit') {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      targetAzimuth -= dx * 0.009;
      targetPolar = Math.max(0.45, Math.min(1.22, targetPolar - dy * 0.007));
      return;
    }

    const picked = pickCellAtClientPos(e.clientX, e.clientY);
    emitHover(picked);
    if (dragMode === 'build' && picked) {
      const key = `${picked.x},${picked.z}`;
      if (key !== lastPaintedKey) {
        lastPaintedKey = key;
        callbacks.onCellInteract?.(picked.x, picked.z);
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      dragMode = 'none';
      lastPaintedKey = '';
    }
  };

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetRadius = Math.max(15, Math.min(54, targetRadius + e.deltaY * 0.02));
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // Main render loop with spring-pop voxels, water shimmer, particles & wildlife
  let rafId = 0;
  let lastTime = performance.now();

  const animate = (now: number) => {
    if (signal.aborted) return;
    const dt = Math.min(0.05, Math.max(0.005, (now - lastTime) / 1000));
    lastTime = now;

    // Smooth camera orbit interpolation
    azimuth += (targetAzimuth - azimuth) * 0.16;
    polar += (targetPolar - polar) * 0.16;
    radius += (targetRadius - radius) * 0.16;
    camera.position.set(
      target.x + radius * Math.sin(polar) * Math.sin(azimuth),
      target.y + radius * Math.cos(polar),
      target.z + radius * Math.sin(polar) * Math.cos(azimuth),
    );
    camera.lookAt(target);

    // Subtle spring-pop animation on recently sculpted cells
    let anyPop = false;
    if (currentState && !reducedMotion) {
      for (let i = 0; i < TOTAL_CELLS; i++) {
        if (popScaleByCell[i] > 0.01) {
          anyPop = true;
          popScaleByCell[i] *= 0.84;
          const c = currentState.cells[i];
          const wx = toWorldX(c.x);
          const wz = toWorldZ(c.z);
          const totalH = c.elevation * VOXEL_HEIGHT;
          const capH = VOXEL_HEIGHT;
          const subH = Math.max(0.05, totalH - capH);
          const bounce = 1 + Math.sin(popScaleByCell[i] * Math.PI) * 0.28;
          dummy.position.set(wx, subH + capH * 0.5 + popScaleByCell[i] * 0.14, wz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(bounce, bounce, bounce);
          dummy.updateMatrix();
          capMesh.setMatrixAt(i, dummy.matrix);
        }
      }
      if (anyPop) capMesh.instanceMatrix.needsUpdate = true;
    }

    // Weather particles + wildlife + click burst voxels
    const tSec = now * 0.001;
    let pIdx = 0;
    const weather = currentState?.weather ?? 'sun';

    for (let i = 0; i < WEATHER_PARTICLE_COUNT; i++) {
      const m = weatherMotes[i];
      if (!reducedMotion) {
        if (weather === 'rain') {
          m.y -= dt * 11 * m.speed;
          if (m.y < 0.2) m.y = 11.5;
        } else if (weather === 'frost') {
          m.z += dt * 1.4 * m.speed;
          m.y -= dt * 0.25;
          if (m.z > 10.5) m.z = -9.5;
          if (m.y < 1.2) m.y = 5.5;
        } else if (weather === 'wind') {
          m.z += dt * 5.2 * m.speed;
          m.x += Math.sin(tSec * 2 + m.phase) * dt * 0.8;
          if (m.z > 10.5) m.z = -9.5;
        } else {
          m.y = 3.2 + Math.sin(tSec * 0.7 + m.phase) * 1.1;
        }
      }

      if (weather === 'rain') {
        dummy.position.set(m.x, m.y, m.z);
        dummy.scale.set(0.045, 0.42, 0.045);
        tmpColor.set('#7dd3fc');
      } else if (weather === 'frost') {
        dummy.position.set(m.x, Math.min(5.2, m.y), m.z);
        dummy.scale.set(0.14, 0.09, 0.14);
        tmpColor.set('#bae6fd');
      } else if (weather === 'wind') {
        dummy.position.set(m.x, Math.min(4.8, m.y * 0.45 + 1.2), m.z);
        dummy.scale.set(0.09, 0.06, 0.28);
        tmpColor.set('#facc15');
      } else {
        // Gentle golden pollen specks when sunny & restored
        const alive = (currentState?.metrics.restorationScore ?? 0) >= 40;
        dummy.position.set(m.x, m.y, m.z);
        dummy.scale.setScalar(alive ? 0.075 : 0.0001);
        tmpColor.set('#fde68a');
      }
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      particleMesh.setMatrixAt(pIdx, dummy.matrix);
      particleMesh.setColorAt(pIdx, tmpColor);
      pIdx++;
    }

    // Wildlife voxels (bees, birds, pond frogs)
    const bees = currentState?.metrics.bees ?? 0;
    const birds = currentState?.metrics.birds ?? 0;
    const frogs = currentState?.metrics.frogs ?? 0;

    for (let i = 0; i < WILDLIFE_COUNT; i++) {
      const showBee = i < 12 && i < bees;
      const showBird = i >= 12 && i < 20 && i - 12 < birds;
      const showFrog = i >= 20 && i - 20 < frogs;

      if (showBee && currentState) {
        const ang = tSec * 2.4 + i * 1.7;
        const cx = ((i * 5) % 14) - 7;
        const cz = ((i * 7) % 12) - 4;
        dummy.position.set(cx + Math.cos(ang) * 0.9, 3.8 + Math.sin(ang * 2) * 0.35, cz + Math.sin(ang) * 0.9);
        dummy.scale.set(0.13, 0.1, 0.13);
        tmpColor.set('#facc15');
      } else if (showBird) {
        const ang = tSec * 0.85 + i * 1.1;
        dummy.position.set(Math.cos(ang) * 5.8, 7.2 + Math.sin(ang * 2) * 0.65, Math.sin(ang) * 5.2);
        dummy.rotation.set(0, -ang, 0);
        dummy.scale.set(0.28, 0.11, 0.16);
        tmpColor.set('#fb923c');
      } else if (showFrog && currentState) {
        const hop = Math.abs(Math.sin(tSec * 3.1 + i * 2.3)) * 0.25;
        const fx = ((i * 3) % 10) - 5;
        const fz = ((i * 5) % 10) - 4;
        const c = currentState.cells[cellIndex(fx + 9, fz + 9)];
        dummy.position.set(toWorldX(c.x), c.elevation * VOXEL_HEIGHT + 0.16 + hop, toWorldZ(c.z));
        dummy.scale.set(0.16, 0.14, 0.16);
        tmpColor.set('#84cc16');
      } else {
        dummy.position.set(0, -30, 0);
        dummy.scale.setScalar(0.0001);
        tmpColor.set('#000000');
      }
      dummy.updateMatrix();
      particleMesh.setMatrixAt(pIdx, dummy.matrix);
      particleMesh.setColorAt(pIdx, tmpColor);
      pIdx++;
    }

    // Click burst voxels
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const b = bursts[i];
      if (b.active && !reducedMotion) {
        b.life -= dt;
        if (b.life <= 0) {
          b.active = false;
        } else {
          b.vy -= 12 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          const sc = (b.life / b.maxLife) * 0.2;
          dummy.position.set(b.x, b.y, b.z);
          dummy.rotation.set(b.life * 4, b.life * 6, 0);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          particleMesh.setMatrixAt(pIdx, dummy.matrix);
          particleMesh.setColorAt(pIdx, b.color);
          pIdx++;
          continue;
        }
      }
      dummy.matrix.copy(identityMat);
      dummy.position.set(0, -30, 0);
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
      particleMesh.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }

    particleMesh.count = pIdx;
    particleMesh.instanceMatrix.needsUpdate = true;
    particleMesh.instanceColor!.needsUpdate = true;

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(animate);
  };

  rafId = requestAnimationFrame(animate);

  return {
    syncState: (state, tool, lock, xray) => {
      currentState = state;
      activeTool = tool;
      contourLock = lock;
      xrayMode = xray;
      rebuildStaticTerrainAndDetails(state, xrayMode);
    },
    triggerBurst: (indices, colorHex) => {
      if (reducedMotion || !currentState) return;
      const baseColor = new Color(colorHex);
      for (const idx of indices.slice(0, 6)) {
        const c = currentState.cells[idx];
        if (!c) continue;
        for (let k = 0; k < 4; k++) {
          const b = bursts[burstCursor % BURST_POOL_SIZE];
          burstCursor++;
          b.active = true;
          b.x = toWorldX(c.x) + (Math.random() - 0.5) * 0.4;
          b.y = c.elevation * VOXEL_HEIGHT + 0.25;
          b.z = toWorldZ(c.z) + (Math.random() - 0.5) * 0.4;
          b.vx = (Math.random() - 0.5) * 3.4;
          b.vy = 2.6 + Math.random() * 2.5;
          b.vz = (Math.random() - 0.5) * 3.4;
          b.life = 0.55;
          b.maxLife = 0.55;
          b.color.copy(baseColor);
        }
      }
    },
    setInteractionMode: (mode) => {
      interactionMode = mode;
    },
    rotateCameraBy: (deltaAzimuthRad) => {
      targetAzimuth += deltaAzimuthRad;
    },
    zoomCameraBy: (deltaRadius) => {
      targetRadius = Math.max(15, Math.min(54, targetRadius + deltaRadius));
    },
    resetCamera: () => {
      targetAzimuth = Math.PI * 0.25;
      targetPolar = 0.88;
      targetRadius = defaultRadiusForAspect(camera.aspect);
    },
    getHoverCell: () => hoveredCell,
    dispose: () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', onWheel);
      unitBoxGeo.dispose();
      blockGeo.dispose();
      plinth.geometry.dispose();
      (plinth.material as MaterialLike).dispose();
      subsoilMat.dispose();
      capMat.dispose();
      xrayMat.dispose();
      waterMat.dispose();
      frostMat.dispose();
      detailMat.dispose();
      particleMat.dispose();
      contourHighlightMat.dispose();
      hoverEdges.geometry.dispose();
      (hoverEdges.material as MaterialLike).dispose();
      renderer.dispose();
    },
  };
}

interface MaterialLike {
  dispose: () => void;
}
