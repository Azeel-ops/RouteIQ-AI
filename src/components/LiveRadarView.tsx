import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudRain,
  ExternalLink,
  MessageSquareHeart,
  Navigation,
  Pause,
  Play,
  Sun,
} from 'lucide-react';
import { IndianCityMap } from './IndianCityMap';
import { DelayShieldModal } from './DelayShieldModal';
import { buildGoogleMapsRouteUrl } from '../lib/googleMaps';
import { predictOrder } from '../lib/mlEngine';
import { formatArrivalClock, friendlyStatusLabel } from '../lib/format';
import type { IndianCity } from '../data/indianCities';
import type { LiveWeather } from '../lib/liveWeather';
import type { ActiveOrder, ModelArtifacts, WeatherType } from '../types';

interface LiveRadarViewProps {
  artifacts: ModelArtifacts;
  city: IndianCity;
  darkMode: boolean;
  liveWeather: LiveWeather | null;
  onApplyLiveWeather: () => void;
  fleet: ActiveOrder[];
  selectedOrderId: string | null;
  onSelectOrder: (id: string) => void;
  weather: WeatherType;
  onChangeWeather: (w: WeatherType) => void;
  trafficBoost: number;
  onChangeTrafficBoost: (v: number) => void;
  isSimRunning: boolean;
  onToggleSim: () => void;
  riskThreshold: number;
  onOpenRouterForOrder: (origin: string, dest: string) => void;
  onOpenSimulatorForOrder: (order: ActiveOrder) => void;
}

export const LiveRadarView: React.FC<LiveRadarViewProps> = ({
  artifacts,
  city,
  darkMode,
  liveWeather,
  onApplyLiveWeather,
  fleet,
  selectedOrderId,
  onSelectOrder,
  weather,
  onChangeWeather,
  trafficBoost,
  onChangeTrafficBoost,
  isSimRunning,
  onToggleSim,
  riskThreshold,
  onOpenRouterForOrder,
  onOpenSimulatorForOrder,
}) => {
  const [shieldOpen, setShieldOpen] = React.useState(false);
  const nodeMap = useMemo(() => new Map(city.nodes.map((n) => [n.id, n])), [city.nodes]);

  const enrichedFleet = useMemo(() => {
    return fleet.map((order, idx) => {
      const fromNode = nodeMap.get(order.origin) ?? city.nodes[idx % city.nodes.length];
      const toNode = nodeMap.get(order.dest) ?? city.nodes[(idx + 4) % city.nodes.length];
      const adjusted = {
        ...order,
        zone: toNode.zone,
        weather,
        traffic_index: Math.min(1, (order.traffic_index ?? 0.5) + trafficBoost),
      };
      const pred = predictOrder(adjusted, artifacts, 'gbdt', riskThreshold);
      return { order: adjusted, fromNode, toNode, pred };
    });
  }, [fleet, city.nodes, nodeMap, artifacts, weather, trafficBoost, riskThreshold]);

  const sortedFleet = useMemo(
    () => [...enrichedFleet].sort((a, b) => b.pred.lateProb - a.pred.lateProb),
    [enrichedFleet]
  );

  const selected =
    enrichedFleet.find((f) => f.order.order_id === selectedOrderId) ?? sortedFleet[0] ?? null;

  const stats = useMemo(() => {
    const total = enrichedFleet.length;
    const delayed = enrichedFleet.filter((f) => f.pred.riskTier === 'DELAY RISK').length;
    const onTime = enrichedFleet.filter((f) => f.pred.riskTier === 'ON TIME').length;
    const avgEta =
      total === 0 ? 0 : enrichedFleet.reduce((s, f) => s + f.pred.etaMin, 0) / total;
    return { total, delayed, onTime, avgEta };
  }, [enrichedFleet]);

  const weatherOptions: { label: string; value: WeatherType }[] = [
    { label: 'Clear', value: 'Clear' },
    { label: 'Cloudy', value: 'Cloudy' },
    { label: 'Monsoon', value: 'Rain' },
    { label: 'Storm', value: 'Heavy Storm' },
  ];

  return (
    <div className="space-y-5">
      {/* Friendly Hero Status Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              stats.delayed > 0
                ? 'bg-rose-500/15 text-rose-500'
                : 'bg-emerald-500/15 text-emerald-500'
            }`}
          >
            {stats.delayed > 0 ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">
              {stats.delayed > 0
                ? `${stats.delayed} ${stats.delayed === 1 ? 'delivery needs' : 'deliveries need'} attention in ${city.name}`
                : `All ${stats.total} deliveries in ${city.name} are on track!`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {stats.onTime} on time · Average arrival in{' '}
              <strong className="font-mono text-slate-700 dark:text-slate-200">
                {stats.avgEta.toFixed(0)} min
              </strong>
              {liveWeather ? ` · ${liveWeather.tempC}°C ${liveWeather.description}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {liveWeather && (
            <button
              onClick={onApplyLiveWeather}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
            >
              Use Live Weather
            </button>
          )}
          <button
            onClick={onToggleSim}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
          >
            {isSimRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isSimRunning ? 'Pause' : 'Resume'}
          </button>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Map + Simple Scenario Bar */}
        <div className="space-y-4 xl:col-span-7">
          <IndianCityMap
            city={city}
            darkMode={darkMode}
            weather={weather}
            trafficBoost={trafficBoost}
            selectedOrderId={selected?.order.order_id ?? null}
            activeFleet={enrichedFleet.map((f) => ({
              order: f.order,
              fromLatLng: [f.fromNode.lat, f.fromNode.lng],
              toLatLng: [f.toNode.lat, f.toNode.lng],
              lateProb: f.pred.lateProb,
              riskTier: f.pred.riskTier,
            }))}
            onSelectOrder={onSelectOrder}
          />

          {/* Compact Weather + Rush Toggle */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
              {weatherOptions.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => onChangeWeather(opt.value)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    weather === opt.value
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {opt.value === 'Clear' ? (
                    <Sun className="h-3 w-3" />
                  ) : opt.value === 'Rain' || opt.value === 'Heavy Storm' ? (
                    <CloudRain className="h-3 w-3" />
                  ) : null}
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 sm:min-w-[200px]">
              <span className="whitespace-nowrap text-xs font-medium text-slate-500 dark:text-slate-400">
                Traffic
              </span>
              <input
                type="range"
                min={0}
                max={0.45}
                step={0.05}
                value={trafficBoost}
                onChange={(e) => onChangeTrafficBoost(parseFloat(e.target.value))}
                className="riq-slider w-full"
              />
              <span className="w-9 text-right font-mono text-xs font-semibold text-cyan-500">
                +{Math.round(trafficBoost * 100)}%
              </span>
            </div>
          </div>

          {/* Selected Order Action Card */}
          {selected && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {selected.order.order_id}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        selected.pred.riskTier === 'DELAY RISK'
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          : selected.pred.riskTier === 'WATCH'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      }`}
                    >
                      {friendlyStatusLabel(selected.pred.riskTier)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5 text-cyan-500" />
                      Arrives ~{formatArrivalClock(selected.pred.etaMin)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selected.order.driver} ({selected.order.vehicle}):{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {selected.fromNode.name} → {selected.toNode.name}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setShieldOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:opacity-95"
                  >
                    <MessageSquareHeart className="h-3.5 w-3.5" /> Delay Shield
                  </button>
                  <a
                    href={buildGoogleMapsRouteUrl(selected.fromNode, selected.toNode)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Google Maps
                  </a>
                  <button
                    onClick={() => onOpenRouterForOrder(selected.fromNode.id, selected.toNode.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
                  >
                    <Navigation className="h-3.5 w-3.5" /> Best Route
                  </button>
                  <button
                    onClick={() => onOpenSimulatorForOrder(selected.order)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
                  >
                    Fix Delay
                  </button>
                </div>
              </div>

              {selected.pred.factors.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-2">
                  {selected.pred.factors.slice(0, 3).map((f) => (
                    <span
                      key={f.label}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                        f.impactMin >= 0
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                      }`}
                    >
                      {f.label}:{' '}
                      <strong className="font-mono">
                        {f.impactMin >= 0 ? '+' : ''}
                        {f.impactMin.toFixed(1)}m
                      </strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Active Delivery Cards */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Active Deliveries
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any order to track on the map &amp; open Google Maps
            </p>
          </div>

          <div className="max-h-[590px] space-y-2.5 overflow-y-auto pr-1">
            {sortedFleet.map(({ order, fromNode, toNode, pred }) => {
              const isSel = selected?.order.order_id === order.order_id;
              const badgeColor =
                pred.riskTier === 'DELAY RISK'
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : pred.riskTier === 'WATCH'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300';
              return (
                <button
                  key={order.order_id}
                  onClick={() => onSelectOrder(order.order_id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    isSel
                      ? 'border-cyan-500/60 bg-cyan-500/[0.08] shadow-sm'
                      : 'border-slate-200/80 bg-slate-50/70 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {fromNode.name} → {toNode.name}
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                      {friendlyStatusLabel(pred.riskTier)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {order.driver} · {order.vehicle}
                    </span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {pred.etaMin}m <span className="font-normal text-slate-400">({formatArrivalClock(pred.etaMin)})</span>
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pred.riskTier === 'DELAY RISK'
                          ? 'bg-rose-500'
                          : pred.riskTier === 'WATCH'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.round(order.progress * 100)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {shieldOpen && selected && (
        <DelayShieldModal
          order={selected.order}
          fromName={selected.fromNode.name}
          toName={selected.toNode.name}
          prediction={selected.pred}
          onClose={() => setShieldOpen(false)}
        />
      )}
    </div>
  );
};
