import React, { useMemo } from 'react';
import type { ActiveOrder, CityEdge, CityNode, WeatherType } from '../types';
import type { RouteOption } from '../lib/router';

interface CityMapProps {
  nodes: CityNode[];
  edges: CityEdge[];
  weather: WeatherType;
  trafficBoost: number;
  blockedEdges?: Set<string>;
  onToggleEdge?: (edgeId: string) => void;
  onSelectNode?: (nodeId: string) => void;
  selectedOrder?: ActiveOrder | null;
  activeFleet?: { order: ActiveOrder; pathNodes: string[]; lateProb: number; riskTier: string }[];
  onSelectOrder?: (orderId: string) => void;
  routes?: RouteOption[];
  highlightRouteMode?: string | null;
  originId?: string;
  destId?: string;
  stops?: string[];
  compact?: boolean;
}

function edgeColor(edge: CityEdge, trafficBoost: number, weather: WeatherType, isBlocked: boolean): string {
  if (isBlocked) return '#ef4444';
  const wIdx = weather === 'Clear' ? 0 : weather === 'Cloudy' ? 1 : weather === 'Rain' ? 2 : 3;
  const eff = Math.min(1, edge.base_traffic + trafficBoost + wIdx * 0.08 + (edge.is_bridge && wIdx >= 2 ? 0.2 : 0));
  if (eff > 0.78) return '#f43f5e';
  if (eff > 0.56) return '#f59e0b';
  return '#334155';
}

function interpolateOnPath(
  pathNodes: string[],
  nodeMap: Map<string, CityNode>,
  progress: number
): { x: number; y: number } {
  if (pathNodes.length === 0) return { x: 50, y: 50 };
  if (pathNodes.length === 1) {
    const n = nodeMap.get(pathNodes[0]);
    return { x: n?.x ?? 50, y: n?.y ?? 50 };
  }
  const segCount = pathNodes.length - 1;
  const scaled = Math.max(0, Math.min(0.9999, progress)) * segCount;
  const idx = Math.floor(scaled);
  const t = scaled - idx;
  const a = nodeMap.get(pathNodes[idx])!;
  const b = nodeMap.get(pathNodes[idx + 1])!;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export const CityMap: React.FC<CityMapProps> = ({
  nodes,
  edges,
  weather,
  trafficBoost,
  blockedEdges = new Set(),
  onToggleEdge,
  onSelectNode,
  selectedOrder,
  activeFleet = [],
  onSelectOrder,
  routes = [],
  highlightRouteMode,
  originId,
  destId,
  stops = [],
  compact = false,
}) => {
  const nodeMap = useMemo(() => {
    const m = new Map<string, CityNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const isStormy = weather === 'Rain' || weather === 'Heavy Storm';

  const zoneLabels = [
    { label: 'CAMPUS NORTH', x: 50, y: 6.5 },
    { label: 'OLD MARKET', x: 18, y: 24.5 },
    { label: 'TECH PARK', x: 80, y: 24.5 },
    { label: 'CENTRAL HUB', x: 50, y: 42.5 },
    { label: 'RIVERFRONT', x: 30, y: 78.5 },
    { label: 'HARBOR EAST', x: 81, y: 62.5 },
  ];

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-[#0b1120] dark:border-white/10 ${
        compact ? 'aspect-[4/3]' : 'aspect-[16/11] sm:aspect-[16/10]'
      }`}
    >
      {/* Subtle Weather Overlay */}
      {isStormy && (
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            weather === 'Heavy Storm'
              ? 'bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.18),transparent_70%),radial-gradient(ellipse_at_bottom_left,rgba(99,102,241,0.18),transparent_65%)]'
              : 'bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.11),transparent_70%)]'
          }`}
        />
      )}

      {/* Map SVG */}
      <svg viewBox="0 0 100 100" className="h-full w-full select-none">
        <defs>
          <pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M 8 0 L 0 0 0 8" fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="0.2" />
          </pattern>
          <linearGradient id="riverGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="rgba(14,165,233,0.08)" />
            <stop offset="50%" stopColor="rgba(6,182,212,0.19)" />
            <stop offset="100%" stopColor="rgba(14,165,233,0.09)" />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="0.9" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Grid backdrop */}
        <rect width="100" height="100" fill="url(#grid)" />

        {/* Stylized River running across the south-central band */}
        <path
          d="M -2 62 Q 22 57, 40 62 T 78 63 Q 92 61, 104 65 L 104 71 Q 90 66, 76 68 T 38 66 Q 20 62, -2 68 Z"
          fill="url(#riverGrad)"
          stroke="rgba(56,189,248,0.22)"
          strokeWidth="0.25"
        />

        {/* Zone watermarks */}
        {zoneLabels.map((z) => (
          <text
            key={z.label}
            x={z.x}
            y={z.y}
            textAnchor="middle"
            fontSize="2.0"
            fontWeight="700"
            letterSpacing="0.35"
            fill="rgba(148,163,184,0.34)"
          >
            {z.label}
          </text>
        ))}

        {/* Base road network edges */}
        {edges.map((e) => {
          const a = nodeMap.get(e.from);
          const b = nodeMap.get(e.to);
          if (!a || !b) return null;
          const isBlocked = blockedEdges.has(e.id);
          const stroke = edgeColor(e, trafficBoost, weather, isBlocked);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g
              key={e.id}
              onClick={onToggleEdge ? () => onToggleEdge(e.id) : undefined}
              className={onToggleEdge ? 'cursor-pointer' : ''}
            >
              {/* Invisible wider hit area for mobile taps */}
              {onToggleEdge && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="transparent"
                  strokeWidth="3.2"
                />
              )}
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={e.road_type === 'express' ? 1.05 : e.is_bridge ? 1.15 : 0.72}
                strokeDasharray={isBlocked ? '1.3,1.0' : e.is_bridge ? '2.2,0.7' : undefined}
                strokeLinecap="round"
                opacity={isBlocked ? 0.95 : 0.78}
              />
              {isBlocked && (
                <g transform={`translate(${mx}, ${my})`}>
                  <circle r="1.75" fill="#ef4444" stroke="#0b1120" strokeWidth="0.4" />
                  <path
                    d="M -0.75 -0.75 L 0.75 0.75 M 0.75 -0.75 L -0.75 0.75"
                    stroke="#fff"
                    strokeWidth="0.42"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </g>
          );
        })}

        {/* Highlighted selected order route in Live Radar */}
        {selectedOrder &&
          activeFleet
            .filter((f) => f.order.order_id === selectedOrder.order_id)
            .map((f) => {
              const pts = f.pathNodes
                .map((id) => nodeMap.get(id))
                .filter(Boolean)
                .map((n) => `${n!.x},${n!.y}`)
                .join(' ');
              const c =
                f.riskTier === 'DELAY RISK'
                  ? '#f43f5e'
                  : f.riskTier === 'WATCH'
                  ? '#f59e0b'
                  : '#10b981';
              return (
                <polyline
                  key={f.order.order_id}
                  points={pts}
                  fill="none"
                  stroke={c}
                  strokeWidth="1.5"
                  strokeDasharray="2.5,1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#glow)"
                  className="animate-route-dash"
                />
              );
            })}

        {/* Smart Router compared paths */}
        {routes.map((rt) => {
          const isFocus = !highlightRouteMode || highlightRouteMode === rt.mode;
          const pts = rt.pathNodes
            .map((id) => nodeMap.get(id))
            .filter(Boolean)
            .map((n) => `${n!.x},${n!.y}`)
            .join(' ');
          return (
            <polyline
              key={rt.mode}
              points={pts}
              fill="none"
              stroke={rt.color}
              strokeWidth={rt.mode === 'ai_risk' ? 1.85 : 1.15}
              strokeOpacity={isFocus ? (rt.mode === 'ai_risk' ? 0.98 : 0.72) : 0.16}
              strokeDasharray={rt.mode === 'ai_risk' ? '2.8,1.5' : rt.mode === 'fastest' ? '1.2,1.2' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              filter={isFocus && rt.mode === 'ai_risk' ? 'url(#glow)' : undefined}
              className={isFocus && rt.mode === 'ai_risk' ? 'animate-route-dash' : ''}
            />
          );
        })}

        {/* City Nodes */}
        {nodes.map((n) => {
          const isOrigin = originId === n.id;
          const isDest = destId === n.id;
          const stopIdx = stops.indexOf(n.id);
          const isStop = stopIdx >= 0;
          return (
            <g
              key={n.id}
              onClick={onSelectNode ? () => onSelectNode(n.id) : undefined}
              className={onSelectNode ? 'cursor-pointer' : ''}
            >
              {(isOrigin || isDest) && (
                <circle
                  cx={n.x}
                  cy={n.y}
                  r="2.6"
                  fill={isOrigin ? 'rgba(16,185,129,0.28)' : 'rgba(99,102,241,0.32)'}
                  className="animate-pulse-ring"
                />
              )}
              <circle
                cx={n.x}
                cy={n.y}
                r={isOrigin || isDest || isStop ? 2.15 : n.hub ? 1.55 : 1.0}
                fill={
                  isOrigin
                    ? '#10b981'
                    : isDest
                    ? '#6366f1'
                    : isStop
                    ? '#06b6d4'
                    : n.hub
                    ? '#e2e8f0'
                    : '#64748b'
                }
                stroke="#0b1120"
                strokeWidth="0.45"
              />
              {isStop && (
                <text
                  x={n.x}
                  y={n.y + 0.72}
                  textAnchor="middle"
                  fontSize="1.95"
                  fontWeight="800"
                  fill="#0b1120"
                >
                  {stopIdx + 1}
                </text>
              )}
              {(n.hub || isOrigin || isDest || isStop) && (
                <text
                  x={n.x}
                  y={n.y + (n.y > 80 ? -3.0 : 3.9)}
                  textAnchor="middle"
                  fontSize="1.85"
                  fontWeight={isOrigin || isDest ? '700' : '500'}
                  fill={isOrigin ? '#6ee7b7' : isDest ? '#c7d2fe' : '#cbd5e1'}
                >
                  {n.name}
                </text>
              )}
            </g>
          );
        })}

        {/* Animated Fleet Couriers */}
        {activeFleet.map((item) => {
          const pos = interpolateOnPath(item.pathNodes, nodeMap, item.order.progress);
          const isSel = selectedOrder?.order_id === item.order.order_id;
          const color =
            item.riskTier === 'DELAY RISK'
              ? '#f43f5e'
              : item.riskTier === 'WATCH'
              ? '#f59e0b'
              : '#10b981';
          return (
            <g
              key={item.order.order_id}
              transform={`translate(${pos.x}, ${pos.y})`}
              onClick={onSelectOrder ? () => onSelectOrder(item.order.order_id) : undefined}
              className="cursor-pointer transition-transform duration-300"
            >
              {(item.riskTier === 'DELAY RISK' || isSel) && (
                <circle r="2.2" fill={color} opacity="0.32" className="animate-pulse-ring" />
              )}
              <circle
                r={isSel ? 2.25 : 1.55}
                fill={color}
                stroke="#0b1120"
                strokeWidth="0.55"
              />
              <circle r={0.5} fill="#fff" />
              {isSel && (
                <g transform="translate(0, -4.3)">
                  <rect
                    x="-7.5"
                    y="-2.4"
                    width="15"
                    height="3.4"
                    rx="1"
                    fill="rgba(15,23,42,0.92)"
                    stroke={color}
                    strokeWidth="0.32"
                  />
                  <text
                    y="-0.1"
                    textAnchor="middle"
                    fontSize="1.65"
                    fontWeight="700"
                    fill="#f8fafc"
                  >
                    {item.order.driver} · {Math.round(item.lateProb * 100)}%
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Compact Legend Overlay */}
      <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-slate-300 sm:bottom-3 sm:left-3 sm:right-3 sm:text-xs">
        <div className="flex flex-wrap items-center gap-2.5 rounded-full border border-white/10 bg-slate-950/75 px-3 py-1 backdrop-blur-md">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Clear / On Time
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Heavy / Watch
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> Risk / Jam
          </span>
        </div>
        {onToggleEdge && (
          <div className="rounded-full border border-cyan-500/30 bg-cyan-950/70 px-2.5 py-1 text-cyan-200 backdrop-blur-md">
            Tap any road to block / unblock
          </div>
        )}
      </div>
    </div>
  );
};
