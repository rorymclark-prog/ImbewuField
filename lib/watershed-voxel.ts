export const GRID_SIZE = 20;
export const MIN_ELEVATION = 1;
export const MAX_ELEVATION = 13;
export const MAX_UNDO = 20;

export type WatershedLevelId = 'storm' | 'frost' | 'drought' | 'sandbox';
export type WeatherMode = 'sun' | 'rain' | 'frost' | 'wind';
export type GroundCover = 'bare' | 'crust' | 'mulch' | 'meadow';
export type VoxelFeature =
  | 'none'
  | 'swale'
  | 'gabion'
  | 'windbreak'
  | 'guild'
  | 'banana'
  | 'veggie'
  | 'homestead';

export type WatershedToolId =
  | 'swale'
  | 'gabion'
  | 'mulch'
  | 'windbreak'
  | 'guild'
  | 'banana'
  | 'veggie'
  | 'earth';

export interface VoxelCell {
  x: number;
  z: number;
  elevation: number;
  bedrock: number;
  cover: GroundCover;
  feature: VoxelFeature;
  stage: 0 | 1 | 2 | 3;
  water: number;
  moisture: number;
  frost: number;
  shelter: number;
  erosion: number;
  popTick: number;
}

export interface WatershedSnapshot {
  cells: VoxelCell[];
  capturedRain: number;
  escapedRunoff: number;
  soilSavedKg: number;
}

export interface WatershedMetrics {
  waterHarvestPct: number;
  soilHealthPct: number;
  shelterPct: number;
  biodiversityPct: number;
  restorationScore: number;
  avgMoisturePct: number;
  basinFrostPct: number;
  bees: number;
  birds: number;
  frogs: number;
}

export interface WatershedState {
  levelId: WatershedLevelId;
  weather: WeatherMode;
  tick: number;
  editSeq: number;
  actionCount: number;
  capturedRain: number;
  escapedRunoff: number;
  soilSavedKg: number;
  cells: VoxelCell[];
  metrics: WatershedMetrics;
  undoStack: WatershedSnapshot[];
}

export interface ApplyToolOptions {
  contourLock?: boolean;
}

export interface ApplyToolResult {
  state: WatershedState;
  changedIndices: number[];
  primaryFeature: WatershedToolId;
}

export function cellIndex(x: number, z: number): number {
  return z * GRID_SIZE + x;
}

export function inBounds(x: number, z: number): boolean {
  return x >= 0 && x < GRID_SIZE && z >= 0 && z < GRID_SIZE;
}

function cloneCell(c: VoxelCell): VoxelCell {
  return { ...c };
}

function cloneCells(cells: readonly VoxelCell[]): VoxelCell[] {
  return cells.map(cloneCell);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function makeCell(x: number, z: number, elevation: number, bedrock = 1): VoxelCell {
  const elev = clamp(Math.round(elevation), MIN_ELEVATION, MAX_ELEVATION);
  return {
    x,
    z,
    elevation: elev,
    bedrock: clamp(Math.round(bedrock), 1, Math.min(elev, 4)),
    cover: 'bare',
    feature: 'none',
    stage: 0,
    water: 0,
    moisture: 0.14,
    frost: 0,
    shelter: 0,
    erosion: 0,
    popTick: 0,
  };
}

function pushUndo(state: WatershedState): WatershedSnapshot[] {
  const snap: WatershedSnapshot = {
    cells: cloneCells(state.cells),
    capturedRain: state.capturedRain,
    escapedRunoff: state.escapedRunoff,
    soilSavedKg: state.soilSavedKg,
  };
  const next = [...state.undoStack, snap];
  return next.length > MAX_UNDO ? next.slice(next.length - MAX_UNDO) : next;
}

export function computeShelterField(cells: VoxelCell[]): void {
  for (let i = 0; i < cells.length; i++) {
    cells[i].shelter = 0;
  }
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const src = cells[cellIndex(x, z)];
      let reach = 0;
      let peak = 0;
      if (src.feature === 'windbreak') {
        reach = 8;
        peak = 0.55 + src.stage * 0.15;
      } else if (src.feature === 'guild') {
        reach = 4;
        peak = 0.25 + src.stage * 0.12;
      } else if (src.feature === 'homestead') {
        reach = 3;
        peak = 0.45;
      }
      if (reach === 0) continue;

      for (let dz = 1; dz <= reach; dz++) {
        const nz = z + dz;
        if (nz >= GRID_SIZE) break;
        const falloff = 1 - (dz - 1) / reach;
        const latSpan = dz <= 2 ? 1 : 2;
        for (let dx = -latSpan; dx <= latSpan; dx++) {
          const nx = x + dx;
          if (!inBounds(nx, nz)) continue;
          const lateralWeight = dx === 0 ? 1 : Math.abs(dx) === 1 ? 0.72 : 0.4;
          const contrib = clamp(peak * falloff * lateralWeight, 0, 1);
          const dst = cells[cellIndex(nx, nz)];
          if (contrib > dst.shelter) dst.shelter = contrib;
        }
      }
    }
  }
}

export function computeMetrics(
  cells: readonly VoxelCell[],
  levelId: WatershedLevelId,
  capturedRain: number,
  escapedRunoff: number,
): WatershedMetrics {
  let swales = 0;
  let gabions = 0;
  let mulchedOrMeadow = 0;
  let eroded = 0;
  let waterStored = 0;
  let moistureSum = 0;
  let shelterSum = 0;
  let livingCount = 0;
  let matureCount = 0;
  let treeCount = 0;
  let cropCount = 0;
  let frogPondCount = 0;
  let frostExposedCrops = 0;
  let frostSum = 0;

  for (const c of cells) {
    if (c.feature === 'swale') swales++;
    if (c.feature === 'gabion') gabions++;
    if (c.cover === 'mulch' || c.cover === 'meadow') mulchedOrMeadow++;
    if (c.erosion > 0.35) eroded++;
    waterStored += c.water;
    moistureSum += c.moisture;
    shelterSum += c.shelter;
    frostSum += c.frost;

    if (
      c.feature === 'windbreak' ||
      c.feature === 'guild' ||
      c.feature === 'banana' ||
      c.feature === 'veggie'
    ) {
      livingCount++;
      if (c.stage >= 2) matureCount++;
      if (c.feature === 'windbreak' || c.feature === 'guild') treeCount++;
      if (c.feature === 'banana' || c.feature === 'veggie' || c.feature === 'guild') cropCount++;
      if (c.frost > 0.45 && (c.feature === 'banana' || c.feature === 'veggie')) {
        frostExposedCrops++;
      }
    }
    if ((c.feature === 'swale' || c.feature === 'gabion') && (c.water > 0.08 || c.moisture > 0.62)) {
      frogPondCount++;
    }
  }

  const n = cells.length || 1;
  const avgMoisture = moistureSum / n;
  const avgFrost = frostSum / n;

  const totalFlow = capturedRain + escapedRunoff;
  const retentionRatio = totalFlow > 0.5 ? capturedRain / totalFlow : clamp((swales * 2 + gabions * 3) / 24, 0, 1);
  const structureScore = clamp(swales * 2.3 + gabions * 4.0 + (mulchedOrMeadow / n) * 34 + avgMoisture * 18, 0, 100);
  const waterHarvestPct = Math.round(clamp(structureScore * 0.65 + retentionRatio * 35, 0, 100));

  const coverRatio = mulchedOrMeadow / n;
  const severeEroded = cells.filter((c) => c.erosion > 0.55).length;
  const erosionPenalty = clamp((severeEroded / n) * 85, 0, 28);
  const soilHealthPct = Math.round(
    clamp(
      coverRatio * 88 +
        avgMoisture * 52 +
        (swales * 0.45 + gabions * 0.9) -
        erosionPenalty +
        (levelId === 'drought' ? gabions * 1.5 : 0),
      0,
      100,
    ),
  );

  const avgShelter = shelterSum / n;
  const rawShelter = clamp(avgShelter * 235 + treeCount * 1.3 - frostExposedCrops * 6, 0, 100);
  const shelterPct = Math.round(rawShelter);

  const bees = Math.floor(cropCount * 0.7 + matureCount * 0.8 + (mulchedOrMeadow > 80 ? 4 : 0));
  const birds = Math.floor(treeCount * 0.45 + matureCount * 0.4);
  const frogs = Math.floor(frogPondCount * 0.65);

  const speciesVariety =
    (swales > 0 ? 1 : 0) +
    (gabions > 0 ? 1 : 0) +
    (treeCount > 0 ? 1 : 0) +
    (cropCount > 0 ? 1 : 0) +
    (mulchedOrMeadow >= 25 ? 1 : 0);

  const biodiversityPct = Math.round(
    clamp(livingCount * 1.45 + matureCount * 1.15 + speciesVariety * 8 + coverRatio * 24, 0, 100),
  );

  let restorationScore =
    waterHarvestPct * 0.30 +
    soilHealthPct * 0.28 +
    shelterPct * 0.20 +
    biodiversityPct * 0.22;

  if (levelId === 'frost') {
    restorationScore = clamp(restorationScore - frostExposedCrops * 3.5, 0, 100);
  }

  return {
    waterHarvestPct,
    soilHealthPct,
    shelterPct,
    biodiversityPct,
    restorationScore: Math.round(clamp(restorationScore, 0, 100)),
    avgMoisturePct: Math.round(clamp(avgMoisture * 100, 0, 100)),
    basinFrostPct: Math.round(clamp(avgFrost * 100, 0, 100)),
    bees,
    birds,
    frogs,
  };
}

function buildStormScenario(): VoxelCell[] {
  const cells: VoxelCell[] = [];
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      // Ridge at z=0..2 drops toward z=19 with a subtle amphitheater fold
      const slope = Math.round(12 - (z / (GRID_SIZE - 1)) * 9.5 + Math.cos((x - 9.5) * 0.22) * 0.6);
      let elev = clamp(slope, 2, 12);
      const distGully = Math.abs(x - (9.3 + Math.sin(z * 0.35) * 0.7));
      const inGully = z >= 3 && z <= 16 && distGully < 1.35;
      if (inGully) {
        elev = Math.max(2, elev - 2);
      }
      const c = makeCell(x, z, elev, inGully ? 1 : 2);
      c.cover = z <= 2 || inGully || x % 3 === 0 ? 'crust' : 'bare';
      c.moisture = inGully ? 0.08 : 0.12;
      c.erosion = inGully ? 0.85 : z < 10 ? 0.38 : 0.2;
      if (x === 14 && z === 15) {
        c.feature = 'homestead';
        c.cover = 'bare';
        c.elevation = clamp(slope, 3, 5);
        c.erosion = 0;
      }
      cells.push(c);
    }
  }
  return cells;
}

function buildFrostScenario(): VoxelCell[] {
  const cells: VoxelCell[] = [];
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      let elev: number;
      if (z <= 5) {
        elev = Math.round(12 - z * 1.15);
      } else if (z <= 13) {
        // Gentle cold-air bowl
        elev = 5;
      } else if (z <= 15) {
        // Raised earthen lip trapping cold katabatic air until breached
        elev = 7;
      } else {
        elev = Math.max(2, 5 - (z - 15));
      }
      const c = makeCell(x, z, elev, 2);
      c.cover = z >= 6 && z <= 13 ? 'bare' : 'crust';
      c.moisture = z >= 6 && z <= 13 ? 0.28 : 0.14;
      c.erosion = z <= 5 ? 0.35 : 0.12;
      // Cold pocket initially pools behind the z=14..15 berm
      c.frost = z >= 7 && z <= 13 ? 0.62 : z <= 5 ? 0.32 : 0.12;

      if (x === 5 && z === 10) {
        c.feature = 'homestead';
        c.frost = 0.25;
      } else if ((x === 9 || x === 11) && z === 11) {
        // Two struggling frost-nipped seedling beds waiting for protection & drainage
        c.feature = 'veggie';
        c.stage = 1;
        c.cover = 'bare';
        c.frost = 0.65;
      }
      cells.push(c);
    }
  }
  return cells;
}

function buildDroughtScenario(): VoxelCell[] {
  const cells: VoxelCell[] = [];
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const base = Math.round(11 - (z / (GRID_SIZE - 1)) * 8 + Math.sin(x * 0.35) * 0.5);
      const inWadi = z >= 2 && z <= 17 && Math.abs(x - 10) <= 1.1;
      const elev = clamp(inWadi ? Math.max(2, base - 2) : base, 2, 12);
      const c = makeCell(x, z, elev, inWadi ? 1 : 2);
      c.cover = inWadi ? 'bare' : 'crust';
      c.moisture = inWadi ? 0.11 : 0.07;
      c.erosion = inWadi ? 0.72 : 0.3;
      if (x === 4 && z === 14) {
        c.feature = 'homestead';
        c.erosion = 0;
      }
      cells.push(c);
    }
  }
  return cells;
}

function buildSandboxScenario(): VoxelCell[] {
  const cells: VoxelCell[] = [];
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const hill = Math.round(9 - (z / (GRID_SIZE - 1)) * 6 + Math.cos((x - 5) * 0.28) * 1.1);
      const inStream = Math.abs(x - (13 + Math.sin(z * 0.3) * 1.4)) < 1.25;
      const elev = clamp(inStream ? Math.max(2, hill - 2) : hill, 2, 11);
      const c = makeCell(x, z, elev, 2);
      c.cover = inStream ? 'meadow' : z < 6 ? 'crust' : 'bare';
      c.moisture = inStream ? 0.68 : 0.24;
      c.water = inStream ? 0.35 : 0;
      c.erosion = z < 6 ? 0.25 : 0.05;
      if (x === 4 && z === 13) {
        c.feature = 'homestead';
        c.cover = 'meadow';
        c.erosion = 0;
      }
      cells.push(c);
    }
  }
  return cells;
}

export function createWatershedState(levelId: WatershedLevelId = 'storm'): WatershedState {
  const cells =
    levelId === 'frost'
      ? buildFrostScenario()
      : levelId === 'drought'
        ? buildDroughtScenario()
        : levelId === 'sandbox'
          ? buildSandboxScenario()
          : buildStormScenario();

  computeShelterField(cells);
  const weather: WeatherMode =
    levelId === 'frost' ? 'frost' : levelId === 'drought' ? 'wind' : 'sun';
  const state: WatershedState = {
    levelId,
    weather,
    tick: 0,
    editSeq: 0,
    actionCount: 0,
    capturedRain: 0,
    escapedRunoff: 0,
    soilSavedKg: 0,
    cells,
    metrics: computeMetrics(cells, levelId, 0, 0),
    undoStack: [],
  };
  return state;
}

export function setWeatherMode(state: WatershedState, weather: WeatherMode): WatershedState {
  return { ...state, weather };
}

export function undoWatershed(state: WatershedState): WatershedState {
  if (state.undoStack.length === 0) return state;
  const prev = state.undoStack[state.undoStack.length - 1];
  const cells = cloneCells(prev.cells);
  computeShelterField(cells);
  return {
    ...state,
    cells,
    capturedRain: prev.capturedRain,
    escapedRunoff: prev.escapedRunoff,
    soilSavedKg: prev.soilSavedKg,
    actionCount: Math.max(0, state.actionCount - 1),
    undoStack: state.undoStack.slice(0, -1),
    metrics: computeMetrics(cells, state.levelId, prev.capturedRain, prev.escapedRunoff),
  };
}

function findContourNeighbors(cells: readonly VoxelCell[], startX: number, startZ: number, limit = 9): number[] {
  const startIdx = cellIndex(startX, startZ);
  const targetElev = cells[startIdx].elevation;
  const visited = new Set<number>([startIdx]);
  const queue: Array<[number, number]> = [[startX, startZ]];
  const result: number[] = [startIdx];

  while (queue.length > 0 && result.length < limit) {
    const [cx, cz] = queue.shift()!;
    // Prioritize sideways (east/west) expansion along contours first
    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz)) continue;
      const nIdx = cellIndex(nx, nz);
      if (visited.has(nIdx)) continue;
      visited.add(nIdx);
      const cell = cells[nIdx];
      if (cell.feature === 'homestead') continue;
      if (Math.abs(cell.elevation - targetElev) === 0) {
        result.push(nIdx);
        queue.push([nx, nz]);
        if (result.length >= limit) break;
      }
    }
  }
  return result;
}

export function applyTool(
  state: WatershedState,
  x: number,
  z: number,
  tool: WatershedToolId,
  options: ApplyToolOptions = {},
): ApplyToolResult {
  if (!inBounds(x, z)) {
    return { state, changedIndices: [], primaryFeature: tool };
  }
  const idx = cellIndex(x, z);
  const target = state.cells[idx];
  if (target.feature === 'homestead') {
    return { state, changedIndices: [], primaryFeature: tool };
  }

  const nextEditSeq = state.editSeq + 1;
  const cells = cloneCells(state.cells);
  const changedIndices: number[] = [];
  let savedKgBonus = 0;

  if (tool === 'swale') {
    const traceIndices = options.contourLock ? findContourNeighbors(cells, x, z, 9) : [idx];
    for (const tIdx of traceIndices) {
      const c = cells[tIdx];
      if (c.feature === 'homestead') continue;
      if (c.elevation > c.bedrock) {
        c.elevation = Math.max(c.bedrock, c.elevation - 1);
      }
      c.feature = 'swale';
      c.cover = 'mulch';
      c.erosion = Math.max(0, c.erosion - 0.65);
      c.moisture = clamp(c.moisture + 0.14, 0, 1);
      c.popTick = nextEditSeq;
      changedIndices.push(tIdx);
      savedKgBonus += 18;

      // Mulch the immediate downslope berm
      if (inBounds(c.x, c.z + 1)) {
        const down = cells[cellIndex(c.x, c.z + 1)];
        if (down.feature === 'none' && (down.cover === 'bare' || down.cover === 'crust')) {
          down.cover = 'mulch';
          down.erosion = Math.max(0, down.erosion - 0.3);
        }
      }
    }
  } else if (tool === 'gabion') {
    const c = cells[idx];
    c.feature = 'gabion';
    c.cover = 'mulch';
    c.erosion = 0;
    c.moisture = clamp(c.moisture + 0.22, 0, 1);
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 45;
  } else if (tool === 'mulch') {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const nz = z + dz;
        if (!inBounds(nx, nz)) continue;
        const nIdx = cellIndex(nx, nz);
        const c = cells[nIdx];
        if (c.feature === 'homestead') continue;
        if (c.cover !== 'meadow') {
          c.cover = 'mulch';
        }
        c.erosion = Math.max(0, c.erosion - 0.55);
        c.moisture = clamp(c.moisture + 0.08, 0, 1);
        c.popTick = nextEditSeq;
        changedIndices.push(nIdx);
        savedKgBonus += 8;
      }
    }
  } else if (tool === 'windbreak') {
    const c = cells[idx];
    c.feature = 'windbreak';
    c.stage = 2;
    c.cover = c.cover === 'bare' || c.cover === 'crust' ? 'mulch' : c.cover;
    c.erosion = Math.max(0, c.erosion - 0.45);
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 14;
  } else if (tool === 'guild') {
    const c = cells[idx];
    c.feature = 'guild';
    c.stage = c.moisture >= 0.45 ? 2 : 1;
    c.cover = c.cover === 'bare' || c.cover === 'crust' ? 'mulch' : c.cover;
    c.erosion = Math.max(0, c.erosion - 0.4);
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 12;
  } else if (tool === 'banana') {
    const c = cells[idx];
    c.feature = 'banana';
    c.stage = c.moisture >= 0.45 ? 2 : 1;
    c.cover = 'mulch';
    c.moisture = clamp(c.moisture + 0.12, 0, 1);
    c.erosion = Math.max(0, c.erosion - 0.45);
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 16;
  } else if (tool === 'veggie') {
    const c = cells[idx];
    c.feature = 'veggie';
    c.stage = c.moisture >= 0.35 ? 2 : 1;
    c.cover = 'mulch';
    c.erosion = Math.max(0, c.erosion - 0.4);
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 10;
  } else if (tool === 'earth') {
    const c = cells[idx];
    if (c.feature !== 'none') {
      c.feature = 'none';
      c.stage = 0;
    } else {
      c.elevation = clamp(c.elevation + 1, MIN_ELEVATION, MAX_ELEVATION);
      c.erosion = Math.max(0, c.erosion - 0.35);
    }
    c.popTick = nextEditSeq;
    changedIndices.push(idx);
    savedKgBonus = 15;
  }

  if (changedIndices.length === 0) {
    return { state, changedIndices: [], primaryFeature: tool };
  }

  const undoStack = pushUndo(state);
  computeShelterField(cells);
  const soilSavedKg = state.soilSavedKg + savedKgBonus;
  const metrics = computeMetrics(cells, state.levelId, state.capturedRain, state.escapedRunoff);

  return {
    changedIndices,
    primaryFeature: tool,
    state: {
      ...state,
      cells,
      editSeq: nextEditSeq,
      actionCount: state.actionCount + 1,
      soilSavedKg,
      metrics,
      undoStack,
    },
  };
}

export function stepWatershed(state: WatershedState, dt = 0.25): WatershedState {
  const stepDt = clamp(dt, 0.05, 0.5);
  const cells = cloneCells(state.cells);
  const n = cells.length;
  const nextWater = new Float32Array(n);
  const nextFrost = new Float32Array(n);
  const nextMoisture = new Float32Array(n);

  let capturedRain = state.capturedRain;
  let escapedRunoff = state.escapedRunoff;
  let soilSavedKg = state.soilSavedKg;

  const isRain = state.weather === 'rain';
  const isFrost = state.weather === 'frost';
  const isWind = state.weather === 'wind';
  const droughtEvapScale = state.levelId === 'drought' ? 2.2 : 1.0;

  // 1. Weather inputs + infiltration + subsurface retention
  for (let i = 0; i < n; i++) {
    const c = cells[i];
    let w = c.water;

    if (isRain) {
      w += 0.24 * stepDt * 3.0;
    }

    // Infiltration depends strongly on cover & swale/gabion features
    let infilRate =
      c.cover === 'crust' ? 0.015 : c.cover === 'bare' ? 0.045 : c.cover === 'mulch' ? 0.42 : 0.48;
    if (c.feature === 'swale' || c.feature === 'banana') infilRate += 0.44;
    if (c.feature === 'gabion') infilRate += 0.36;

    const absorbed = Math.min(w, infilRate * stepDt * 1.55);
    w -= absorbed;
    let moist = c.moisture + absorbed * 0.85;
    if (c.feature === 'swale' || c.feature === 'gabion') {
      capturedRain += absorbed * 18;
    } else if (c.cover === 'mulch' || c.cover === 'meadow') {
      capturedRain += absorbed * 11;
    } else {
      escapedRunoff += w * 0.08;
    }

    // Evaporation
    const evapShield =
      (1 - c.shelter * 0.52) *
      (c.cover === 'mulch' ? 0.38 : c.cover === 'meadow' ? 0.45 : 1.0) *
      (c.feature === 'gabion' ? 0.15 : 1.0);
    const surfaceEvap =
      (isRain ? 0.01 : isWind ? 0.16 : state.weather === 'sun' ? 0.09 : 0.02) *
      droughtEvapScale *
      stepDt;
    w = Math.max(0, w - surfaceEvap * (c.feature === 'gabion' ? 0.12 : 0.75));

    const soilEvap =
      (isRain ? 0.003 : isWind ? 0.055 : state.weather === 'sun' ? 0.032 : 0.008) *
      droughtEvapScale *
      evapShield *
      stepDt;
    moist = clamp(moist - soilEvap, 0.04, 1);

    nextWater[i] = w;
    nextMoisture[i] = moist;

    // Katabatic frost generation on exposed high ridges
    let fr = c.frost;
    if (isFrost) {
      if (c.elevation >= 8) {
        fr = clamp(fr + 0.28 * stepDt * 2.4 * (1 - c.shelter * 0.55), 0, 1);
      }
      // Shelterbelt canopy slightly warms microclimate beneath/leeward
      fr = Math.max(0, fr - c.shelter * 0.12 * stepDt);
    } else {
      fr = Math.max(0, fr - 0.35 * stepDt);
    }
    nextFrost[i] = fr;
  }

  // 2. Shallow-water routing & erosion (4-neighbor steepest head gradient)
  const deltaWater = new Float32Array(n);
  const deltaFrost = new Float32Array(n);

  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const idx = cellIndex(x, z);
      const c = cells[idx];
      const w = nextWater[idx];

      // Surface water flow
      if (w > 0.008) {
        const selfHead = c.elevation + w;
        const dirs: Array<[number, number]> = [
          [0, 1],
          [-1, 0],
          [1, 0],
          [0, -1],
        ];
        const lower: Array<{ idx: number; diff: number }> = [];
        let diffSum = 0;
        let drainsOut = false;

        for (const [dx, dz] of dirs) {
          const nx = x + dx;
          const nz = z + dz;
          if (!inBounds(nx, nz)) {
            if (nz >= GRID_SIZE) drainsOut = true;
            continue;
          }
          const nIdx = cellIndex(nx, nz);
          const nHead = cells[nIdx].elevation + nextWater[nIdx];
          const diff = selfHead - nHead;
          if (diff > 0.02) {
            lower.push({ idx: nIdx, diff });
            diffSum += diff;
          }
        }

        const speed =
          c.feature === 'gabion'
            ? 0.14
            : c.feature === 'swale'
              ? 0.22
              : c.cover === 'mulch' || c.cover === 'meadow'
                ? 0.42
                : 0.85;

        if (lower.length > 0 && diffSum > 0) {
          const outAmt = Math.min(w * speed, diffSum * 0.38);
          deltaWater[idx] -= outAmt;
          for (const nb of lower) {
            deltaWater[nb.idx] += outAmt * (nb.diff / diffSum);
          }
          if (c.cover === 'crust' || c.cover === 'bare') {
            if (outAmt > 0.08 && c.feature === 'none') {
              c.erosion = clamp(c.erosion + outAmt * 0.06, 0, 1);
            }
          } else {
            soilSavedKg += outAmt * 2.5;
          }
        } else if (drainsOut) {
          const lost = w * (c.feature === 'gabion' ? 0.12 : 0.72);
          deltaWater[idx] -= lost;
          escapedRunoff += lost * 11;
        }
      }

      // Katabatic dense cold-air flow during frost nights (flows downhill, blocked by homestead/windbreak/berm, drains out z=GRID_SIZE-1)
      const fr = nextFrost[idx];
      if (isFrost && fr > 0.02) {
        const selfAir = c.elevation + (c.feature === 'windbreak' ? 1.8 : 0) + fr * 1.6;
        const dirs: Array<[number, number]> = [
          [0, 1],
          [-1, 0],
          [1, 0],
        ];
        const lowerAir: Array<{ idx: number; diff: number }> = [];
        let airDiffSum = 0;

        for (const [dx, dz] of dirs) {
          const nx = x + dx;
          const nz = z + dz;
          if (!inBounds(nx, nz)) continue;
          const nIdx = cellIndex(nx, nz);
          const nc = cells[nIdx];
          const barrier = nc.feature === 'windbreak' ? 2.1 : 0;
          const nAir = nc.elevation + barrier + nextFrost[nIdx] * 1.4;
          const diff = selfAir - nAir;
          if (diff > 0.05) {
            lowerAir.push({ idx: nIdx, diff });
            airDiffSum += diff;
          }
        }

        if (z >= GRID_SIZE - 2 && c.elevation <= 6) {
          // Cold air successfully drains out the lower valley exit!
          const drained = fr * 0.62;
          deltaFrost[idx] -= drained;
        } else if (lowerAir.length > 0 && airDiffSum > 0) {
          const flow = Math.min(fr * 0.65, airDiffSum * 0.25);
          deltaFrost[idx] -= flow;
          for (const nb of lowerAir) {
            deltaFrost[nb.idx] += flow * (nb.diff / airDiffSum);
          }
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    cells[i].water = clamp(nextWater[i] + deltaWater[i], 0, 3);
    cells[i].frost = clamp(nextFrost[i] + deltaFrost[i], 0, 1);
  }

  // 3. Downslope subsurface capillary recharge from swales & gabion sand dams (3-cell root plume!)
  for (let z = 0; z < GRID_SIZE; z++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const src = cells[cellIndex(x, z)];
      const idx = cellIndex(x, z);
      let moist = nextMoisture[idx];

      if (src.feature === 'swale' || src.feature === 'gabion') {
        const spongeBoost = (src.water > 0.02 || isRain ? 0.24 : 0.12) * stepDt;
        moist = clamp(moist + spongeBoost, 0.25, 1);
        const reach = src.feature === 'gabion' ? 3 : 2;
        for (let dz = 0; dz <= reach; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (!inBounds(nx, nz)) continue;
            const dIdx = cellIndex(nx, nz);
            const distWeight = dz === 0 && dx === 0 ? 1 : 1 - (Math.abs(dx) + dz) * 0.22;
            const feed =
              (src.feature === 'gabion' ? 0.18 : 0.14) *
              Math.max(0.25, distWeight) *
              (src.water > 0.01 ? 1.5 : 1.0) *
              stepDt;
            nextMoisture[dIdx] = clamp(Math.max(nextMoisture[dIdx], moist * 0.55) + feed, 0.04, 1);
          }
        }
      }
      nextMoisture[idx] = moist;
    }
  }

  computeShelterField(cells);

  // 4. Plant growth stages, meadow healing & erosion recovery
  for (let i = 0; i < n; i++) {
    const c = cells[i];
    c.moisture = clamp(nextMoisture[i], 0.04, 1);

    if (c.cover === 'mulch' && c.moisture >= 0.42 && c.feature === 'none') {
      c.cover = 'meadow';
    }
    if (c.cover === 'mulch' || c.cover === 'meadow') {
      c.erosion = Math.max(0, c.erosion - 0.08 * stepDt);
    }

    if (c.feature === 'windbreak') {
      if (c.moisture >= 0.26) c.stage = 3;
      else if (c.stage < 2) c.stage = 2;
    } else if (c.feature === 'guild') {
      if (c.moisture >= 0.48 && (state.tick + i) % 3 === 0) c.stage = 3;
      else if (c.moisture >= 0.30 && c.stage < 2) c.stage = 2;
    } else if (c.feature === 'banana') {
      if (c.frost > 0.58) {
        c.stage = 1;
      } else if (c.moisture >= 0.42) {
        c.stage = 3;
      } else if (c.moisture >= 0.28) {
        c.stage = 2;
      }
    } else if (c.feature === 'veggie') {
      if (c.frost > 0.55) {
        c.stage = 1;
      } else if (c.moisture >= 0.34 && c.shelter >= 0.22) {
        c.stage = 3;
      } else if (c.moisture >= 0.24) {
        c.stage = 2;
      }
    }
  }

  const metrics = computeMetrics(cells, state.levelId, capturedRain, escapedRunoff);

  return {
    ...state,
    tick: state.tick + 1,
    cells,
    capturedRain,
    escapedRunoff,
    soilSavedKg: Math.round(soilSavedKg),
    metrics,
  };
}

/**
 * Instant model permaculture watershed demonstration for any scenario, showing how
 * contour swales, gabion sand dams, windbreaks, mulch, and guilds transform the land.
 */
export function applyModelWatershed(levelId: WatershedLevelId): WatershedState {
  let state = createWatershedState(levelId);

  const applyAt = (x: number, z: number, tool: WatershedToolId, opts?: ApplyToolOptions) => {
    state = applyTool(state, x, z, tool, opts).state;
  };

  if (levelId === 'storm') {
    // Plug the donga gully at 3 contour intervals with permeable gabions
    for (const gz of [4, 8, 12]) {
      applyAt(9, gz, 'gabion');
      applyAt(10, gz, 'gabion');
    }
    // Contour swales fanning out on both sides of the gully
    for (const sz of [5, 9, 13]) {
      for (const sx of [3, 4, 5, 6, 7, 12, 13, 14, 15, 16]) {
        applyAt(sx, sz, 'swale', { contourLock: false });
      }
    }
    // Upper windbreak shelterbelt + downslope mulch
    for (const wx of [2, 5, 8, 11, 14, 17]) {
      applyAt(wx, 2, 'windbreak');
    }
    for (const mx of [4, 10, 15]) {
      applyAt(mx, 3, 'mulch');
      applyAt(mx, 7, 'mulch');
      applyAt(mx, 11, 'mulch');
      applyAt(mx, 15, 'mulch');
    }
    // Food-forest guilds, banana water sponges, and protected kitchen beds
    for (const gx of [4, 7, 13, 16]) {
      applyAt(gx, 6, 'guild');
      applyAt(gx, 10, 'guild');
    }
    for (const bx of [8, 11]) {
      applyAt(bx, 13, 'banana');
    }
    for (const vx of [5, 6, 12, 13]) {
      applyAt(vx, 16, 'veggie');
    }
    state = setWeatherMode(state, 'rain');
  } else if (levelId === 'frost') {
    // 1. Cut a 4-column cold-air drainage spillway through the lower earthen berm (z=14..15)
    for (const dz of [14, 15]) {
      for (const dx of [8, 9, 10, 11]) {
        applyAt(dx, dz, 'swale', { contourLock: false });
        applyAt(dx, dz, 'swale', { contourLock: false });
      }
    }
    // 2. Dense curving upper ridge windbreak along z=4 to intercept/deflect nocturnal cold flow
    for (let wx = 2; wx <= 17; wx += 2) {
      applyAt(wx, 4, 'windbreak');
    }
    // Secondary shelter trees above homestead and beds
    for (const wx of [3, 6, 13, 16]) {
      applyAt(wx, 7, 'windbreak');
    }
    // 3. Swales + mulch blanket across mid-slope and valley floor
    for (const sx of [3, 4, 5, 6, 7, 12, 13, 14, 15]) {
      applyAt(sx, 6, 'swale', { contourLock: false });
      applyAt(sx, 9, 'swale', { contourLock: false });
    }
    applyAt(9, 14, 'gabion');
    applyAt(10, 14, 'gabion');
    for (const mx of [4, 9, 14]) {
      applyAt(mx, 5, 'mulch');
      applyAt(mx, 10, 'mulch');
      applyAt(mx, 12, 'mulch');
    }
    // 4. Guilds, banana sponge, and sheltered kitchen beds
    for (const gx of [4, 7, 13, 16]) {
      applyAt(gx, 8, 'guild');
    }
    applyAt(14, 12, 'banana');
    for (const vx of [7, 8, 12, 13]) {
      applyAt(vx, 11, 'veggie');
    }
    state = setWeatherMode(state, 'frost');
  } else if (levelId === 'drought') {
    // Sand-dam / gabion cascades across the dry wadi (x=9..11)
    for (const gz of [4, 8, 12, 15]) {
      applyAt(9, gz, 'gabion');
      applyAt(10, gz, 'gabion');
      applyAt(11, gz, 'gabion');
    }
    // Contour infiltration swales radiating off the wadi
    for (const sz of [5, 9, 13]) {
      for (const sx of [3, 4, 5, 6, 7, 13, 14, 15, 16]) {
        applyAt(sx, sz, 'swale', { contourLock: false });
      }
    }
    // Multi-row drought shelterbelt to slash desiccating wind evaporation
    for (let wx = 2; wx <= 17; wx += 2) {
      applyAt(wx, 3, 'windbreak');
    }
    for (const mx of [4, 7, 13, 16]) {
      applyAt(mx, 7, 'mulch');
      applyAt(mx, 11, 'mulch');
      applyAt(mx, 15, 'mulch');
    }
    for (const gx of [4, 6, 14, 16]) {
      applyAt(gx, 6, 'guild');
      applyAt(gx, 10, 'guild');
    }
    applyAt(8, 13, 'banana');
    applyAt(12, 13, 'banana');
    for (const vx of [6, 7, 13, 14]) {
      applyAt(vx, 15, 'veggie');
    }
    state = setWeatherMode(state, 'wind');
  } else {
    // Sandbox: fertile terraced farmstead with gabion pond, swale belt, guild & beds
    for (const gz of [6, 11]) {
      applyAt(12, gz, 'gabion');
      applyAt(13, gz, 'gabion');
    }
    for (const sx of [3, 4, 5, 6, 7, 8, 9]) {
      applyAt(sx, 5, 'swale', { contourLock: false });
      applyAt(sx, 9, 'swale', { contourLock: false });
    }
    for (const wx of [2, 5, 8, 11, 15]) {
      applyAt(wx, 3, 'windbreak');
    }
    applyAt(6, 7, 'mulch');
    applyAt(8, 11, 'mulch');
    applyAt(7, 14, 'mulch');
    for (const gx of [4, 7, 10]) {
      applyAt(gx, 6, 'guild');
      applyAt(gx, 10, 'guild');
    }
    applyAt(11, 12, 'banana');
    applyAt(14, 13, 'banana');
    for (const vx of [6, 7, 8]) {
      applyAt(vx, 14, 'veggie');
    }
    state = setWeatherMode(state, 'rain');
  }

  // Run 14 warmup ticks so moisture, shelter, drainage & wildlife establish cleanly
  for (let t = 0; t < 14; t++) {
    state = stepWatershed(state, 0.25);
  }
  return state;
}
