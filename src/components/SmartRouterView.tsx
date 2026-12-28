import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, Loader2, MapPin, Navigation, Route, ShieldCheck, Trash2 } from 'lucide-react';
import { IndianCityMap } from './IndianCityMap';
import { computeRouteOptions, optimizeStopSequence } from '../lib/router';
import { buildGoogleMapsMultiStopUrl, buildGoogleMapsRouteUrl } from '../lib/googleMaps';
import { fetchRealIndianRoutes, type OsrmRoute } from '../lib/osrm';
import type { IndianCity } from '../data/indianCities';
import type { ModelArtifacts, VehicleType, WeatherType } from '../types';

interface SmartRouterViewProps {
  artifacts: ModelArtifacts;
  city: IndianCity;
  darkMode: boolean;
  originId: string;
  destId: string;
  onChangeOrigin: (id: string) => void;
  onChangeDest: (id: string) => void;
  weather: WeatherType;
  onChangeWeather: (w: WeatherType) => void;
  trafficBoost: number;
  onChangeTrafficBoost: (v: number) => void;
}

export const SmartRouterView: React.FC<SmartRouterViewProps> = ({
  artifacts,
  city,
  darkMode,
  originId,
  destId,
  onChangeOrigin,
  onChangeDest,
  weather,
  onChangeWeather,
  trafficBoost,
  onChangeTrafficBoost,
}) => {
  const [vehicle, setVehicle] = useState<VehicleType>('Scooter');
  const [blockedEdges, setBlockedEdges] = useState<Set<string>>(new Set());
  const [highlightMode, setHighlightMode] = useState<string | null>(null);
  const [tapMode, setTapMode] = useState<'dest' | 'origin' | 'stop'>('dest');
  const [stops, setStops] = useState<string[]>([]);
  const [osrmRoutes, setOsrmRoutes] = useState<OsrmRoute[]>([]);
  const [loadingOsrm, setLoadingOsrm] = useState(false);

  const nodeMap = useMemo(() => new Map(city.nodes.map((n) => [n.id, n])), [city.nodes]);

  const safeOrigin = nodeMap.has(originId) ? originId : city.nodes[0].id;
  const safeDest = nodeMap.has(destId) ? destId : city.nodes[Math.min(4, city.nodes.length - 1)].id;

  // Reset stops when city changes
  useEffect(() => {
    setBlockedEdges(new Set());
    setStops(city.nodes.slice(2, 5).map((n) => n.id));
  }, [city.id]);

  // Fetch REAL street-by-street Indian roads from OSRM whenever origin/dest/conditions change
  useEffect(() => {
    const from = nodeMap.get(safeOrigin);
    const to = nodeMap.get(safeDest);
    if (!from || !to || from.id === to.id) {
      setOsrmRoutes([]);
      return;
    }
    let cancelled = false;
    setLoadingOsrm(true);
    fetchRealIndianRoutes(from, to, weather, vehicle, trafficBoost).then((res) => {
      if (cancelled) return;
      if (res && res.length > 0) {
        setOsrmRoutes(res);
      } else {
        // Offline fallback using our real GPS coordinate graph
        const fallback = computeRouteOptions(city.nodes, city.edges, safeOrigin, safeDest, {
          weather,
          vehicle,
          trafficBoost,
          blockedEdges,
        }).map((r) => ({
          mode: (r.mode === 'shortest' ? 'alt' : r.mode) as OsrmRoute['mode'],
          title: r.title,
          subtitle: r.subtitle,
          color: r.color,
          coords: r.pathNodes
            .map((id) => nodeMap.get(id))
            .filter(Boolean)
            .map((n) => [n!.lat, n!.lng] as [number, number]),
          totalDistanceKm: r.totalDistanceKm,
          freeFlowMin: r.estimatedMin,
          adjustedMin: r.estimatedMin,
          riskScore: r.riskScore,
          steps: r.pathNodes.map((id) => nodeMap.get(id)?.name ?? id),
          source: 'graph-fallback' as const,
        }));
        setOsrmRoutes(fallback);
      }
      setLoadingOsrm(false);
    });
    return () => {
      cancelled = true;
    };
  }, [safeOrigin, safeDest, city, nodeMap, weather, vehicle, trafficBoost, blockedEdges]);

  const toggleEdge = (edgeId: string) => {
    setBlockedEdges((prev) => {
      const next = new Set(prev);
      if (next.has(edgeId)) next.delete(edgeId);
      else next.add(edgeId);
      return next;
    });
  };

  const handleNodeTap = (nodeId: string) => {
    if (tapMode === 'origin') onChangeOrigin(nodeId);
    else if (tapMode === 'dest') onChangeDest(nodeId);
    else {
      setStops((prev) =>
        prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev.slice(-4), nodeId]
      );
    }
  };

  const tsp = useMemo(
    () =>
      optimizeStopSequence(city.nodes, city.edges, safeOrigin, stops, {
        weather,
        vehicle,
        trafficBoost,
        blockedEdges,
      }),
    [city.nodes, city.edges, safeOrigin, stops, weather, vehicle, trafficBoost, blockedEdges]
  );

  const isLiveOsrm = osrmRoutes.some((r) => r.source === 'osrm-live');
  const aiRoute = osrmRoutes.find((r) => r.mode === 'ai_risk');
  const altRoute = osrmRoutes.find((r) => r.mode !== 'ai_risk');

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Real Indian Street Map & Controls */}
      <div className="space-y-4 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Tap map to set:
            </span>
            {[
              { id: 'origin' as const, label: 'Pickup Hub' },
              { id: 'dest' as const, label: 'Dropoff' },
              { id: 'stop' as const, label: 'Multi-Stop' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setTapMode(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  tapMode === m.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {blockedEdges.size > 0 && (
              <button
                onClick={() => setBlockedEdges(new Set())}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" /> Clear {blockedEdges.size}
              </button>
            )}
            <select
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value as VehicleType)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
            >
              {artifacts.meta.categories.vehicles.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            <select
              value={weather}
              onChange={(e) => onChangeWeather(e.target.value as WeatherType)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
            >
              {artifacts.meta.categories.weathers.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
        </div>

        <IndianCityMap
          city={city}
          darkMode={darkMode}
          weather={weather}
          trafficBoost={trafficBoost}
          blockedEdges={blockedEdges}
          onToggleEdge={toggleEdge}
          onSelectNode={handleNodeTap}
          osrmRoutes={osrmRoutes}
          highlightRouteMode={highlightMode}
          originId={safeOrigin}
          destId={safeDest}
          stops={tapMode === 'stop' ? tsp.orderedStops : []}
        />

        {/* Route Dropdown Selectors */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-emerald-500">
              Pickup Location
            </label>
            <select
              value={safeOrigin}
              onChange={(e) => onChangeOrigin(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-white/10 dark:bg-slate-900 dark:text-white"
            >
              {city.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-indigo-500">
              Dropoff Location
            </label>
            <select
              value={safeDest}
              onChange={(e) => onChangeDest(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-white/10 dark:bg-slate-900 dark:text-white"
            >
              {city.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-2 flex justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <span>Rush Traffic</span>
              <span className="font-mono text-cyan-500">+{Math.round(trafficBoost * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.45}
              step={0.05}
              value={trafficBoost}
              onChange={(e) => onChangeTrafficBoost(parseFloat(e.target.value))}
              className="riq-slider w-full"
            />
          </div>
        </div>
      </div>

      {/* Right: Real Street Turn-by-Turn & Multi-Stop Optimizer */}
      <div className="space-y-4 xl:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Route className="h-4 w-4 text-cyan-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Real Indian Road Routes
              </h3>
            </div>
            {loadingOsrm ? (
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            ) : (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  isLiveOsrm
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {isLiveOsrm ? 'LIVE OSM ROADS' : 'OFFLINE GRAPH'}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {osrmRoutes.map((rt, idx) => {
              const isBest = rt.mode === 'ai_risk';
              const isActive = highlightMode === rt.mode;
              return (
                <button
                  key={`${rt.mode}-${idx}`}
                  onClick={() => setHighlightMode(isActive ? null : rt.mode)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    isBest
                      ? 'border-cyan-500/50 bg-cyan-500/[0.07]'
                      : 'border-slate-200 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.02]'
                  } ${isActive ? 'ring-2 ring-cyan-400' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: rt.color }}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {rt.title}
                      </span>
                    </div>
                    {isBest && (
                      <span className="rounded-full bg-cyan-500 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                        AI PICK
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {rt.subtitle}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Traffic ETA</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {rt.adjustedMin}m
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Road Dist</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {rt.totalDistanceKm} km
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">Delay Risk</div>
                      <div
                        className={`font-bold ${
                          rt.riskScore > 65
                            ? 'text-rose-500'
                            : rt.riskScore > 42
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                        }`}
                      >
                        {rt.riskScore}/100
                      </div>
                    </div>
                  </div>
                  {rt.steps.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      {rt.steps.map((st, i) => (
                        <React.Fragment key={`${st}-${i}`}>
                          <span>{st}</span>
                          {i < rt.steps.length - 1 && (
                            <ArrowRight className="h-2.5 w-2.5 opacity-60" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {aiRoute && altRoute && (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                Real street routing uses actual <strong>{city.name}</strong> roads from OpenStreetMap, adjusted for Indian peak traffic &amp; monsoon weather.
              </span>
            </div>
          )}

          {nodeMap.get(safeOrigin) && nodeMap.get(safeDest) && safeOrigin !== safeDest && (
            <a
              href={buildGoogleMapsRouteUrl(nodeMap.get(safeOrigin)!, nodeMap.get(safeDest)!)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Google Maps (Live Traffic)
            </a>
          )}
        </div>

        {/* Multi-Stop TSP Optimizer */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Navigation className="h-4 w-4 text-indigo-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Multi-Stop Sequence AI
              </h3>
            </div>
            <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-500 dark:text-indigo-300">
              2-opt TSP
            </span>
          </div>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Reorders delivery stops automatically across {city.name}. Switch tap mode to &quot;Multi-Stop&quot; to pick stops.
          </p>

          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs">
              <MapPin className="h-3.5 w-3.5 text-emerald-500" />
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                Start: {nodeMap.get(safeOrigin)?.name}
              </span>
            </div>
            {tsp.orderedStops.map((id, idx) => (
              <div
                key={id}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500 font-mono text-[10px] font-bold text-slate-950">
                    {idx + 1}
                  </span>
                  {nodeMap.get(id)?.name}
                </span>
                <button
                  onClick={() => setStops((p) => p.filter((x) => x !== id))}
                  className="text-[11px] text-slate-400 hover:text-rose-500"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl bg-indigo-500/10 px-3 py-2.5 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Optimized tour:{' '}
              <strong className="font-mono text-indigo-600 dark:text-indigo-300">
                {tsp.totalMin} min
              </strong>
            </span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              Saves {tsp.savedMin}m
            </span>
          </div>

          {nodeMap.get(safeOrigin) && tsp.orderedStops.length > 0 && (
            <a
              href={buildGoogleMapsMultiStopUrl(
                nodeMap.get(safeOrigin)!,
                tsp.orderedStops.map((id) => nodeMap.get(id)!).filter(Boolean)
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Navigate All {tsp.orderedStops.length} Stops in Google Maps
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
