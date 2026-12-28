export type WeatherType = 'Clear' | 'Cloudy' | 'Rain' | 'Heavy Storm';
export type VehicleType = 'Bike' | 'Scooter' | 'EV Van' | 'Car';
export type ZoneType =
  | 'Central'
  | 'Koramangala'
  | 'Indiranagar'
  | 'Whitefield'
  | 'Silk Board'
  | 'Hebbal'
  | 'Jayanagar';
export type TimeSlotType =
  | 'Morning'
  | 'Lunch Peak'
  | 'Afternoon'
  | 'Evening Rush'
  | 'Late Night';

export interface TreeNode {
  f?: number;
  t?: number;
  l?: TreeNode;
  r?: TreeNode;
  v?: number;
}

export interface GBDTModel {
  base: number;
  learning_rate: number;
  trees: TreeNode[];
  best_n_estimators: number;
}

export interface ClsMetricRow {
  name: string;
  key: 'naive' | 'logistic' | 'gbdt';
  roc_auc: number;
  pr_auc: number;
  f1: number;
  precision: number;
  recall: number;
  accuracy: number;
  brier: number;
  log_loss: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  roc_auc_ci: [number, number];
}

export interface RegMetricRow {
  name: string;
  key: 'mean' | 'ridge' | 'gbdt';
  mae: number;
  rmse: number;
  r2: number;
  mape: number;
  mae_ci: [number, number];
}

export interface SliceRow {
  slice: string;
  count: number;
  late_rate: number;
  roc_auc: number;
  f1: number;
  mae: number;
  rmse: number;
}

export interface CityNode {
  id: string;
  name: string;
  zone: ZoneType;
  x: number;
  y: number;
  hub: boolean;
}

export interface CityEdge {
  id: string;
  from: string;
  to: string;
  distance_km: number;
  road_type: 'express' | 'arterial' | 'street' | 'market' | 'bridge';
  speed_kmph: number;
  base_traffic: number;
  is_bridge: boolean;
  flood_risk: number;
}

export interface OrderInput {
  distance_km: number;
  weather: WeatherType;
  vehicle: VehicleType;
  zone: ZoneType;
  time_slot: TimeSlotType;
  is_weekend: number;
  order_items: number;
  active_orders_courier: number;
  traffic_index: number | null;
  prep_time_min: number | null;
  driver_rating: number | null;
  road_incident: number;
  is_bridge_route: number;
  hub_backlog: number;
  sla_target_min: number;
}

export interface ActiveOrder extends OrderInput {
  order_id: string;
  customer: string;
  driver: string;
  origin: string;
  dest: string;
  progress: number;
}

export interface AuditRow extends OrderInput {
  order_id: string;
  timestamp_label: string;
  actual_eta_min: number;
  pred_eta_min: number;
  pred_p10: number;
  pred_p90: number;
  late_prob: number;
  is_late: number;
}

export interface ModelArtifacts {
  meta: {
    project: string;
    dataset_rows: number;
    train_rows: number;
    val_rows: number;
    test_rows: number;
    split_strategy: string;
    base_late_rate_train: number;
    base_late_rate_test: number;
    mean_eta_train: number;
    mean_eta_test: number;
    conformal_rel_q80: number;
    conformal_coverage_test: number;
    missing_rates_train: Record<string, number>;
    feature_names: string[];
    categories: {
      weathers: WeatherType[];
      vehicles: VehicleType[];
      zones: ZoneType[];
      time_slots: TimeSlotType[];
    };
  };
  preprocessor: {
    medians: Record<string, number>;
    means: number[];
    stds: number[];
  };
  models: {
    naive_cls: { base_prob: number };
    logistic_cls: { weights: number[]; bias: number; reg_l2: number };
    gbdt_cls: GBDTModel;
    mean_reg: { mean_eta: number };
    ridge_reg: { weights: number[]; bias: number; alpha: number };
    gbdt_reg: GBDTModel;
  };
  evaluation: {
    classification: ClsMetricRow[];
    regression: RegMetricRow[];
    roc_curves: Record<'logistic' | 'gbdt', { thr: number; fpr: number; tpr: number }[]>;
    pr_curves: Record<'logistic' | 'gbdt', { thr: number; recall: number; precision: number }[]>;
    calibration: Record<
      'logistic' | 'gbdt',
      { bin: string; predicted: number; observed: number; count: number }[]
    >;
    threshold_sweep: {
      thr: number;
      precision: number;
      recall: number;
      f1: number;
      tp: number;
      fp: number;
      fn: number;
      tn: number;
    }[];
    permutation_importance_cls: { feature: string; importance: number }[];
    permutation_importance_reg: { feature: string; importance: number }[];
    slices: Record<'weather' | 'vehicle' | 'zone' | 'time_slot', SliceRow[]>;
    actual_vs_predicted: { actual: number; predicted: number; late: number; weather: string }[];
  };
  city_graph: {
    nodes: CityNode[];
    edges: CityEdge[];
  };
  active_fleet: ActiveOrder[];
  audit_sample: AuditRow[];
}

export interface PredictionFactor {
  label: string;
  impactMin: number; // positive = pushes ETA later / higher risk
  detail: string;
}

export interface PredictionResult {
  lateProb: number;
  etaMin: number;
  p10: number;
  p90: number;
  delayVsSla: number;
  riskTier: 'ON TIME' | 'WATCH' | 'DELAY RISK';
  modelUsed: 'gbdt' | 'linear' | 'baseline';
  factors: PredictionFactor[];
  recommendations: { action: string; savedMin: number; newProb: number; patch: Partial<OrderInput> }[];
}
