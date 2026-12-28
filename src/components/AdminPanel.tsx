import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Flame,
  FlaskConical,
  Info,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Zap,
} from 'lucide-react';
import { ModelLabView } from './ModelLabView';
import { BatchAuditView } from './BatchAuditView';
import { IndianCityMap } from './IndianCityMap';
import { predictOrder } from '../lib/mlEngine';
import { formatArrivalClock, formatINR } from '../lib/format';
import type { IndianCity } from '../data/indianCities';
import type { LiveWeather } from '../lib/liveWeather';
import type { ActiveOrder, ModelArtifacts, WeatherType } from '../types';

export type AdminTab = 'overview' | 'models' | 'audit' | 'about';

interface AdminPanelProps {
  artifacts: ModelArtifacts;
  city: IndianCity;
  darkMode: boolean;
  liveWeather: LiveWeather | null;
  weather: WeatherType;
  trafficBoost: number;
  fleet: ActiveOrder[];
  resolvedIds: Set<string>;
  onResolveOrder: (orderId: string) => void;
  onReassignCourier: (orderId: string) => void;
  onResetActions: () => void;
  riskThreshold: number;
  onChangeThreshold: (t: number) => void;
  onBackToApp: () => void;
  onSignOut: () => void;
  activeShock: 'normal' | 'ipl' | 'monsoon' | 'diwali';
  onApplyShock: (shock: 'normal' | 'ipl' | 'monsoon' | 'diwali') => void;
  activeTab: AdminTab;
  onChangeTab: (t: AdminTab) => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  artifacts,
  city,
  darkMode,
  liveWeather,
  weather,
  trafficBoost,
  fleet,
  resolvedIds,
  onResolveOrder,
  onReassignCourier,
  onResetActions,
  riskThreshold,
  onChangeThreshold,
  onBackToApp,
  onSignOut,
  activeShock,
  onApplyShock,
  activeTab,
  onChangeTab,
}) => {
  const [selectedZoneFilter, setSelectedZoneFilter] = useState<string>('ALL');
  const nodeMap = useMemo(() => new Map(city.nodes.map((n) => [n.id, n])), [city.nodes]);

  const enriched = useMemo(() => {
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
      return { order: adjusted, fromNode, toNode, pred, resolved: resolvedIds.has(order.order_id) };
    });
  }, [fleet, city.nodes, nodeMap, artifacts, weather, trafficBoost, riskThreshold, resolvedIds]);

  const stats = useMemo(() => {
    const active = enriched.length;
    const atRisk = enriched.filter((x) => x.pred.riskTier === 'DELAY RISK' && !x.resolved);
    const resolvedCount = enriched.filter((x) => x.resolved).length;
    const onTimePct = Math.round(
      ((active - atRisk.length) / Math.max(active, 1)) * 100
    );
    const savedRupees = resolvedCount * 150 + Math.max(0, active - atRisk.length - resolvedCount) * 40;
    const avgEta = enriched.reduce((s, x) => s + x.pred.etaMin, 0) / Math.max(active, 1);
    return { active, atRisk, resolvedCount, onTimePct, savedRupees, avgEta };
  }, [enriched]);

  const zones = useMemo(
    () => ['ALL', ...Array.from(new Set(enriched.map((x) => x.toNode.zone)))],
    [enriched]
  );

  const alertList = useMemo(
    () =>
      enriched
        .filter((x) => selectedZoneFilter === 'ALL' || x.toNode.zone === selectedZoneFilter)
        .sort((a, b) => Number(a.resolved) - Number(b.resolved) || b.pred.lateProb - a.pred.lateProb),
    [enriched, selectedZoneFilter]
  );

  const tabs: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Ops Overview', icon: LayoutDashboard },
    { id: 'models', label: 'AI Model Lab', icon: FlaskConical },
    { id: 'audit', label: 'Data & CSV', icon: FileSpreadsheet },
    { id: 'about', label: 'About Project', icon: Info },
  ];

  return (
    <div className="space-y-5">
      {/* Admin Command Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-indigo-500/25 bg-gradient-to-r from-indigo-500/12 via-violet-500/8 to-cyan-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/25">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Admin Control Center
              </h2>
              <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                Ops &amp; AI Console
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Manage late orders, tune alert thresholds, inspect ML accuracy &amp; batch-score CSV files.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={onBackToApp}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> User App
          </button>
          <button
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {/* Indian Real-Life Shock Simulator */}
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/25 bg-gradient-to-r from-amber-500/10 via-white to-rose-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:via-white/[0.02]">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
            <Flame className="h-4 w-4 text-amber-500" />
            <span>City Shock Simulator:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'normal' as const, label: 'Normal Day' },
              { id: 'ipl' as const, label: 'IPL Match Night' },
              { id: 'monsoon' as const, label: 'Monsoon Flood' },
              { id: 'diwali' as const, label: 'Diwali Rush' },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => onApplyShock(s.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  activeShock === s.id
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'bg-white/80 text-slate-600 hover:bg-white dark:bg-white/[0.07] dark:text-slate-300 dark:hover:bg-white/15'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Clean Admin Sub-navigation */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onChangeTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Executive Ops Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 Big Executive KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>On-Time SLA Rate</span>
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="mt-2 font-mono text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {stats.onTimePct}%
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {stats.active - stats.atRisk.length} of {stats.active} orders healthy
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Needs Action</span>
                <AlertTriangle className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 font-mono text-3xl font-extrabold text-rose-600 dark:text-rose-400">
                {stats.atRisk.length}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {stats.resolvedCount} rescued this session
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Est. Refunds Saved</span>
                <Zap className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-2 font-mono text-3xl font-extrabold text-slate-900 dark:text-white">
                {formatINR(stats.savedRupees)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                ₹150 SLA penalty avoided/order
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Avg ETA · Threshold</span>
                <CheckCircle2 className="h-4 w-4 text-cyan-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold text-cyan-600 dark:text-cyan-400">
                  {stats.avgEta.toFixed(0)}m
                </span>
                <span className="font-mono text-xs text-slate-400">
                  cutoff {Math.round(riskThreshold * 100)}%
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {liveWeather ? `${city.name} ${liveWeather.tempC}°C · ${liveWeather.mappedWeather}` : `${city.name} · ${weather}`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Dispatch Intervention Queue */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:col-span-7 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Live Dispatch Action Queue
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Reassign a dedicated partner or resolve alerts in one tap
                  </p>
                </div>
                {stats.resolvedCount > 0 && (
                  <button
                    onClick={onResetActions}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
                  >
                    <RefreshCw className="h-3 w-3" /> Reset Demo
                  </button>
                )}
              </div>

              {/* Zone Filter Pills */}
              <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
                {zones.map((z) => (
                  <button
                    key={z}
                    onClick={() => setSelectedZoneFilter(z)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      selectedZoneFilter === z
                        ? 'bg-slate-900 text-white dark:bg-cyan-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300'
                    }`}
                  >
                    {z === 'ALL' ? 'All Zones' : z}
                  </button>
                ))}
              </div>

              <div className="max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
                {alertList.map(({ order, fromNode, toNode, pred, resolved }) => (
                  <div
                    key={order.order_id}
                    className={`flex flex-col gap-3 rounded-xl border p-3.5 transition sm:flex-row sm:items-center sm:justify-between ${
                      resolved
                        ? 'border-emerald-500/25 bg-emerald-500/[0.05] opacity-80'
                        : pred.riskTier === 'DELAY RISK'
                        ? 'border-rose-500/30 bg-rose-500/[0.04]'
                        : 'border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-white/[0.02]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {order.order_id}
                        </span>
                        {resolved ? (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            Rescued
                          </span>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                              pred.riskTier === 'DELAY RISK'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                : pred.riskTier === 'WATCH'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            }`}
                          >
                            {Math.round(pred.lateProb * 100)}% risk
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">
                          {order.driver} · {order.vehicle} · batch {order.active_orders_courier}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">
                        {fromNode.name} → {toNode.name} · ETA{' '}
                        <strong className="font-mono">{pred.etaMin}m</strong> ({formatArrivalClock(pred.etaMin)}) vs SLA{' '}
                        <span className="font-mono">{order.sla_target_min}m</span>
                      </div>
                    </div>

                    {!resolved && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          onClick={() => onReassignCourier(order.order_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-400"
                          title="Assign dedicated single-order EV Van / faster partner"
                        >
                          <UserCheck className="h-3.5 w-3.5" /> Dispatch Help
                        </button>
                        <button
                          onClick={() => onResolveOrder(order.order_id)}
                          className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Live Fleet Map Overview */}
            <div className="space-y-3 xl:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">
                  {city.name} Fleet Heatmap
                </h3>
                <IndianCityMap
                  city={city}
                  darkMode={darkMode}
                  weather={weather}
                  trafficBoost={trafficBoost}
                  compact
                  activeFleet={enriched.map((f) => ({
                    order: f.order,
                    fromLatLng: [f.fromNode.lat, f.fromNode.lng],
                    toLatLng: [f.toNode.lat, f.toNode.lng],
                    lateProb: f.pred.lateProb,
                    riskTier: f.resolved ? 'ON TIME' : f.pred.riskTier,
                  }))}
                />
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                <div className="mb-2 flex justify-between text-xs font-semibold">
                  <span className="text-slate-700 dark:text-slate-200">
                    Global Alert Sensitivity
                  </span>
                  <span className="font-mono text-indigo-500">
                    Alert at ≥ {Math.round(riskThreshold * 100)}% risk
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.85}
                  step={0.05}
                  value={riskThreshold}
                  onChange={(e) => onChangeThreshold(parseFloat(e.target.value))}
                  className="riq-slider w-full"
                />
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Lower % catches more late orders early; higher % cuts false alarms. Fine-tune exact ₹ savings inside <strong>AI Model Lab</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: AI Model Lab */}
      {activeTab === 'models' && (
        <ModelLabView
          artifacts={artifacts}
          riskThreshold={riskThreshold}
          onChangeThreshold={onChangeThreshold}
        />
      )}

      {/* Tab 3: Batch Orders & CSV Scorer */}
      {activeTab === 'audit' && (
        <BatchAuditView artifacts={artifacts} riskThreshold={riskThreshold} />
      )}

      {/* Tab 4: Simple Plain-English "What This Project Actually Is" */}
      {activeTab === 'about' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              What is RouteIQ? (In Simple Words)
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <strong>RouteIQ</strong> is an AI-powered <strong>Delivery Delay Predictor &amp; Smart Route Assistant</strong> — like the internal system used by <strong>Swiggy, Zomato, Blinkit, or Amazon India</strong>.
            </p>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex gap-2">
                <span className="font-bold text-cyan-500">1. Predicts Late Orders Early:</span>
                Looks at distance, traffic, rain, kitchen prep time, flyovers, and driver batch size to predict the arrival window and late-risk %.
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-cyan-500">2. Explains Why:</span>
                Instead of a black-box number, it tells you the exact reason (e.g. <em>&quot;Heavy Rain + Silk Board adds +11 min&quot;</em>).
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-cyan-500">3. Fixes Delays Before They Happen:</span>
                Suggests concrete fixes (switch Bike → EV Van, unbatch orders, reroute around bridges) and opens real turn-by-turn navigation in <strong>Google Maps</strong>.
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-cyan-500">4. Proves It Rigorously:</span>
                Includes a full Admin <strong>AI Model Lab</strong> comparing baselines vs. linear vs. boosted trees with 95% confidence intervals and ₹ cost optimization.
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              What is Real / Live vs. Simulated?
            </h3>
            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">
                  Real &amp; Live
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  OpenStreetMap Indian city maps (Bengaluru, Mumbai, Chennai, Hyderabad, Delhi NCR), real GPS coordinates, live street-by-street OSRM routing, live Open-Meteo city weather, and one-tap Google Maps live traffic navigation.
                </p>
              </div>
              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3">
                <div className="font-bold text-indigo-700 dark:text-indigo-300">
                  Real Trained ML Models (Running Offline in Browser)
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  6,000-order dataset split chronologically (60/20/20, zero leakage), trained in Python (Logistic L2, Ridge, Gradient Boosted Trees, Split-Conformal 80% intervals) with verified Python ↔ JS parity.
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                <div className="font-bold text-amber-700 dark:text-amber-300">
                  Simulated (Replaceable with CSV)
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  Active delivery orders and training history are synthetic (since Swiggy/Zomato private feeds aren&apos;t public). You can upload any real Kaggle Zomato/Indian delivery CSV inside <strong>Data &amp; CSV</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
