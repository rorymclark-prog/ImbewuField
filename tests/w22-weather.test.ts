import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { WEATHER_ENGLISH_PENDING } from '@/lib/i18n-pending';
import { WEATHER_ZU_DRAFTS, fillWeather, weatherDayKey, weatherDescKey, weatherText } from '@/lib/weather-copy';
import { describeWeatherCode, displayedWeatherForecast, fetchWeatherForecast, weatherForecastDay } from '@/lib/weather';
import { buildAssistantWeatherSnapshot, weatherShareSite } from '@/lib/assistant-weather-snapshot';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const widget = read('components/WeatherWidget.tsx');

test('w22-03: WeatherWidget paints with theme tokens, no fixed colours', () => {
  assert.doesNotMatch(widget, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours');
  assert.doesNotMatch(widget, /rgba?\(/, 'no rgb/rgba colours');
  assert.doesNotMatch(widget, /var\(--(color-card|text|text-2|text-3|brand|surface)\)/);
  assert.match(widget, /color-mix\(in srgb, \$\{c\} 10%, var\(--bg-1\)\)/);
  assert.match(widget, /hasRain \? 'var\(--blue\)' : 'var\(--text-muted\)'/);
  assert.match(widget, /borderRight: i < stripDays\.length - 1 \? '1px solid var\(--border\)'/);
});

test('w22-03: the no-rain dash has an accessible meaning', () => {
  assert.match(widget, /<span aria-hidden>—<\/span>/);
  assert.match(widget, /className="sr-only"[^>]*>\{weatherText\(lang, 'weatherNoRain'\)\}/);
  assert.match(widget, /d\.precipMm === null \? \(\s*<span aria-label=\{unavailable\}>—<\/span>/,
    'missing rainfall is distinct from a recorded zero');
});

test('w22-04: every pending key has a non-empty isiZulu draft with matching placeholders', () => {
  for (const [key, english] of Object.entries(WEATHER_ENGLISH_PENDING)) {
    const zu = WEATHER_ZU_DRAFTS[key];
    assert.ok(zu && zu !== english, `${key} needs a draft`);
    assert.deepEqual(zu.match(/\{\w+\}/g)?.sort(), english.match(/\{\w+\}/g)?.sort(), `${key} placeholders`);
  }
  assert.deepEqual(Object.keys(WEATHER_ZU_DRAFTS).sort(), Object.keys(WEATHER_ENGLISH_PENDING).sort());
});

test('w22-04: day labels, hazard sentences, water line and descriptions are drafted in isiZulu, English unchanged', () => {
  assert.equal(weatherText('en', weatherDayKey(1, false)), 'Mon');
  assert.equal(weatherText('en', weatherDayKey(1, true)), 'Today');
  assert.equal(weatherText('zu', weatherDayKey(1, true)), 'Namuhla');
  assert.notEqual(weatherText('zu', weatherDayKey(3, false)), 'Wed');
  assert.equal(fillWeather(weatherText('en', 'weatherFrostBanner'), { days: 'Today, Mon' }), 'Frost expected Today, Mon — protect seedlings');
  assert.match(fillWeather(weatherText('zu', 'weatherHeatBanner'), { days: 'Namuhla' }), /Namuhla/);
  assert.equal(fillWeather(weatherText('en', 'weatherWaterLoss'), { mm: '3.2' }), "Crops will lose about 3.2mm of water today — water roughly that much if there's no rain");
  assert.match(fillWeather(weatherText('zu', 'weatherWaterLoss'), { mm: '3.2' }), /3\.2mm/);
  for (const code of [0, 1, 3, 45, 51, 61, 71, 80, 85, 95, 100]) {
    const { label } = describeWeatherCode(code);
    const key = weatherDescKey(label);
    assert.ok(key, `description "${label}" has a key`);
    assert.equal(weatherText('en', key!), label, 'English matches describeWeatherCode');
    assert.notEqual(weatherText('zu', key!), label);
  }
});

test('w22-04: drafts are labelled and paired with the English source', () => {
  assert.match(widget, /IsiZuluDraftSource/);
  assert.match(widget, /Unreviewed isiZulu draft\./);
  assert.match(read('lib/i18n-pending.ts'), /export const WEATHER_ENGLISH_PENDING/);
  assert.match(read('docs/translation/pending-isizulu.csv'), /^WEATHER,weatherFrostBanner,/m);
});

test('one provider response supplies the visible dated forecast and share, with missing rain and wind kept unknown', async t => {
  const provider = {
    timezone: 'Africa/Johannesburg',
    current_weather: { time: '2026-12-28T13:00', temperature: 22.6, weathercode: 2 },
    daily: {
      time: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'],
      temperature_2m_min: [10, 11, 12, 12, 15],
      temperature_2m_max: [29.7, 25.2, 24.7, 27, 36],
      precipitation_sum: [null, 0, 2.8, 0, 3.14],
      precipitation_probability_max: [null, 0, 36, 0, 21],
      weathercode: [null, 0, 61, 0, 61],
      et0_fao_evapotranspiration: [2.35, 3, 4, 5, 6],
    },
  };
  const fetcher = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(provider)));
  const forecast = await fetchWeatherForecast(-28.01234, 30.10479);
  assert.ok(forecast);
  assert.equal((await fetchWeatherForecast(-28.01234, 30.10479)), forecast);
  assert.equal(forecast.daily[0].precipMm, 0, 'legacy return values stay compatible');
  const displayed = displayedWeatherForecast(forecast);
  assert.ok(displayed);
  assert.equal(weatherForecastDay(displayed)?.date, '2026-12-28');
  assert.equal(displayedWeatherForecast({ ...forecast }), null, 'a bare weather object has no provider receipt');
  const snapshot = buildAssistantWeatherSnapshot(displayed);
  assert.ok(snapshot);
  assert.equal(fetcher.mock.callCount(), 1);
  const detail = snapshot.sections[0].rows;
  assert.equal(detail[0][1], 'Open-Meteo');
  assert.match(String(detail[1][1]), /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(snapshot.sections[1].rows, [['2026-12-28T13:00', 'Partly cloudy', 23, null]]);
  assert.deepEqual(snapshot.sections[2].rows.slice(0, 3), [
    ['2026-12-28', null, 30, 10, null, null],
    ['2026-12-29', 'Clear', 25, 11, 0, 0],
    ['2026-12-30', 'Rain', 25, 12, 3, 36],
  ]);
  assert.deepEqual(snapshot.sections[3].rows, [['2026-12-28', 2.4]]);
  const compact = buildAssistantWeatherSnapshot(displayed, true);
  assert.equal(compact?.sections[2].rows.length, 4);
  assert.deepEqual(compact?.sections[4].rows, [['2027-01-01', 'High heat']],
    'the visible warning banner includes days beyond the compact strip');
  assert.doesNotMatch(JSON.stringify(snapshot), /28\.01234|30\.10479|current_weather/);
  assert.match(snapshot.limits.join(' '), /Open-Meteo.*CC BY 4.0/);
});

test('a nearby point or rounded alias cannot share a forecast for the saved pin', () => {
  const place = { id: 'synthetic', name: 'Fictional garden', lat: -28.123454, lon: 30.123454 };
  assert.equal(weatherShareSite(place, place.lat, place.lon), 'site:-28.12345,30.12345');
  assert.equal(weatherShareSite(place, -28.12345, place.lon), null);
  assert.equal(weatherShareSite({ ...place, name: '' }, place.lat, place.lon), null);
  assert.equal(weatherShareSite(null, place.lat, place.lon), null);
});
