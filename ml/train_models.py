"""
RouteIQ — Production-Grade ML Training & Evaluation Pipeline
-------------------------------------------------------------
Implements:
  1. Realistic synthetic delivery dataset (6,000 orders over 90 days)
     with non-linear interactions, weather/traffic seasonality, road
     incidents, missing values, and mild temporal drift.
  2. Strict chronological split (60% train / 20% val / 20% test) BEFORE
     fitting imputers, encoders, or scalers (zero data leakage).
  3. Multiple models for BOTH tasks:
     - Late-Delivery Classification: Naive Baseline, L2 Logistic Regression,
       and Gradient Boosted Decision Trees (log-loss GBDT).
     - ETA Regression: Mean Baseline, Ridge Regression, and Gradient Boosted
       Regression Trees (GBRT) with Split-Conformal Prediction intervals.
  4. Rigorous evaluation: ROC-AUC, PR-AUC, F1, Brier, Log-Loss, MAE, RMSE,
     R2, 95% bootstrapped CIs, calibration bins, threshold sweep,
     permutation feature importance, and slice-based error analysis.
  5. Exports compact JSON artifacts for exact <1ms browser inference
     (works seamlessly on both phone and laptop as an offline-capable PWA).
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
PUBLIC_DIR = ROOT / "public"
DATA_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

RNG = np.random.default_rng(42)

WEATHERS = ["Clear", "Cloudy", "Rain", "Heavy Storm"]
VEHICLES = ["Bike", "Scooter", "EV Van", "Car"]
ZONES = [
    "Central",
    "Koramangala",
    "Indiranagar",
    "Whitefield",
    "Silk Board",
    "Hebbal",
    "Jayanagar",
]
TIME_SLOTS = ["Morning", "Lunch Peak", "Afternoon", "Evening Rush", "Late Night"]

WEATHER_ORD = {w: i for i, w in enumerate(WEATHERS)}
ZONE_CONGESTION = {
    "Central": 1.24,
    "Koramangala": 1.28,
    "Indiranagar": 1.18,
    "Whitefield": 1.22,
    "Silk Board": 1.46,
    "Hebbal": 1.32,
    "Jayanagar": 0.98,
}
VEHICLE_SPEED_KMPH = {
    "Bike": 21.0,
    "Scooter": 26.5,
    "EV Van": 23.0,
    "Car": 25.5,
}
VEHICLE_WEATHER_PENALTY = {
    "Bike": [1.0, 1.06, 1.44, 1.92],
    "Scooter": [1.0, 1.05, 1.35, 1.72],
    "EV Van": [1.0, 1.02, 1.16, 1.36],
    "Car": [1.0, 1.02, 1.18, 1.40],
}
TIME_TRAFFIC_BASE = {
    "Morning": 0.42,
    "Lunch Peak": 0.72,
    "Afternoon": 0.38,
    "Evening Rush": 0.84,
    "Late Night": 0.16,
}


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -30.0, 30.0)))


# ---------------------------------------------------------------------------
# 1. City Road Network Graph (24 nodes across 6 zones)
# ---------------------------------------------------------------------------
def build_city_graph() -> dict[str, Any]:
    nodes = [
        {"id": "N1", "name": "Hebbal Flyover", "zone": "Hebbal", "x": 18, "y": 14, "hub": True},
        {"id": "N2", "name": "Yeshwantpur", "zone": "Hebbal", "x": 38, "y": 12, "hub": False},
        {"id": "N3", "name": "RT Nagar", "zone": "Hebbal", "x": 60, "y": 13, "hub": False},
        {"id": "N4", "name": "KR Puram", "zone": "Whitefield", "x": 82, "y": 16, "hub": True},
        {"id": "M1", "name": "Malleshwaram", "zone": "Central", "x": 14, "y": 33, "hub": False},
        {"id": "M2", "name": "Majestic", "zone": "Central", "x": 33, "y": 31, "hub": True},
        {"id": "M3", "name": "MG Road", "zone": "Central", "x": 51, "y": 32, "hub": True},
        {"id": "M4", "name": "Indiranagar", "zone": "Indiranagar", "x": 71, "y": 31, "hub": True},
        {"id": "M5", "name": "Whitefield", "zone": "Whitefield", "x": 88, "y": 35, "hub": True},
        {"id": "C1", "name": "Jayanagar", "zone": "Jayanagar", "x": 12, "y": 52, "hub": True},
        {"id": "C2", "name": "Koramangala", "zone": "Koramangala", "x": 31, "y": 51, "hub": True},
        {"id": "C3", "name": "Domlur", "zone": "Indiranagar", "x": 50, "y": 50, "hub": False},
        {"id": "C4", "name": "Marathahalli", "zone": "Whitefield", "x": 70, "y": 51, "hub": True},
        {"id": "C5", "name": "Brookefield", "zone": "Whitefield", "x": 89, "y": 54, "hub": False},
        {"id": "R1", "name": "JP Nagar", "zone": "Jayanagar", "x": 16, "y": 71, "hub": False},
        {"id": "R2", "name": "BTM Layout", "zone": "Silk Board", "x": 34, "y": 69, "hub": False},
        {"id": "R3", "name": "Silk Board", "zone": "Silk Board", "x": 53, "y": 70, "hub": True},
        {"id": "R4", "name": "Bellandur", "zone": "Whitefield", "x": 72, "y": 69, "hub": False},
        {"id": "R5", "name": "Sarjapur Rd", "zone": "Koramangala", "x": 88, "y": 74, "hub": True},
        {"id": "S1", "name": "Banashankari", "zone": "Jayanagar", "x": 24, "y": 87, "hub": False},
        {"id": "S2", "name": "HSR Layout", "zone": "Koramangala", "x": 46, "y": 88, "hub": True},
        {"id": "S3", "name": "Electronic City", "zone": "Silk Board", "x": 69, "y": 86, "hub": True},
    ]

    raw_edges = [
        ("N1", "N2", 2.4, "arterial", 0.35, False),
        ("N2", "N3", 2.6, "express", 0.28, False),
        ("N3", "N4", 2.7, "express", 0.30, False),
        ("N1", "M1", 2.3, "street", 0.48, False),
        ("N2", "M2", 2.5, "arterial", 0.62, False),
        ("N3", "M3", 2.4, "arterial", 0.56, False),
        ("N3", "M4", 2.5, "express", 0.36, False),
        ("N4", "M4", 2.4, "arterial", 0.42, False),
        ("N4", "M5", 2.3, "express", 0.34, False),
        ("M1", "M2", 2.2, "market", 0.78, False),
        ("M2", "M3", 2.3, "market", 0.80, False),
        ("M3", "M4", 2.4, "arterial", 0.58, False),
        ("M4", "M5", 2.2, "arterial", 0.52, False),
        ("M1", "C1", 2.2, "street", 0.54, False),
        ("M2", "C2", 2.5, "market", 0.76, False),
        ("M3", "C3", 2.2, "arterial", 0.72, False),
        ("M4", "C4", 2.4, "express", 0.44, False),
        ("M5", "C5", 2.3, "express", 0.32, False),
        ("C1", "C2", 2.4, "arterial", 0.60, False),
        ("C2", "C3", 2.3, "arterial", 0.75, False),
        ("C3", "C4", 2.4, "arterial", 0.66, False),
        ("C4", "C5", 2.5, "express", 0.38, False),
        ("C1", "R1", 2.3, "street", 0.42, False),
        ("C2", "R2", 2.2, "bridge", 0.70, True),
        ("C3", "R3", 2.4, "bridge", 0.64, True),
        ("C4", "R4", 2.3, "arterial", 0.46, False),
        ("C5", "R5", 2.5, "express", 0.30, False),
        ("R1", "R2", 2.2, "street", 0.40, False),
        ("R2", "R3", 2.4, "arterial", 0.52, False),
        ("R3", "R4", 2.4, "arterial", 0.48, False),
        ("R4", "R5", 2.2, "arterial", 0.44, False),
        ("R1", "S1", 2.3, "street", 0.34, False),
        ("R2", "S1", 2.5, "street", 0.36, False),
        ("R2", "S2", 2.6, "bridge", 0.58, True),
        ("R3", "S2", 2.3, "arterial", 0.38, False),
        ("R4", "S3", 2.2, "arterial", 0.35, False),
        ("R5", "S3", 2.4, "express", 0.28, False),
        ("S1", "S2", 2.6, "express", 0.26, False),
        ("S2", "S3", 2.7, "express", 0.25, False),
        # Diagonal express connectors
        ("N2", "M3", 2.9, "express", 0.36, False),
        ("C2", "M3", 2.8, "arterial", 0.66, False),
        ("C3", "R4", 3.1, "express", 0.42, False),
        ("M2", "C1", 2.9, "street", 0.56, False),
    ]

    edges = []
    for idx, (u, v, dist_km, road_type, base_traffic, is_bridge) in enumerate(raw_edges):
        speed = {"express": 38.0, "arterial": 27.0, "street": 22.0, "market": 16.0, "bridge": 24.0}[road_type]
        flood_risk = 0.85 if is_bridge else (0.65 if road_type == "market" else (0.25 if road_type == "express" else 0.42))
        edges.append(
            {
                "id": f"E{idx + 1}",
                "from": u,
                "to": v,
                "distance_km": dist_km,
                "road_type": road_type,
                "speed_kmph": speed,
                "base_traffic": base_traffic,
                "is_bridge": is_bridge,
                "flood_risk": flood_risk,
            }
        )

    return {"nodes": nodes, "edges": edges}


# ---------------------------------------------------------------------------
# 2. Generate Realistic Delivery Dataset (6,000 orders across 90 days)
# ---------------------------------------------------------------------------
def generate_dataset(n_samples: int = 6000) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    order_ids = [f"ORD-{10400 + i}" for i in range(n_samples)]

    # Sort timestamps chronologically over 90 days
    day_offsets = np.sort(RNG.uniform(0, 90, size=n_samples))

    for i in range(n_samples):
        day = float(day_offsets[i])
        day_int = int(day)
        dow = day_int % 7  # 5, 6 weekend
        is_weekend = 1 if dow >= 5 else 0

        # Mild temporal drift in last 14 days (monsoon onset + higher order volume)
        drift_factor = 1.0 if day < 72 else 1.0 + (day - 72) * 0.012

        slot_probs = [0.14, 0.25, 0.18, 0.31, 0.12] if not is_weekend else [0.10, 0.28, 0.22, 0.28, 0.12]
        time_slot = str(RNG.choice(TIME_SLOTS, p=slot_probs))
        hour_ranges = {
            "Morning": (7, 11),
            "Lunch Peak": (12, 14),
            "Afternoon": (15, 17),
            "Evening Rush": (18, 21),
            "Late Night": (22, 23),
        }
        h_lo, h_hi = hour_ranges[time_slot]
        hour = int(RNG.integers(h_lo, h_hi + 1))

        # Seasonal weather probabilities (more rain later in window)
        if day < 68:
            w_probs = [0.54, 0.24, 0.16, 0.06]
        else:
            w_probs = [0.36, 0.22, 0.28, 0.14]
        weather = str(RNG.choice(WEATHERS, p=w_probs))
        w_ord = WEATHER_ORD[weather]

        vehicle = str(RNG.choice(VEHICLES, p=[0.34, 0.34, 0.16, 0.16]))
        zone = str(RNG.choice(ZONES, p=[0.16, 0.17, 0.15, 0.15, 0.14, 0.12, 0.11]))

        distance_km = round(float(np.clip(RNG.gamma(shape=2.6, scale=2.1) + 0.8, 0.9, 16.5)), 2)
        order_items = int(np.clip(RNG.poisson(3.2) + 1, 1, 14))
        active_orders_courier = int(np.clip(RNG.poisson(1.7 if time_slot in ("Lunch Peak", "Evening Rush") else 0.9) + 1, 1, 6))

        traffic_raw = (
            TIME_TRAFFIC_BASE[time_slot] * ZONE_CONGESTION[zone]
            + (0.14 if is_weekend and time_slot == "Evening Rush" else 0.0)
            + 0.10 * w_ord
            + RNG.normal(0, 0.11)
        )
        traffic_index = round(float(np.clip(traffic_raw * (0.97 + 0.03 * drift_factor), 0.08, 1.0)), 3)

        prep_base = 6.0 + 1.35 * order_items + (4.2 if time_slot in ("Lunch Peak", "Evening Rush") else 0.0)
        prep_time_min = round(float(np.clip(prep_base + RNG.normal(0, 3.8), 2.5, 36.0)), 1)

        driver_rating = round(float(np.clip(RNG.normal(4.42, 0.44), 2.6, 5.0)), 2)
        road_incident = int(RNG.random() < (0.045 + 0.06 * traffic_index + 0.05 * (w_ord >= 2)))
        is_bridge_route = int(RNG.random() < (0.52 if zone in ("Silk Board", "Hebbal") else 0.20))
        hub_backlog = round(float(np.clip((0.35 if time_slot in ("Lunch Peak", "Evening Rush") else 0.16) * drift_factor + RNG.normal(0, 0.15), 0.02, 1.0)), 3)

        # True nonlinear travel + handling physics
        base_speed = VEHICLE_SPEED_KMPH[vehicle]
        weather_mult = VEHICLE_WEATHER_PENALTY[vehicle][w_ord]
        traffic_mult = 1.0 + 1.15 * (traffic_index ** 1.35)
        incident_min = road_incident * (7.5 + 8.5 * traffic_index + (4.5 if is_bridge_route else 0.0))
        batch_min = (active_orders_courier - 1) * (2.6 + 1.1 * traffic_index)
        skill_factor = (4.5 - driver_rating) * 2.2
        interaction_storm_bike = 5.5 if (vehicle in ("Bike", "Scooter") and w_ord == 3 and distance_km > 4.5) else 0.0
        interaction_bridge_rain = 4.2 if (is_bridge_route and w_ord >= 2) else 0.0
        backlog_min = hub_backlog * (5.8 if time_slot in ("Lunch Peak", "Evening Rush") else 2.8)
        zone_mult = 1.0 + (ZONE_CONGESTION[zone] - 1.0) * 0.45

        travel_min = (distance_km / base_speed) * 60.0 * traffic_mult * weather_mult * zone_mult
        true_eta = (
            prep_time_min
            + travel_min
            + incident_min
            + batch_min
            + backlog_min
            + skill_factor
            + interaction_storm_bike
            + interaction_bridge_rain
        )
        noise = RNG.normal(0, 2.4 + 0.09 * true_eta)
        actual_eta_min = round(float(np.clip(true_eta + noise, 6.0, 125.0)), 1)

        # Realistic SLA promise (what app quotes to customer — ~28% late normally, rising to ~40% in monsoon drift)
        quoted_eta = (
            prep_base * 0.96
            + (distance_km / (base_speed * 0.90)) * 60.0 * (1.0 + 0.95 * TIME_TRAFFIC_BASE[time_slot])
            * (1.0 + 0.14 * w_ord)
            + (active_orders_courier - 1) * 2.1
            + 12.5  # realistic SLA buffer
        )
        sla_target_min = round(float(np.clip(quoted_eta, 14.0, 95.0)), 1)
        delay_min = round(actual_eta_min - sla_target_min, 1)
        is_late = 1 if delay_min > 0 else 0

        # Inject realistic missingness (MNAR/MAR) before saving raw dataset
        prep_out: float | None = prep_time_min
        rating_out: float | None = driver_rating
        traffic_out: float | None = traffic_index
        if RNG.random() < 0.028:
            prep_out = None
        if RNG.random() < 0.036:
            rating_out = None
        if RNG.random() < 0.018:
            traffic_out = None

        day_str = f"Day {day_int + 1:02d} {hour:02d}:{int(RNG.integers(0, 60)):02d}"
        rows.append(
            {
                "order_id": order_ids[i],
                "timestamp_day": round(day, 3),
                "timestamp_label": day_str,
                "distance_km": distance_km,
                "weather": weather,
                "vehicle": vehicle,
                "zone": zone,
                "time_slot": time_slot,
                "is_weekend": is_weekend,
                "order_items": order_items,
                "active_orders_courier": active_orders_courier,
                "traffic_index": traffic_out,
                "prep_time_min": prep_out,
                "driver_rating": rating_out,
                "road_incident": road_incident,
                "is_bridge_route": is_bridge_route,
                "hub_backlog": hub_backlog,
                "sla_target_min": sla_target_min,
                "actual_eta_min": actual_eta_min,
                "delay_min": delay_min,
                "is_late": is_late,
            }
        )

    return rows


def save_csv(rows: list[dict[str, Any]], path: Path) -> None:
    if not rows:
        return
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        for r in rows:
            writer.writerow({k: ("" if v is None else v) for k, v in r.items()})


# ---------------------------------------------------------------------------
# 3. Leakage-Free Preprocessing Pipeline (Fit ONLY on Train Split!)
# ---------------------------------------------------------------------------
NUMERIC_BASE = [
    "distance_km",
    "order_items",
    "active_orders_courier",
    "traffic_index",
    "prep_time_min",
    "driver_rating",
    "road_incident",
    "is_bridge_route",
    "hub_backlog",
    "is_weekend",
    "sla_target_min",
]
MISSING_COLS = ["traffic_index", "prep_time_min", "driver_rating"]
CAT_COLS = {
    "vehicle": VEHICLES[1:],  # drop first for linear stability
    "zone": ZONES[1:],
    "time_slot": TIME_SLOTS[1:],
}
# Weather encoded ordinally (0..3)
FEATURE_NAMES = (
    NUMERIC_BASE
    + ["weather_ord"]
    + [f"{c}_missing" for c in MISSING_COLS]
    + [f"veh_{v}" for v in CAT_COLS["vehicle"]]
    + [f"zone_{z}" for z in CAT_COLS["zone"]]
    + [f"slot_{s}" for s in CAT_COLS["time_slot"]]
    + ["storm_x_two_wheel", "bridge_x_rain", "dist_x_traffic"]
)


def fit_preprocessor(train_rows: list[dict[str, Any]]) -> dict[str, Any]:
    medians: dict[str, float] = {}
    missing_rates: dict[str, float] = {}
    for col in MISSING_COLS:
        vals = [r[col] for r in train_rows if r[col] is not None]
        medians[col] = float(np.median(vals))
        missing_rates[col] = round(1.0 - len(vals) / len(train_rows), 4)

    raw_X = transform_raw(train_rows, medians)
    means = raw_X.mean(axis=0)
    stds = raw_X.std(axis=0)
    stds = np.where(stds < 1e-8, 1.0, stds)

    return {
        "medians": medians,
        "missing_rates": missing_rates,
        "means": means,
        "stds": stds,
        "feature_names": FEATURE_NAMES,
    }


def transform_raw(rows: list[dict[str, Any]], medians: dict[str, float]) -> np.ndarray:
    X = np.zeros((len(rows), len(FEATURE_NAMES)), dtype=np.float64)
    for i, r in enumerate(rows):
        ti = medians["traffic_index"] if r["traffic_index"] is None else float(r["traffic_index"])
        pt = medians["prep_time_min"] if r["prep_time_min"] is None else float(r["prep_time_min"])
        dr = medians["driver_rating"] if r["driver_rating"] is None else float(r["driver_rating"])
        w_ord = float(WEATHER_ORD[r["weather"]])
        dist = float(r["distance_km"])
        is_two_wheel = 1.0 if r["vehicle"] in ("Bike", "Scooter") else 0.0
        bridge = float(r["is_bridge_route"])

        vals = [
            dist,
            float(r["order_items"]),
            float(r["active_orders_courier"]),
            ti,
            pt,
            dr,
            float(r["road_incident"]),
            bridge,
            float(r["hub_backlog"]),
            float(r["is_weekend"]),
            float(r["sla_target_min"]),
            w_ord,
            1.0 if r["traffic_index"] is None else 0.0,
            1.0 if r["prep_time_min"] is None else 0.0,
            1.0 if r["driver_rating"] is None else 0.0,
        ]
        for v in CAT_COLS["vehicle"]:
            vals.append(1.0 if r["vehicle"] == v else 0.0)
        for z in CAT_COLS["zone"]:
            vals.append(1.0 if r["zone"] == z else 0.0)
        for s in CAT_COLS["time_slot"]:
            vals.append(1.0 if r["time_slot"] == s else 0.0)
        # Domain-engineered interaction features
        vals.append(is_two_wheel * (1.0 if w_ord >= 3 else 0.0))
        vals.append(bridge * (1.0 if w_ord >= 2 else 0.0))
        vals.append(dist * ti)
        X[i] = vals
    return X


def transform_scaled(rows: list[dict[str, Any]], prep: dict[str, Any]) -> np.ndarray:
    raw = transform_raw(rows, prep["medians"])
    return (raw - prep["means"]) / prep["stds"]


# ---------------------------------------------------------------------------
# 4. Models: Linear (Logistic + Ridge) and Gradient Boosted Trees
# ---------------------------------------------------------------------------
def fit_logistic_l2(X: np.ndarray, y: np.ndarray, reg: float = 1.0) -> tuple[np.ndarray, float]:
    n, d = X.shape
    w0 = np.zeros(d + 1, dtype=np.float64)

    def loss_and_grad(params: np.ndarray) -> tuple[float, np.ndarray]:
        w = params[:-1]
        b = params[-1]
        z = X @ w + b
        p = sigmoid(z)
        # Numerically stable log-loss
        loss = np.mean(np.logaddexp(0.0, z) - y * z) + (reg / (2.0 * n)) * np.dot(w, w)
        diff = (p - y) / n
        gw = X.T @ diff + (reg / n) * w
        gb = float(np.sum(diff))
        grad = np.empty(d + 1, dtype=np.float64)
        grad[:-1] = gw
        grad[-1] = gb
        return float(loss), grad

    res = minimize(loss_and_grad, w0, jac=True, method="L-BFGS-B", options={"maxiter": 400})
    return res.x[:-1], float(res.x[-1])


def fit_ridge(X: np.ndarray, y: np.ndarray, alpha: float = 10.0) -> tuple[np.ndarray, float]:
    n, d = X.shape
    y_mean = float(np.mean(y))
    yc = y - y_mean
    A = X.T @ X + alpha * np.eye(d)
    w = np.linalg.solve(A, X.T @ yc)
    return w, y_mean


class RegressionTree:
    """Compact depth-limited CART tree optimized with NumPy histograms."""

    def __init__(self, max_depth: int = 3, min_samples_leaf: int = 28, l2_lambda: float = 5.0):
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.l2_lambda = l2_lambda
        self.tree: dict[str, Any] = {}

    def fit(self, X: np.ndarray, g: np.ndarray, h: np.ndarray, feat_indices: np.ndarray) -> None:
        self.tree = self._build(X, g, h, feat_indices, 0)

    def _leaf_value(self, g: np.ndarray, h: np.ndarray) -> float:
        return float(-np.sum(g) / (np.sum(h) + self.l2_lambda))

    def _build(
        self,
        X: np.ndarray,
        g: np.ndarray,
        h: np.ndarray,
        feat_indices: np.ndarray,
        depth: int,
    ) -> dict[str, Any]:
        n = X.shape[0]
        G_tot = float(np.sum(g))
        H_tot = float(np.sum(h))
        base_score = (G_tot * G_tot) / (H_tot + self.l2_lambda)
        val = self._leaf_value(g, h)

        if depth >= self.max_depth or n < 2 * self.min_samples_leaf:
            return {"v": round(val, 5)}

        best_gain = 0.0
        best_f = -1
        best_thr = 0.0
        best_mask = None

        for f in feat_indices:
            col = X[:, f]
            uniq = np.unique(col)
            if uniq.size <= 1:
                continue
            if uniq.size > 16:
                thresholds = np.unique(np.quantile(col, np.linspace(0.08, 0.92, 14)))
            else:
                thresholds = (uniq[:-1] + uniq[1:]) * 0.5

            for thr in thresholds:
                left = col <= thr
                n_left = int(np.sum(left))
                if n_left < self.min_samples_leaf or (n - n_left) < self.min_samples_leaf:
                    continue
                G_l = float(np.sum(g[left]))
                H_l = float(np.sum(h[left]))
                G_r = G_tot - G_l
                H_r = H_tot - H_l
                gain = (
                    (G_l * G_l) / (H_l + self.l2_lambda)
                    + (G_r * G_r) / (H_r + self.l2_lambda)
                    - base_score
                )
                if gain > best_gain + 1e-6:
                    best_gain = gain
                    best_f = int(f)
                    best_thr = float(thr)
                    best_mask = left

        if best_f < 0 or best_mask is None:
            return {"v": round(val, 5)}

        right_mask = ~best_mask
        return {
            "f": best_f,
            "t": round(best_thr, 4),
            "l": self._build(X[best_mask], g[best_mask], h[best_mask], feat_indices, depth + 1),
            "r": self._build(X[right_mask], g[right_mask], h[right_mask], feat_indices, depth + 1),
        }

    def predict(self, X: np.ndarray) -> np.ndarray:
        out = np.empty(X.shape[0], dtype=np.float64)
        for i in range(X.shape[0]):
            node = self.tree
            while "f" in node:
                node = node["l"] if X[i, node["f"]] <= node["t"] else node["r"]
            out[i] = node["v"]
        return out


def fit_gbdt_classifier(
    X_tr: np.ndarray,
    y_tr: np.ndarray,
    X_va: np.ndarray,
    y_va: np.ndarray,
    n_estimators: int = 120,
    lr: float = 0.08,
    max_depth: int = 4,
    l2_lambda: float = 5.0,
) -> dict[str, Any]:
    p0 = float(np.clip(np.mean(y_tr), 1e-4, 1 - 1e-4))
    base_logit = math.log(p0 / (1.0 - p0))
    f_tr = np.full(X_tr.shape[0], base_logit, dtype=np.float64)
    f_va = np.full(X_va.shape[0], base_logit, dtype=np.float64)

    trees: list[dict[str, Any]] = []
    best_val_loss = float("inf")
    best_n = 0
    local_rng = np.random.default_rng(101)
    n_feat = X_tr.shape[1]
    sub_f = max(8, int(0.75 * n_feat))

    for t in range(n_estimators):
        p = sigmoid(f_tr)
        g = p - y_tr
        h = np.maximum(p * (1.0 - p), 1e-4)

        row_idx = local_rng.choice(X_tr.shape[0], size=int(0.82 * X_tr.shape[0]), replace=False)
        feat_idx = local_rng.choice(n_feat, size=sub_f, replace=False)

        tree = RegressionTree(max_depth=max_depth, min_samples_leaf=30, l2_lambda=l2_lambda)
        tree.fit(X_tr[row_idx], g[row_idx], h[row_idx], feat_idx)

        pred_tr = tree.predict(X_tr)
        pred_va = tree.predict(X_va)
        f_tr += lr * pred_tr
        f_va += lr * pred_va
        trees.append(tree.tree)

        val_loss = float(np.mean(np.logaddexp(0.0, f_va) - y_va * f_va))
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            best_n = t + 1

    return {
        "base": round(base_logit, 6),
        "learning_rate": lr,
        "trees": trees[:best_n],
        "best_n_estimators": best_n,
    }


def fit_gbdt_regressor(
    X_tr: np.ndarray,
    y_tr: np.ndarray,
    X_va: np.ndarray,
    y_va: np.ndarray,
    n_estimators: int = 130,
    lr: float = 0.085,
    max_depth: int = 4,
    l2_lambda: float = 4.0,
) -> dict[str, Any]:
    base_val = float(np.mean(y_tr))
    f_tr = np.full(X_tr.shape[0], base_val, dtype=np.float64)
    f_va = np.full(X_va.shape[0], base_val, dtype=np.float64)

    trees: list[dict[str, Any]] = []
    best_rmse = float("inf")
    best_n = 0
    local_rng = np.random.default_rng(202)
    n_feat = X_tr.shape[1]
    sub_f = max(8, int(0.8 * n_feat))

    for t in range(n_estimators):
        g = f_tr - y_tr
        h = np.ones_like(y_tr)

        row_idx = local_rng.choice(X_tr.shape[0], size=int(0.82 * X_tr.shape[0]), replace=False)
        feat_idx = local_rng.choice(n_feat, size=sub_f, replace=False)

        tree = RegressionTree(max_depth=max_depth, min_samples_leaf=24, l2_lambda=l2_lambda)
        tree.fit(X_tr[row_idx], g[row_idx], h[row_idx], feat_idx)

        f_tr += lr * tree.predict(X_tr)
        f_va += lr * tree.predict(X_va)
        trees.append(tree.tree)

        rmse = float(np.sqrt(np.mean((y_va - f_va) ** 2)))
        if rmse < best_rmse:
            best_rmse = rmse
            best_n = t + 1

    return {
        "base": round(base_val, 5),
        "learning_rate": lr,
        "trees": trees[:best_n],
        "best_n_estimators": best_n,
    }


def predict_gbdt_raw(model: dict[str, Any], X: np.ndarray) -> np.ndarray:
    out = np.full(X.shape[0], model["base"], dtype=np.float64)
    lr = model["learning_rate"]
    for tree in model["trees"]:
        for i in range(X.shape[0]):
            node = tree
            while "f" in node:
                node = node["l"] if X[i, node["f"]] <= node["t"] else node["r"]
            out[i] += lr * node["v"]
    return out


# ---------------------------------------------------------------------------
# 5. Rigorous Metrics, Curves, Bootstrap CIs & Slice Analysis
# ---------------------------------------------------------------------------
def compute_roc_auc(y_true: np.ndarray, y_prob: np.ndarray) -> float:
    order = np.argsort(y_prob)
    y_sorted = y_true[order]
    n_pos = np.sum(y_true == 1)
    n_neg = np.sum(y_true == 0)
    if n_pos == 0 or n_neg == 0:
        return 0.5
    ranks = np.arange(1, len(y_true) + 1, dtype=np.float64)
    # Handle ties via average rank
    _, inv, counts = np.unique(y_prob[order], return_inverse=True, return_counts=True)
    rank_sums = np.bincount(inv, weights=ranks)
    avg_ranks = rank_sums[inv] / counts[inv]
    pos_rank_sum = np.sum(avg_ranks[y_sorted == 1])
    return float((pos_rank_sum - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg))


def compute_pr_auc(y_true: np.ndarray, y_prob: np.ndarray) -> float:
    order = np.argsort(-y_prob)
    y_sorted = y_true[order]
    n_pos = np.sum(y_true == 1)
    if n_pos == 0:
        return 0.0
    tp = np.cumsum(y_sorted == 1)
    fp = np.cumsum(y_sorted == 0)
    rec = tp / n_pos
    prec = tp / np.maximum(tp + fp, 1)
    rec_prev = np.concatenate(([0.0], rec[:-1]))
    return float(np.sum((rec - rec_prev) * prec))


def cls_metrics(y_true: np.ndarray, y_prob: np.ndarray, thr: float = 0.5) -> dict[str, float]:
    y_pred = (y_prob >= thr).astype(np.int64)
    tp = int(np.sum((y_true == 1) & (y_pred == 1)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))
    tn = int(np.sum((y_true == 0) & (y_pred == 0)))
    prec = tp / max(tp + fp, 1)
    rec = tp / max(tp + fn, 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-8)
    acc = (tp + tn) / max(len(y_true), 1)
    brier = float(np.mean((y_prob - y_true) ** 2))
    eps = 1e-6
    pc = np.clip(y_prob, eps, 1 - eps)
    logloss = float(-np.mean(y_true * np.log(pc) + (1 - y_true) * np.log(1 - pc)))
    return {
        "roc_auc": round(compute_roc_auc(y_true, y_prob), 4),
        "pr_auc": round(compute_pr_auc(y_true, y_prob), 4),
        "f1": round(f1, 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "accuracy": round(acc, 4),
        "brier": round(brier, 4),
        "log_loss": round(logloss, 4),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
    }


def reg_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    err = y_pred - y_true
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - ss_res / max(ss_tot, 1e-8)
    mape = float(np.mean(np.abs(err) / np.maximum(y_true, 1.0)) * 100.0)
    return {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "r2": round(r2, 4),
        "mape": round(mape, 2),
    }


def bootstrap_ci(y_true: np.ndarray, y_pred: np.ndarray, fn, n_boot: int = 350) -> list[float]:
    b_rng = np.random.default_rng(7)
    n = len(y_true)
    scores = []
    for _ in range(n_boot):
        idx = b_rng.integers(0, n, size=n)
        scores.append(fn(y_true[idx], y_pred[idx]))
    lo, hi = np.percentile(scores, [2.5, 97.5])
    return [round(float(lo), 4), round(float(hi), 4)]


def roc_curve_points(y_true: np.ndarray, y_prob: np.ndarray, n_pts: int = 26) -> list[dict[str, float]]:
    thrs = np.linspace(0.0, 1.0, n_pts)
    n_pos = max(int(np.sum(y_true == 1)), 1)
    n_neg = max(int(np.sum(y_true == 0)), 1)
    pts = []
    for thr in thrs:
        pred = y_prob >= thr
        tp = int(np.sum((y_true == 1) & pred))
        fp = int(np.sum((y_true == 0) & pred))
        pts.append({"thr": round(float(thr), 3), "fpr": round(fp / n_neg, 4), "tpr": round(tp / n_pos, 4)})
    return sorted(pts, key=lambda d: (d["fpr"], d["tpr"]))


def pr_curve_points(y_true: np.ndarray, y_prob: np.ndarray, n_pts: int = 24) -> list[dict[str, float]]:
    thrs = np.linspace(0.05, 0.96, n_pts)
    n_pos = max(int(np.sum(y_true == 1)), 1)
    pts = []
    for thr in thrs:
        pred = y_prob >= thr
        tp = int(np.sum((y_true == 1) & pred))
        fp = int(np.sum((y_true == 0) & pred))
        if tp + fp == 0:
            continue
        pts.append(
            {
                "thr": round(float(thr), 3),
                "recall": round(tp / n_pos, 4),
                "precision": round(tp / (tp + fp), 4),
            }
        )
    return sorted(pts, key=lambda d: d["recall"])


def calibration_bins(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 8) -> list[dict[str, Any]]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        mask = (y_prob >= lo) & (y_prob < hi if i < n_bins - 1 else y_prob <= hi)
        if np.sum(mask) < 5:
            continue
        bins.append(
            {
                "bin": f"{int(lo * 100)}–{int(hi * 100)}%",
                "predicted": round(float(np.mean(y_prob[mask])), 4),
                "observed": round(float(np.mean(y_true[mask])), 4),
                "count": int(np.sum(mask)),
            }
        )
    return bins


def threshold_sweep(y_true: np.ndarray, y_prob: np.ndarray) -> list[dict[str, Any]]:
    out = []
    for thr in np.linspace(0.10, 0.90, 33):
        m = cls_metrics(y_true, y_prob, float(thr))
        out.append(
            {
                "thr": round(float(thr), 3),
                "precision": m["precision"],
                "recall": m["recall"],
                "f1": m["f1"],
                "tp": m["tp"],
                "fp": m["fp"],
                "fn": m["fn"],
                "tn": m["tn"],
            }
        )
    return out


def permutation_importance(
    X_raw: np.ndarray,
    y_true: np.ndarray,
    predict_fn,
    base_score: float,
    higher_is_better: bool = True,
) -> list[dict[str, Any]]:
    imp_rng = np.random.default_rng(17)
    grouped = {
        "Traffic Congestion": [FEATURE_NAMES.index("traffic_index"), FEATURE_NAMES.index("dist_x_traffic")],
        "Route Distance": [FEATURE_NAMES.index("distance_km"), FEATURE_NAMES.index("dist_x_traffic")],
        "Kitchen / Hub Prep": [FEATURE_NAMES.index("prep_time_min")],
        "Road Incident": [FEATURE_NAMES.index("road_incident")],
        "Weather Severity": [
            FEATURE_NAMES.index("weather_ord"),
            FEATURE_NAMES.index("storm_x_two_wheel"),
            FEATURE_NAMES.index("bridge_x_rain"),
        ],
        "Active Order Batching": [FEATURE_NAMES.index("active_orders_courier")],
        "Vehicle Type": [FEATURE_NAMES.index(f"veh_{v}") for v in CAT_COLS["vehicle"]]
        + [FEATURE_NAMES.index("storm_x_two_wheel")],
        "City Zone": [FEATURE_NAMES.index(f"zone_{z}") for z in CAT_COLS["zone"]],
        "Time Window": [FEATURE_NAMES.index(f"slot_{s}") for s in CAT_COLS["time_slot"]],
        "Driver Rating": [FEATURE_NAMES.index("driver_rating")],
        "Hub Backlog": [FEATURE_NAMES.index("hub_backlog")],
        "Order Size": [FEATURE_NAMES.index("order_items")],
        "Bridge Crossing": [FEATURE_NAMES.index("is_bridge_route"), FEATURE_NAMES.index("bridge_x_rain")],
        "SLA Target Window": [FEATURE_NAMES.index("sla_target_min")],
    }
    results = []
    for label, cols in grouped.items():
        X_perm = X_raw.copy()
        perm = imp_rng.permutation(X_raw.shape[0])
        for c in cols:
            X_perm[:, c] = X_raw[perm, c]
        score = predict_fn(X_perm)
        delta = (base_score - score) if higher_is_better else (score - base_score)
        results.append({"feature": label, "importance": round(max(float(delta), 0.0), 4)})
    results.sort(key=lambda d: -d["importance"])
    return results


def slice_analysis(
    rows: list[dict[str, Any]],
    y_cls: np.ndarray,
    p_cls: np.ndarray,
    y_reg: np.ndarray,
    p_reg: np.ndarray,
) -> dict[str, list[dict[str, Any]]]:
    slices: dict[str, list[dict[str, Any]]] = {}
    for field in ["weather", "vehicle", "zone", "time_slot"]:
        groups: dict[str, list[int]] = {}
        for i, r in enumerate(rows):
            groups.setdefault(str(r[field]), []).append(i)
        items = []
        for g_name, idxs in groups.items():
            if len(idxs) < 15:
                continue
            ii = np.array(idxs)
            cm = cls_metrics(y_cls[ii], p_cls[ii], 0.5)
            rm = reg_metrics(y_reg[ii], p_reg[ii])
            items.append(
                {
                    "slice": g_name,
                    "count": len(idxs),
                    "late_rate": round(float(np.mean(y_cls[ii])), 4),
                    "roc_auc": cm["roc_auc"],
                    "f1": cm["f1"],
                    "mae": rm["mae"],
                    "rmse": rm["rmse"],
                }
            )
        slices[field] = sorted(items, key=lambda d: -d["late_rate"])
    return slices


# ---------------------------------------------------------------------------
# 6. Build Live Fleet Snapshot for the Interactive Map
# ---------------------------------------------------------------------------
def build_active_fleet(graph: dict[str, Any]) -> list[dict[str, Any]]:
    node_ids = [n["id"] for n in graph["nodes"]]
    hubs = [n["id"] for n in graph["nodes"] if n["hub"]]
    customers = [
        "Priya Nair", "Arjun Reddy", "Kavya Rao", "Rohan Iyer", "Ananya Sharma", "Siddharth M.",
        "Sneha Patil", "Karthik S.", "Divya Menon", "Kabir Joshi", "Nandini K.", "Vikram Gowda",
        "Meera Hegde", "Aditya Verma", "Diya Bhat", "Harsh Kulkarni",
    ]
    drivers = [
        "Ramesh", "Suresh", "Manjunath", "Ravi K.", "Imran", "Deepak", "Santosh", "Mahesh",
        "Vijay", "Arun", "Prakash", "Ganesh", "Naveen", "Kiran", "Lokesh", "Dinesh",
    ]
    fleet_rng = np.random.default_rng(77)
    fleet = []
    for i in range(14):
        origin = str(fleet_rng.choice(hubs))
        dest = str(fleet_rng.choice([n for n in node_ids if n != origin]))
        node_map = {n["id"]: n for n in graph["nodes"]}
        dx = node_map[dest]["x"] - node_map[origin]["x"]
        dy = node_map[dest]["y"] - node_map[origin]["y"]
        dist_km = round(float(np.clip(math.hypot(dx, dy) * 0.14 + 0.9, 1.4, 12.8)), 2)
        vehicle = str(fleet_rng.choice(VEHICLES, p=[0.35, 0.35, 0.15, 0.15]))
        time_slot = "Evening Rush" if i < 9 else "Lunch Peak"
        weather = "Clear" if i < 10 else ("Cloudy" if i < 12 else "Rain")
        order_items = int(fleet_rng.integers(1, 8))
        prep = round(float(fleet_rng.uniform(5.0, 22.0)), 1)
        traffic = round(float(fleet_rng.uniform(0.32, 0.88)), 2)
        rating = round(float(fleet_rng.uniform(3.6, 4.95)), 2)
        incident = 1 if i in (2, 7, 11) else 0
        bridge = 1 if (node_map[origin]["zone"] in ("Silk Board", "Hebbal") or node_map[dest]["zone"] in ("Silk Board", "Hebbal")) else 0
        backlog = round(float(fleet_rng.uniform(0.18, 0.72)), 2)
        active = int(fleet_rng.integers(1, 4))
        sla = round(float(np.clip(prep * 0.8 + dist_km * 3.1 + 9.0, 18.0, 58.0)), 1)
        fleet.append(
            {
                "order_id": f"LIVE-{8201 + i}",
                "customer": customers[i],
                "driver": drivers[i],
                "origin": origin,
                "dest": dest,
                "zone": node_map[dest]["zone"],
                "progress": round(float(fleet_rng.uniform(0.08, 0.72)), 3),
                "distance_km": dist_km,
                "weather": weather,
                "vehicle": vehicle,
                "time_slot": time_slot,
                "is_weekend": 0,
                "order_items": order_items,
                "active_orders_courier": active,
                "traffic_index": traffic,
                "prep_time_min": prep,
                "driver_rating": rating,
                "road_incident": incident,
                "is_bridge_route": bridge,
                "hub_backlog": backlog,
                "sla_target_min": sla,
            }
        )
    return fleet


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main() -> None:
    print("1/6 Generating 6,000 realistic delivery orders...")
    rows = generate_dataset(6000)
    save_csv(rows, DATA_DIR / "deliveries.csv")
    graph = build_city_graph()

    n = len(rows)
    n_tr = int(n * 0.60)
    n_va = int(n * 0.80)
    train_rows = rows[:n_tr]
    val_rows = rows[n_tr:n_va]
    test_rows = rows[n_va:]

    print(f"2/6 Strict chronological split: train={len(train_rows)}, val={len(val_rows)}, test={len(test_rows)}")
    prep = fit_preprocessor(train_rows)

    X_tr_raw = transform_raw(train_rows, prep["medians"])
    X_va_raw = transform_raw(val_rows, prep["medians"])
    X_te_raw = transform_raw(test_rows, prep["medians"])

    X_tr = (X_tr_raw - prep["means"]) / prep["stds"]
    X_va = (X_va_raw - prep["means"]) / prep["stds"]
    X_te = (X_te_raw - prep["means"]) / prep["stds"]

    y_tr_cls = np.array([r["is_late"] for r in train_rows], dtype=np.float64)
    y_va_cls = np.array([r["is_late"] for r in val_rows], dtype=np.float64)
    y_te_cls = np.array([r["is_late"] for r in test_rows], dtype=np.float64)

    y_tr_reg = np.array([r["actual_eta_min"] for r in train_rows], dtype=np.float64)
    y_va_reg = np.array([r["actual_eta_min"] for r in val_rows], dtype=np.float64)
    y_te_reg = np.array([r["actual_eta_min"] for r in test_rows], dtype=np.float64)

    print("3/6 Training Classification models (Naive, Logistic L2, GBDT)...")
    # Naive
    base_rate = float(np.mean(y_tr_cls))
    p_te_naive = np.full_like(y_te_cls, base_rate)

    # Tune Logistic L2 on validation log-loss
    best_reg, best_ll = 1.0, float("inf")
    for reg in [0.1, 1.0, 5.0, 15.0, 40.0]:
        w_c, b_c = fit_logistic_l2(X_tr, y_tr_cls, reg=reg)
        z = X_va @ w_c + b_c
        ll = float(np.mean(np.logaddexp(0.0, z) - y_va_cls * z))
        if ll < best_ll:
            best_ll, best_reg = ll, reg
    log_w, log_b = fit_logistic_l2(X_tr, y_tr_cls, reg=best_reg)
    p_te_log = sigmoid(X_te @ log_w + log_b)

    # GBDT Classifier (on unscaled raw features for clean human-readable splits)
    gbdt_cls = fit_gbdt_classifier(X_tr_raw, y_tr_cls, X_va_raw, y_va_cls)
    p_te_gbdt = sigmoid(predict_gbdt_raw(gbdt_cls, X_te_raw))

    print("4/6 Training Regression models (Mean, Ridge, GBRT + Conformal Intervals)...")
    mean_eta = float(np.mean(y_tr_reg))
    y_te_mean = np.full_like(y_te_reg, mean_eta)

    best_alpha, best_rmse = 10.0, float("inf")
    for alpha in [1.0, 10.0, 50.0, 150.0]:
        w_r, b_r = fit_ridge(X_tr, y_tr_reg, alpha=alpha)
        rmse = float(np.sqrt(np.mean((y_va_reg - (X_va @ w_r + b_r)) ** 2)))
        if rmse < best_rmse:
            best_rmse, best_alpha = rmse, alpha
    ridge_w, ridge_b = fit_ridge(X_tr, y_tr_reg, alpha=best_alpha)
    y_te_ridge = X_te @ ridge_w + ridge_b

    gbdt_reg = fit_gbdt_regressor(X_tr_raw, y_tr_reg, X_va_raw, y_va_reg)
    y_va_gbdt_reg = predict_gbdt_raw(gbdt_reg, X_va_raw)
    y_te_gbdt_reg = predict_gbdt_raw(gbdt_reg, X_te_raw)

    # Split-Conformal Prediction interval (80% target coverage: alpha=0.20)
    # Using normalized residuals proportional to predicted ETA for heteroscedastic bands
    val_abs_norm = np.abs(y_va_reg - y_va_gbdt_reg) / np.maximum(y_va_gbdt_reg, 10.0)
    n_val = len(val_abs_norm)
    q_level = min(math.ceil((n_val + 1) * 0.80) / n_val, 0.99)
    conformal_rel_q80 = float(np.quantile(val_abs_norm, q_level))
    half_width_te = conformal_rel_q80 * np.maximum(y_te_gbdt_reg, 10.0)
    covered_80 = float(np.mean(np.abs(y_te_reg - y_te_gbdt_reg) <= half_width_te))

    print("5/6 Computing metrics, curves, 95% bootstrap CIs, permutation importance & slices...")
    cls_naive_m = cls_metrics(y_te_cls, p_te_naive, 0.5)
    cls_log_m = cls_metrics(y_te_cls, p_te_log, 0.5)
    cls_gbdt_m = cls_metrics(y_te_cls, p_te_gbdt, 0.5)

    reg_mean_m = reg_metrics(y_te_reg, y_te_mean)
    reg_ridge_m = reg_metrics(y_te_reg, y_te_ridge)
    reg_gbdt_m = reg_metrics(y_te_reg, y_te_gbdt_reg)

    ci_gbdt_auc = bootstrap_ci(y_te_cls, p_te_gbdt, compute_roc_auc)
    ci_log_auc = bootstrap_ci(y_te_cls, p_te_log, compute_roc_auc)
    ci_gbdt_mae = bootstrap_ci(y_te_reg, y_te_gbdt_reg, lambda yt, yp: float(np.mean(np.abs(yp - yt))))
    ci_ridge_mae = bootstrap_ci(y_te_reg, y_te_ridge, lambda yt, yp: float(np.mean(np.abs(yp - yt))))

    perm_cls = permutation_importance(
        X_te_raw,
        y_te_cls,
        lambda Xm: compute_roc_auc(y_te_cls, sigmoid(predict_gbdt_raw(gbdt_cls, Xm))),
        cls_gbdt_m["roc_auc"],
        higher_is_better=True,
    )
    perm_reg = permutation_importance(
        X_te_raw,
        y_te_reg,
        lambda Xm: float(np.mean(np.abs(predict_gbdt_raw(gbdt_reg, Xm) - y_te_reg))),
        reg_gbdt_m["mae"],
        higher_is_better=False,
    )

    slices = slice_analysis(test_rows, y_te_cls, p_te_gbdt, y_te_reg, y_te_gbdt_reg)

    # Compact test sample for Batch Audit table (220 rows)
    audit_sample = []
    for i in range(0, len(test_rows), 5):
        r = test_rows[i]
        audit_sample.append(
            {
                "order_id": r["order_id"],
                "timestamp_label": r["timestamp_label"],
                "zone": r["zone"],
                "weather": r["weather"],
                "vehicle": r["vehicle"],
                "time_slot": r["time_slot"],
                "distance_km": r["distance_km"],
                "traffic_index": r["traffic_index"],
                "prep_time_min": r["prep_time_min"],
                "driver_rating": r["driver_rating"],
                "road_incident": r["road_incident"],
                "is_bridge_route": r["is_bridge_route"],
                "hub_backlog": r["hub_backlog"],
                "active_orders_courier": r["active_orders_courier"],
                "order_items": r["order_items"],
                "sla_target_min": r["sla_target_min"],
                "actual_eta_min": r["actual_eta_min"],
                "pred_eta_min": round(float(y_te_gbdt_reg[i]), 1),
                "pred_p10": round(float(max(6.0, y_te_gbdt_reg[i] - half_width_te[i])), 1),
                "pred_p90": round(float(y_te_gbdt_reg[i] + half_width_te[i]), 1),
                "late_prob": round(float(p_te_gbdt[i]), 4),
                "is_late": r["is_late"],
            }
        )

    # Residual histogram / scatter preview (120 points)
    act_vs_pred = [
        {
            "actual": round(float(y_te_reg[i]), 1),
            "predicted": round(float(y_te_gbdt_reg[i]), 1),
            "late": int(y_te_cls[i]),
            "weather": test_rows[i]["weather"],
        }
        for i in range(0, len(test_rows), 10)
    ]

    artifact = {
        "meta": {
            "project": "RouteIQ",
            "dataset_rows": len(rows),
            "train_rows": len(train_rows),
            "val_rows": len(val_rows),
            "test_rows": len(test_rows),
            "split_strategy": "Chronological (60% / 20% / 20%) — preprocessor fit on train only",
            "base_late_rate_train": round(base_rate, 4),
            "base_late_rate_test": round(float(np.mean(y_te_cls)), 4),
            "mean_eta_train": round(mean_eta, 2),
            "mean_eta_test": round(float(np.mean(y_te_reg)), 2),
            "conformal_rel_q80": round(conformal_rel_q80, 4),
            "conformal_coverage_test": round(covered_80, 4),
            "missing_rates_train": prep["missing_rates"],
            "feature_names": FEATURE_NAMES,
            "categories": {
                "weathers": WEATHERS,
                "vehicles": VEHICLES,
                "zones": ZONES,
                "time_slots": TIME_SLOTS,
            },
        },
        "preprocessor": {
            "medians": prep["medians"],
            "means": [round(float(x), 5) for x in prep["means"]],
            "stds": [round(float(x), 5) for x in prep["stds"]],
        },
        "models": {
            "naive_cls": {"base_prob": round(base_rate, 4)},
            "logistic_cls": {
                "weights": [round(float(x), 5) for x in log_w],
                "bias": round(log_b, 5),
                "reg_l2": best_reg,
            },
            "gbdt_cls": gbdt_cls,
            "mean_reg": {"mean_eta": round(mean_eta, 2)},
            "ridge_reg": {
                "weights": [round(float(x), 5) for x in ridge_w],
                "bias": round(ridge_b, 5),
                "alpha": best_alpha,
            },
            "gbdt_reg": gbdt_reg,
        },
        "evaluation": {
            "classification": [
                {"name": "Naive Baseline", "key": "naive", **cls_naive_m, "roc_auc_ci": [0.5, 0.5]},
                {"name": "Logistic Regression (L2)", "key": "logistic", **cls_log_m, "roc_auc_ci": ci_log_auc},
                {"name": "Gradient Boosted Trees", "key": "gbdt", **cls_gbdt_m, "roc_auc_ci": ci_gbdt_auc},
            ],
            "regression": [
                {"name": "Mean Baseline", "key": "mean", **reg_mean_m, "mae_ci": [reg_mean_m["mae"], reg_mean_m["mae"]]},
                {"name": "Ridge Regression", "key": "ridge", **reg_ridge_m, "mae_ci": ci_ridge_mae},
                {"name": "Gradient Boosted Trees", "key": "gbdt", **reg_gbdt_m, "mae_ci": ci_gbdt_mae},
            ],
            "roc_curves": {
                "logistic": roc_curve_points(y_te_cls, p_te_log),
                "gbdt": roc_curve_points(y_te_cls, p_te_gbdt),
            },
            "pr_curves": {
                "logistic": pr_curve_points(y_te_cls, p_te_log),
                "gbdt": pr_curve_points(y_te_cls, p_te_gbdt),
            },
            "calibration": {
                "logistic": calibration_bins(y_te_cls, p_te_log),
                "gbdt": calibration_bins(y_te_cls, p_te_gbdt),
            },
            "threshold_sweep": threshold_sweep(y_te_cls, p_te_gbdt),
            "permutation_importance_cls": perm_cls,
            "permutation_importance_reg": perm_reg,
            "slices": slices,
            "actual_vs_predicted": act_vs_pred,
        },
        "city_graph": graph,
        "active_fleet": build_active_fleet(graph),
        "audit_sample": audit_sample,
    }

    out_path = PUBLIC_DIR / "model_artifacts.json"
    with out_path.open("w", encoding="utf-8") as f:
        json.dump(artifact, f, separators=(",", ":"))

    size_kb = out_path.stat().st_size / 1024
    print(f"6/6 Done! Exported {out_path} ({size_kb:.1f} KB)")
    print(f"   Late Rate -> train={base_rate:.3f}, test={np.mean(y_te_cls):.3f} (mild monsoon drift)")
    print(f"   Classification ROC-AUC -> Naive=0.500 | LogReg={cls_log_m['roc_auc']:.4f} | GBDT={cls_gbdt_m['roc_auc']:.4f} (CI {ci_gbdt_auc})")
    print(f"   Regression MAE (min)   -> Mean={reg_mean_m['mae']:.2f} | Ridge={reg_ridge_m['mae']:.2f} | GBRT={reg_gbdt_m['mae']:.2f} (CI {ci_gbdt_mae})")
    print(f"   Conformal 80% Interval -> Test Empirical Coverage = {covered_80 * 100:.1f}%")


if __name__ == "__main__":
    main()
