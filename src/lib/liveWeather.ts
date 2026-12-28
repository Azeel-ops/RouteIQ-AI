import type { WeatherType } from '../types';

export interface LiveWeather {
  city: string;
  tempC: number;
  windKmph: number;
  precipMm: number;
  humidityPct: number;
  description: string;
  mappedWeather: WeatherType;
  fetchedAt: string;
}

function mapWmoCode(code: number, precipMm: number): { description: string; mappedWeather: WeatherType } {
  if (precipMm >= 4 || code >= 95 || code === 65 || code === 82) {
    return { description: 'Heavy Monsoon / Storm', mappedWeather: 'Heavy Storm' };
  }
  if (precipMm > 0.2 || (code >= 51 && code <= 67) || (code >= 80 && code <= 81)) {
    return { description: 'Rain / Showers', mappedWeather: 'Rain' };
  }
  if (code >= 2 && code <= 48) {
    return { description: 'Cloudy / Hazy', mappedWeather: 'Cloudy' };
  }
  return { description: 'Clear Sky', mappedWeather: 'Clear' };
}

export async function fetchLiveWeather(lat: number, lng: number, cityName: string): Promise<LiveWeather | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m` +
      `&timezone=Asia%2FKolkata`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current;
    if (!cur) return null;
    const precipMm = Number(cur.precipitation ?? 0);
    const code = Number(cur.weather_code ?? 0);
    const { description, mappedWeather } = mapWmoCode(code, precipMm);
    return {
      city: cityName,
      tempC: Math.round(Number(cur.temperature_2m ?? 28)),
      windKmph: Math.round(Number(cur.wind_speed_10m ?? 8)),
      precipMm: Math.round(precipMm * 10) / 10,
      humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 60)),
      description,
      mappedWeather,
      fetchedAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };
  } catch {
    return null;
  }
}
