'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Sprout,
} from 'lucide-react';
import {
  RIVIER_UITSIG_BANKS,
  RIVIER_UITSIG_BEDS,
  RIVIER_UITSIG_FIELDS,
  RIVIER_UITSIG_LAYOUT_PROVENANCE,
} from '@/lib/rivier-uitsig-layout';
import s from './RivierBankExplorer.module.css';

type ZoomMode = 'whole-farm' | 'banks';

interface PracticeCycle {
  crop: string;
  sow: string;
  fieldNote: string;
  harvest: string;
}

const PRACTICE_CYCLES: Record<string, PracticeCycle> = {
  A01: { crop: 'Loose-leaf lettuce', sow: 'Week 1 (2 Nov) · 4 rows direct', fieldNote: 'Thin to 20 cm & check drip line moisture', harvest: 'Weeks 6–8 · est. 16 kg/bed (fictional example)' },
  A02: { crop: 'Loose-leaf lettuce', sow: 'Week 3 (16 Nov) · 4 rows relay', fieldNote: 'Apply 4 cm straw mulch between rows', harvest: 'Weeks 8–10 · est. 16 kg/bed (fictional example)' },
  A03: { crop: 'Baby spinach', sow: 'Week 1 (2 Nov) · 5 rows', fieldNote: 'Weed inter-row early & topdress compost', harvest: 'Weeks 5–9 · est. 14 kg/bed (fictional example)' },
  A04: { crop: 'Green kale', sow: 'Week 2 (9 Nov) · transplant 60 cm', fieldNote: 'Check undersides for aphid pressure', harvest: 'Weeks 8–16 · est. 19 kg/bed (fictional example)' },
  A05: { crop: 'Beetroot', sow: 'Week 2 (9 Nov) · 4 rows', fieldNote: 'Thin clusters to single vigorous seedlings', harvest: 'Weeks 10–12 · est. 24 kg/bed (fictional example)' },
  A06: { crop: 'Carrot', sow: 'Week 3 (16 Nov) · 5 fine drills', fieldNote: 'Keep seedbed evenly damp until germination', harvest: 'Weeks 11–14 · est. 26 kg/bed (fictional example)' },
  A07: { crop: 'Spring onion', sow: 'Week 4 (23 Nov) · 6 narrow rows', fieldNote: 'Hand-weed along shallow bulb line', harvest: 'Weeks 10–12 · est. 15 kg/bed (fictional example)' },
  A08: { crop: 'Dwarf bush bean', sow: 'Week 4 (23 Nov) · 3 rows', fieldNote: 'Check nodulation & soil crust after rain', harvest: 'Weeks 9–11 · est. 18 kg/bed (fictional example)' },
  B01: { crop: 'Swiss chard', sow: 'Week 2 (9 Nov) · 3 rows', fieldNote: 'Mulch path edges & inspect leaf spot', harvest: 'Weeks 8–16 · est. 22 kg/bed (fictional example)' },
  B02: { crop: 'Swiss chard', sow: 'Week 4 (23 Nov) · 3 rows relay', fieldNote: 'Side-dress compost tea after first cut', harvest: 'Weeks 10–18 · est. 22 kg/bed (fictional example)' },
  B03: { crop: 'Head cabbage', sow: 'Week 1 (2 Nov) · 2 staggered rows', fieldNote: 'Scout diamondback moth after warm spell', harvest: 'Weeks 12–14 · est. 30 kg/bed (fictional example)' },
  B04: { crop: 'Mustard greens', sow: 'Week 3 (16 Nov) · 4 rows', fieldNote: 'Cut outer leaves clean above crown', harvest: 'Weeks 6–10 · est. 15 kg/bed (fictional example)' },
  B05: { crop: 'Red onion', sow: 'Week 2 (9 Nov) · 5 set rows', fieldNote: 'Keep bulb necks clear of deep mulch', harvest: 'Weeks 16–18 · est. 25 kg/bed (fictional example)' },
  B06: { crop: 'Baby marrow', sow: 'Week 3 (16 Nov) · 1 central ridge', fieldNote: 'Check morning pollination & powdery mildew', harvest: 'Weeks 7–11 · est. 28 kg/bed (fictional example)' },
  B07: { crop: 'Turnip', sow: 'Week 4 (23 Nov) · 4 rows', fieldNote: 'Thin to 10 cm for uniform shoulder size', harvest: 'Weeks 8–10 · est. 20 kg/bed (fictional example)' },
  B08: { crop: 'Coriander & parsley', sow: 'Week 1 (2 Nov) · 5 herb strips', fieldNote: 'Pinch early flower stalks on warm days', harvest: 'Weeks 6–14 · est. 11 kg/bed (fictional example)' },
};

const TOTAL_BED_AREA_M2 = RIVIER_UITSIG_BEDS.reduce(
  (sum, bed) => sum + bed.nominalWidthM * bed.nominalLengthM,
  0,
);

type ScreenPoly = { id: string; kind: 'bed' | 'field'; pts: Array<[number, number]> };

function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export default function RivierBankExplorer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitPolysRef = useRef<ScreenPoly[]>([]);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 760, height: 420 });

  const [zoom, setZoom] = useState<ZoomMode>('banks');
  const [selectedBedId, setSelectedBedId] = useState<string>(RIVIER_UITSIG_BEDS[0].id);
  const [selectedFieldId, setSelectedFieldId] = useState<string>('V01');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const selectedBed = useMemo(
    () => RIVIER_UITSIG_BEDS.find((b) => b.id === selectedBedId) ?? RIVIER_UITSIG_BEDS[0],
    [selectedBedId],
  );
  const selectedCycle = PRACTICE_CYCLES[selectedBed.label] ?? PRACTICE_CYCLES.A01;
  const bankA = useMemo(() => RIVIER_UITSIG_BEDS.filter((b) => b.label.startsWith('A')), []);
  const bankB = useMemo(() => RIVIER_UITSIG_BEDS.filter((b) => b.label.startsWith('B')), []);

  const drawScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width: w, height: h } = sizeRef.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Astra dark-emerald backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#04100a');
    bg.addColorStop(0.55, '#091f15');
    bg.addColorStop(1, '#06150e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle isometric grid
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.06)';
    ctx.lineWidth = 1;
    for (let x = -w; x < w * 2; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h * 0.7, h);
      ctx.stroke();
    }

    // Isometric transform from real metre coordinates (east, north)
    const rawPts: Array<readonly [number, number]> = [];
    if (zoom === 'whole-farm') {
      for (const f of RIVIER_UITSIG_FIELDS) {
        for (const pt of f.outlineM) rawPts.push([pt[0], pt[1]]);
      }
    } else {
      for (const b of RIVIER_UITSIG_BANKS) {
        for (const pt of b.outlineM) rawPts.push([pt[0], pt[1]]);
      }
      for (const pt of RIVIER_UITSIG_FIELDS[3].outlineM) rawPts.push([pt[0], pt[1]]);
    }

    const iso = (east: number, north: number): [number, number] => [
      (east - north * 0.72),
      -(north * 0.64 + east * 0.24),
    ];

    const projectedRaw = rawPts.map(([e, n]) => iso(e, n));
    const minX = Math.min(...projectedRaw.map((p) => p[0]));
    const maxX = Math.max(...projectedRaw.map((p) => p[0]));
    const minY = Math.min(...projectedRaw.map((p) => p[1]));
    const maxY = Math.max(...projectedRaw.map((p) => p[1]));

    const padX = 40;
    const padTop = 48;
    const padBottom = 36;
    const scale = Math.min(
      (w - padX * 2) / Math.max(1, maxX - minX),
      (h - padTop - padBottom) / Math.max(1, maxY - minY),
    );
    const offsetX = (w - (maxX - minX) * scale) * 0.5 - minX * scale;
    const offsetY = padTop + (h - padTop - padBottom - (maxY - minY) * scale) * 0.5 - minY * scale;

    const toScreen = ([east, north]: readonly [number, number]): [number, number] => {
      const [ix, iy] = iso(east, north);
      return [ix * scale + offsetX, iy * scale + offsetY];
    };

    const polys: ScreenPoly[] = [];

    // Draw the fields (all 4 in whole-farm mode; V01 context in banks mode)
    const fieldsToDraw = zoom === 'whole-farm'
      ? RIVIER_UITSIG_FIELDS
      : RIVIER_UITSIG_FIELDS.filter((f) => f.id === 'V01');

    for (const field of fieldsToDraw) {
      const pts = field.outlineM.map(toScreen);
      const isActiveField = field.id === selectedFieldId;
      const isHovered = hoveredId === field.id;

      // Extrusion edge
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py + 7);
        else ctx.lineTo(px, py + 7);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(4, 24, 15, 0.85)';
      ctx.fill();

      // Top face
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = field.id === 'V01'
        ? 'rgba(16, 185, 129, 0.16)'
        : isActiveField || isHovered
          ? 'rgba(52, 211, 153, 0.18)'
          : 'rgba(15, 58, 38, 0.62)';
      ctx.fill();
      ctx.strokeStyle = isActiveField ? '#fbbf24' : field.id === 'V01' ? '#34d399' : 'rgba(110, 231, 183, 0.48)';
      ctx.lineWidth = isActiveField ? 2.2 : 1.3;
      ctx.stroke();

      // Field label
      const cx = pts.slice(0, -1).reduce((s0, p) => s0 + p[0], 0) / Math.max(1, pts.length - 1);
      const cy = pts.slice(0, -1).reduce((s0, p) => s0 + p[1], 0) / Math.max(1, pts.length - 1);
      if (zoom === 'whole-farm') {
        ctx.font = '600 12px var(--font-sans), system-ui, sans-serif';
        ctx.fillStyle = isActiveField ? '#fde68a' : '#ecfdf5';
        const label = `${field.id} (${field.approximateAreaHa} ha)`;
        ctx.fillText(label, cx - ctx.measureText(label).width * 0.5, cy);
      }

      if (zoom === 'whole-farm') {
        polys.push({ id: field.id, kind: 'field', pts: pts.slice(0, -1) });
      }
    }

    // Draw Banks A & B enclosures
    for (const bank of RIVIER_UITSIG_BANKS) {
      const pts = bank.outlineM.map(toScreen);
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(6, 78, 59, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.52)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      if (zoom === 'banks') {
        const topPt = pts.reduce((best, p) => (p[1] < best[1] ? p : best), pts[0]);
        ctx.font = '700 12px var(--font-sans), system-ui, sans-serif';
        ctx.fillStyle = '#6ee7b7';
        ctx.fillText(`Bank ${bank.id} (8 beds)`, topPt[0] - 24, topPt[1] - 8);
      }
    }

    // Draw all 16 beds (A01..A08, B01..B08)
    for (const bed of RIVIER_UITSIG_BEDS) {
      const pts = bed.outlineM.map(toScreen);
      const isSelected = bed.id === selectedBedId;
      const isHovered = bed.id === hoveredId;

      if (zoom === 'banks') {
        // Subtle 3D raised bed plinth
        ctx.beginPath();
        pts.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px, py + 4);
          else ctx.lineTo(px, py + 4);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(2, 16, 10, 0.85)';
        ctx.fill();
      }

      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();

      if (isSelected) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
      } else if (isHovered) {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
        ctx.strokeStyle = '#ecfdf5';
        ctx.lineWidth = 1.6;
      } else {
        ctx.fillStyle = bed.label.startsWith('A')
          ? 'rgba(16, 185, 129, 0.48)'
          : 'rgba(52, 211, 153, 0.36)';
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.75)';
        ctx.lineWidth = 1;
      }
      ctx.fill();
      ctx.stroke();

      if (zoom === 'banks') {
        const ring = pts.slice(0, -1);
        const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
        const cy = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
        if (isSelected || bed.label === 'A01' || bed.label === 'A08' || bed.label === 'B01' || bed.label === 'B08') {
          ctx.font = '700 12px var(--font-sans), system-ui, sans-serif';
          ctx.fillStyle = isSelected ? '#fde68a' : '#ecfdf5';
          ctx.fillText(bed.label, cx - 12, cy + 4);
        }
      }

      polys.push({ id: bed.id, kind: 'bed', pts: pts.slice(0, -1) });
    }

    hitPolysRef.current = polys;

    // HUD top-left legend
    ctx.font = '600 12px var(--font-sans), system-ui, sans-serif';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(
      zoom === 'whole-farm'
        ? 'Whole farm · F01 (1.04 ha), F02 (1.36 ha), F03 (1.242 ha), V01 (0.846 ha)'
        : `Vegetable area V01 · 16 beds (${TOTAL_BED_AREA_M2.toFixed(1)} m²) · Click any bed`,
      14,
      24,
    );

    ctx.restore();
  }, [hoveredId, selectedBedId, selectedFieldId, zoom]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const updateSize = () => {
      const width = Math.max(300, Math.round(parent.clientWidth));
      const height = Math.round(Math.max(270, Math.min(440, width * 0.56)));
      sizeRef.current = { width, height };
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      drawScene();
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [drawScene]);

  const resolveHit = (clientX: number, clientY: number): ScreenPoly | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // Check beds before fields so beds inside V01 win
    const ordered = [
      ...hitPolysRef.current.filter((p) => p.kind === 'bed'),
      ...hitPolysRef.current.filter((p) => p.kind === 'field'),
    ];
    return ordered.find((p) => pointInPolygon(x, y, p.pts)) ?? null;
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = resolveHit(event.clientX, event.clientY);
    if (!hit) return;
    if (hit.kind === 'bed') {
      setSelectedBedId(hit.id);
      setSelectedFieldId('V01');
      if (zoom === 'whole-farm') setZoom('banks');
    } else {
      setSelectedFieldId(hit.id);
      if (hit.id === 'V01') setZoom('banks');
    }
  };

  const handleCanvasMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = resolveHit(event.clientX, event.clientY);
    setHoveredId(hit ? hit.id : null);
  };

  const activeField = RIVIER_UITSIG_FIELDS.find((f) => f.id === selectedFieldId) ?? RIVIER_UITSIG_FIELDS[3];

  return (
    <section className={s.root} aria-labelledby="rivier-explorer-title">
      <div className={s.header}>
        <div>
          <span className={s.eyebrow}>
            <MapPin size={14} aria-hidden />
            Interactive spatial twin · {RIVIER_UITSIG_LAYOUT_PROVENANCE.imageryDate}
          </span>
          <h2 id="rivier-explorer-title" className={s.title}>
            Rivier Uitsig field &amp; 16-bed explorer
          </h2>
          <p className={s.sub}>
            Switch between the four traced fields and the sixteen {selectedBed.nominalWidthM} m × {selectedBed.nominalLengthM} m beds in Banks A &amp; B ({TOTAL_BED_AREA_M2.toFixed(1)} m² total). Click a bed on the canvas or choose one below.
          </p>
        </div>

        <div className={s.zoomGroup} role="group" aria-label="Spatial zoom level">
          <button
            type="button"
            className={`${s.zoomBtn} ${zoom === 'whole-farm' ? s.zoomBtnActive : ''}`}
            aria-pressed={zoom === 'whole-farm'}
            onClick={() => setZoom('whole-farm')}
          >
            <Minimize2 size={15} aria-hidden />
            Whole farm 4 fields
          </button>
          <button
            type="button"
            className={`${s.zoomBtn} ${zoom === 'banks' ? s.zoomBtnActive : ''}`}
            aria-pressed={zoom === 'banks'}
            onClick={() => setZoom('banks')}
          >
            <Maximize2 size={15} aria-hidden />
            Bank A &amp; B 16 beds
          </button>
        </div>
      </div>

      <div className={s.fieldChips} aria-label="Rivier Uitsig traced fields">
        {RIVIER_UITSIG_FIELDS.map((field) => (
          <span
            key={field.id}
            className={`${s.fieldChip} ${field.id === activeField.id ? s.fieldChipHighlight : ''}`}
          >
            <Layers size={13} aria-hidden />
            {field.id === 'V01' ? 'V01 Vegetable area' : field.id}: {field.approximateAreaHa} ha
          </span>
        ))}
      </div>

      <div className={s.canvasShell}>
        <canvas
          ref={canvasRef}
          className={s.canvas}
          style={{ cursor: hoveredId ? 'pointer' : 'default' }}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMove}
          onMouseLeave={() => setHoveredId(null)}
          role="img"
          aria-label={`Interactive isometric spatial map of Rivier Uitsig showing ${zoom === 'whole-farm' ? 'four fields F01, F02, F03 and V01' : 'Bank A and Bank B with 16 beds A01 to B08'}. Currently selected bed: ${selectedBed.label}.`}
        />
      </div>

      <div className={s.bankSelector}>
        <div className={s.bankGroup} role="group" aria-label="Bank A beds A01 to A08">
          <span className={s.bankLabel}>Bank A · 8 beds (230.4 m²)</span>
          <div className={s.bedGrid}>
            {bankA.map((bed) => (
              <button
                key={bed.id}
                type="button"
                className={`${s.bedBtn} ${bed.id === selectedBed.id ? s.bedBtnActive : ''}`}
                aria-pressed={bed.id === selectedBed.id}
                onClick={() => {
                  setSelectedBedId(bed.id);
                  setSelectedFieldId('V01');
                }}
              >
                {bed.label}
              </button>
            ))}
          </div>
        </div>

        <div className={s.bankGroup} role="group" aria-label="Bank B beds B01 to B08">
          <span className={s.bankLabel}>Bank B · 8 beds (230.4 m²)</span>
          <div className={s.bedGrid}>
            {bankB.map((bed) => (
              <button
                key={bed.id}
                type="button"
                className={`${s.bedBtn} ${bed.id === selectedBed.id ? s.bedBtnActive : ''}`}
                aria-pressed={bed.id === selectedBed.id}
                onClick={() => {
                  setSelectedBedId(bed.id);
                  setSelectedFieldId('V01');
                }}
              >
                {bed.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={s.inspector} aria-live="polite">
        <div className={s.inspectorTop}>
          <div>
            <h3 className={s.inspectorTitle}>
              Bed {selectedBed.label} · {selectedCycle.crop}
            </h3>
            <p className={s.disclaimer}>
              Measured footprint: {selectedBed.nominalWidthM} m × {selectedBed.nominalLengthM} m = {(selectedBed.nominalWidthM * selectedBed.nominalLengthM).toFixed(1)} m² (of {RIVIER_UITSIG_BEDS.length} × 28.8 m² = {TOTAL_BED_AREA_M2.toFixed(1)} m² across Banks A &amp; B)
            </p>
          </div>
          <span className={s.practiceBadge}>
            <Sprout size={14} aria-hidden />
            Fictional practice example
          </span>
        </div>

        <div className={s.cycleGrid}>
          <div className={s.cycleStep}>
            <span className={s.stepHead}>
              <Calendar size={14} aria-hidden />
              1. Sow
            </span>
            <span className={s.stepText}>{selectedCycle.sow}</span>
          </div>
          <div className={s.cycleStep}>
            <span className={s.stepHead}>
              <ClipboardList size={14} aria-hidden />
              2. Field note
            </span>
            <span className={s.stepText}>{selectedCycle.fieldNote}</span>
          </div>
          <div className={s.cycleStep}>
            <span className={s.stepHead}>
              <Sprout size={14} aria-hidden />
              3. Harvest
            </span>
            <span className={s.stepText}>{selectedCycle.harvest}</span>
          </div>
        </div>

        <p className={s.disclaimer}>
          Fictional practice example: sowing dates, field notes and yield figures illustrate the planner workflow only. Actual farm production and sales are unknown.
        </p>
      </div>
    </section>
  );
}
