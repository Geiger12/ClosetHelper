// Local weather from Open-Meteo (free, no key). Cached for an hour.
import { db } from './db.js';

const CODES = [
  [[0], 'Clear'], [[1, 2], 'Partly cloudy'], [[3], 'Cloudy'], [[45, 48], 'Fog'],
  [[51, 53, 55, 56, 57], 'Drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain'],
  [[71, 73, 75, 77, 85, 86], 'Snow'], [[95, 96, 99], 'Thunderstorms']
];
export function describe(code) {
  for (const [list, label] of CODES) if (list.includes(code)) return label;
  return 'Weather';
}

function position() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was declined' : 'Could not get your location')),
      { maximumAge: 3600000, timeout: 12000 }
    );
  });
}

export async function getWeather(force = false) {
  const cached = await db.getMeta('weather');
  if (!force && cached && Date.now() - cached.at < 3600000) return cached;
  const pos = (await db.getMeta('location')) || (await position());
  await db.setMeta('location', pos);
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + pos.lat.toFixed(3) + '&longitude=' + pos.lon.toFixed(3) +
    '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto';
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather service is unavailable');
  const j = await res.json();
  const w = {
    at: Date.now(),
    tempC: j.current.temperature_2m,
    code: j.current.weather_code,
    label: describe(j.current.weather_code),
    maxC: j.daily.temperature_2m_max[0],
    minC: j.daily.temperature_2m_min[0],
    rainChance: j.daily.precipitation_probability_max ? j.daily.precipitation_probability_max[0] : null
  };
  await db.setMeta('weather', w);
  return w;
}

export async function resetLocation() {
  await db.setMeta('location', null);
  await db.setMeta('weather', null);
}

export function fmtTemp(c, unit) {
  if (c == null) return '';
  return unit === 'F' ? Math.round(c * 9 / 5 + 32) + '°F' : Math.round(c) + '°C';
}
