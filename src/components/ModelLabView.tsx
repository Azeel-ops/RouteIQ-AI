import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, CheckCircle2, Database, FlaskConical, SlidersHorizontal } from 'lucide-react';
import type { ModelArtifacts } from '../types';

interface ModelLabViewProps {
  artifacts: ModelArtifacts;
  riskThreshold: number;
  onChangeThreshold: (t: number) => void;
}

export const ModelLabView: React.FC<ModelLabViewProps> = ({
  artifacts,
  riskThreshold,
  onChangeThreshold,
}) => {
  const [sliceKey, setSliceKey] = useState<'weather' | 'vehicle' | 'zone' | 'time_slot'>('weather');
  const [costMiss, setCostMiss] = useState(150); // ₹ SLA refund for missed late order
  const [costFalseAlert, setCostFalseAlert] = useState(35); // ₹ for unnecessary courier re-assign

  const { meta, evaluation } = artifacts;

  // Find closest threshold row in sweep
  const activeSweep = useMemo(() => {
    const sw = evaluation.threshold_sweep;
    return sw.reduce((best, cur) =>
      Math.abs(cur.thr - riskThreshold) < Math.abs(best.thr - riskThreshold) ? cur : best
    );
  }, [evaluation.threshold_sweep, riskThreshold]);

  const estTotalCost = activeSweep.fn * costMiss + activeSweep.fp * costFalseAlert;
  const noModelCost = (activeSweep.tp + activeSweep.fn) * costMiss;
  const netSavings = noModelCost - estTotalCost;

  // Combine ROC curves cleanly
  const rocData = useMemo(() => {
    const diag = [
      { fpr: 0, diag: 0 },
      { fpr: 1, diag: 1 },
    ];
    return { gbdt: evaluation.roc_curves.gbdt, logistic: evaluation.roc_curves.logistic, diag };
  }, [evaluation.roc_curves]);

  return (
    <div className="space-y-5">
      {/* Dataset & Leakage-Free Validation Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-cyan-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Rigorous AI &amp; DS Evaluation Pipeline
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {meta.split_strategy} · Notice monsoon shift: late rate rose from{' '}
              <strong className="font-mono text-slate-700 dark:text-slate-200">
                {(meta.base_late_rate_train * 100).toFixed(1)}%
              </strong>{' '}
              (train) to{' '}
              <strong className="font-mono text-amber-500">
                {(meta.base_late_rate_test * 100).toFixed(1)}%
              </strong>{' '}
              (future test window).
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700 dark:bg-white/[0.07] dark:text-slate-200">
              Train: {meta.train_rows.toLocaleString()}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700 dark:bg-white/[0.07] dark:text-slate-200">
              Val: {meta.val_rows.toLocaleString()}
            </span>
            <span className="rounded-full bg-cyan-500/15 px-3 py-1 font-semibold text-cyan-700 dark:text-cyan-300">
              Test: {meta.test_rows.toLocaleString()}
            </span>
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-semibold text-emerald-700 dark:text-emerald-300">
              80% Band Coverage: {(meta.conformal_coverage_test * 100).toFixed(1)}%
            </span>
          </div>
        </div>

        {/* Missingness note */}
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" /> Train-only median imputation + missing flags:
          </span>
          {Object.entries(meta.missing_rates_train).map(([col, rate]) => (
            <span key={col} className="font-mono">
              {col}: {(rate * 100).toFixed(1)}%
            </span>
          ))}
        </div>
      </div>

      {/* Model Leaderboards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Classification Leaderboard */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Late-Risk Classification Models (Test Set)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-400 dark:border-white/10">
                <tr>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 px-2 text-right">ROC-AUC (95% CI)</th>
                  <th className="py-2 px-2 text-right">PR-AUC</th>
                  <th className="py-2 px-2 text-right">F1</th>
                  <th className="py-2 pl-2 text-right">Brier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-white/5">
                {evaluation.classification.map((m) => (
                  <tr key={m.key} className={m.key === 'gbdt' ? 'bg-cyan-500/[0.05]' : ''}>
                    <td className="py-2.5 pr-3 font-sans font-semibold text-slate-800 dark:text-slate-100">
                      {m.name}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-cyan-600 dark:text-cyan-400">
                      {m.roc_auc.toFixed(3)}
                      {m.key !== 'naive' && (
                        <div className="text-[10px] font-normal text-slate-400">
                          [{m.roc_auc_ci[0].toFixed(2)}, {m.roc_auc_ci[1].toFixed(2)}]
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                      {m.pr_auc.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                      {m.f1.toFixed(3)}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                      {m.brier.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
            Insight: Under linear-dominated SLA boundaries, L2 Logistic slightly edges GBDT on AUC—showing why comparing against simple baselines always matters!
          </p>
        </div>

        {/* Regression Leaderboard */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              ETA Minutes Regression Models (Test Set)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-400 dark:border-white/10">
                <tr>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 px-2 text-right">MAE min (95% CI)</th>
                  <th className="py-2 px-2 text-right">RMSE</th>
                  <th className="py-2 px-2 text-right">MAPE</th>
                  <th className="py-2 pl-2 text-right">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-white/5">
                {evaluation.regression.map((m) => (
                  <tr key={m.key} className={m.key === 'gbdt' ? 'bg-emerald-500/[0.06]' : ''}>
                    <td className="py-2.5 pr-3 font-sans font-semibold text-slate-800 dark:text-slate-100">
                      {m.name}
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold text-emerald-600 dark:text-emerald-400">
                      {m.mae.toFixed(2)}m
                      {m.key !== 'mean' && (
                        <div className="text-[10px] font-normal text-slate-400">
                          [{m.mae_ci[0].toFixed(2)}, {m.mae_ci[1].toFixed(2)}]
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                      {m.rmse.toFixed(2)}m
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                      {m.mape.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                      {m.r2.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
            Insight: Gradient Boosted Trees capture nonlinear storm × bike &amp; bridge × rain delays, cutting ETA error by{' '}
            <strong>
              {(
                ((evaluation.regression[1].mae - evaluation.regression[2].mae) /
                  evaluation.regression[1].mae) *
                100
              ).toFixed(1)}
              %
            </strong>{' '}
            vs Ridge Regression.
          </p>
        </div>
      </div>

      {/* Interactive Threshold & Business Cost Optimizer */}
      <div className="rounded-2xl border border-cyan-500/25 bg-white p-5 shadow-sm dark:border-cyan-500/25 dark:bg-white/[0.03]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-cyan-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Alert Threshold &amp; Business Cost Optimizer
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tune the global risk cutoff used across the whole app — watch precision, recall, and savings move live
              </p>
            </div>
          </div>
          <span className="rounded-full bg-cyan-500/15 px-3 py-1 font-mono text-xs font-bold text-cyan-600 dark:text-cyan-300">
            Threshold = {Math.round(riskThreshold * 100)}%
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Flag order as &quot;Delay Risk&quot; when probability ≥
                </span>
                <span className="font-mono font-bold text-cyan-500">
                  {Math.round(riskThreshold * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.025}
                value={riskThreshold}
                onChange={(e) => onChangeThreshold(parseFloat(e.target.value))}
                className="riq-slider w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Missed Late Penalty (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  value={costMiss}
                  onChange={(e) => setCostMiss(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-white/10 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  False Alert Cost (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={costFalseAlert}
                  onChange={(e) => setCostFalseAlert(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-white/10 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="rounded-xl bg-emerald-500/10 p-3.5 text-xs">
              <div className="text-slate-600 dark:text-slate-300">
                Estimated savings on {meta.test_rows.toLocaleString()} orders vs. no model:
              </div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {netSavings >= 0 ? `₹${netSavings.toLocaleString('en-IN')}` : `-₹${Math.abs(netSavings).toLocaleString('en-IN')}`}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Precision {(activeSweep.precision * 100).toFixed(1)}% · Recall{' '}
                {(activeSweep.recall * 100).toFixed(1)}% · F1 {activeSweep.f1.toFixed(3)}
              </div>
            </div>
          </div>

          {/* Interactive 2x2 Confusion Matrix */}
          <div className="grid grid-cols-2 gap-3 lg:col-span-7">
            <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                True Positive (Caught Late)
              </div>
              <div className="my-2 font-mono text-3xl font-extrabold text-emerald-600 dark:text-emerald-300">
                {activeSweep.tp}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Prevented early by alert
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                False Positive (False Alarm)
              </div>
              <div className="my-2 font-mono text-3xl font-extrabold text-amber-600 dark:text-amber-300">
                {activeSweep.fp}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Extra cost: ₹{(activeSweep.fp * costFalseAlert).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                False Negative (Missed Late)
              </div>
              <div className="my-2 font-mono text-3xl font-extrabold text-rose-600 dark:text-rose-300">
                {activeSweep.fn}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                SLA penalty: ₹{(activeSweep.fn * costMiss).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/[0.04]">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                True Negative (Right On Time)
              </div>
              <div className="my-2 font-mono text-3xl font-extrabold text-slate-800 dark:text-white">
                {activeSweep.tn}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                No intervention needed
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Diagnostic Curves */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* ROC Curve */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">ROC Curve</h3>
          <p className="mb-3 text-xs text-slate-500">True Positive Rate vs False Positive Rate</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart margin={{ top: 6, right: 8, bottom: 4, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  type="number"
                  dataKey="fpr"
                  domain={[0, 1]}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                />
                <YAxis type="number" domain={[0, 1]} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
                <Line
                  data={rocData.diag}
                  dataKey="diag"
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  dot={false}
                  name="Random"
                />
                <Line
                  data={rocData.logistic}
                  dataKey="tpr"
                  stroke="#818cf8"
                  strokeWidth={2}
                  dot={false}
                  name="Logistic"
                />
                <Line
                  data={rocData.gbdt}
                  dataKey="tpr"
                  stroke="#06b6d4"
                  strokeWidth={2.5}
                  dot={false}
                  name="GBDT"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Calibration Curve */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">
            Calibration Curve
          </h3>
          <p className="mb-3 text-xs text-slate-500">Predicted probability vs actual late %</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={evaluation.calibration.gbdt}
                margin={{ top: 6, right: 8, bottom: 4, left: -18 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="bin" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="observed"
                  stroke="#10b981"
                  fill="rgba(16,185,129,0.2)"
                  strokeWidth={2}
                  name="Actual Late"
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  stroke="#06b6d4"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                  name="Predicted"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Actual vs Predicted ETA */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">
            Actual vs. Predicted ETA
          </h3>
          <p className="mb-3 text-xs text-slate-500">Test sample (tighter diagonal = better)</p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 6, right: 8, bottom: 4, left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  type="number"
                  dataKey="actual"
                  name="Actual"
                  unit="m"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                />
                <YAxis
                  type="number"
                  dataKey="predicted"
                  name="Predicted"
                  unit="m"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                />
                <ReferenceLine
                  segment={[
                    { x: 10, y: 10 },
                    { x: 110, y: 110 },
                  ]}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                />
                <Scatter
                  data={evaluation.actual_vs_predicted}
                  fill="#06b6d4"
                  fillOpacity={0.72}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Feature Importance + Slice Error Analysis */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-5 dark:border-white/10 dark:bg-white/[0.03]">
          <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-white">
            Global Feature Importance
          </h3>
          <p className="mb-3 text-xs text-slate-500">
            Permutation drop in ETA MAE (minutes) when each feature is shuffled
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={evaluation.permutation_importance_reg.slice(0, 9)}
                layout="vertical"
                margin={{ top: 0, right: 16, bottom: 0, left: 6 }}
              >
                <XAxis type="number" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis
                  type="category"
                  dataKey="feature"
                  width={126}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                  formatter={(v: number) => [`+${v.toFixed(2)} min MAE`, 'Impact']}
                />
                <Bar dataKey="importance" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-7 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Slice-Based Error Analysis
              </h3>
              <p className="text-xs text-slate-500">
                Inspect where the model performs strongly vs. harder edge cases
              </p>
            </div>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
              {[
                { key: 'weather' as const, label: 'Weather' },
                { key: 'vehicle' as const, label: 'Vehicle' },
                { key: 'zone' as const, label: 'Zone' },
                { key: 'time_slot' as const, label: 'Time' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setSliceKey(tab.key)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    sliceKey === tab.key
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-400 dark:border-white/10">
                <tr>
                  <th className="py-2 pr-3">Slice</th>
                  <th className="py-2 px-2 text-right">Orders</th>
                  <th className="py-2 px-2 text-right">Late Rate</th>
                  <th className="py-2 px-2 text-right">ROC-AUC</th>
                  <th className="py-2 px-2 text-right">F1</th>
                  <th className="py-2 pl-2 text-right">ETA MAE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-white/5">
                {evaluation.slices[sliceKey].map((row) => (
                  <tr key={row.slice}>
                    <td className="py-2.5 pr-3 font-sans font-semibold text-slate-800 dark:text-slate-100">
                      {row.slice}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-500">{row.count}</td>
                    <td className="py-2.5 px-2 text-right">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          row.late_rate > 0.5
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : row.late_rate > 0.35
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        }`}
                      >
                        {(row.late_rate * 100).toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right text-cyan-600 dark:text-cyan-400">
                      {row.roc_auc.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">
                      {row.f1.toFixed(3)}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-semibold text-slate-800 dark:text-slate-200">
                      {row.mae.toFixed(2)}m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
