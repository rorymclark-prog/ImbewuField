'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  CloudRain,
  Compass,
  Droplets,
  Layers,
  Mountain,
  Pause,
  Play,
  Sun,
  Wind,
} from 'lucide-react';
import { DEMO_COORDS, DEMO_LOCATION, DEMO_WATER_DATA } from '@/lib/demo-site';
import { numberLabel } from '@/lib/format-figures';
import s from './FieldStudyTelemetryScene.module.css';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

interface LayerState {
  rain: boolean;
  sunWind: boolean;
  swaleSoil: boolean;
}

interface Drop {
  u: number;
  v: number;
  speed: number;
  len: number;
}

const TANK_CAPACITY_L = Math.round(DEMO_WATER_DATA.estVolumeKL * 1000);
const ROOF_AREA_M2 = DEMO_WATER_DATA.areaM2;

function createDrops(count: number): Drop[] {
  const out: Drop[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      u: ((i * 73 + 19) % 100) / 100,
      v: ((i * 41 + 7) % 100) / 100,
      speed: 0.45 + ((i * 17) % 10) * 0.04,
      len: 10 + (i % 4) * 4,
    });
  }
  return out;
}

const STATIC_DROPS = createDrops(56);

function isSummerMonth(monthIdx: number): boolean {
  // Wet summer season Oct–Mar (indices 9..11, 0..2); dry winter Apr–Sep (3..8)
  return monthIdx <= 2 || monthIdx >= 9;
}

function estimatedTankFillRatio(monthIdx: number): number {
  // Deterministic tank level proxy from DEMO_LOCATION monthly rain + 120 m² roof vs household draw
  let levelL = 6200;
  const monthlyDrawL = 280 * 30;
  // Run from October (start of summer wet season) around to monthIdx
  for (let step = 0; step < 12; step += 1) {
    const idx = (9 + step) % 12;
    const catchL = DEMO_LOCATION.rainfall.monthly[idx] * ROOF_AREA_M2 * 0.85;
    levelL = Math.max(800, Math.min(TANK_CAPACITY_L, levelL + catchL - monthlyDrawL));
    if (idx === monthIdx) break;
  }
  return levelL / TANK_CAPACITY_L;
}

export default function FieldStudyTelemetryScene() {
  const sliderId = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [monthIdx, setMonthIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [layers, setLayers] = useState<LayerState>({
    rain: true,
    sunWind: true,
    swaleSoil: true,
  });

  const phaseRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 760, height: 420 });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = (matches: boolean) => {
      setReducedMotion(matches);
      if (matches) {
        setPlaying(false);
      }
    };
    syncMotion(mq.matches);
    if (!mq.matches) {
      setPlaying(true);
    }
    const onChange = (event: MediaQueryListEvent) => syncMotion(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const updateSize = () => {
      const width = Math.max(300, Math.round(parent.clientWidth));
      const height = Math.round(Math.max(260, Math.min(440, width * 0.54)));
      sizeRef.current = { width, height };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const drawScene = (phase: number) => {
      const { width: w, height: h } = sizeRef.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep luminous emerald backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#04100a');
      bg.addColorStop(0.58, '#092015');
      bg.addColorStop(1, '#06150e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const glow = ctx.createRadialGradient(w * 0.5, h * 0.56, 18, w * 0.5, h * 0.56, w * 0.48);
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.20)');
      glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Subtle isometric reference grid
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.07)';
      ctx.lineWidth = 1;
      for (let gx = -6; gx <= 6; gx += 1) {
        const x1 = w * 0.5 + gx * (w * 0.065);
        ctx.beginPath();
        ctx.moveTo(x1 - w * 0.14, h * 0.95);
        ctx.lineTo(x1 + w * 0.14, h * 0.34);
        ctx.stroke();
      }

      const cx = w * 0.5;
      const cy = h * 0.62;
      const rx = Math.min(w * 0.34, 260);
      const ry = Math.min(h * 0.19, 98);
      const slopeRise = h * 0.065; // visual slope representing 1.3 deg north-facing incline
      const thickness = h * 0.13;

      // Isometric terrain prism corners (north-high back, south-low front or north-aspect downslope)
      // Aspect is N (355 deg): terrain rises southward and slopes down towards North (top-right).
      const pBack: [number, number] = [cx, cy - ry - slopeRise * 0.4];
      const pRight: [number, number] = [cx + rx, cy - slopeRise * 0.25];
      const pFront: [number, number] = [cx, cy + ry + slopeRise * 0.3];
      const pLeft: [number, number] = [cx - rx, cy + slopeRise * 0.1];

      // Cutaway soil faces when Swale & Soil is enabled (always draw base prism, add strata detail if enabled)
      // Left front cutaway face
      ctx.beginPath();
      ctx.moveTo(pLeft[0], pLeft[1]);
      ctx.lineTo(pFront[0], pFront[1]);
      ctx.lineTo(pFront[0], pFront[1] + thickness);
      ctx.lineTo(pLeft[0], pLeft[1] + thickness);
      ctx.closePath();
      ctx.fillStyle = layers.swaleSoil ? '#1f2920' : '#0d2318';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.26)';
      ctx.stroke();

      // Right front cutaway face
      ctx.beginPath();
      ctx.moveTo(pFront[0], pFront[1]);
      ctx.lineTo(pRight[0], pRight[1]);
      ctx.lineTo(pRight[0], pRight[1] + thickness);
      ctx.lineTo(pFront[0], pFront[1] + thickness);
      ctx.closePath();
      ctx.fillStyle = layers.swaleSoil ? '#152019' : '#0a1b13';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.22)';
      ctx.stroke();

      // Soil loam strata ribbons (45% sand / 30% silt / 25% clay / 1.2% OC)
      if (layers.swaleSoil) {
        const bands = [
          { offset: 0.24, color: 'rgba(163, 130, 82, 0.55)' }, // topsoil 1.2% OC
          { offset: 0.56, color: 'rgba(180, 120, 68, 0.45)' }, // sandy loam
          { offset: 0.84, color: 'rgba(125, 86, 62, 0.5)' }, // clay subsoil 25%
        ];
        for (const band of bands) {
          const dy = thickness * band.offset;
          ctx.beginPath();
          ctx.moveTo(pLeft[0], pLeft[1] + dy);
          ctx.lineTo(pFront[0], pFront[1] + dy);
          ctx.lineTo(pRight[0], pRight[1] + dy);
          ctx.strokeStyle = band.color;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }

      // Top terrain surface
      const surfGrad = ctx.createLinearGradient(pBack[0], pBack[1], pFront[0], pFront[1]);
      surfGrad.addColorStop(0, '#134e32');
      surfGrad.addColorStop(0.55, '#0f3d28');
      surfGrad.addColorStop(1, '#0b2c1d');
      ctx.beginPath();
      ctx.moveTo(pBack[0], pBack[1]);
      ctx.lineTo(pRight[0], pRight[1]);
      ctx.lineTo(pFront[0], pFront[1]);
      ctx.lineTo(pLeft[0], pLeft[1]);
      ctx.closePath();
      ctx.fillStyle = surfGrad;
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Elevation contour rings on terrain
      const rainMm = DEMO_LOCATION.rainfall.monthly[monthIdx];
      const wetFactor = Math.min(1, rainMm / 135);
      for (let c = 0.28; c <= 0.78; c += 0.25) {
        ctx.beginPath();
        const lerpPt = (a: [number, number], b: [number, number], t: number): [number, number] => [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
        ];
        const m1 = lerpPt(pBack, pLeft, c);
        const m2 = lerpPt(pBack, pRight, c);
        ctx.moveTo(m1[0], m1[1]);
        ctx.quadraticCurveTo(cx, cy + (c - 0.5) * ry * 1.15, m2[0], m2[1]);
        ctx.strokeStyle = `rgba(110, 231, 183, ${0.18 + wetFactor * 0.14})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      // Keyline 1:1000 contour swale + soakage lens
      if (layers.swaleSoil) {
        const swLeft: [number, number] = [cx - rx * 0.56, cy - ry * 0.02];
        const swMid: [number, number] = [cx - rx * 0.02, cy + ry * 0.26];
        const swRight: [number, number] = [cx + rx * 0.58, cy + ry * 0.06];

        // Soakage plume downhill of swale
        ctx.beginPath();
        ctx.moveTo(swLeft[0], swLeft[1]);
        ctx.quadraticCurveTo(swMid[0], swMid[1] + 24, swRight[0], swRight[1]);
        ctx.quadraticCurveTo(swMid[0], swMid[1] + 4, swLeft[0], swLeft[1]);
        ctx.fillStyle = `rgba(56, 189, 248, ${0.14 + wetFactor * 0.24})`;
        ctx.fill();

        // Swale water channel
        ctx.beginPath();
        ctx.moveTo(swLeft[0], swLeft[1]);
        ctx.quadraticCurveTo(swMid[0], swMid[1], swRight[0], swRight[1]);
        ctx.strokeStyle = wetFactor > 0.25 ? '#38bdf8' : '#6ee7b7';
        ctx.lineWidth = 4.5;
        ctx.stroke();

        // Swale bund crest
        ctx.beginPath();
        ctx.moveTo(swLeft[0], swLeft[1] + 5);
        ctx.quadraticCurveTo(swMid[0], swMid[1] + 6, swRight[0], swRight[1] + 5);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 120 m² roof structure on upper terrace
      const houseX = cx - rx * 0.34;
      const houseY = cy - ry * 0.36;
      const hw = rx * 0.28;
      const hh = ry * 0.26;
      const roofH = h * 0.085;

      // Walls
      ctx.fillStyle = '#1b4332';
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(houseX - hw * 0.5, houseY);
      ctx.lineTo(houseX, houseY + hh * 0.55);
      ctx.lineTo(houseX + hw * 0.5, houseY);
      ctx.lineTo(houseX + hw * 0.5, houseY - roofH * 0.65);
      ctx.lineTo(houseX, houseY + hh * 0.55 - roofH * 0.65);
      ctx.lineTo(houseX - hw * 0.5, houseY - roofH * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pitched isometric roof (120 m²)
      ctx.beginPath();
      ctx.moveTo(houseX - hw * 0.56, houseY - roofH * 0.65);
      ctx.lineTo(houseX, houseY - hh * 0.65 - roofH);
      ctx.lineTo(houseX + hw * 0.56, houseY - roofH * 0.65);
      ctx.lineTo(houseX, houseY + hh * 0.55 - roofH * 0.65);
      ctx.closePath();
      ctx.fillStyle = '#0ea5e9';
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#1d4d3a';
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Pipe from roof gutter to 10,000 L cylindrical water tank
      const tankX = houseX + hw * 0.85;
      const tankY = houseY + hh * 0.35;
      const tankR = Math.max(13, rx * 0.08);
      const tankH = Math.max(30, h * 0.11);
      const fillRatio = estimatedTankFillRatio(monthIdx);

      ctx.beginPath();
      ctx.moveTo(houseX + hw * 0.34, houseY - roofH * 0.35);
      ctx.lineTo(tankX, tankY - tankH + 6);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Tank outer cylinder
      ctx.fillStyle = 'rgba(11, 36, 25, 0.9)';
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(tankX, tankY, tankR, tankR * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillRect(tankX - tankR, tankY - tankH, tankR * 2, tankH);
      ctx.beginPath();
      ctx.moveTo(tankX - tankR, tankY - tankH);
      ctx.lineTo(tankX - tankR, tankY);
      ctx.moveTo(tankX + tankR, tankY - tankH);
      ctx.lineTo(tankX + tankR, tankY);
      ctx.stroke();

      // Tank water column inside
      const waterH = tankH * fillRatio;
      const waterGrad = ctx.createLinearGradient(0, tankY - waterH, 0, tankY);
      waterGrad.addColorStop(0, 'rgba(56, 189, 248, 0.85)');
      waterGrad.addColorStop(1, 'rgba(14, 116, 144, 0.9)');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(tankX - tankR + 2, tankY - waterH, tankR * 2 - 4, waterH);
      ctx.beginPath();
      ctx.ellipse(tankX, tankY - waterH, tankR - 2, (tankR - 2) * 0.38, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#7dd3fc';
      ctx.fill();

      // Tank top rim
      ctx.beginPath();
      ctx.ellipse(tankX, tankY - tankH, tankR, tankR * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#134e32';
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.stroke();

      // Sun & Wind overlay
      const summer = isSummerMonth(monthIdx);
      if (layers.sunWind) {
        // Sun arc across upper sky (northern sky for southern hemisphere)
        const arcCx = cx;
        const arcCy = h * 0.36;
        const arcRx = rx * 0.86;
        const arcRy = h * 0.25;
        ctx.beginPath();
        ctx.ellipse(arcCx, arcCy, arcRx, arcRy, 0, Math.PI * 1.08, Math.PI * 1.92);
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated or seasonal sun orb along the arc
        const sunSweep = playing ? (0.15 + 0.7 * (0.5 + 0.5 * Math.sin(phase * 0.9))) : (summer ? 0.52 : 0.34);
        const sunTheta = Math.PI * (1.08 + sunSweep * 0.84);
        const sunX = arcCx + Math.cos(sunTheta) * arcRx;
        const sunY = arcCy + Math.sin(sunTheta) * arcRy;

        const sunHalo = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 34);
        sunHalo.addColorStop(0, 'rgba(253, 224, 71, 0.95)');
        sunHalo.addColorStop(0.45, 'rgba(251, 191, 36, 0.35)');
        sunHalo.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = sunHalo;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(sunX, sunY, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fde047';
        ctx.fill();

        // Wind ribbons: E in summer (from right -> left), NW in winter (from top-left -> bottom-right)
        const windDir = summer ? -1 : 1;
        for (let row = 0; row < 3; row += 1) {
          const wy = h * (0.24 + row * 0.08);
          const wxStart = summer ? w * 0.82 : w * 0.16;
          const shift = playing ? ((phase * 48 + row * 28) % 64) * windDir : 0;
          const x0 = wxStart + shift * 0.4;
          const x1 = x0 + 68 * windDir;
          ctx.beginPath();
          ctx.moveTo(x0, wy);
          ctx.quadraticCurveTo((x0 + x1) * 0.5, wy - 8, x1, wy + (summer ? 4 : 14));
          ctx.strokeStyle = 'rgba(167, 243, 208, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // Rain overlay proportional to DEMO_LOCATION.rainfall.monthly[monthIdx]
      if (layers.rain) {
        const activeDrops = Math.max(6, Math.round(STATIC_DROPS.length * (0.14 + wetFactor * 0.86)));
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
        ctx.lineWidth = 1.35;
        for (let i = 0; i < activeDrops; i += 1) {
          const drop = STATIC_DROPS[i];
          const progress = playing ? (drop.v + phase * drop.speed) % 1 : drop.v;
          const dx = w * 0.16 + drop.u * w * 0.68;
          const dy = h * 0.08 + progress * h * 0.62;
          ctx.beginPath();
          ctx.moveTo(dx, dy);
          ctx.lineTo(dx - 3, dy + drop.len);
          ctx.stroke();
        }
      }

      // Crisp HUD annotations on canvas (>=12px)
      ctx.font = '600 12px var(--font-sans), system-ui, sans-serif';
      ctx.fillStyle = '#d1fae5';
      ctx.fillText(`ELEV ${DEMO_LOCATION.elevation.elevation} m · SLOPE ${DEMO_LOCATION.elevation.slopeDeg}° ${DEMO_LOCATION.elevation.aspectLabel}`, 14, 24);

      ctx.fillStyle = '#fde68a';
      const windLabel = summer
        ? `Summer wind: ${DEMO_LOCATION.climate.windFromSummer}`
        : `Winter wind: ${DEMO_LOCATION.climate.windFromWinter}`;
      ctx.fillText(`${MONTHS_SHORT[monthIdx]} · ${rainMm.toFixed(1)} mm · ${windLabel}`, 14, 43);

      // Tank readout near tank
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(`${Math.round(fillRatio * 100)}% · 10,000 L`, tankX - 28, tankY + 22);

      // North indicator top-right
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText('N (355°)', w - 68, 24);

      ctx.restore();
    };

    const tick = (now: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = now;
      const dt = Math.min(0.05, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;
      if (playing && !reducedMotion) {
        phaseRef.current += dt;
      }
      drawScene(phaseRef.current);
      if (playing && !reducedMotion) {
        rafId = requestAnimationFrame(tick);
      }
    };

    lastFrameRef.current = null;
    drawScene(phaseRef.current);
    if (playing && !reducedMotion) {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [layers, monthIdx, playing, reducedMotion]);

  const monthRain = DEMO_LOCATION.rainfall.monthly[monthIdx];
  const monthTemp = DEMO_LOCATION.climate.monthlyTemp[monthIdx];
  const summer = isSummerMonth(monthIdx);
  const tankPct = Math.round(estimatedTankFillRatio(monthIdx) * 100);

  return (
    <section className={s.root} aria-labelledby="astra-telemetry-title">
      <div className={s.header}>
        <div>
          <span className={s.eyebrow}>
            <Compass size={14} aria-hidden />
            Interactive field-study twin · {DEMO_COORDS.lat.toFixed(3)}°, {DEMO_COORDS.lon.toFixed(3)}°
          </span>
          <h2 id="astra-telemetry-title" className={s.title}>
            Highveld site telemetry &amp; water-catchment scene
          </h2>
          <p className={s.sub}>
            Scrub January to December to inspect how {DEMO_LOCATION.rainfall.annual} mm/yr rainfall, a {DEMO_LOCATION.elevation.slopeDeg}° north-facing slope at {DEMO_LOCATION.elevation.elevation} m, {ROOF_AREA_M2} m² roof catchment, and a 1:1000 contour swale behave across seasons.
          </p>
        </div>

        <button
          type="button"
          className={`${s.ctrlBtn} ${playing ? s.playBtn : ''}`}
          onClick={() => setPlaying((p) => !p)}
          aria-pressed={playing}
          aria-label={playing ? 'Pause rain and sun sweep' : 'Play rain and sun sweep'}
        >
          {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
          {playing ? 'Pause sweep' : 'Play sweep'}
        </button>
      </div>

      <div className={s.toolbar}>
        <div className={s.toggleGroup} role="group" aria-label="Telemetry overlay layers">
          <button
            type="button"
            className={`${s.ctrlBtn} ${layers.rain ? s.ctrlBtnActive : ''}`}
            aria-pressed={layers.rain}
            onClick={() => setLayers((prev) => ({ ...prev, rain: !prev.rain }))}
          >
            <CloudRain size={15} aria-hidden />
            Rain
          </button>
          <button
            type="button"
            className={`${s.ctrlBtn} ${layers.sunWind ? s.ctrlBtnActive : ''}`}
            aria-pressed={layers.sunWind}
            onClick={() => setLayers((prev) => ({ ...prev, sunWind: !prev.sunWind }))}
          >
            <Sun size={15} aria-hidden />
            Sun &amp; Wind
          </button>
          <button
            type="button"
            className={`${s.ctrlBtn} ${layers.swaleSoil ? s.ctrlBtnActive : ''}`}
            aria-pressed={layers.swaleSoil}
            onClick={() => setLayers((prev) => ({ ...prev, swaleSoil: !prev.swaleSoil }))}
          >
            <Layers size={15} aria-hidden />
            Swale &amp; Soil
          </button>
        </div>
      </div>

      <div className={s.canvasShell}>
        <canvas
          ref={canvasRef}
          className={s.canvas}
          role="img"
          aria-label={`Isometric telemetry scene for ${MONTHS_FULL[monthIdx]} showing ${monthRain.toFixed(1)} mm rainfall, ${DEMO_LOCATION.elevation.elevation} m elevation, ${DEMO_LOCATION.elevation.slopeDeg}° slope, 120 m² roof, 10,000 L tank at ${tankPct}%, and 1:1000 contour swale`}
        />
      </div>

      <div className={s.scrubberBar}>
        <div className={s.scrubberTop}>
          <label htmlFor={sliderId} className={s.scrubberLabel}>
            Month scrubber (Jan–Dec)
          </label>
          <div className={s.monthBadge} aria-live="polite">
            <span>{MONTHS_FULL[monthIdx]}</span>
            <span>·</span>
            <span>{monthRain.toFixed(1)} mm</span>
            <span>·</span>
            <span>{monthTemp.toFixed(1)} °C</span>
            <span>·</span>
            <span>{summer ? `${DEMO_LOCATION.climate.windFromSummer} summer wind` : `${DEMO_LOCATION.climate.windFromWinter} winter wind`}</span>
          </div>
        </div>

        <input
          id={sliderId}
          type="range"
          min={0}
          max={11}
          step={1}
          value={monthIdx}
          aria-label="Scrub month from January to December"
          aria-valuetext={`${MONTHS_FULL[monthIdx]}, ${monthRain.toFixed(1)} millimetres rainfall`}
          onChange={(e) => setMonthIdx(Number(e.target.value))}
          className={s.rangeInput}
        />

        <div className={s.monthTicks} aria-hidden="true">
          {MONTHS_SHORT.map((m, idx) => (
            <span key={m} className={`${s.monthTick} ${idx === monthIdx ? s.monthTickActive : ''}`}>
              {m}
            </span>
          ))}
        </div>
      </div>

      <div className={s.metricsGrid}>
        <div className={s.metricCard}>
          <div className={s.metricHead}>
            <Droplets size={14} aria-hidden />
            Annual rainfall
          </div>
          <div className={s.metricVal}>{DEMO_LOCATION.rainfall.annual} mm/yr</div>
          <div className={s.metricSub}>
            Wet {DEMO_LOCATION.rainfall.wetSeason} · Dry {DEMO_LOCATION.rainfall.drySeason}
          </div>
        </div>

        <div className={s.metricCard}>
          <div className={s.metricHead}>
            <Mountain size={14} aria-hidden />
            Terrain &amp; slope
          </div>
          <div className={s.metricVal}>{DEMO_LOCATION.elevation.elevation} m · {DEMO_LOCATION.elevation.slopeDeg}°</div>
          <div className={s.metricSub}>
            Aspect {DEMO_LOCATION.elevation.aspectLabel} · {DEMO_LOCATION.elevation.slopePct}% grade
          </div>
        </div>

        <div className={s.metricCard}>
          <div className={s.metricHead}>
            <Wind size={14} aria-hidden />
            Solar &amp; seasonal wind
          </div>
          <div className={s.metricVal}>{DEMO_LOCATION.climate.solarRadiation} kWh/m²/d</div>
          <div className={s.metricSub}>
            Wind {DEMO_LOCATION.climate.windFromSummer} (summer) / {DEMO_LOCATION.climate.windFromWinter} (winter)
          </div>
        </div>

        <div className={s.metricCard}>
          <div className={s.metricHead}>
            <Layers size={14} aria-hidden />
            Soil &amp; catchment
          </div>
          <div className={s.metricVal}>{DEMO_LOCATION.soil.textureClass} pH {DEMO_LOCATION.soil.ph}</div>
          <div className={s.metricSub}>
            {DEMO_LOCATION.soil.sand}% sand / {DEMO_LOCATION.soil.silt}% silt / {DEMO_LOCATION.soil.clay}% clay / {DEMO_LOCATION.soil.organicCarbon}% OC · {ROOF_AREA_M2} m² roof · {numberLabel(TANK_CAPACITY_L)} L tank · 1:1000 contour swale
          </div>
        </div>
      </div>
    </section>
  );
}
