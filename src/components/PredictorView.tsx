import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { predictOrder } from '../lib/mlEngine';
import { formatArrivalClock, friendlyStatusLabel, plainHeadline } from '../lib/format';
import type {
  ModelArtifacts,
  OrderInput,
  TimeSlotType,
  VehicleType,
  WeatherType,
  ZoneType,
} from '../types';

interface PredictorViewProps {
  artifacts: ModelArtifacts;
  input: OrderInput;
  onChangeInput: (next: OrderInput) => void;
  riskThreshold: number;
}

const DEFAULT_ORDER: OrderInput = {
  distance_km: 6.4,
  weather: 'Rain',
  vehicle: 'Bike',
  zone: 'Silk Board',
  time_slot: 'Evening Rush',
  is_weekend: 0,
  order_items: 4,
  active_orders_courier: 3,
  traffic_index: 0.82,
  prep_time_min: 16,
  driver_rating: 4.1,
  road_incident: 1,
  is_bridge_route: 1,
  hub_backlog: 0.56,
  sla_target_min: 42,
};

export const PredictorView: React.FC<PredictorViewProps> = ({
  artifacts,
  input,
  onChangeInput,
  riskThreshold,
}) => {
  const [modelKey, setModelKey] = useState<'gbdt' | 'linear' | 'baseline'>('gbdt');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const result = useMemo(
    () => predictOrder(input, artifacts, modelKey, riskThreshold),
    [input, artifacts, modelKey, riskThreshold]
  );

  const update = <K extends keyof OrderInput>(key: K, value: OrderInput[K]) => {
    onChangeInput({ ...input, [key]: value });
  };

  const probPct = Math.round(result.lateProb * 100);
  const gaugeColor =
    result.riskTier === 'DELAY RISK'
      ? '#f43f5e'
      : result.riskTier === 'WATCH'
      ? '#f59e0b'
      : '#10b981';

  // Time-Travel Departure Advisor: real GBDT forecast across 5 time windows today
  const bestTimeForecast = useMemo(() => {
    const slots: { slot: TimeSlotType; label: string; traffic: number; backlog: number; prepDelta: number }[] = [
      { slot: 'Morning', label: '9 AM', traffic: 0.42, backlog: 0.18, prepDelta: -2 },
      { slot: 'Lunch Peak', label: '1 PM', traffic: 0.78, backlog: 0.48, prepDelta: 3 },
      { slot: 'Afternoon', label: '4 PM', traffic: 0.36, backlog: 0.16, prepDelta: -3 },
      { slot: 'Evening Rush', label: '7 PM', traffic: 0.88, backlog: 0.56, prepDelta: 4 },
      { slot: 'Late Night', label: '10 PM', traffic: 0.20, backlog: 0.12, prepDelta: -3 },
    ];
    const items = slots.map((s) => {
      const p = predictOrder(
        {
          ...input,
          time_slot: s.slot,
          traffic_index: s.traffic,
          hub_backlog: s.backlog,
          prep_time_min: Math.max(5, Math.min(34, (input.prep_time_min ?? 12) + s.prepDelta)),
        },
        artifacts,
        'gbdt',
        riskThreshold
      );
      return { ...s, eta: p.etaMin, prob: Math.round(p.lateProb * 100) };
    });
    const best = items.reduce((a, b) => (b.eta < a.eta ? b : a));
    const worst = items.reduce((a, b) => (b.eta > a.eta ? b : a));
    return { items, best, savedVsWorst: Math.round((worst.eta - best.eta) * 10) / 10 };
  }, [input, artifacts, riskThreshold]);

  const chartData = result.factors.map((f) => ({
    name: f.label.length > 20 ? f.label.slice(0, 20) + '…' : f.label,
    impact: f.impactMin,
  }));

  const r = 64;
  const circ = Math.PI * r;
  const dashOffset = circ * (1 - result.lateProb);

  const rangeMin = 5;
  const rangeMax = Math.max(90, result.p90 + 8, input.sla_target_min + 8);
  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - rangeMin) / (rangeMax - rangeMin)) * 100));

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Simple 2-Step Inputs */}
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:col-span-5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Check Delivery ETA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust the basics — your arrival time updates instantly
            </p>
          </div>
          <button
            onClick={() => onChangeInput(DEFAULT_ORDER)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/5"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>

        {/* Step 1: Area & Time */}
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-500">
            1. Where &amp; When
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Area
              </label>
              <select
                value={input.zone}
                onChange={(e) => update('zone', e.target.value as ZoneType)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-cyan-500 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
              >
                {artifacts.meta.categories.zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Time Slot
              </label>
              <select
                value={input.time_slot}
                onChange={(e) => update('time_slot', e.target.value as TimeSlotType)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-cyan-500 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
              >
                {artifacts.meta.categories.time_slots.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">Distance</span>
              <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">
                {input.distance_km.toFixed(1)} km
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={16}
              step={0.2}
              value={input.distance_km}
              onChange={(e) => update('distance_km', parseFloat(e.target.value))}
              className="riq-slider w-full"
            />
          </div>
        </div>

        {/* Step 2: Conditions */}
        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-white/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">
            2. Current Conditions
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {artifacts.meta.categories.weathers.map((w: WeatherType) => (
              <button
                key={w}
                onClick={() => update('weather', w)}
                className={`rounded-xl px-2 py-2.5 text-xs font-semibold transition ${
                  input.weather === w
                    ? 'bg-cyan-500 text-slate-950 shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300'
                }`}
              >
                {w === 'Heavy Storm' ? 'Storm' : w === 'Rain' ? 'Monsoon' : w}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {artifacts.meta.categories.vehicles.map((v: VehicleType) => (
              <button
                key={v}
                onClick={() => update('vehicle', v)}
                className={`rounded-xl px-2 py-2.5 text-xs font-semibold transition ${
                  input.vehicle === v
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">Traffic Level</span>
              <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">
                {Math.round((input.traffic_index ?? 0.5) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.02}
              value={input.traffic_index ?? 0.5}
              onChange={(e) => update('traffic_index', parseFloat(e.target.value))}
              className="riq-slider w-full"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Promised Time (SLA)
              </span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                {Math.round(input.sla_target_min)} min
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={85}
              step={1}
              value={input.sla_target_min}
              onChange={(e) => update('sla_target_min', parseFloat(e.target.value))}
              className="riq-slider w-full"
            />
          </div>
        </div>

        {/* Collapsible Advanced Controls */}
        <div className="border-t border-slate-100 pt-3 dark:border-white/10">
          <button
            onClick={() => setShowAdvanced((s) => !s)}
            className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.07]"
          >
            <span>More Options (Prep time, Incidents, Model)</span>
            {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3">
              {[
                {
                  label: 'Kitchen / Hub Prep Time',
                  value: input.prep_time_min ?? 12,
                  display: `${Math.round(input.prep_time_min ?? 12)} min`,
                  min: 3,
                  max: 34,
                  step: 1,
                  onChange: (v: number) => update('prep_time_min', v),
                },
                {
                  label: 'Orders Carried by Partner',
                  value: input.active_orders_courier,
                  display: `${input.active_orders_courier}`,
                  min: 1,
                  max: 6,
                  step: 1,
                  onChange: (v: number) => update('active_orders_courier', v),
                },
                {
                  label: 'Hub Backlog Queue',
                  value: input.hub_backlog,
                  display: `${Math.round(input.hub_backlog * 100)}%`,
                  min: 0.05,
                  max: 0.95,
                  step: 0.05,
                  onChange: (v: number) => update('hub_backlog', v),
                },
                {
                  label: 'Partner Rating',
                  value: input.driver_rating ?? 4.4,
                  display: `${(input.driver_rating ?? 4.4).toFixed(1)} ★`,
                  min: 2.8,
                  max: 5,
                  step: 0.1,
                  onChange: (v: number) => update('driver_rating', v),
                },
              ].map((s) => (
                <div key={s.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{s.label}</span>
                    <span className="font-mono font-semibold text-cyan-500">{s.display}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.value}
                    onChange={(e) => s.onChange(parseFloat(e.target.value))}
                    className="riq-slider w-full"
                  />
                </div>
              ))}

              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: 'Accident',
                    active: input.road_incident === 1,
                    onClick: () => update('road_incident', input.road_incident ? 0 : 1),
                  },
                  {
                    label: 'Flyover',
                    active: input.is_bridge_route === 1,
                    onClick: () => update('is_bridge_route', input.is_bridge_route ? 0 : 1),
                  },
                  {
                    label: 'Weekend',
                    active: input.is_weekend === 1,
                    onClick: () => update('is_weekend', input.is_weekend ? 0 : 1),
                  },
                ].map((t) => (
                  <button
                    key={t.label}
                    onClick={t.onClick}
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                      t.active
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400'
                    }`}
                  >
                    {t.label}: {t.active ? 'ON' : 'OFF'}
                  </button>
                ))}
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold text-slate-500">AI Model</div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
                  {[
                    { key: 'gbdt' as const, label: 'GBDT (Best)' },
                    { key: 'linear' as const, label: 'Linear' },
                    { key: 'baseline' as const, label: 'Baseline' },
                  ].map((m) => (
                    <button
                      key={m.key}
                      onClick={() => setModelKey(m.key)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                        modelKey === m.key
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Clear Instant Answer */}
      <div className="space-y-5 xl:col-span-7">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-500" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {plainHeadline(result.lateProb)}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-cyan-500" />
              Arrives ~{formatArrivalClock(result.etaMin)}
            </span>
          </div>

          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
            <div className="flex flex-col items-center justify-center">
              <svg viewBox="0 0 180 106" className="w-full max-w-[230px]">
                <path
                  d="M 26 90 A 64 64 0 0 1 154 90"
                  fill="none"
                  stroke="rgba(148,163,184,0.2)"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
                <path
                  d="M 26 90 A 64 64 0 0 1 154 90"
                  fill="none"
                  stroke={gaugeColor}
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-500"
                />
                <text
                  x="90"
                  y="74"
                  textAnchor="middle"
                  fontSize="30"
                  fontWeight="800"
                  className="fill-slate-900 font-mono dark:fill-white"
                >
                  {probPct}%
                </text>
                <text
                  x="90"
                  y="94"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill={gaugeColor}
                >
                  {friendlyStatusLabel(result.riskTier).toUpperCase()}
                </text>
              </svg>
              <p className="mt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                Chance of crossing the {input.sla_target_min} min promise
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Expected ETA
                  </div>
                  <div className="mt-0.5 font-mono text-2xl font-extrabold text-cyan-600 dark:text-cyan-400">
                    {result.etaMin}
                    <span className="ml-1 text-xs font-medium text-slate-400">min</span>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    vs. Promise
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-2xl font-extrabold ${
                      result.delayVsSla > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {result.delayVsSla > 0 ? `+${result.delayVsSla}m late` : `${result.delayVsSla}m`}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Likely Arrival Range
                  </span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {formatArrivalClock(result.p10)} – {formatArrivalClock(result.p90)}
                  </span>
                </div>
                <div className="relative h-5 rounded-full bg-slate-100 dark:bg-white/10">
                  <div
                    className="absolute top-0 bottom-0 rounded-full bg-cyan-500/35 transition-all duration-300"
                    style={{
                      left: `${toPct(result.p10)}%`,
                      width: `${Math.max(4, toPct(result.p90) - toPct(result.p10))}%`,
                    }}
                  />
                  <div
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan-500 shadow transition-all duration-300"
                    style={{ left: `${toPct(result.etaMin)}%` }}
                  />
                  <div
                    className="absolute -top-1 -bottom-1 w-0.5 bg-rose-500 transition-all duration-300"
                    style={{ left: `${toPct(input.sla_target_min)}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>{result.p10}m</span>
                  <span className="font-semibold text-rose-500">
                    Promise: {input.sla_target_min}m
                  </span>
                  <span>{result.p90}m</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 1-Tap Fixes Right Below Answer */}
        <div className="rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/[0.08] via-white to-indigo-500/[0.06] p-5 dark:from-cyan-500/10 dark:via-white/[0.02] dark:to-indigo-500/10">
          <div className="mb-3 flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-cyan-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Quick Ways to Make It Faster
            </h3>
          </div>
          {result.recommendations.length === 0 ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {modelKey !== 'gbdt'
                ? 'Switch to GBDT (Best) under More Options to see smart fixes.'
                : 'This delivery is already well-optimized!'}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {result.recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white/85 p-3 dark:border-white/10 dark:bg-slate-950/60"
                >
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {rec.action}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      -{rec.savedMin.toFixed(1)} min
                    </span>
                    <button
                      onClick={() => onChangeInput({ ...input, ...rec.patch })}
                      className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-cyan-400"
                    >
                      Apply Fix
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Time-Travel Departure Advisor (Unique AI Feature!) */}
        <div className="rounded-2xl border border-indigo-500/25 bg-white p-5 shadow-sm dark:bg-white/[0.03]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Time-Travel: Best Time to Dispatch
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tap any hour to preview it — green marks the fastest window today
              </p>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
              Best: {bestTimeForecast.best.label} (saves up to {bestTimeForecast.savedVsWorst}m)
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {bestTimeForecast.items.map((item) => {
              const isBest = item.slot === bestTimeForecast.best.slot;
              const isCurrent = item.slot === input.time_slot;
              return (
                <button
                  key={item.slot}
                  onClick={() =>
                    onChangeInput({
                      ...input,
                      time_slot: item.slot,
                      traffic_index: item.traffic,
                      hub_backlog: item.backlog,
                    })
                  }
                  className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                    isCurrent
                      ? 'border-cyan-500 bg-cyan-500/15 ring-1 ring-cyan-500/40'
                      : isBest
                      ? 'border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15'
                      : 'border-slate-200 bg-slate-50/80 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.03]'
                  }`}
                >
                  <span className="text-[11px] font-bold text-slate-800 dark:text-white">
                    {item.label}
                  </span>
                  <span
                    className={`mt-1 font-mono text-sm font-extrabold ${
                      isBest
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.prob >= 55
                        ? 'text-rose-500'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {Math.round(item.eta)}m
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400">{item.prob}% risk</span>
                  {isBest && (
                    <span className="mt-1 rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                      BEST
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Simple Factor Breakdown */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">
            Why this time?
          </h3>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Red adds delay minutes · Green saves time
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}m`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={128}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                />
                <ReferenceLine x={0} stroke="#64748b" strokeDasharray="3 3" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                  formatter={(value: number) => [`${value > 0 ? '+' : ''}${value} min`, 'Impact']}
                />
                <Bar dataKey="impact" radius={[0, 6, 6, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.impact >= 0 ? '#f43f5e' : '#10b981'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
