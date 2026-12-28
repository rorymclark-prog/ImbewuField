import type { DeviceSnapshot } from './assistant-device-share';
import type { SavedPlace } from './saved-places';
import { canonicalCoordinateSiteId } from './site-id';
import { describeWeatherCode, weatherForecastDay, type DisplayWeatherForecast } from './weather';

export type WeatherSharePlace = Pick<SavedPlace, 'id' | 'name' | 'lat' | 'lon'>;

export function weatherShareSite(place: WeatherSharePlace | null | undefined, lat: number, lon: number) {
  // The main map can match a nearby saved place for navigation. Sharing needs
  // the exact selected saved pin whose widget obtained this particular forecast.
  return place && place.id && place.name.trim() && place.lat === lat && place.lon === lon
    ? canonicalCoordinateSiteId(`site:${lat.toFixed(5)},${lon.toFixed(5)}`) : null;
}

export function weatherWholeNumber(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

export function weatherRainLabel(value: number | null): number | null {
  return value === null ? null : Number(value.toFixed(0));
}

export function buildAssistantWeatherSnapshot(forecast: DisplayWeatherForecast, compact = false): DeviceSnapshot | null {
  if (!forecast.daily.length) return null;
  const { current, retrievedAt, providerLocalTime, providerTimeZone } = forecast;
  const today = weatherForecastDay(forecast);
  const condition = (code: number | null) => code === null ? null : describeWeatherCode(code).label;
  const shown = compact ? forecast.daily.slice(0, 4) : forecast.daily;
  const warnings = forecast.daily.flatMap(day => [
    ...(day.frostWarning ? [[day.date, 'Frost']] : []),
    ...(day.heatWarning ? [[day.date, 'High heat']] : []),
    ...(day.heavyRainWarning ? [[day.date, 'Heavy rain']] : []),
  ]);
  return {
    sections: [
      { title: 'Forecast copy details', columns: ['Field', 'Value'], rows: [
        ['Provider', 'Open-Meteo'], ['Retrieved at (UTC)', retrievedAt], ['Provider time zone', providerTimeZone],
      ] },
      { title: 'Conditions shown when retrieved', columns: ['Provider local time', 'Condition', 'Temperature (°C)', 'Wind (km/h)'], rows: [
        [providerLocalTime, condition(current.weatherCode), weatherWholeNumber(current.tempC), weatherWholeNumber(current.windKph)],
      ] },
      { title: 'Daily forecast shown in the app', columns: ['Local date', 'Condition', 'High (°C)', 'Low (°C)', 'Rain (mm)', 'Chance of rain (%)'], rows: shown.map(day => [
        day.date, condition(day.weatherCode), weatherWholeNumber(day.tMaxC), weatherWholeNumber(day.tMinC),
        weatherRainLabel(day.precipMm), day.precipProbability,
      ]) },
      ...(today?.et0Mm !== null && today?.et0Mm !== undefined ? [
        { title: 'Reference evapotranspiration shown in the app', columns: ['Local date', 'ET₀ (mm)'], rows: [[today.date, Number(today.et0Mm.toFixed(1))]] },
      ] : []),
      ...(warnings.length ? [{ title: 'Weather flags shown in the app', columns: ['Local date', 'Flag'], rows: warnings }] : []),
    ],
    limits: [
      'Owner-shared dated copy of the displayed forecast. Recheck the app for current conditions and official local warnings.',
      'Open-Meteo provides model estimates for a grid cell. This copy does not establish farm observations or irrigation requirements.',
      'Blank values were unavailable from the provider. A recorded zero is retained.',
      'Weather data attribution: Open-Meteo, https://open-meteo.com/ (CC BY 4.0).',
    ],
  };
}
