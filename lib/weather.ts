// Live weather forecast (current + 7-day) from Open-Meteo's Forecast API.
//
// This is deliberately a separate endpoint/module from lib/nasa-power.ts's
// fetchOpenMeteoRainfall: that one hits the *archive* API for 30-year
// historical climate normals (backward-looking). This one hits the
// *forecast* API for the next 16 days (forward-looking) — same provider,
// different product, both free+keyless.
//
// LICENSE: Open-Meteo's free tier is non-commercial use only. Fine for the
// current private/dev stage; a paid tier (~$29/mo) is needed before any
// public/commercial launch.

export interface CurrentWeather {
  tempC: number;
  weatherCode: number;
  windKph: number;
}

export interface DailyForecast {
  /** ISO date, e.g. "2026-07-16" */
  date: string;
  tMaxC: number;
  tMinC: number;
  precipMm: number;
  /** 0-100, or null if the upstream model didn't return one */
  precipProbability: number | null;
  windMaxKph: number;
  weatherCode: number;
  /** Reference evapotranspiration in mm, or null if unavailable */
  et0Mm: number | null;
  frostWarning: boolean;
  heatWarning: boolean;
  heavyRainWarning: boolean;
}

export interface WeatherForecast {
  current: CurrentWeather;
  daily: DailyForecast[];
}

type DisplayDay = Omit<DailyForecast, 'precipMm' | 'windMaxKph' | 'weatherCode'> & {
  precipMm: number | null;
  weatherCode: number | null;
};
export interface DisplayWeatherForecast {
  retrievedAt: string;
  providerLocalTime: string | null;
  providerTimeZone: string | null;
  current: { tempC: number | null; weatherCode: number | null; windKph: number | null };
  daily: DisplayDay[];
}

// Keep the app's original return contract. The display and sharing paths need
// the same source receipt, since the older shape cannot distinguish substituted
// zeroes from observed zeroes. Do not fetch a second time to build a share.
const displayReceipts = new WeakMap<WeatherForecast, DisplayWeatherForecast>();
export function displayedWeatherForecast(forecast: WeatherForecast): DisplayWeatherForecast | null {
  return displayReceipts.get(forecast) ?? null;
}

export function weatherForecastDay(forecast: DisplayWeatherForecast): DisplayDay | null {
  const date = forecast.providerLocalTime?.slice(0, 10);
  return forecast.daily.find(day => day.date === date) ?? null;
}

function providerNumber(value: unknown, min = -Infinity, max = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function providerCode(value: unknown) {
  const code = providerNumber(value, 0, 99);
  return Number.isInteger(code) ? code : null;
}

function validForecastDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function displayForecastReceipt(cw: Record<string, unknown>, daily: Record<string, unknown>, timeZone: unknown): DisplayWeatherForecast {
  function at(key: string, index: number) {
    const values = daily[key];
    return Array.isArray(values) ? values[index] : null;
  }
  const dates = Array.isArray(daily.time) ? daily.time.slice(0, 7) : [];
  const seen = new Set<string>();
  const series = dates.flatMap((date, index): DisplayDay[] => {
    const tMinC = providerNumber(at('temperature_2m_min', index));
    const tMaxC = providerNumber(at('temperature_2m_max', index));
    if (!validForecastDate(date) || seen.has(date) || tMinC === null || tMaxC === null || tMinC > tMaxC) return [];
    seen.add(date);
    const precipMm = providerNumber(at('precipitation_sum', index), 0);
    return [{ date, tMinC, tMaxC, precipMm, weatherCode: providerCode(at('weathercode', index)),
      precipProbability: providerNumber(at('precipitation_probability_max', index), 0, 100),
      et0Mm: providerNumber(at('et0_fao_evapotranspiration', index), 0),
      frostWarning: tMinC <= FROST_TMIN_C, heatWarning: tMaxC >= HEAT_TMAX_C,
      heavyRainWarning: precipMm !== null && precipMm >= HEAVY_RAIN_MM,
    }];
  });
  const time = cw.time;
  const localTime = typeof time === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)
    && validForecastDate(time.slice(0, 10)) ? time : null;
  const zone = typeof timeZone === 'string' && /^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(timeZone) ? timeZone : null;
  return {
    retrievedAt: new Date().toISOString(), providerLocalTime: localTime, providerTimeZone: zone,
    current: { tempC: providerNumber(cw.temperature), weatherCode: providerCode(cw.weathercode), windKph: providerNumber(cw.windspeed, 0) },
    daily: series,
  };
}

const FROST_TMIN_C = 2;
const HEAT_TMAX_C = 35;
const HEAVY_RAIN_MM = 25;

// app/farmer/page.tsx mounts a desktop and a mobile DataPanel side by side, so the same site's
// forecast was fetched twice on every load. Short in-memory cache, keyed by the coords actually
// sent upstream, so the second mount's near-simultaneous call reuses the first's request/result
// instead of firing its own.
const FORECAST_CACHE_TTL_MS = 5 * 60 * 1000;
const forecastCache = new Map<string, { promise: Promise<WeatherForecast | null>; ts: number }>();

/**
 * Fetch current conditions + next-7-days forecast for a point.
 * Returns null on any failure — caller must degrade gracefully (this powers
 * a widget that must never block or break the page).
 */
export function fetchWeatherForecast(lat: number, lon: number): Promise<WeatherForecast | null> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = forecastCache.get(key);
  if (cached && Date.now() - cached.ts < FORECAST_CACHE_TTL_MS) return cached.promise;
  const promise = fetchWeatherForecastUncached(lat, lon);
  forecastCache.set(key, { promise, ts: Date.now() });
  return promise;
}

async function fetchWeatherForecastUncached(lat: number, lon: number): Promise<WeatherForecast | null> {
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', lat.toFixed(4));
    url.searchParams.set('longitude', lon.toFixed(4));
    url.searchParams.set('current_weather', 'true');
    url.searchParams.set(
      'daily',
      [
        'temperature_2m_max',
        'temperature_2m_min',
        'precipitation_sum',
        'precipitation_probability_max',
        'windspeed_10m_max',
        'weathercode',
        'et0_fao_evapotranspiration',
      ].join(',')
    );
    url.searchParams.set('windspeed_unit', 'kmh');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '7');

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;

    const json = await res.json();
    const cw = json.current_weather;
    const d = json.daily;
    if (!cw || !d?.time?.length) return null;

    const daily: DailyForecast[] = d.time.map((date: string, i: number) => {
      const tMinC = d.temperature_2m_min?.[i] ?? null;
      const tMaxC = d.temperature_2m_max?.[i] ?? null;
      const precipMm = d.precipitation_sum?.[i] ?? 0;
      if (tMinC === null || tMaxC === null) return null;
      return {
        date,
        tMaxC,
        tMinC,
        precipMm,
        precipProbability: d.precipitation_probability_max?.[i] ?? null,
        windMaxKph: d.windspeed_10m_max?.[i] ?? 0,
        weatherCode: d.weathercode?.[i] ?? 0,
        et0Mm: d.et0_fao_evapotranspiration?.[i] ?? null,
        frostWarning: tMinC <= FROST_TMIN_C,
        heatWarning: tMaxC >= HEAT_TMAX_C,
        heavyRainWarning: precipMm >= HEAVY_RAIN_MM,
      };
    }).filter((x: DailyForecast | null): x is DailyForecast => x !== null);

    if (daily.length === 0) return null;

    const forecast = {
      current: {
        tempC: cw.temperature,
        weatherCode: cw.weathercode,
        windKph: cw.windspeed,
      },
      daily,
    };
    displayReceipts.set(forecast, displayForecastReceipt(cw, d, json.timezone));
    return forecast;
  } catch {
    return null;
  }
}

/**
 * WMO weather-interpretation codes (the set Open-Meteo uses) collapsed to a
 * plain-English label + emoji glyph. Deliberately coarse — farmers need
 * "rain" not "slight intermittent drizzle at moderate intensity".
 *
 * `key` is the lib/element-art-2.ts ELEMENT_ART_2 lookup key for this condition's real artwork
 * (weather_* prefixed — see that file's header comment). Showers/Snow showers share Rain's/Snow's
 * icon and key — there are only 9 unique conditions across these 11 branches, matching the 9
 * weather_* art files that shipped in PR #248.
 */
export function describeWeatherCode(code: number): { label: string; icon: string; key: string } {
  if (code === 0) return { label: 'Clear', icon: '☀️', key: 'weather_clear' };
  if (code <= 2) return { label: 'Partly cloudy', icon: '🌤️', key: 'weather_partly_cloudy' };
  if (code === 3) return { label: 'Overcast', icon: '☁️', key: 'weather_overcast' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: '🌫️', key: 'weather_fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: '🌦️', key: 'weather_drizzle' };
  if (code >= 61 && code <= 67) return { label: 'Rain', icon: '🌧️', key: 'weather_rain' };
  if (code >= 71 && code <= 77) return { label: 'Snow', icon: '🌨️', key: 'weather_snow' };
  if (code >= 80 && code <= 82) return { label: 'Showers', icon: '🌧️', key: 'weather_rain' };
  if (code >= 85 && code <= 86) return { label: 'Snow showers', icon: '🌨️', key: 'weather_snow' };
  if (code >= 95) return { label: 'Thunderstorm', icon: '⛈️', key: 'weather_thunderstorm' };
  return { label: 'Unsettled', icon: '🌥️', key: 'weather_unsettled' };
}
