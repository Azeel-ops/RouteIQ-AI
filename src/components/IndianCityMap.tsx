import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { ActiveOrder, CityEdge, WeatherType } from '../types';
import type { IndianCity } from '../data/indianCities';
import type { OsrmRoute } from '../lib/osrm';

interface IndianCityMapProps {
  city: IndianCity;
  darkMode: boolean;
  weather: WeatherType;
  trafficBoost: number;
  blockedEdges?: Set<string>;
  onToggleEdge?: (edgeId: string) => void;
  onSelectNode?: (nodeId: string) => void;
  selectedOrderId?: string | null;
  activeFleet?: {
    order: ActiveOrder;
    fromLatLng: [number, number];
    toLatLng: [number, number];
    lateProb: number;
    riskTier: string;
  }[];
  onSelectOrder?: (orderId: string) => void;
  osrmRoutes?: OsrmRoute[];
  highlightRouteMode?: string | null;
  originId?: string;
  destId?: string;
  stops?: string[];
  compact?: boolean;
}

function edgeStroke(edge: CityEdge, trafficBoost: number, weather: WeatherType, blocked: boolean): string {
  if (blocked) return '#ef4444';
  const wIdx = weather === 'Clear' ? 0 : weather === 'Cloudy' ? 1 : weather === 'Rain' ? 2 : 3;
  const eff = Math.min(1, edge.base_traffic + trafficBoost + wIdx * 0.08 + (edge.is_bridge && wIdx >= 2 ? 0.18 : 0));
  if (eff > 0.8) return '#f43f5e';
  if (eff > 0.58) return '#f59e0b';
  return '#10b981';
}

export const IndianCityMap: React.FC<IndianCityMapProps> = ({
  city,
  darkMode,
  weather,
  trafficBoost,
  blockedEdges = new Set(),
  onToggleEdge,
  onSelectNode,
  selectedOrderId,
  activeFleet = [],
  onSelectOrder,
  osrmRoutes = [],
  highlightRouteMode,
  originId,
  destId,
  stops = [],
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const lastCityIdRef = useRef<string>(city.id);

  const nodeMap = useMemo(() => new Map(city.nodes.map((n) => [n.id, n])), [city.nodes]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: city.center,
      zoom: city.zoom,
      zoomControl: true,
      attributionControl: true,
    });
    const tileUrl = darkMode
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
    tileRef.current = L.tileLayer(tileUrl, {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Switch tile theme when dark/light mode changes
  useEffect(() => {
    if (!mapRef.current || !tileRef.current) return;
    const tileUrl = darkMode
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
    tileRef.current.setUrl(tileUrl);
  }, [darkMode]);

  // Fly to city when user switches Indian cities
  useEffect(() => {
    if (!mapRef.current) return;
    if (lastCityIdRef.current !== city.id) {
      mapRef.current.flyTo(city.center, city.zoom, { duration: 1.0 });
      lastCityIdRef.current = city.id;
    }
  }, [city.id, city.center, city.zoom]);

  // Draw real roads, hotspots, nodes, OSRM routes, and moving couriers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group || !mapRef.current) return;
    group.clearLayers();

    // 1. Hotspots (Silk Board, Hebbal Flyover, etc.)
    for (const hs of city.hotspots) {
      L.circle([hs.lat, hs.lng], {
        radius: 580,
        color: '#f43f5e',
        weight: 1,
        opacity: 0.45,
        fillColor: '#f43f5e',
        fillOpacity: weather === 'Heavy Storm' ? 0.24 : 0.13,
      })
        .bindTooltip(`<b>${hs.name}</b><br/>${hs.note}`, { direction: 'top' })
        .addTo(group);
    }

    // 2. City network corridors (shown faintly when live OSRM roads are active)
    const hasOsrm = osrmRoutes.length > 0;
    for (const edge of city.edges) {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      const blocked = blockedEdges.has(edge.id);
      const color = edgeStroke(edge, trafficBoost, weather, blocked);
      const line = L.polyline(
        [
          [a.lat, a.lng],
          [b.lat, b.lng],
        ],
        {
          color,
          weight: blocked ? 4.5 : hasOsrm ? 2 : 3,
          opacity: blocked ? 0.95 : hasOsrm ? 0.28 : 0.55,
          dashArray: blocked ? '6 6' : edge.is_bridge ? '4 5' : undefined,
        }
      );
      if (onToggleEdge) {
        line.on('click', () => onToggleEdge(edge.id));
        line.bindTooltip(
          `${a.name} ↔ ${b.name} (${edge.distance_km} km)${blocked ? ' · BLOCKED' : ' · Click to block'}`,
          { sticky: true }
        );
      }
      line.addTo(group);
    }

    // 3. Real OSRM street-by-street Indian road routes
    for (const rt of osrmRoutes) {
      if (rt.coords.length < 2) continue;
      const focused = !highlightRouteMode || highlightRouteMode === rt.mode;
      L.polyline(rt.coords, {
        color: rt.color,
        weight: rt.mode === 'ai_risk' ? 6 : 4,
        opacity: focused ? (rt.mode === 'ai_risk' ? 0.95 : 0.72) : 0.2,
        dashArray: rt.mode === 'ai_risk' ? undefined : '8 6',
      })
        .bindTooltip(
          `<b>${rt.title}</b><br/>${rt.totalDistanceKm} km · ${rt.adjustedMin} min · Risk ${rt.riskScore}/100`,
          { sticky: true }
        )
        .addTo(group);
    }

    // 4. Real landmark nodes
    for (const n of city.nodes) {
      const isOrigin = originId === n.id;
      const isDest = destId === n.id;
      const stopIdx = stops.indexOf(n.id);
      const isStop = stopIdx >= 0;

      const fill = isOrigin
        ? '#10b981'
        : isDest
        ? '#6366f1'
        : isStop
        ? '#06b6d4'
        : n.hub
        ? '#e2e8f0'
        : '#64748b';

      const marker = L.circleMarker([n.lat, n.lng], {
        radius: isOrigin || isDest || isStop ? 9 : n.hub ? 6 : 4.5,
        color: '#0b1120',
        weight: 2,
        fillColor: fill,
        fillOpacity: 0.95,
      });

      marker.bindTooltip(
        isStop
          ? `Stop ${stopIdx + 1}: ${n.name}`
          : isOrigin
          ? `Pickup: ${n.name}`
          : isDest
          ? `Dropoff: ${n.name}`
          : `${n.name} (${n.zone})`,
        { direction: 'top', offset: [0, -6] }
      );

      if (onSelectNode) {
        marker.on('click', () => onSelectNode(n.id));
      }
      marker.addTo(group);

      // Subtle permanent label for hubs / selected endpoints
      if (isOrigin || isDest || isStop || n.hub) {
        L.marker([n.lat, n.lng], {
          interactive: false,
          icon: L.divIcon({
            className: 'riq-map-label',
            html: `<span style="
              background:${darkMode ? 'rgba(7,11,20,0.78)' : 'rgba(255,255,255,0.88)'};
              color:${isOrigin ? '#10b981' : isDest ? '#6366f1' : darkMode ? '#e2e8f0' : '#0f172a'};
              border:1px solid ${darkMode ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)'};
              padding:1px 5px;border-radius:6px;font-size:10px;font-weight:600;white-space:nowrap;
              box-shadow:0 2px 6px rgba(0,0,0,0.25);
            ">${isStop ? `${stopIdx + 1}. ` : ''}${n.name}</span>`,
            iconSize: [0, 0],
            iconAnchor: [-8, 6],
          }),
        }).addTo(group);
      }
    }

    // 5. Live moving delivery fleet markers
    for (const item of activeFleet) {
      const [lat1, lng1] = item.fromLatLng;
      const [lat2, lng2] = item.toLatLng;
      const lat = lat1 + (lat2 - lat1) * item.order.progress;
      const lng = lng1 + (lng2 - lng1) * item.order.progress;
      const isSel = selectedOrderId === item.order.order_id;
      const c =
        item.riskTier === 'DELAY RISK'
          ? '#f43f5e'
          : item.riskTier === 'WATCH'
          ? '#f59e0b'
          : '#10b981';

      if (isSel) {
        L.polyline([item.fromLatLng, item.toLatLng], {
          color: c,
          weight: 3.5,
          dashArray: '6 6',
          opacity: 0.9,
        }).addTo(group);
      }

      const icon = L.divIcon({
        className: 'riq-courier-dot',
        html: `<div style="
          width:${isSel ? 18 : 13}px;height:${isSel ? 18 : 13}px;border-radius:999px;
          background:${c};border:2.5px solid #fff;
          box-shadow:0 0 ${isSel ? '14px' : '8px'} ${c};
          cursor:pointer;
        "></div>`,
        iconSize: [isSel ? 18 : 13, isSel ? 18 : 13],
        iconAnchor: [isSel ? 9 : 6.5, isSel ? 9 : 6.5],
      });

      const m = L.marker([lat, lng], { icon });
      m.bindTooltip(
        `<b>${item.order.order_id}</b> · ${item.order.driver}<br/>${item.order.vehicle} · ${Math.round(
          item.lateProb * 100
        )}% delay risk`,
        { direction: 'top', offset: [0, -8] }
      );
      if (onSelectOrder) {
        m.on('click', () => onSelectOrder(item.order.order_id));
      }
      m.addTo(group);
    }
  }, [
    city,
    nodeMap,
    weather,
    trafficBoost,
    blockedEdges,
    osrmRoutes,
    highlightRouteMode,
    originId,
    destId,
    stops,
    activeFleet,
    selectedOrderId,
    darkMode,
    onSelectNode,
    onToggleEdge,
    onSelectOrder,
  ]);

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 ${
        compact ? 'h-[300px]' : 'h-[370px] sm:h-[440px] lg:h-[460px]'
      }`}
    >
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Live Badge Overlay */}
      <div className="pointer-events-none absolute top-3 right-3 z-[400] flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold text-emerald-300 backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          LIVE MAP · {city.name.toUpperCase()}
        </span>
      </div>

      {/* Bottom Legend */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-2.5 rounded-full border border-white/15 bg-slate-950/80 px-3 py-1 text-[10px] font-medium text-slate-200 backdrop-blur-md">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Smooth / On Time
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-400" /> Heavy / Watch
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-rose-400" /> Jam / Delay Risk
        </span>
      </div>
    </div>
  );
};
