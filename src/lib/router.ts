import type { CityEdge, CityNode, VehicleType, WeatherType } from '../types';

export interface RouteOption {
  mode: 'shortest' | 'fastest' | 'ai_risk';
  title: string;
  subtitle: string;
  color: string;
  pathNodes: string[];
  pathEdges: CityEdge[];
  totalDistanceKm: number;
  estimatedMin: number;
  riskScore: number; // 0-100
  bridgeCount: number;
  blockedAvoided: boolean;
}

const WEATHER_SPEED_FACTOR: Record<WeatherType, number> = {
  Clear: 1.0,
  Cloudy: 0.94,
  Rain: 0.76,
  'Heavy Storm': 0.56,
};

const VEHICLE_FACTOR: Record<VehicleType, Record<WeatherType, number>> = {
  Bike: { Clear: 0.92, Cloudy: 0.88, Rain: 0.64, 'Heavy Storm': 0.45 },
  Scooter: { Clear: 1.0, Cloudy: 0.95, Rain: 0.71, 'Heavy Storm': 0.52 },
  'EV Van': { Clear: 0.95, Cloudy: 0.94, Rain: 0.86, 'Heavy Storm': 0.74 },
  Car: { Clear: 1.02, Cloudy: 0.99, Rain: 0.87, 'Heavy Storm': 0.73 },
};

export interface RoutingConditions {
  weather: WeatherType;
  vehicle: VehicleType;
  trafficBoost: number; // 0 to 0.5
  blockedEdges: Set<string>;
}

function edgeMinutes(edge: CityEdge, cond: RoutingConditions): number {
  const weatherMult = VEHICLE_FACTOR[cond.vehicle][cond.weather];
  const wIdx =
    cond.weather === 'Clear' ? 0 : cond.weather === 'Cloudy' ? 1 : cond.weather === 'Rain' ? 2 : 3;
  const effTraffic = Math.min(1.0, edge.base_traffic + cond.trafficBoost + wIdx * 0.08);
  const floodSlowdown = edge.flood_risk * wIdx * 0.19;
  const effSpeed = Math.max(5.5, edge.speed_kmph * weatherMult / (1 + effTraffic * 1.15 + floodSlowdown));
  return (edge.distance_km / effSpeed) * 60;
}

function edgeRisk(edge: CityEdge, cond: RoutingConditions): number {
  const wIdx =
    cond.weather === 'Clear' ? 0 : cond.weather === 'Cloudy' ? 1 : cond.weather === 'Rain' ? 2 : 3;
  const bridgePenalty = edge.is_bridge ? (wIdx >= 2 ? 22 : 6) : 0;
  const marketPenalty = edge.road_type === 'market' ? 8 + cond.trafficBoost * 24 : 0;
  const floodPenalty = edge.flood_risk * wIdx * 9;
  const twoWheelExposure =
    (cond.vehicle === 'Bike' || cond.vehicle === 'Scooter') && wIdx >= 2
      ? edge.road_type === 'express'
        ? 4
        : 9
      : 0;
  return edge.base_traffic * 14 + bridgePenalty + marketPenalty + floodPenalty + twoWheelExposure;
}

function dijkstra(
  nodes: CityNode[],
  edges: CityEdge[],
  start: string,
  goal: string,
  costFn: (e: CityEdge) => number,
  blockedEdges: Set<string>
): { pathNodes: string[]; pathEdges: CityEdge[] } | null {
  const adj = new Map<string, { to: string; edge: CityEdge }[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    if (blockedEdges.has(e.id)) continue;
    adj.get(e.from)?.push({ to: e.to, edge: e });
    adj.get(e.to)?.push({ to: e.from, edge: e });
  }

  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; edge: CityEdge } | null>();
  const unvisited = new Set<string>(nodes.map((n) => n.id));
  for (const n of nodes) dist.set(n.id, Infinity);
  dist.set(start, 0);

  while (unvisited.size > 0) {
    let cur: string | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        cur = id;
      }
    }
    if (cur === null || cur === goal) break;
    unvisited.delete(cur);

    for (const nb of adj.get(cur) ?? []) {
      if (!unvisited.has(nb.to)) continue;
      const alt = best + costFn(nb.edge);
      if (alt < (dist.get(nb.to) ?? Infinity)) {
        dist.set(nb.to, alt);
        prev.set(nb.to, { node: cur, edge: nb.edge });
      }
    }
  }

  if (!prev.has(goal) && start !== goal) return null;
  const pathNodes: string[] = [goal];
  const pathEdges: CityEdge[] = [];
  let c = goal;
  while (c !== start) {
    const step = prev.get(c);
    if (!step) break;
    pathEdges.push(step.edge);
    pathNodes.push(step.node);
    c = step.node;
  }
  pathNodes.reverse();
  pathEdges.reverse();
  return { pathNodes, pathEdges };
}

function summarize(
  mode: RouteOption['mode'],
  title: string,
  subtitle: string,
  color: string,
  res: { pathNodes: string[]; pathEdges: CityEdge[] },
  cond: RoutingConditions
): RouteOption {
  const totalDistanceKm =
    Math.round(res.pathEdges.reduce((s, e) => s + e.distance_km, 0) * 10) / 10;
  const estimatedMin =
    Math.round(res.pathEdges.reduce((s, e) => s + edgeMinutes(e, cond), 0) * 10) / 10;
  const rawRisk =
    res.pathEdges.length === 0
      ? 0
      : res.pathEdges.reduce((s, e) => s + edgeRisk(e, cond), 0) / res.pathEdges.length;
  const riskScore = Math.min(98, Math.max(8, Math.round(rawRisk * 1.45)));
  const bridgeCount = res.pathEdges.filter((e) => e.is_bridge).length;
  return {
    mode,
    title,
    subtitle,
    color,
    pathNodes: res.pathNodes,
    pathEdges: res.pathEdges,
    totalDistanceKm,
    estimatedMin,
    riskScore,
    bridgeCount,
    blockedAvoided: cond.blockedEdges.size > 0,
  };
}

export function computeRouteOptions(
  nodes: CityNode[],
  edges: CityEdge[],
  start: string,
  goal: string,
  cond: RoutingConditions
): RouteOption[] {
  if (start === goal) return [];
  const shortest = dijkstra(nodes, edges, start, goal, (e) => e.distance_km, cond.blockedEdges);
  const fastest = dijkstra(nodes, edges, start, goal, (e) => edgeMinutes(e, cond), cond.blockedEdges);
  const aiRisk = dijkstra(
    nodes,
    edges,
    start,
    goal,
    (e) => edgeMinutes(e, cond) + 0.14 * edgeRisk(e, cond),
    cond.blockedEdges
  );

  const opts: RouteOption[] = [];
  if (shortest) {
    opts.push(
      summarize(
        'shortest',
        'Shortest Distance',
        'Fewest kilometers — ignores heavy bottlenecks',
        '#94a3b8',
        shortest,
        cond
      )
    );
  }
  if (fastest) {
    opts.push(
      summarize(
        'fastest',
        'Fastest Traffic',
        'Minimizes raw travel time right now',
        '#f59e0b',
        fastest,
        cond
      )
    );
  }
  if (aiRisk) {
    opts.push(
      summarize(
        'ai_risk',
        'RouteIQ Optimal',
        'Balances ETA, flood/bridge & delay risk',
        '#06b6d4',
        aiRisk,
        cond
      )
    );
  }
  return opts;
}

/**
 * Multi-stop delivery order optimizer (Nearest Neighbor + 2-opt swap refinement).
 */
export function optimizeStopSequence(
  nodes: CityNode[],
  edges: CityEdge[],
  origin: string,
  stops: string[],
  cond: RoutingConditions
): { orderedStops: string[]; totalMin: number; naiveMin: number; savedMin: number } {
  const unique = Array.from(new Set(stops.filter((s) => s !== origin)));
  if (unique.length <= 1) {
    return { orderedStops: unique, totalMin: 0, naiveMin: 0, savedMin: 0 };
  }

  const pairCost = new Map<string, number>();
  const getCost = (a: string, b: string): number => {
    const k = `${a}->${b}`;
    if (pairCost.has(k)) return pairCost.get(k)!;
    const res = dijkstra(
      nodes,
      edges,
      a,
      b,
      (e) => edgeMinutes(e, cond) + 0.1 * edgeRisk(e, cond),
      cond.blockedEdges
    );
    const c = res ? res.pathEdges.reduce((s, e) => s + edgeMinutes(e, cond), 0) : 999;
    pairCost.set(k, c);
    return c;
  };

  const seqCost = (seq: string[]) => {
    let total = 0;
    let cur = origin;
    for (const s of seq) {
      total += getCost(cur, s);
      cur = s;
    }
    return total;
  };

  const naiveMin = Math.round(seqCost(unique) * 10) / 10;

  // Nearest neighbor initial tour
  const remaining = [...unique];
  const order: string[] = [];
  let cur = origin;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestC = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const c = getCost(cur, remaining[i]);
      if (c < bestC) {
        bestC = c;
        bestIdx = i;
      }
    }
    cur = remaining.splice(bestIdx, 1)[0];
    order.push(cur);
  }

  // 2-opt improvement
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let k = i + 1; k < order.length; k++) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, k + 1).reverse(),
          ...order.slice(k + 1),
        ];
        if (seqCost(candidate) + 0.05 < seqCost(order)) {
          order.splice(0, order.length, ...candidate);
          improved = true;
        }
      }
    }
  }

  const totalMin = Math.round(seqCost(order) * 10) / 10;
  return {
    orderedStops: order,
    totalMin,
    naiveMin,
    savedMin: Math.max(0, Math.round((naiveMin - totalMin) * 10) / 10),
  };
}
