import {
  ACESFilmicToneMapping, BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group,
  HemisphereLight, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Object3D,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace,
  WebGLRenderer, type BufferGeometry, type Material,
} from 'three';
import type { FrostLayout } from '@/lib/education-labs-wave7';

export interface FrostView {
  layout: FrostLayout;
  hour: number;
}

export async function createFrostScene(canvas: HTMLCanvasElement, _signal: AbortSignal) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color('#16212c');
  const camera = new OrthographicCamera(-8.5, 8.5, 5.2, -5.2, 0.1, 50);

  const moon = new DirectionalLight('#bfd9f5', 2.0);
  moon.position.set(-6, 11, 5);
  moon.castShadow = true;
  scene.add(moon, new HemisphereLight('#496a88', '#2c3528', 1.65));

  // Ground slope rising toward left (x = -7 -> y = +2.4) down to frost hollow (x = +7 -> y = -0.8)
  const uLayout = { value: 0 }; // 0=unobstructed, 1=solid-dam, 2=diversion-gap
  const uCold = { value: 0.6 };

  const groundMat = new MeshStandardMaterial({ color: '#45543c', roughness: 0.94 });
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uLayout = uLayout;
    shader.uniforms.uCold = uCold;
    shader.vertexShader = 'varying vec3 vHill;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvHill = position;',
    );
    shader.fragmentShader = 'uniform int uLayout; uniform float uCold; varying vec3 vHill;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 frostTint = vec3(0.42, 0.68, 0.89);
      float pool = 0.0;
      if (uLayout == 1) {
        pool = smoothstep(-2.4, 2.5, vHill.x) * (1.0 - smoothstep(2.4, 3.2, vHill.x)) * uCold;
      } else if (uLayout == 2) {
        float diagChannel = smoothstep(0.6, 2.8, vHill.z) * smoothstep(-1.5, 3.5, vHill.x);
        float valley = smoothstep(4.2, 6.8, vHill.x);
        pool = max(diagChannel * 0.72, valley) * uCold;
      } else {
        pool = smoothstep(3.6, 6.8, vHill.x) * uCold;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, frostTint, pool * 0.78);`,
    );
  };

  const geo = new PlaneGeometry(15.5, 9.0, 56, 32);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  function slopeY(x: number, z: number) {
    return -0.22 * x + 0.14 * Math.sin(z * 0.45);
  }
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, slopeY(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();
  const terrain = new Mesh(geo, groundMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Mid-slope tender banana / avocado trees (x ~ -1.8 .. +1.2)
  const orchardTrees = new Group();
  const stemMat = new MeshStandardMaterial({ color: '#614632', roughness: 0.9 });
  const leafMats: MeshStandardMaterial[] = [];
  for (let i = 0; i < 6; i++) {
    const tx = -1.6 + (i % 3) * 1.15;
    const tz = -1.8 + Math.floor(i / 3) * 2.2;
    const ty = slopeY(tx, tz);
    const trunk = new Mesh(new CylinderGeometry(0.08, 0.11, 0.75, 8), stemMat);
    trunk.position.set(tx, ty + 0.35, tz);
    const lMat = new MeshStandardMaterial({ color: '#478241', roughness: 0.85 });
    leafMats.push(lMat);
    const crown = new Mesh(new IcosahedronGeometry(0.45, 1), lMat);
    crown.position.set(tx, ty + 0.85, tz);
    crown.castShadow = true;
    orchardTrees.add(trunk, crown);
  }
  scene.add(orchardTrees);

  // Solid cross-slope hedge (dams cold air behind orchard)
  const solidBarrier = new Mesh(
    new BoxGeometry(0.45, 1.35, 8.6),
    new MeshStandardMaterial({ color: '#2b472c', roughness: 0.9 }),
  );
  solidBarrier.position.set(2.7, slopeY(2.7, 0) + 0.65, 0);
  solidBarrier.castShadow = true;
  scene.add(solidBarrier);

  // Diagonal diversion belt + open lower gap (x=2.7, z=-4.0..+1.5 rotated diagonally)
  const diversionBelt = new Mesh(
    new BoxGeometry(0.42, 1.25, 5.4),
    new MeshStandardMaterial({ color: '#396b3b', roughness: 0.9 }),
  );
  diversionBelt.position.set(0.6, slopeY(0.6, -1.0) + 0.6, -1.2);
  diversionBelt.rotation.y = 0.58;
  diversionBelt.castShadow = true;
  scene.add(diversionBelt);

  // Cold-air drainage glowing tracer spheres sliding along contours/drainage paths
  const PARTICLE_N = 96;
  const particles = new InstancedMesh(
    new SphereGeometry(0.11, 8, 6),
    new MeshStandardMaterial({ color: '#8fd2ff', emissive: '#3e88c2', emissiveIntensity: 0.65, roughness: 0.35 }),
    PARTICLE_N,
  );
  scene.add(particles);

  const dummy = new Object3D();
  function updateParticles(layout: FrostLayout, hour: number) {
    const night = hour / 10;
    for (let i = 0; i < PARTICLE_N; i++) {
      const band = Math.floor(i / 12);
      const t = ((i % 12) / 12 + night * 1.1 + band * 0.09) % 1;
      let px = -6.8 + t * 13.4;
      let pz = -3.4 + band * 0.95;
      if (layout === 'solid-dam' && px > 2.15) {
        // Dammed cold air stalls and pools uphill behind x = 2.7
        px = 1.9 + ((i % 5) - 2) * 0.25 + 0.1 * Math.sin(night * 12 + i);
      } else if (layout === 'diversion-gap' && px > -1.0 && pz < 1.8) {
        // Deflected into lower drain gap around z = +2.8
        const push = Math.min(1, (px + 1.0) / 4.2);
        pz = pz + push * 3.1;
      }
      const py = slopeY(px, pz) + 0.22 + (layout === 'solid-dam' && px > 1.0 ? night * 0.32 : 0);
      dummy.position.set(px, py, pz);
      const s = 0.6 + 0.6 * night;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      particles.setMatrixAt(i, dummy.matrix);
    }
    particles.instanceMatrix.needsUpdate = true;
  }

  let view: FrostView = { layout: 'unobstructed', hour: 7 };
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
    const ch = Math.max(9.2, 16.5 / aspect);
    camera.top = ch / 2;
    camera.bottom = -ch / 2;
    camera.right = (ch / 2) * aspect;
    camera.left = -camera.right;
    camera.position.set(4.8, 9.2, 12.2);
    camera.lookAt(0.2, 0.2, 0);
    camera.updateProjectionMatrix();

    const frosted = view.layout === 'solid-dam' && view.hour >= 6;
    leafMats.forEach((m) => m.color.set(frosted ? '#768f9e' : '#478241'));
    uLayout.value = view.layout === 'unobstructed' ? 0 : view.layout === 'solid-dam' ? 1 : 2;
    uCold.value = view.hour / 10;
    solidBarrier.visible = view.layout === 'solid-dam';
    diversionBelt.visible = view.layout === 'diversion-gap';
    updateParticles(view.layout, view.hour);
    renderer.render(scene, camera);
  }

  function schedule() {
    if (!rafId && !closed) rafId = requestAnimationFrame(renderNow);
  }

  const ro = new ResizeObserver(schedule);
  ro.observe(canvas);

  return {
    update(next: FrostView) {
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
        if (obj instanceof Mesh) {
          geos.add(obj.geometry);
          for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) mats.add(m);
        }
        if (obj instanceof InstancedMesh) obj.dispose();
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      moon.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
