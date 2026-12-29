'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { finishSketch, type MapSketchNote } from '@/lib/map-sketch';

type Point = [number, number];

export interface SketchCanvasControls {
  drawing: boolean;
  notes: MapSketchNote[];
  draft: Point[];
  onStroke: (points: Point[]) => void;
  selectedId?: string;
}

interface SketchOverlayProps {
  sketch: SketchCanvasControls;
  width: number;
  height: number;
  worldTransform: string;
  screenScale: number;
  worldFromClient: (x: number, y: number) => Point | null;
}

const MAX_PREVIEW_POINTS = 1024;
const INK = '#087A91';
const PAPER = '#FFFEFA';
const SELECTED = '#FFD36A';
const DARK = '#142418';

export default function SketchOverlay({
  sketch, width, height, worldTransform, screenScale, worldFromClient,
}: SketchOverlayProps) {
  const { drawing, notes, draft, onStroke, selectedId } = sketch;
  const pointers = useRef(new Set<number>());
  const stroke = useRef<{ pointerId: number; points: Point[] } | null>(null);
  const [ink, setInk] = useState<Point[]>([]);

  // A mode change or map zoom mid-stroke invalidates the live gesture.
  useEffect(() => {
    stroke.current = null;
    setInk([]);
  }, [drawing, worldTransform, screenScale]);

  function pointAt(e: PointerEvent<HTMLDivElement>, restrictStart = false): Point | null {
    const world = worldFromClient(e.clientX, e.clientY);
    if (!world) return null;
    const x = world[0] / width;
    const y = world[1] / height;
    if (restrictStart && (x < 0 || x > 1 || y < 0 || y > 1)) return null;
    return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
  }

  function start(e: PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!drawing || e.button !== 0) return;
    pointers.current.add(e.pointerId);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (pointers.current.size !== 1 || !e.isPrimary) {
      stroke.current = null;
      setInk([]);
      return;
    }
    const point = pointAt(e, true);
    if (!point) return;
    const points = [point];
    stroke.current = { pointerId: e.pointerId, points };
    setInk(points);
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation();
    const active = stroke.current;
    if (!drawing || active?.pointerId !== e.pointerId) return;
    const point = pointAt(e);
    if (!point) return;
    const last = active.points[active.points.length - 1];
    if (point[0] === last[0] && point[1] === last[1]) return;
    // Keep the live SVG and capture buffer small on long drags while retaining the whole stroke.
    const previous = active.points.length >= MAX_PREVIEW_POINTS
      ? active.points.filter((_, index) => index % 2 === 0 || index === active.points.length - 1)
      : active.points;
    active.points = [...previous, point];
    setInk(active.points);
  }

  function end(e: PointerEvent<HTMLDivElement>, commit: boolean) {
    e.stopPropagation();
    pointers.current.delete(e.pointerId);
    const active = stroke.current;
    if (active?.pointerId !== e.pointerId) return;
    stroke.current = null;
    setInk([]);
    if (!drawing || !commit) return;
    const last = pointAt(e);
    const points = finishSketch(last ? [...active.points, last] : active.points, width, height);
    if (points.length >= 2) onStroke(points);
  }

  function paint(points: Point[], selected = false, drafting = false) {
    const coordinates = points.map(([x, y]) => `${(x * width).toFixed(2)},${(y * height).toFixed(2)}`).join(' ');
    return (
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={coordinates} stroke={selected ? DARK : PAPER} strokeWidth={selected ? 7 : 6} vectorEffect="non-scaling-stroke" />
        <polyline points={coordinates} stroke={selected ? SELECTED : INK} strokeWidth={3} strokeDasharray={drafting ? '5 3' : undefined} vectorEffect="non-scaling-stroke" />
      </g>
    );
  }

  function paintNote(note: MapSketchNote, index: number) {
    const anchor = note.points[0];
    if (!anchor) return null;
    const selected = note.id === selectedId;
    return (
      <g key={note.id}>
        {paint(note.points, selected)}
        <g transform={`translate(${anchor[0] * width} ${anchor[1] * height}) scale(${1 / screenScale})`}>
          <circle r={10} fill={selected ? SELECTED : INK} stroke={selected ? DARK : PAPER} strokeWidth={1.5} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} fill={selected ? DARK : PAPER}>
            {index + 1}
          </text>
        </g>
      </g>
    );
  }

  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', inset: 0,
        pointerEvents: drawing ? 'auto' : 'none', touchAction: 'none', cursor: drawing ? 'crosshair' : undefined }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
      onLostPointerCapture={(e) => end(e, false)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }}>
        <g transform={worldTransform}>
          {notes.map((note, index) => note.id !== selectedId && paintNote(note, index))}
          {draft.length >= 2 && paint(draft, false, true)}
          {notes.map((note, index) => note.id === selectedId && paintNote(note, index))}
          {drawing && ink.length >= 2 && paint(ink)}
        </g>
      </svg>
    </div>
  );
}
