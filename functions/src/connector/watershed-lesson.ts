import { z } from 'zod';
import { applyModelWatershed, applyTool, createWatershedState, GRID_SIZE, MAX_UNDO, setWeatherMode, stepWatershed,
  type WatershedState } from '../../../lib/watershed-voxel';
import type { Tool } from './authoring';
import { fail } from './policy';
import type { ConnectorStorage } from './storage';

const levels = ['storm', 'frost', 'drought', 'sandbox'] as const;
const weatherModes = ['sun', 'rain', 'frost', 'wind'] as const;
const modelTools = ['swale', 'gabion', 'mulch', 'windbreak', 'guild', 'banana', 'veggie', 'earth'] as const;
const maxSteps = 60;
const gridCoordinate = z.number().int().min(0).max(GRID_SIZE - 1);
const action = z.object({
  tool: z.enum(modelTools), x: gridCoordinate, z: gridCoordinate,
  contourLock: z.boolean().optional().describe('Swale only. Defaults to the app’s enabled Contour lock.'),
}).strict().refine(row => row.tool === 'swale' || row.contourLock === undefined, { message: 'Contour lock is for the swale tool.' });
const input = {
  level: z.enum(levels).default('storm'),
  weather: z.enum(weatherModes).optional().describe('Weather in both runs after any built-in demo warmup. Omit for the app preset.'),
  steps: z.number().int().min(0).max(maxSteps).optional().describe('Number of model ticks in both runs after editing. Omit to inspect controls. Zero compares the starting scores.'),
  preset: z.literal('auto-build').optional().describe('Use the app’s Auto-build demo instead of manual edits.'),
  actions: z.array(action).min(1).max(MAX_UNDO).optional().describe('Optional ordered edits on the synthetic grid. x and z are model cell coordinates.'),
};
type LessonOptions = z.output<z.ZodObject<typeof input>>;

const scores = ['waterHarvestPct', 'soilHealthPct', 'shelterPct', 'biodiversityPct', 'restorationScore',
  'avgMoisturePct', 'basinFrostPct'] as const;
const limits = [
  'This is the app’s synthetic watershed lesson. Grid coordinates and ticks do not represent a location, surveyed distance or duration on a real farm.',
  'The percentages and restoration score are model indices. Water capture is not a measured rainfall fraction, and frost is not a temperature measurement.',
  'The scoring rules credit some tile features immediately. A higher score does not establish improved real soil, biodiversity, safety or suitability.',
  'Use the comparison to explain the model’s behaviour. It provides no site-specific construction, plant selection or weather advice.',
];

function advance(initial: WatershedState, steps: number): WatershedState {
  let state = initial;
  for (let tick = 0; tick < steps; tick++) state = stepWatershed(state);
  return state;
}

export function registerWatershedLesson(tool: Tool, _store: ConnectorStorage) {
  tool('run_watershed_lesson', 'Compare edits or the Auto-build demo against the same untouched Watershed 3D lesson grid under the same simulated weather. Provide a bounded tick count to run. No real site inputs, measurement, forecast or saved design change.',
    'field:read', input, false, async ({ level, weather, steps, preset, actions }: LessonOptions) => {
      if (preset && actions) fail('Choose Auto-build or manual lesson edits.');
      if (steps === undefined && (preset || actions)) fail('Choose the number of model ticks to compare, including zero for starting scores.');
      const initial = createWatershedState(level);
      const base = { source: 'ImbewuField Watershed 3D lesson', level, appPath: `/watershed?level=${level}`, limits };
      if (steps === undefined) return {
        ...base, status: 'lesson-controls', levels, weatherModes, tools: modelTools,
        initialWeather: initial.weather, presets: ['auto-build'],
        grid: { size: GRID_SIZE, firstCell: 0, lastCell: GRID_SIZE - 1,
          protectedHomesteadCells: initial.cells.filter(cell => cell.feature === 'homestead').map(({ x, z }) => ({ x, z })) },
        stepsRange: [0, maxSteps], maxActions: MAX_UNDO, defaultSwaleContourLock: true,
      };

      let edited = initial;
      const appliedActions = [];
      for (const edit of actions ?? []) {
        const result = applyTool(edited, edit.x, edit.z, edit.tool, { contourLock: edit.contourLock ?? true });
        edited = result.state;
        appliedActions.push({ ...edit, ...(edit.tool === 'swale' ? { contourLock: edit.contourLock ?? true } : {}),
          applied: result.changedIndices.length > 0, reportedToolCells: result.changedIndices.length });
      }

      // Auto-build in the app includes its own weather and warmup. Give the
      // untouched grid exactly that weather and tick count before comparing.
      if (preset) edited = applyModelWatershed(level);
      const warmup = { weather: preset ? edited.weather : null, ticks: edited.tick };
      const untouched = preset ? advance(setWeatherMode(initial, edited.weather), warmup.ticks) : initial;
      const comparedWeather = weather ?? edited.weather;
      const before = advance(setWeatherMode(untouched, comparedWeather), steps);
      const after = advance(setWeatherMode(edited, comparedWeather), steps);
      return {
        ...base, status: 'model-comparison', preset: preset ?? null, appliedActions,
        run: { warmup, weather: comparedWeather, steps, finalTicks: after.tick },
        metrics: Object.fromEntries(scores.map(key => [key, {
          unmodified: before.metrics[key], edited: after.metrics[key], difference: after.metrics[key] - before.metrics[key],
        }])),
      };
    });
}
