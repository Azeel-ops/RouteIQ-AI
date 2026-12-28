export interface LatLngPoint {
  lat: number;
  lng: number;
  name?: string;
}

/**
 * Builds an official key-free Google Maps Directions URL.
 * Opens the native Google Maps app on Android/iOS (with live traffic & turn-by-turn)
 * or Google Maps web on laptop.
 */
export function buildGoogleMapsRouteUrl(
  origin: LatLngPoint,
  destination: LatLngPoint
): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Opens an AI-optimized multi-stop delivery sequence directly in Google Maps.
 * Last stop becomes destination; intermediate stops become waypoints.
 */
export function buildGoogleMapsMultiStopUrl(
  origin: LatLngPoint,
  orderedStops: LatLngPoint[]
): string {
  if (orderedStops.length === 0) {
    return `https://www.google.com/maps/search/?api=1&query=${origin.lat},${origin.lng}`;
  }
  if (orderedStops.length === 1) {
    return buildGoogleMapsRouteUrl(origin, orderedStops[0]);
  }
  const destination = orderedStops[orderedStops.length - 1];
  const waypoints = orderedStops
    .slice(0, -1)
    .map((p) => `${p.lat},${p.lng}`)
    .join('|');
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    waypoints,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
