import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DEMO_LOCATION, DEMO_WATER_DATA } from '../lib/demo-site.ts';
import { RIVIER_UITSIG_BEDS, RIVIER_UITSIG_FIELDS } from '../lib/rivier-uitsig-layout.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('astra field-study films, posters and caption tracks are present and wired', () => {
  const expectedMedia = [
    'public/films/imbewu-site-study-720.mp4',
    'public/films/imbewu-site-study-poster.webp',
    'public/films/imbewu-site-study.vtt',
    'public/films/imbewu-rivier-banks-720.mp4',
    'public/films/imbewu-rivier-banks-poster.webp',
    'public/films/imbewu-rivier-banks.vtt',
  ];
  for (const rel of expectedMedia) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `missing media asset: ${rel}`);
    assert.ok(fs.statSync(abs).size > 0, `empty media asset: ${rel}`);
  }

  const cardSrc = fs.readFileSync(path.join(ROOT, 'components/samples/FieldStudyFilmsCard.tsx'), 'utf8');
  assert.match(cardSrc, /preload="none"/);
  assert.match(cardSrc, /<track kind="captions"/);
  assert.match(cardSrc, /\/films\/imbewu-site-study-720\.mp4/);
  assert.match(cardSrc, /\/films\/imbewu-rivier-banks-720\.mp4/);
  assert.match(cardSrc, /\/films\/imbewu-site-study-poster\.webp/);
  assert.match(cardSrc, /\/films\/imbewu-rivier-banks-poster\.webp/);
  assert.match(cardSrc, /\/films\/imbewu-site-study\.vtt/);
  assert.match(cardSrc, /\/films\/imbewu-rivier-banks\.vtt/);
});

test('Highveld telemetry and Rivier Uitsig scenes consume real site figures cleanly without auth/storage calls', () => {
  assert.equal(DEMO_LOCATION.elevation.elevation, 962);
  assert.equal(DEMO_LOCATION.elevation.slopeDeg, 1.3);
  assert.equal(DEMO_LOCATION.rainfall.annual, 791);
  assert.equal(DEMO_WATER_DATA.areaM2, 120);
  assert.equal(DEMO_WATER_DATA.estVolumeKL, 10);

  assert.equal(RIVIER_UITSIG_FIELDS.length, 4);
  assert.equal(RIVIER_UITSIG_BEDS.length, 16);
  const totalBedM2 = RIVIER_UITSIG_BEDS.reduce((sum, b) => sum + b.nominalWidthM * b.nominalLengthM, 0);
  assert.ok(Math.abs(totalBedM2 - 460.8) < 1e-9);

  for (const rel of [
    'components/samples/FieldStudyTelemetryScene.tsx',
    'components/samples/RivierBankExplorer.tsx',
    'components/samples/FieldStudyFilmsCard.tsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(src, /localStorage|sessionStorage|firebase\/auth/i, `${rel} must remain public-route pure`);
  }

  const exampleSrc = fs.readFileSync(path.join(ROOT, 'app/example/page.tsx'), 'utf8');
  assert.match(exampleSrc, /<FieldStudyTelemetryScene\s*\/>/);
  assert.match(exampleSrc, /<FieldStudyFilmsCard defaultFilm="site-study"\s*\/>/);

  const rivierSrc = fs.readFileSync(path.join(ROOT, 'app/samples/rivier-uitsig/page.tsx'), 'utf8');
  assert.match(rivierSrc, /<RivierBankExplorer\s*\/>/);
  assert.match(rivierSrc, /<FieldStudyFilmsCard defaultFilm="rivier-banks"\s*\/>/);

  const partnersSrc = fs.readFileSync(path.join(ROOT, 'app/partners/page.tsx'), 'utf8');
  assert.match(partnersSrc, /<FieldStudyFilmsCard defaultFilm="site-study"\s*\/>/);
});
