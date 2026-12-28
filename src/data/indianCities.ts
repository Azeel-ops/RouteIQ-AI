import type { CityEdge, CityNode, ZoneType } from '../types';

export interface IndianCity {
  id: 'bengaluru' | 'mumbai' | 'chennai' | 'hyderabad' | 'delhi';
  name: string;
  state: string;
  center: [number, number]; // [lat, lng]
  zoom: number;
  tagline: string;
  hotspots: { name: string; lat: number; lng: number; note: string }[];
  nodes: (CityNode & { lat: number; lng: number })[];
  edges: CityEdge[];
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.28 * 10) / 10; // Indian urban road factor 1.28x
}

function buildEdges(
  nodes: (CityNode & { lat: number; lng: number })[],
  links: [string, string, CityEdge['road_type'], number, boolean][]
): CityEdge[] {
  const map = new Map(nodes.map((n) => [n.id, n]));
  return links.map(([u, v, road_type, base_traffic, is_bridge], idx) => {
    const a = map.get(u)!;
    const b = map.get(v)!;
    const distance_km = Math.max(1.2, haversineKm(a.lat, a.lng, b.lat, b.lng));
    const speed_kmph = {
      express: 36,
      arterial: 25,
      street: 20,
      market: 15,
      bridge: 21,
    }[road_type];
    const flood_risk = is_bridge ? 0.85 : road_type === 'market' ? 0.72 : road_type === 'express' ? 0.28 : 0.48;
    return {
      id: `E${idx + 1}`,
      from: u,
      to: v,
      distance_km,
      road_type,
      speed_kmph,
      base_traffic,
      is_bridge,
      flood_risk,
    };
  });
}

const BENGALURU_NODES: (CityNode & { lat: number; lng: number })[] = [
  { id: 'BLR1', name: 'Hebbal Flyover', zone: 'Hebbal' as ZoneType, x: 46, y: 12, lat: 13.0358, lng: 77.597, hub: true },
  { id: 'BLR2', name: 'Yeshwantpur', zone: 'Hebbal' as ZoneType, x: 24, y: 18, lat: 13.0285, lng: 77.5409, hub: false },
  { id: 'BLR3', name: 'Majestic', zone: 'Central' as ZoneType, x: 30, y: 40, lat: 12.9767, lng: 77.5713, hub: true },
  { id: 'BLR4', name: 'MG Road', zone: 'Central' as ZoneType, x: 49, y: 42, lat: 12.9756, lng: 77.6066, hub: true },
  { id: 'BLR5', name: 'Indiranagar', zone: 'Indiranagar' as ZoneType, x: 64, y: 42, lat: 12.9719, lng: 77.6412, hub: true },
  { id: 'BLR6', name: 'KR Puram', zone: 'Whitefield' as ZoneType, x: 78, y: 31, lat: 13.0012, lng: 77.6961, hub: false },
  { id: 'BLR7', name: 'Whitefield', zone: 'Whitefield' as ZoneType, x: 92, y: 45, lat: 12.9698, lng: 77.75, hub: true },
  { id: 'BLR8', name: 'Marathahalli', zone: 'Whitefield' as ZoneType, x: 78, y: 52, lat: 12.9569, lng: 77.7011, hub: true },
  { id: 'BLR9', name: 'Koramangala', zone: 'Koramangala' as ZoneType, x: 56, y: 58, lat: 12.9352, lng: 77.6245, hub: true },
  { id: 'BLR10', name: 'Bellandur', zone: 'Whitefield' as ZoneType, x: 74, y: 66, lat: 12.926, lng: 77.6762, hub: false },
  { id: 'BLR11', name: 'Silk Board', zone: 'Silk Board' as ZoneType, x: 55, y: 72, lat: 12.9177, lng: 77.6233, hub: true },
  { id: 'BLR12', name: 'HSR Layout', zone: 'Koramangala' as ZoneType, x: 64, y: 76, lat: 12.9121, lng: 77.6446, hub: true },
  { id: 'BLR13', name: 'BTM Layout', zone: 'Silk Board' as ZoneType, x: 46, y: 74, lat: 12.9166, lng: 77.6101, hub: false },
  { id: 'BLR14', name: 'Jayanagar', zone: 'Jayanagar' as ZoneType, x: 35, y: 66, lat: 12.925, lng: 77.5938, hub: true },
  { id: 'BLR15', name: 'JP Nagar', zone: 'Jayanagar' as ZoneType, x: 36, y: 80, lat: 12.9063, lng: 77.5857, hub: false },
  { id: 'BLR16', name: 'Electronic City', zone: 'Silk Board' as ZoneType, x: 66, y: 92, lat: 12.8456, lng: 77.6603, hub: true },
];

const MUMBAI_NODES: (CityNode & { lat: number; lng: number })[] = [
  { id: 'BOM1', name: 'Borivali', zone: 'Hebbal' as ZoneType, x: 35, y: 8, lat: 19.2307, lng: 72.8567, hub: true },
  { id: 'BOM2', name: 'Malad West', zone: 'Hebbal' as ZoneType, x: 32, y: 20, lat: 19.1874, lng: 72.8484, hub: false },
  { id: 'BOM3', name: 'Andheri West', zone: 'Indiranagar' as ZoneType, x: 28, y: 34, lat: 19.1364, lng: 72.8296, hub: true },
  { id: 'BOM4', name: 'Powai', zone: 'Whitefield' as ZoneType, x: 64, y: 34, lat: 19.1176, lng: 72.906, hub: true },
  { id: 'BOM5', name: 'Bandra Kurla (BKC)', zone: 'Koramangala' as ZoneType, x: 42, y: 48, lat: 19.0653, lng: 72.8687, hub: true },
  { id: 'BOM6', name: 'Bandra West', zone: 'Central' as ZoneType, x: 26, y: 50, lat: 19.0596, lng: 72.8295, hub: true },
  { id: 'BOM7', name: 'Ghatkopar', zone: 'Whitefield' as ZoneType, x: 66, y: 49, lat: 19.086, lng: 72.9081, hub: false },
  { id: 'BOM8', name: 'Sion Circle', zone: 'Silk Board' as ZoneType, x: 48, y: 58, lat: 19.0434, lng: 72.8634, hub: false },
  { id: 'BOM9', name: 'Dadar TT', zone: 'Silk Board' as ZoneType, x: 33, y: 63, lat: 19.0178, lng: 72.8478, hub: true },
  { id: 'BOM10', name: 'Chembur', zone: 'Jayanagar' as ZoneType, x: 68, y: 62, lat: 19.0622, lng: 72.9005, hub: false },
  { id: 'BOM11', name: 'Lower Parel', zone: 'Central' as ZoneType, x: 28, y: 74, lat: 18.9977, lng: 72.8376, hub: true },
  { id: 'BOM12', name: 'Colaba', zone: 'Jayanagar' as ZoneType, x: 26, y: 92, lat: 18.9067, lng: 72.8147, hub: true },
];

const CHENNAI_NODES: (CityNode & { lat: number; lng: number })[] = [
  { id: 'MAA1', name: 'Anna Nagar', zone: 'Hebbal' as ZoneType, x: 36, y: 24, lat: 13.085, lng: 80.2101, hub: true },
  { id: 'MAA2', name: 'Egmore', zone: 'Central' as ZoneType, x: 58, y: 28, lat: 13.0732, lng: 80.2609, hub: true },
  { id: 'MAA3', name: 'Koyambedu', zone: 'Silk Board' as ZoneType, x: 26, y: 38, lat: 13.0694, lng: 80.1948, hub: false },
  { id: 'MAA4', name: 'T. Nagar', zone: 'Koramangala' as ZoneType, x: 50, y: 44, lat: 13.0418, lng: 80.2341, hub: true },
  { id: 'MAA5', name: 'Mylapore', zone: 'Indiranagar' as ZoneType, x: 68, y: 46, lat: 13.0368, lng: 80.2676, hub: false },
  { id: 'MAA6', name: 'Guindy', zone: 'Silk Board' as ZoneType, x: 40, y: 58, lat: 13.0067, lng: 80.2206, hub: true },
  { id: 'MAA7', name: 'Adyar', zone: 'Indiranagar' as ZoneType, x: 64, y: 60, lat: 13.0012, lng: 80.2565, hub: true },
  { id: 'MAA8', name: 'Velachery', zone: 'Jayanagar' as ZoneType, x: 48, y: 72, lat: 12.9815, lng: 80.218, hub: true },
  { id: 'MAA9', name: 'OMR Perungudi', zone: 'Whitefield' as ZoneType, x: 66, y: 76, lat: 12.9654, lng: 80.2461, hub: false },
  { id: 'MAA10', name: 'Sholinganallur', zone: 'Whitefield' as ZoneType, x: 68, y: 88, lat: 12.901, lng: 80.2279, hub: true },
];

const HYDERABAD_NODES: (CityNode & { lat: number; lng: number })[] = [
  { id: 'HYD1', name: 'Kukatpally', zone: 'Hebbal' as ZoneType, x: 26, y: 18, lat: 17.4849, lng: 78.4138, hub: true },
  { id: 'HYD2', name: 'Secunderabad', zone: 'Central' as ZoneType, x: 62, y: 20, lat: 17.4399, lng: 78.4983, hub: true },
  { id: 'HYD3', name: 'Hitech City', zone: 'Whitefield' as ZoneType, x: 20, y: 40, lat: 17.4435, lng: 78.3772, hub: true },
  { id: 'HYD4', name: 'Madhapur', zone: 'Whitefield' as ZoneType, x: 28, y: 46, lat: 17.4483, lng: 78.3915, hub: false },
  { id: 'HYD5', name: 'Ameerpet', zone: 'Silk Board' as ZoneType, x: 48, y: 38, lat: 17.4375, lng: 78.4483, hub: true },
  { id: 'HYD6', name: 'Gachibowli', zone: 'Koramangala' as ZoneType, x: 14, y: 58, lat: 17.4401, lng: 78.3489, hub: true },
  { id: 'HYD7', name: 'Jubilee Hills', zone: 'Indiranagar' as ZoneType, x: 34, y: 54, lat: 17.4312, lng: 78.4071, hub: false },
  { id: 'HYD8', name: 'Banjara Hills', zone: 'Indiranagar' as ZoneType, x: 46, y: 54, lat: 17.4156, lng: 78.4347, hub: true },
  { id: 'HYD9', name: 'Charminar', zone: 'Silk Board' as ZoneType, x: 62, y: 78, lat: 17.3616, lng: 78.4747, hub: true },
  { id: 'HYD10', name: 'LB Nagar', zone: 'Jayanagar' as ZoneType, x: 82, y: 74, lat: 17.3457, lng: 78.5522, hub: false },
];

const DELHI_NODES: (CityNode & { lat: number; lng: number })[] = [
  { id: 'DEL1', name: 'Chandni Chowk', zone: 'Silk Board' as ZoneType, x: 52, y: 20, lat: 28.6506, lng: 77.2303, hub: false },
  { id: 'DEL2', name: 'Karol Bagh', zone: 'Central' as ZoneType, x: 42, y: 26, lat: 28.6514, lng: 77.1907, hub: false },
  { id: 'DEL3', name: 'Connaught Place', zone: 'Central' as ZoneType, x: 50, y: 34, lat: 28.6315, lng: 77.2167, hub: true },
  { id: 'DEL4', name: 'Noida Sec 18', zone: 'Whitefield' as ZoneType, x: 78, y: 46, lat: 28.5706, lng: 77.3261, hub: true },
  { id: 'DEL5', name: 'Lajpat Nagar', zone: 'Indiranagar' as ZoneType, x: 58, y: 50, lat: 28.5677, lng: 77.2433, hub: true },
  { id: 'DEL6', name: 'Dhaula Kuan', zone: 'Silk Board' as ZoneType, x: 36, y: 48, lat: 28.5921, lng: 77.1615, hub: false },
  { id: 'DEL7', name: 'Hauz Khas', zone: 'Koramangala' as ZoneType, x: 48, y: 58, lat: 28.5494, lng: 77.2001, hub: true },
  { id: 'DEL8', name: 'Saket', zone: 'Jayanagar' as ZoneType, x: 52, y: 68, lat: 28.5245, lng: 77.2066, hub: false },
  { id: 'DEL9', name: 'Dwarka', zone: 'Hebbal' as ZoneType, x: 18, y: 54, lat: 28.5921, lng: 77.046, hub: true },
  { id: 'DEL10', name: 'CyberHub Gurugram', zone: 'Whitefield' as ZoneType, x: 26, y: 78, lat: 28.495, lng: 77.0895, hub: true },
];

export const INDIAN_CITIES: IndianCity[] = [
  {
    id: 'bengaluru',
    name: 'Bengaluru',
    state: 'Karnataka',
    center: [12.952, 77.638],
    zoom: 12,
    tagline: 'ORR, Silk Board, Hebbal Flyover & Indiranagar delivery grid',
    hotspots: [
      { name: 'Silk Board Junction', lat: 12.9177, lng: 77.6233, note: 'Peak bottleneck +14 min' },
      { name: 'Hebbal Flyover', lat: 13.0358, lng: 77.597, note: 'Airport corridor jam' },
      { name: 'Marathahalli Bridge', lat: 12.9569, lng: 77.7011, note: 'ORR rain waterlog risk' },
    ],
    nodes: BENGALURU_NODES,
    edges: buildEdges(BENGALURU_NODES, [
      ['BLR1', 'BLR2', 'arterial', 0.62, false],
      ['BLR1', 'BLR4', 'arterial', 0.72, true],
      ['BLR1', 'BLR6', 'express', 0.56, false],
      ['BLR2', 'BLR3', 'arterial', 0.58, false],
      ['BLR3', 'BLR4', 'market', 0.78, false],
      ['BLR3', 'BLR14', 'street', 0.56, false],
      ['BLR4', 'BLR5', 'arterial', 0.64, false],
      ['BLR4', 'BLR9', 'arterial', 0.72, false],
      ['BLR5', 'BLR6', 'express', 0.58, false],
      ['BLR5', 'BLR8', 'arterial', 0.74, true],
      ['BLR5', 'BLR9', 'street', 0.60, false],
      ['BLR6', 'BLR7', 'express', 0.66, false],
      ['BLR6', 'BLR8', 'arterial', 0.76, true],
      ['BLR7', 'BLR8', 'arterial', 0.68, false],
      ['BLR8', 'BLR10', 'express', 0.78, true],
      ['BLR9', 'BLR10', 'arterial', 0.70, false],
      ['BLR9', 'BLR11', 'market', 0.88, false],
      ['BLR9', 'BLR14', 'street', 0.54, false],
      ['BLR10', 'BLR12', 'arterial', 0.62, false],
      ['BLR11', 'BLR12', 'arterial', 0.80, false],
      ['BLR11', 'BLR13', 'market', 0.86, true],
      ['BLR11', 'BLR16', 'express', 0.68, true],
      ['BLR12', 'BLR16', 'express', 0.48, false],
      ['BLR13', 'BLR14', 'street', 0.50, false],
      ['BLR13', 'BLR15', 'street', 0.48, false],
      ['BLR14', 'BLR15', 'arterial', 0.52, false],
      ['BLR15', 'BLR16', 'express', 0.44, false],
    ]),
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    state: 'Maharashtra',
    center: [19.076, 72.86],
    zoom: 12,
    tagline: 'Western Express Hwy, BKC, Bandra-Worli & Monsoon waterlogging zones',
    hotspots: [
      { name: 'Sion Circle', lat: 19.0434, lng: 72.8634, note: 'Chronic monsoon flooding' },
      { name: 'BKC Junction', lat: 19.0653, lng: 72.8687, note: 'Office rush congestion' },
    ],
    nodes: MUMBAI_NODES,
    edges: buildEdges(MUMBAI_NODES, [
      ['BOM1', 'BOM2', 'express', 0.66, false],
      ['BOM2', 'BOM3', 'express', 0.72, false],
      ['BOM2', 'BOM4', 'arterial', 0.58, false],
      ['BOM3', 'BOM4', 'arterial', 0.76, false],
      ['BOM3', 'BOM6', 'express', 0.70, false],
      ['BOM3', 'BOM5', 'arterial', 0.74, false],
      ['BOM4', 'BOM7', 'arterial', 0.62, false],
      ['BOM5', 'BOM6', 'arterial', 0.68, false],
      ['BOM5', 'BOM7', 'arterial', 0.64, false],
      ['BOM5', 'BOM8', 'market', 0.84, true],
      ['BOM6', 'BOM9', 'express', 0.58, true],
      ['BOM7', 'BOM10', 'express', 0.52, false],
      ['BOM8', 'BOM9', 'market', 0.82, true],
      ['BOM8', 'BOM10', 'arterial', 0.60, false],
      ['BOM9', 'BOM11', 'arterial', 0.74, false],
      ['BOM11', 'BOM12', 'express', 0.54, false],
    ]),
  },
  {
    id: 'chennai',
    name: 'Chennai',
    state: 'Tamil Nadu',
    center: [13.025, 80.235],
    zoom: 12,
    tagline: 'Anna Salai, Guindy Kathipara, T. Nagar & OMR IT Corridor',
    hotspots: [
      { name: 'Guindy Kathipara', lat: 13.0067, lng: 80.2206, note: 'Peak flyover merge' },
      { name: 'T. Nagar Pondy Bazaar', lat: 13.0418, lng: 80.2341, note: 'Dense market traffic' },
    ],
    nodes: CHENNAI_NODES,
    edges: buildEdges(CHENNAI_NODES, [
      ['MAA1', 'MAA2', 'arterial', 0.62, false],
      ['MAA1', 'MAA3', 'arterial', 0.68, false],
      ['MAA1', 'MAA4', 'arterial', 0.70, false],
      ['MAA2', 'MAA4', 'market', 0.76, false],
      ['MAA2', 'MAA5', 'arterial', 0.58, false],
      ['MAA3', 'MAA6', 'express', 0.66, false],
      ['MAA4', 'MAA5', 'street', 0.62, false],
      ['MAA4', 'MAA6', 'arterial', 0.78, true],
      ['MAA5', 'MAA7', 'arterial', 0.52, false],
      ['MAA6', 'MAA7', 'arterial', 0.68, true],
      ['MAA6', 'MAA8', 'arterial', 0.74, false],
      ['MAA7', 'MAA9', 'express', 0.56, false],
      ['MAA8', 'MAA9', 'arterial', 0.62, false],
      ['MAA9', 'MAA10', 'express', 0.54, false],
    ]),
  },
  {
    id: 'hyderabad',
    name: 'Hyderabad',
    state: 'Telangana',
    center: [17.42, 78.43],
    zoom: 12,
    tagline: 'Hitech City, Gachibowli, Banjara Hills & Old City routes',
    hotspots: [
      { name: 'Ameerpet Metro', lat: 17.4375, lng: 78.4483, note: 'Central bottleneck' },
      { name: 'Hitech City', lat: 17.4435, lng: 78.3772, note: 'IT shift surge' },
    ],
    nodes: HYDERABAD_NODES,
    edges: buildEdges(HYDERABAD_NODES, [
      ['HYD1', 'HYD3', 'arterial', 0.64, false],
      ['HYD1', 'HYD5', 'arterial', 0.68, false],
      ['HYD2', 'HYD5', 'arterial', 0.62, false],
      ['HYD2', 'HYD10', 'express', 0.50, false],
      ['HYD3', 'HYD4', 'arterial', 0.74, false],
      ['HYD3', 'HYD6', 'express', 0.56, false],
      ['HYD4', 'HYD7', 'arterial', 0.64, false],
      ['HYD5', 'HYD7', 'arterial', 0.66, false],
      ['HYD5', 'HYD8', 'market', 0.72, false],
      ['HYD6', 'HYD7', 'express', 0.48, false],
      ['HYD7', 'HYD8', 'street', 0.58, false],
      ['HYD8', 'HYD9', 'market', 0.76, true],
      ['HYD9', 'HYD10', 'arterial', 0.62, false],
    ]),
  },
  {
    id: 'delhi',
    name: 'Delhi NCR',
    state: 'NCR',
    center: [28.58, 77.19],
    zoom: 11,
    tagline: 'CP, Dhaula Kuan, Noida Sec 18 & CyberHub Gurugram',
    hotspots: [
      { name: 'Dhaula Kuan', lat: 28.5921, lng: 77.1615, note: 'NH48 merge jam' },
      { name: 'Chandni Chowk', lat: 28.6506, lng: 77.2303, note: 'Dense narrow lanes' },
    ],
    nodes: DELHI_NODES,
    edges: buildEdges(DELHI_NODES, [
      ['DEL1', 'DEL2', 'market', 0.80, false],
      ['DEL1', 'DEL3', 'market', 0.76, false],
      ['DEL2', 'DEL3', 'arterial', 0.68, false],
      ['DEL3', 'DEL5', 'arterial', 0.64, false],
      ['DEL3', 'DEL6', 'express', 0.66, false],
      ['DEL3', 'DEL4', 'express', 0.62, true],
      ['DEL4', 'DEL5', 'express', 0.58, true],
      ['DEL5', 'DEL7', 'arterial', 0.60, false],
      ['DEL5', 'DEL8', 'arterial', 0.56, false],
      ['DEL6', 'DEL7', 'arterial', 0.64, false],
      ['DEL6', 'DEL9', 'express', 0.48, false],
      ['DEL7', 'DEL8', 'street', 0.52, false],
      ['DEL8', 'DEL10', 'express', 0.54, false],
      ['DEL9', 'DEL10', 'express', 0.46, false],
      ['DEL6', 'DEL10', 'express', 0.70, false],
    ]),
  },
];
