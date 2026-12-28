import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Search, Upload } from 'lucide-react';
import { predictOrder } from '../lib/mlEngine';
import type {
  AuditRow,
  ModelArtifacts,
  OrderInput,
  TimeSlotType,
  VehicleType,
  WeatherType,
  ZoneType,
} from '../types';

interface BatchAuditViewProps {
  artifacts: ModelArtifacts;
  riskThreshold: number;
}

export const BatchAuditView: React.FC<BatchAuditViewProps> = ({ artifacts, riskThreshold }) => {
  const [rows, setRows] = useState<AuditRow[]>(artifacts.audit_sample);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'risk' | 'late' | 'error'>('all');
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterMode === 'risk' && r.late_prob < riskThreshold) return false;
      if (filterMode === 'late' && r.is_late !== 1) return false;
      if (filterMode === 'error' && Math.abs(r.actual_eta_min - r.pred_eta_min) < 8) return false;
      if (!q) return true;
      return (
        r.order_id.toLowerCase().includes(q) ||
        r.zone.toLowerCase().includes(q) ||
        r.weather.toLowerCase().includes(q) ||
        r.vehicle.toLowerCase().includes(q)
      );
    });
  }, [rows, query, filterMode, riskThreshold]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) throw new Error('CSV needs a header row and at least 1 order.');
        const headers = lines[0].split(',').map((h) => h.trim());
        const parsed: AuditRow[] = [];

        for (let i = 1; i < Math.min(lines.length, 301); i++) {
          const vals = lines[i].split(',').map((v) => v.trim());
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => (obj[h] = vals[idx] ?? ''));

          const inp: OrderInput = {
            distance_km: parseFloat(obj.distance_km) || 5,
            weather: (artifacts.meta.categories.weathers.includes(obj.weather as WeatherType)
              ? obj.weather
              : 'Clear') as WeatherType,
            vehicle: (artifacts.meta.categories.vehicles.includes(obj.vehicle as VehicleType)
              ? obj.vehicle
              : 'Scooter') as VehicleType,
            zone: (artifacts.meta.categories.zones.includes(obj.zone as ZoneType)
              ? obj.zone
              : 'Central') as ZoneType,
            time_slot: (artifacts.meta.categories.time_slots.includes(obj.time_slot as TimeSlotType)
              ? obj.time_slot
              : 'Evening Rush') as TimeSlotType,
            is_weekend: parseInt(obj.is_weekend) || 0,
            order_items: parseInt(obj.order_items) || 3,
            active_orders_courier: parseInt(obj.active_orders_courier) || 1,
            traffic_index: obj.traffic_index === '' ? null : parseFloat(obj.traffic_index) || 0.5,
            prep_time_min: obj.prep_time_min === '' ? null : parseFloat(obj.prep_time_min) || 12,
            driver_rating: obj.driver_rating === '' ? null : parseFloat(obj.driver_rating) || 4.4,
            road_incident: parseInt(obj.road_incident) || 0,
            is_bridge_route: parseInt(obj.is_bridge_route) || 0,
            hub_backlog: parseFloat(obj.hub_backlog) || 0.25,
            sla_target_min: parseFloat(obj.sla_target_min) || 35,
          };

          const pred = predictOrder(inp, artifacts, 'gbdt', riskThreshold);
          parsed.push({
            ...inp,
            order_id: obj.order_id || `CSV-${100 + i}`,
            timestamp_label: obj.timestamp_label || 'Uploaded',
            actual_eta_min: parseFloat(obj.actual_eta_min) || pred.etaMin,
            pred_eta_min: pred.etaMin,
            pred_p10: pred.p10,
            pred_p90: pred.p90,
            late_prob: pred.lateProb,
            is_late: obj.is_late ? parseInt(obj.is_late) : pred.lateProb >= riskThreshold ? 1 : 0,
          });
        }
        setRows(parsed);
        setUploadNote(`Scored ${parsed.length} orders from "${file.name}" instantly in your browser!`);
      } catch (err) {
        setUploadNote(`Could not parse CSV: ${(err as Error).message}`);
      }
    };
    reader.readAsText(file);
  };

  const exportCsv = () => {
    const header = [
      'order_id',
      'zone',
      'weather',
      'vehicle',
      'distance_km',
      'sla_target_min',
      'pred_eta_min',
      'pred_p10',
      'pred_p90',
      'late_prob',
      'actual_eta_min',
      'is_late',
    ];
    const body = filtered.map((r) => header.map((k) => r[k as keyof AuditRow] ?? '').join(','));
    const blob = new Blob([[header.join(','), ...body].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'routeiq_scored_orders.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="h-5 w-5 text-cyan-500" />
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Batch Prediction Audit &amp; CSV Scorer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {uploadNote ?? `Showing ${filtered.length} of ${rows.length} held-out test orders`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleUpload}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
          >
            <Upload className="h-3.5 w-3.5" /> Score Your CSV
          </button>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search order ID, zone, weather..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-cyan-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all' as const, label: 'All Orders' },
            { id: 'risk' as const, label: `Flagged (≥${Math.round(riskThreshold * 100)}%)` },
            { id: 'late' as const, label: 'Actually Late' },
            { id: 'error' as const, label: 'Hard Cases (>8m err)' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterMode(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filterMode === f.id
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-3 py-3">Zone / Time</th>
                <th className="px-3 py-3">Conditions</th>
                <th className="px-3 py-3 text-right">SLA</th>
                <th className="px-3 py-3 text-right">Pred ETA (80% Band)</th>
                <th className="px-3 py-3 text-right">Actual ETA</th>
                <th className="px-3 py-3 text-right">Late Prob</th>
                <th className="px-4 py-3 text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {filtered.slice(0, 80).map((r) => {
                const err = r.pred_eta_min - r.actual_eta_min;
                return (
                  <tr
                    key={r.order_id}
                    className="transition hover:bg-slate-50/80 dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                      {r.order_id}
                      <div className="font-sans text-[10px] font-normal text-slate-400">
                        {r.timestamp_label}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {r.zone}
                      <div className="text-[10px] text-slate-400">{r.time_slot}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                      {r.weather} · {r.vehicle}
                      <div className="text-[10px] text-slate-400">
                        {r.distance_km} km{r.road_incident ? ' · Incident' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-500">
                      {r.sla_target_min}m
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      <span className="font-bold text-cyan-600 dark:text-cyan-400">
                        {r.pred_eta_min}m
                      </span>
                      <div className="text-[10px] text-slate-400">
                        {r.pred_p10}–{r.pred_p90}m
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-800 dark:text-slate-200">
                      {r.actual_eta_min}m
                      <div
                        className={`text-[10px] ${
                          Math.abs(err) > 8 ? 'text-amber-500 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {err > 0 ? '+' : ''}
                        {err.toFixed(1)}m err
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          r.late_prob >= riskThreshold
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {Math.round(r.late_prob * 100)}%
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          r.is_late === 1
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {r.is_late === 1 ? 'LATE' : 'ON TIME'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
