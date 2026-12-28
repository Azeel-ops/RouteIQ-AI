import type {
  ModelArtifacts,
  OrderInput,
  PredictionFactor,
  PredictionResult,
  TreeNode,
  WeatherType,
} from '../types';

const WEATHER_ORD: Record<WeatherType, number> = {
  Clear: 0,
  Cloudy: 1,
  Rain: 2,
  'Heavy Storm': 3,
};

function sigmoid(x: number): number {
  const c = Math.max(-30, Math.min(30, x));
  return 1 / (1 + Math.exp(-c));
}

function evalTree(node: TreeNode, x: number[]): number {
  let cur = node;
  while (cur.f !== undefined && cur.t !== undefined && cur.l && cur.r) {
    cur = x[cur.f] <= cur.t ? cur.l : cur.r;
  }
  return cur.v ?? 0;
}

function evalGBDT(model: { base: number; learning_rate: number; trees: TreeNode[] }, x: number[]): number {
  let out = model.base;
  for (let i = 0; i < model.trees.length; i++) {
    out += model.learning_rate * evalTree(model.trees[i], x);
  }
  return out;
}

export function buildRawFeatures(input: OrderInput, artifacts: ModelArtifacts): number[] {
  const med = artifacts.preprocessor.medians;
  const ti = input.traffic_index === null ? med.traffic_index : input.traffic_index;
  const pt = input.prep_time_min === null ? med.prep_time_min : input.prep_time_min;
  const dr = input.driver_rating === null ? med.driver_rating : input.driver_rating;
  const wOrd = WEATHER_ORD[input.weather] ?? 0;
  const isTwoWheel = input.vehicle === 'Bike' || input.vehicle === 'Scooter' ? 1 : 0;

  const vals = [
    input.distance_km,
    input.order_items,
    input.active_orders_courier,
    ti,
    pt,
    dr,
    input.road_incident,
    input.is_bridge_route,
    input.hub_backlog,
    input.is_weekend,
    input.sla_target_min,
    wOrd,
    input.traffic_index === null ? 1 : 0,
    input.prep_time_min === null ? 1 : 0,
    input.driver_rating === null ? 1 : 0,
  ];

  // vehicle one-hot (drop first = Bike)
  const vehs = artifacts.meta.categories.vehicles.slice(1);
  for (const v of vehs) vals.push(input.vehicle === v ? 1 : 0);

  // zone one-hot (drop first = Central Hub)
  const zones = artifacts.meta.categories.zones.slice(1);
  for (const z of zones) vals.push(input.zone === z ? 1 : 0);

  // time_slot one-hot (drop first = Morning)
  const slots = artifacts.meta.categories.time_slots.slice(1);
  for (const s of slots) vals.push(input.time_slot === s ? 1 : 0);

  // interactions
  vals.push(isTwoWheel * (wOrd >= 3 ? 1 : 0));
  vals.push(input.is_bridge_route * (wOrd >= 2 ? 1 : 0));
  vals.push(input.distance_km * ti);

  return vals;
}

function scaleFeatures(raw: number[], artifacts: ModelArtifacts): number[] {
  const { means, stds } = artifacts.preprocessor;
  return raw.map((v, i) => (v - means[i]) / stds[i]);
}

function predictSingle(
  input: OrderInput,
  artifacts: ModelArtifacts,
  modelKey: 'gbdt' | 'linear' | 'baseline'
): { lateProb: number; etaMin: number } {
  const raw = buildRawFeatures(input, artifacts);
  if (modelKey === 'baseline') {
    return {
      lateProb: artifacts.models.naive_cls.base_prob,
      etaMin: artifacts.models.mean_reg.mean_eta,
    };
  }
  if (modelKey === 'linear') {
    const sc = scaleFeatures(raw, artifacts);
    let z = artifacts.models.logistic_cls.bias;
    let eta = artifacts.models.ridge_reg.bias;
    const lw = artifacts.models.logistic_cls.weights;
    const rw = artifacts.models.ridge_reg.weights;
    for (let i = 0; i < sc.length; i++) {
      z += sc[i] * lw[i];
      eta += sc[i] * rw[i];
    }
    return {
      lateProb: sigmoid(z),
      etaMin: Math.max(6, eta),
    };
  }
  // Exact GBDT trained in Python
  const z = evalGBDT(artifacts.models.gbdt_cls, raw);
  const eta = evalGBDT(artifacts.models.gbdt_reg, raw);
  return {
    lateProb: sigmoid(z),
    etaMin: Math.max(6, eta),
  };
}

/**
 * Computes intuitive local feature attributions via baseline-contrast ablation
 * against a clean typical delivery state (SHAP-like marginal effect in minutes).
 */
function computeLocalFactors(
  input: OrderInput,
  artifacts: ModelArtifacts,
  modelKey: 'gbdt' | 'linear' | 'baseline',
  curEta: number
): PredictionFactor[] {
  if (modelKey === 'baseline') {
    return [
      {
        label: 'Constant Base Model',
        impactMin: 0,
        detail: 'Baseline ignores order details and always predicts the training average.',
      },
    ];
  }

  const probes: { label: string; detail: string; ref: Partial<OrderInput> }[] = [
    {
      label: `Traffic (${Math.round((input.traffic_index ?? 0.5) * 100)}%)`,
      detail: 'Compared to smooth off-peak traffic (28%).',
      ref: { traffic_index: 0.28 },
    },
    {
      label: `Distance (${input.distance_km.toFixed(1)} km)`,
      detail: 'Compared to a typical short 3.2 km trip.',
      ref: { distance_km: 3.2 },
    },
    {
      label: `Prep Time (${input.prep_time_min ?? artifacts.preprocessor.medians.prep_time_min} min)`,
      detail: 'Compared to a fast 8 min pickup prep.',
      ref: { prep_time_min: 8.0 },
    },
    {
      label: `Weather (${input.weather})`,
      detail: 'Compared to clear dry roads.',
      ref: { weather: 'Clear' },
    },
    {
      label: input.road_incident ? 'Active Road Incident' : 'No Road Incident',
      detail: 'Unexpected blockage or accident along route.',
      ref: { road_incident: 0 },
    },
    {
      label: `Courier Batch (${input.active_orders_courier} orders)`,
      detail: 'Compared to carrying just 1 order at a time.',
      ref: { active_orders_courier: 1 },
    },
    {
      label: `Vehicle (${input.vehicle})`,
      detail: 'Compared to a nimble scooter in city lanes.',
      ref: { vehicle: 'Scooter' },
    },
    {
      label: `Hub Backlog (${Math.round(input.hub_backlog * 100)}%)`,
      detail: 'Compared to low dispatch queue (15%).',
      ref: { hub_backlog: 0.15 },
    },
    {
      label: input.is_bridge_route ? 'Bridge Crossing' : 'No Bridge Crossing',
      detail: 'River bridges bottleneck strongly in rain.',
      ref: { is_bridge_route: 0 },
    },
    {
      label: `Driver Rating (${(input.driver_rating ?? 4.4).toFixed(1)}★)`,
      detail: 'Compared to a 4.6★ experienced courier.',
      ref: { driver_rating: 4.6 },
    },
  ];

  const factors: PredictionFactor[] = probes
    .map((p) => {
      const refPred = predictSingle({ ...input, ...p.ref }, artifacts, modelKey);
      const delta = curEta - refPred.etaMin;
      return {
        label: p.label,
        impactMin: Math.round(delta * 10) / 10,
        detail: p.detail,
      };
    })
    .filter((f) => Math.abs(f.impactMin) >= 0.3)
    .sort((a, b) => Math.abs(b.impactMin) - Math.abs(a.impactMin))
    .slice(0, 7);

  return factors;
}

/**
 * Generates actionable counterfactual recourse tips showing how to reduce delay risk.
 */
function computeRecommendations(
  input: OrderInput,
  artifacts: ModelArtifacts,
  curEta: number,
  curProb: number
): PredictionResult['recommendations'] {
  const candidates: { action: string; patch: Partial<OrderInput> }[] = [];

  if (input.active_orders_courier > 1) {
    candidates.push({
      action: 'Assign a dedicated single-order courier',
      patch: { active_orders_courier: 1 },
    });
  }
  if ((input.vehicle === 'Bike' || input.vehicle === 'Scooter') && (input.weather === 'Rain' || input.weather === 'Heavy Storm')) {
    candidates.push({
      action: 'Switch from two-wheeler to covered EV Van',
      patch: { vehicle: 'EV Van' },
    });
  }
  if (input.is_bridge_route === 1) {
    candidates.push({
      action: 'Reroute around the congested bridge corridor',
      patch: { is_bridge_route: 0 },
    });
  }
  if (input.road_incident === 1) {
    candidates.push({
      action: 'Take incident-free express bypass',
      patch: { road_incident: 0, traffic_index: Math.max(0.25, (input.traffic_index ?? 0.6) - 0.18) },
    });
  }
  if ((input.prep_time_min ?? 12) > 13) {
    candidates.push({
      action: 'Fast-track order prep at hub (-6 min)',
      patch: { prep_time_min: Math.max(5, (input.prep_time_min ?? 15) - 6) },
    });
  }
  if (input.hub_backlog > 0.38) {
    candidates.push({
      action: 'Shift dispatch to neighboring low-queue hub',
      patch: { hub_backlog: 0.15 },
    });
  }

  return candidates
    .map((c) => {
      const alt = predictSingle({ ...input, ...c.patch }, artifacts, 'gbdt');
      const savedMin = Math.round((curEta - alt.etaMin) * 10) / 10;
      return {
        action: c.action,
        savedMin,
        newProb: alt.lateProb,
        patch: c.patch,
      };
    })
    .filter((r) => r.savedMin > 0.5 || curProb - r.newProb > 0.03)
    .sort((a, b) => b.savedMin - a.savedMin)
    .slice(0, 3);
}

export function predictOrder(
  input: OrderInput,
  artifacts: ModelArtifacts,
  modelKey: 'gbdt' | 'linear' | 'baseline' = 'gbdt',
  riskThreshold = 0.5
): PredictionResult {
  const { lateProb, etaMin } = predictSingle(input, artifacts, modelKey);
  const q = artifacts.meta.conformal_rel_q80;
  const halfWidth = Math.max(10, etaMin) * q;
  const p10 = Math.max(6, Math.round((etaMin - halfWidth) * 10) / 10);
  const p90 = Math.round((etaMin + halfWidth) * 10) / 10;
  const roundedEta = Math.round(etaMin * 10) / 10;
  const delayVsSla = Math.round((roundedEta - input.sla_target_min) * 10) / 10;

  let riskTier: PredictionResult['riskTier'] = 'ON TIME';
  if (lateProb >= riskThreshold) riskTier = 'DELAY RISK';
  else if (lateProb >= Math.max(0.25, riskThreshold - 0.18)) riskTier = 'WATCH';

  const factors = computeLocalFactors(input, artifacts, modelKey, etaMin);
  const recommendations =
    modelKey === 'gbdt' ? computeRecommendations(input, artifacts, etaMin, lateProb) : [];

  return {
    lateProb,
    etaMin: roundedEta,
    p10,
    p90,
    delayVsSla,
    riskTier,
    modelUsed: modelKey,
    factors,
    recommendations,
  };
}
