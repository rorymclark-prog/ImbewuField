import {
  ACESFilmicToneMapping, BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LineBasicMaterial,
  LineSegments, Mesh, MeshStandardMaterial, Object3D, OrthographicCamera, PCFShadowMap,
  PlaneGeometry, Scene, SRGBColorSpace, BufferAttribute, BufferGeometry, WebGLRenderer,
  type Material,
} from 'three';
import type { WindbreakLayout } from '@/lib/education-labs-wave7';

export interface WindbreakView {
  layout: WindbreakLayout;
  section: boolean;
  clock: number;
}

export async function createWindbreakScene(canvas: HTMLCanvasElement, _signal: AbortSignal) {
  let renderer: WebGLRenderer;
  renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color('#e1e6d8');
  const camera = new OrthographicCamera(-9, 9, 5.5, -5.5, 0.1, 60);

  const sun = new DirectionalLight('#fff1d0', 2.45);
  sun.position.set(-7, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, bottom: -7, top: 7, near: 0.5, far: 35 });
  scene.add(sun, new HemisphereLight('#e8f4f2', '#9c8c64', 2.1));

  // Ground shading reflects leeward wind speed & soil moisture conservation
  const layoutMode = { value: 2 }; // 0=open, 1=solid, 2=porous
  const groundMat = new MeshStandardMaterial({ roughness: 0.94, color: '#9ead6d' });
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMode = layoutMode;
    shader.vertexShader = 'varying vec3 vPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvPos = position;',
    );
    shader.fragmentShader = 'uniform int uMode; varying vec3 vPos;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float lee = clamp((vPos.x + 5.0) / 12.0, 0.0, 1.0);
      if (uMode == 0) {
        diffuseColor.rgb = mix(vec3(0.68, 0.58, 0.42), vec3(0.71, 0.61, 0.44), lee);
      } else if (uMode == 1) {
        float eddy = exp(-pow((lee - 0.24) / 0.14, 2.0));
        vec3 baseCol = mix(vec3(0.46, 0.57, 0.36), vec3(0.67, 0.56, 0.39), smoothstep(0.18, 0.72, lee));
        diffuseColor.rgb = mix(baseCol, vec3(0.76, 0.42, 0.31), eddy * 0.85 * step(0.05, lee));
      } else {
        float shelter = (1.0 - smoothstep(0.72, 1.0, lee)) * step(0.03, lee);
        diffuseColor.rgb = mix(vec3(0.62, 0.59, 0.45), vec3(0.40, 0.59, 0.36), shelter);
      }`,
    );
  };

  const ground = new Mesh(new PlaneGeometry(16.5, 9.2, 64, 16), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const soilCut = new Mesh(
    new BoxGeometry(16.5, 0.65, 9.2),
    new MeshStandardMaterial({ color: '#7d5b42', roughness: 0.96 }),
  );
  soilCut.position.y = -0.33;
  scene.add(soilCut);

  // Solid wall group (0% porosity brick/iron barrier at x = -4.6)
  const wallGroup = new Group();
  const solidWall = new Mesh(
    new BoxGeometry(0.42, 2.5, 7.6),
    new MeshStandardMaterial({ color: '#8f6b56', roughness: 0.9 }),
  );
  solidWall.position.set(-4.6, 1.25, 0);
  solidWall.castShadow = solidWall.receiveShadow = true;
  wallGroup.add(solidWall);
  scene.add(wallGroup);

  // Living multi-row 50% porous tree windbreak at x = -4.6
  const treeGroup = new Group();
  const trunkMat = new MeshStandardMaterial({ color: '#614632', roughness: 0.95 });
  const leafMat = new MeshStandardMaterial({ color: '#3f6e3f', roughness: 0.9 });
  const trunkGeo = new CylinderGeometry(0.12, 0.17, 1.4, 8);
  const crownGeo = new IcosahedronGeometry(0.78, 1);
  for (let i = -3; i <= 3; i++) {
    const z = i * 1.15;
    const tr = new Mesh(trunkGeo, trunkMat);
    tr.position.set(-4.6, 0.7, z);
    tr.castShadow = true;
    const cr = new Mesh(crownGeo, leafMat);
    cr.position.set(-4.6, 1.95 + (Math.abs(i) % 2) * 0.18, z);
    cr.scale.set(0.85, 1.25, 0.92);
    cr.castShadow = cr.receiveShadow = true;
    treeGroup.add(tr, cr);
  }
  scene.add(treeGroup);

  // Crop rows across leeward zone x = -2.8 .. 6.8 (H multiples 1..12)
  const cropRows = 6;
  const colsPerRow = 16;
  const totalCrops = cropRows * colsPerRow;
  const crops = new InstancedMesh(
    new IcosahedronGeometry(0.24, 1),
    new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }),
    totalCrops,
  );
  crops.castShadow = crops.receiveShadow = true;
  scene.add(crops);

  // Animated 3D wind streamline streaks
  const STREAM_COUNT = 96;
  const streamPos = new BufferAttribute(new Float32Array(STREAM_COUNT * 6), 3);
  const streamGeo = new BufferGeometry();
  streamGeo.setAttribute('position', streamPos);
  const streamMat = new LineBasicMaterial({ color: '#e9f6fa', transparent: true, opacity: 0.85 });
  const streams = new LineSegments(streamGeo, streamMat);
  streams.frustumCulled = false;
  scene.add(streams);

  const dummy = new Object3D();
  function updateCrops(layout: WindbreakLayout, clock: number) {
    let idx = 0;
    for (let r = 0; r < cropRows; r++) {
      const z = -3.0 + r * 1.2;
      for (let c = 0; c < colsPerRow; c++) {
        const x = -3.0 + c * 0.62;
        const hRatio = (x + 4.6) / 2.4; // distance in H (wall H=2.4)
        let lean = 0.08;
        let vigor = 1.0;
        let col = '#4f8f45';
        if (layout === 'open') {
          lean = 0.45 + 0.14 * Math.sin(clock * 4.5 + x * 0.9);
          vigor = 0.72;
          col = '#8c9248';
        } else if (layout === 'solid') {
          const inEddy = hRatio >= 1.5 && hRatio <= 4.8;
          lean = inEddy ? -0.58 + 0.24 * Math.sin(clock * 6.5 + x * 1.4) : 0.34;
          vigor = inEddy ? 0.56 : 0.78;
          col = inEddy ? '#b05c38' : '#7a8a44';
        } else {
          const inShelter = hRatio >= 0.4 && hRatio <= 4.5;
          lean = (inShelter ? 0.07 : 0.24) + 0.04 * Math.sin(clock * 2.5 + x * 0.5);
          vigor = inShelter ? 1.15 : 0.88;
          col = inShelter ? '#3d8542' : '#588c46';
        }
        dummy.position.set(x, 0.24 * vigor, z);
        dummy.rotation.set(0, 0, -lean);
        dummy.scale.set(1.0, 1.35 * vigor, 1.0);
        dummy.updateMatrix();
        crops.setMatrixAt(idx, dummy.matrix);
        crops.setColorAt(idx, new Color(col));
        idx++;
      }
    }
    crops.instanceMatrix.needsUpdate = true;
    if (crops.instanceColor) crops.instanceColor.needsUpdate = true;
  }

  function updateWind(layout: WindbreakLayout, clock: number) {
    for (let i = 0; i < STREAM_COUNT; i++) {
      const lane = (i % 12) / 11;
      const rowBand = Math.floor(i / 12);
      const z = -3.3 + rowBand * 0.95;
      const speed = layout === 'open' ? 0.52 : layout === 'solid' ? 0.44 : 0.34;
      const phase = ((clock * speed + lane + rowBand * 0.13) % 1);
      const x = -8.0 + phase * 15.6;
      const baseH = 0.65 + (i % 4) * 0.55;
      let y = baseH;
      let dy = 0;
      if (layout === 'solid' && x > -5.2) {
        const d = x + 4.6;
        if (d < 0.8) y += 1.65 * Math.cos((d / 0.8) * 0.5);
        else if (d < 4.5) {
          // Crashing leeward vortex roller between 2H and 5H
          const vortex = (d - 0.8) / 3.7;
          y = 2.6 - 2.1 * Math.sin(vortex * Math.PI * 0.9) + 0.35 * Math.cos(clock * 5.0 + i);
          dy = -0.35 * Math.cos(vortex * Math.PI);
        }
      } else if (layout === 'porous' && x > -5.0) {
        const d = x + 4.6;
        y = baseH + 0.55 * Math.exp(-Math.pow((d - 1.5) / 3.2, 2)) + 0.08 * Math.sin(clock * 2.2 + d);
      }
      streamPos.setXYZ(i * 2, x, Math.max(0.28, y), z);
      streamPos.setXYZ(i * 2 + 1, x - 0.68, Math.max(0.28, y - dy), z);
    }
    streamPos.needsUpdate = true;
  }

  let view: WindbreakView = { layout: 'porous', section: false, clock: 0 };
  let closed = false;
  let rafId = 0;
  let wPrev = 0;
  let hPrev = 0;

  function renderNow() {
    rafId = 0;
    if (closed) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== wPrev || h !== hPrev) {
      renderer.setSize(w, h, false);
      wPrev = w;
      hPrev = h;
    }
    const aspect = w / h;
    if (view.section) {
      const ch = Math.max(6.4, 15.5 / aspect);
      camera.top = ch / 2;
      camera.position.set(0.5, 2.2, 16);
      camera.lookAt(0.5, 1.1, 0);
    } else {
      const ch = Math.max(10.5, 18.2 / aspect);
      camera.top = ch / 2;
      camera.position.set(4.5, 9.6, 13.5);
      camera.lookAt(0.4, 0.6, 0);
    }
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();

    layoutMode.value = view.layout === 'open' ? 0 : view.layout === 'solid' ? 1 : 2;
    wallGroup.visible = view.layout === 'solid';
    treeGroup.visible = view.layout === 'porous';
    updateCrops(view.layout, view.clock);
    updateWind(view.layout, view.clock);
    renderer.render(scene, camera);
  }

  function schedule() {
    if (!rafId && !closed) rafId = requestAnimationFrame(renderNow);
  }

  const ro = new ResizeObserver(schedule);
  ro.observe(canvas);

  return {
    update(next: WindbreakView) {
      view = next;
      schedule();
    },
    dispose() {
      if (closed) return;
      closed = true;
      ro.disconnect();
      cancelAnimationFrame(rafId);
      const geos = new Set<BufferGeometry>();
      const mats = new Set<Material>();
      scene.traverse((obj) => {
        if (obj instanceof Mesh || obj instanceof LineSegments) {
          geos.add(obj.geometry);
          for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) mats.add(m);
        }
        if (obj instanceof InstancedMesh) obj.dispose();
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
