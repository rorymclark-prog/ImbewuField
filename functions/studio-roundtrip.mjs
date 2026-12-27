// The emulator sends its real persisted JSON here, with no production writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeDesignCanvasStore } from '../lib/design-canvas-sync.ts';
import { computeCanvasFrame, migrateStateToFrame } from '../lib/design-canvas.ts';
import { designStateToGeoJSON } from '../lib/design-map-layer.ts';
import { ELEMENTS_BY_ID } from '../lib/design-elements.ts';
import { resolveBaseLayers } from '../lib/base-layers.ts';
const { siteId, json, exported, catalogue } = JSON.parse(readFileSync(0, 'utf8'));
const { winner } = mergeDesignCanvasStore(json, siteId, null);
assert(winner && winner.rev === 4, 'Studio rejected the persisted design');
assert.deepEqual(winner, JSON.parse(json)[siteId]);
for (const id of catalogue.infrastructure) assert(ELEMENTS_BY_ID[id] && !ELEMENTS_BY_ID[id].deprecated, id);
const [lat, lon] = siteId.slice(5).split(',').map(Number);
const { frame, project } = computeCanvasFrame([], lat, lon);
assert.deepEqual(winner.frame, frame);
const map = designStateToGeoJSON(migrateStateToFrame(winner, frame, project), frame);
const geometry = (collection) => collection.features.map((f) => JSON.stringify(f.geometry)).sort();
assert.deepEqual(geometry(map), geometry(exported));
const base = resolveBaseLayers(winner, { boundary: [], house: [], driveway: [], drivewayClosed: false });
assert.equal(base.boundary.length, 4);
assert(Math.abs(base.boundary[0][0] - 0.1) < 1e-8);
assert(Math.abs(base.boundary[0][1] - 0.1) < 1e-8);
console.log(
  'Studio sync accepted the design. Boundary, areas, routes and item coordinates agree with the live-map converter.'
);
