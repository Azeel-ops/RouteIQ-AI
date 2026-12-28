import type { VehicleType, WeatherType } from '../types';

export interface OsrmRoute {
  mode: 'fastest' | 'ai_risk' | 'alt';
  title: string;
  subtitle: string;
  color: string;
  coords: [number, number][]; // [lat, lng]
  totalDistanceKm: number;
  freeFlowMin: number;
  adjustedMin: number;
  riskScore: number;
  steps: string[];
  source: 'osrm-live' | 'graph-fallback';
}

const WEATHER_SPEED_MULT: Record<VehicleType, Record<WeatherType, number>> = {
  Bike: { Clear: 1.0, Cloudy: 0.95, Rain: 0.68, 'Heavy Storm': 0.48 },
  Scooter: { Clear: 1.0, Cloudy: 0.96, Rain: 0.74, 'Heavy Storm': 0.54 },
  'EV Van': { Clear: 0.96, Cloudy: 0.95, Rain: 0.87, 'Heavy Storm': 0.75 },
  Car: { Clear: 1.0, Cloudy: 0.98, Rain: 0.86, 'Heavy Storm': 0.73 },
};

/**
 * Fetches REAL Indian road polylines & turn-by-turn street names from OSRM
 * (OpenStreetMap Routing Machine — completely free, zero API key needed).
 */
export async function fetchRealIndianRoutes(
  from: { lat: number; lng: number; name: string },
  to: { lat: number; lng: number; name: string },
  weather: WeatherType,
  vehicle: VehicleType,
  trafficBoost: number
): Promise<OsrmRoute[] | null> {
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}` +
      `?overview=full&geometries=geojson&alternatives=true&steps=true`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.routes || data.routes.length === 0) return null;

    const wIdx =
      weather === 'Clear' ? 0 : weather === 'Cloudy' ? 1 : weather === 'Rain' ? 2 : 3;
    const vehFactor = WEATHER_SPEED_MULT[vehicle][weather];
    // Indian urban traffic friction (OSRM free-flow is optimistic vs peak Bengaluru/Mumbai!)
    const indianCongestionFactor = 1.28 + trafficBoost * 1.4 + wIdx * 0.14;

    const rawRoutes: OsrmRoute[] = data.routes.slice(0, 3).map((rt: any, idx: number) => {
      const coords: [number, number][] = (rt.geometry?.coordinates ?? []).map(
        (c: [number, number]) => [c[1], c[0]]
      );
      const km = Math.round((rt.distance / 1000) * 10) / 10;
      const freeFlowMin = Math.round((rt.duration / 60) * 10) / 10;
      const adjustedMin = Math.round(((freeFlowMin * indianCongestionFactor) / vehFactor) * 10) / 10;

      // Extract real street names from turn-by-turn steps
      const stepNames: string[] = [];
      for (const leg of rt.legs ?? []) {
        for (const st of leg.steps ?? []) {
          const nm = (st.name || '').trim();
          if (nm && stepNames[stepNames.length - 1] !== nm) {
            stepNames.push(nm);
          }
        }
      }

      // Compute risk score using distance, congestion, weather exposure & road complexity
      const turns = stepNames.length;
      const rawRisk =
        22 +
        Math.min(28, turns * 2.2) +
        wIdx * 11 +
        trafficBoost * 45 +
        (vehicle === 'Bike' || vehicle === 'Scooter' ? wIdx * 6 : 0) +
        (idx === 0 ? 5 : -4); // slight real-world arterial crowding penalty on primary road
      const riskScore = Math.max(12, Math.min(97, Math.round(rawRisk)));

      return {
        mode: idx === 0 ? 'fastest' : 'alt',
        title: idx === 0 ? 'Primary OSM Road' : `Alternate Road ${idx}`,
        subtitle: stepNames.slice(0, 2).join(' → ') || `${from.name} to ${to.name}`,
        color: idx === 0 ? '#f59e0b' : '#94a3b8',
        coords,
        totalDistanceKm: km,
        freeFlowMin,
        adjustedMin,
        riskScore,
        steps: stepNames.slice(0, 6),
        source: 'osrm-live' as const,
      };
    });

    // Mark the lowest (ETA + risk penalty) route as RouteIQ AI Optimal
    let bestIdx = 0;
    let bestScore = Infinity;
    rawRoutes.forEach((r, i) => {
      const score = r.adjustedMin + r.riskScore * 0.16;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    });
    rawRoutes[bestIdx] = {
      ...rawRoutes[bestIdx],
      mode: 'ai_risk',
      title: 'RouteIQ AI Optimal',
      color: '#06b6d4',
    };

    return rawRoutes;
  } catch {
    return null;
  }
}
