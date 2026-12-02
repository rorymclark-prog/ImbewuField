import {
  ACESFilmicToneMapping, BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, OrthographicCamera,
  PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace, BufferAttribute, BufferGeometry,
  WebGLRenderer, type Material,
} from 'three';
import { computeWettingBulb, type IrrigationMethod, type SoilTextureKind } from '@/lib/education-labs-wave7';

export interface WettingView {
  soil: SoilTextureKind;
  method: IrrigationMethod;
  hours: number;
}

export async function createWettingScene(canvas: HTMLCanvasElement, _signal: AbortSignal) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new Scene();
  scene.background = new Color('#dde3d5');
  const camera = new OrthographicCamera(-5.5, 5.5, 3.6, -3.6, 0.1, 40);

  const sun = new DirectionalLight('#fff2d4', 2.4);
  sun.position.set(-4, 9, 6);
  scene.add(sun, new HemisphereLight('#eaf3f4', '#8e7355', 2.0));

  // Cutaway soil block with shader highlighting active subsurface wetting bulb & evap crust
  const uSoil = { value: 1 }; // 0=sandy, 1=loam, 2=clay
  const uMethod = { value: 1 }; // 0=overhead, 1=bottle, 2=drip
  const uWidthM = { value: 1.4 };
  const uDepthM = { value: 1.6 };
  const uCenterY = { value: 0.7 };

  const blockMat = new MeshStandardMaterial({ color: '#9c7853', roughness: 0.96, side: DoubleSide });
  blockMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSoil = uSoil;
    shader.uniforms.uMethod = uMethod;
    shader.uniforms.uWidthM = uWidthM;
    shader.uniforms.uDepthM = uDepthM;
    shader.uniforms.uCenterY = uCenterY;
    shader.vertexShader = 'varying vec3 vSoilPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSoilPos = position;',
    );
    shader.fragmentShader = 'uniform int uSoil; uniform int uMethod; uniform float uWidthM; uniform float uDepthM; uniform float uCenterY; varying vec3 vSoilPos;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 dryCol = uSoil == 0 ? vec3(0.81, 0.71, 0.50) : uSoil == 1 ? vec3(0.58, 0.43, 0.30) : vec3(0.49, 0.32, 0.25);
      diffuseColor.rgb = dryCol;
      float depthFromTop = 1.4 - vSoilPos.y; // top plane at y=+1.4 (50 cm prism)
      float distCut = length(vec2(vSoilPos.x, max(0.0, 1.56 - vSoilPos.z)));
      vec2 rel = vec2(distCut / max(0.32, uWidthM), (depthFromTop - uCenterY) / max(0.32, uDepthM));
      float d = length(rel);
      float wet = 1.0 - smoothstep(0.68, 1.08, d);
      if (uMethod == 0) {
        float surfBand = (1.0 - smoothstep(0.18, 0.80, depthFromTop)) * (1.0 - smoothstep(1.2, 2.8, distCut));
        wet = max(wet, surfBand * 0.90);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, dryCol * vec3(0.30, 0.46, 0.64), wet * 0.96);`,
    );
  };

  // Soil prism centered around origin: width 7.0 ([-3.5..3.5]), height 2.8 (y=-1.4..1.4 -> 0..50 cm), depth 3.2
  const blockGeo = new BoxGeometry(7.0, 2.8, 3.2, 48, 28, 20);
  const block = new Mesh(blockGeo, blockMat);
  scene.add(block);

  // Surface mulch strip & green crop shoots aligned over cutaway front
  const cropGroup = [-1.45, 1.45].map((cx) => {
    const stem = new Mesh(
      new CylinderGeometry(0.06, 0.08, 0.9, 8),
      new MeshStandardMaterial({ color: '#4d7c41', roughness: 0.85 }),
    );
    stem.position.set(cx, 1.85, 1.32);
    const leaf = new Mesh(
      new SphereGeometry(0.42, 12, 10),
      new MeshStandardMaterial({ color: '#3b7438', roughness: 0.82 }),
    );
    leaf.scale.set(1.3, 0.7, 1.1);
    leaf.position.set(cx, 2.25, 1.32);
    scene.add(stem, leaf);
    return { stem, leaf };
  });
  void cropGroup;

  // Fine white root hair segments visible right on the front cutaway pane (z=1.62)
  const rootPts: number[] = [];
  for (const cx of [-1.45, 1.45]) {
    for (let r = 0; r < 14; r++) {
      const ang = (r / 14) * Math.PI * 2;
      const spread = 0.25 + (r % 4) * 0.22;
      rootPts.push(cx, 1.38, 1.62, cx + Math.cos(ang) * spread, 0.15 + (r % 5) * 0.22, 1.62);
    }
  }
  const rootGeo = new BufferGeometry();
  rootGeo.setAttribute('position', new BufferAttribute(new Float32Array(rootPts), 3));
  const roots = new LineSegments(rootGeo, new LineBasicMaterial({ color: '#f5efe0', transparent: true, opacity: 0.9 }));
  scene.add(roots);

  // Half-cutaway clay bottle emitter & overhead sprinkler mounted at cutaway face (z=1.56)
  const bottle = new Mesh(
    new SphereGeometry(0.36, 16, 12),
    new MeshStandardMaterial({ color: '#c46a45', roughness: 0.72 }),
  );
  bottle.scale.set(0.9, 1.25, 0.36);
  bottle.position.set(0, 0.72, 1.56);
  scene.add(bottle);

  const dripTube = new Mesh(
    new BoxGeometry(5.8, 0.09, 0.12),
    new MeshStandardMaterial({ color: '#22282a', roughness: 0.6 }),
  );
  dripTube.position.set(0, 1.46, 1.48);
  scene.add(dripTube);

  const mistPlane = new Mesh(
    new PlaneGeometry(4.4, 1.2),
    new MeshStandardMaterial({ color: '#7cc6d6', transparent: true, opacity: 0.36, side: DoubleSide }),
  );
  mistPlane.position.set(0, 1.98, 1.35);
  scene.add(mistPlane);

  let view: WettingView = { soil: 'loam', method: 'bottle', hours: 12 };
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
    const ch = Math.max(5.2, 8.8 / aspect);
    camera.top = ch / 2;
    camera.bottom = -ch / 2;
    camera.right = (ch / 2) * aspect;
    camera.left = -camera.right;
    camera.position.set(0.35, 1.35, 11.5);
    camera.lookAt(0, 0.45, 0);
    camera.updateProjectionMatrix();

    const st = computeWettingBulb(view.soil, view.method, view.hours);
    uSoil.value = view.soil === 'sandy' ? 0 : view.soil === 'loam' ? 1 : 2;
    uMethod.value = view.method === 'overhead' ? 0 : view.method === 'bottle' ? 1 : 2;
    uWidthM.value = (st.widthCm / 22) * 1.15;
    uDepthM.value = (st.depthCm / 22) * 1.15;
    uCenterY.value = st.centerDepthCm / 22;

    bottle.visible = view.method === 'bottle';
    dripTube.visible = view.method === 'drip';
    mistPlane.visible = view.method === 'overhead' && view.hours > 0;
    renderer.render(scene, camera);
  }

  function schedule() {
    if (!rafId && !closed) rafId = requestAnimationFrame(renderNow);
  }

  const ro = new ResizeObserver(schedule);
  ro.observe(canvas);

  return {
    update(next: WettingView) {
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
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
