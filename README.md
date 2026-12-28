# RouteIQ AI — Delivery Delay Predictor & Smart Route Assistant

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open_RouteIQ-06b6d4?style=for-the-badge&logo=githubpages&logoColor=white)](https://azeel-ops.github.io/RouteIQ-AI/)
[![React](https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Python ML](https://img.shields.io/badge/ML-NumPy_%2B_SciPy-10b981?style=for-the-badge&logo=python&logoColor=white)](./ml/train_models.py)

> **Live App (Phone & Laptop):** https://azeel-ops.github.io/RouteIQ-AI/

**RouteIQ** is a cross-device **Progressive Web App (Phone + Laptop)** that predicts late deliveries early, explains *why* delays happen, recommends concrete fixes, and routes drivers along **real Indian streets** — inspired by the internal AI systems used by **Swiggy, Zomato, Blinkit, and Amazon India**.

---

## Key Features

### User App (3 Simple Tabs)
- **Live Track:** Interactive **OpenStreetMap (Leaflet)** Indian city maps (**Bengaluru, Mumbai, Chennai, Hyderabad, Delhi NCR**) with real GPS landmarks, traffic hotspots (*Silk Board, Hebbal Flyover, Sion Circle, Guindy, Dhaula Kuan*), live **Open-Meteo weather**, clock arrival times, and animated delivery partners.
- **Check ETA:** Guided 2-step predictor with **80% Conformal arrival range**, plain-English verdicts, 1-tap delay fixes, and a **Time-Travel Best-Time Forecast** (shows the fastest dispatch hour today).
- **Best Route:** Real street-by-street Indian road routing (**OSRM**), multi-stop delivery optimizer (**2-opt TSP**), and **1-tap Google Maps navigation** (live traffic & turn-by-turn on phone).
- **Smart Delay Shield:** Generates proactive customer apology messages in **English, Hinglish, Kannada, and Tamil**, recommends a fair **₹ credit**, and sends straight to **WhatsApp**.

### Separate Admin Panel
Click **Admin Panel** in the top-right corner:
- **Ops Overview:** SLA on-time %, alerts needing action, **Est. Refunds Saved (₹)**, zone filters, 1-click **Dispatch Help / Resolve**, and the **Indian City Shock Simulator** (*Normal Day, IPL Match Night, Monsoon Flood, Diwali Rush*).
- **AI Model Lab:** Test-set leaderboards with **95% bootstrapped CIs**, ROC & Calibration curves, Actual vs. Predicted ETA scatter, permutation feature importance, slice-based error analysis, and a live **₹ Alert Threshold & Cost Optimizer**.
- **Data & CSV:** Searchable test-set audit table, **CSV upload scorer** (supports Kaggle Zomato / Indian food delivery CSVs), and CSV export.

> **Admin Demo Credentials:**  
> Email: `admin@routeiq.in` · Password: `RouteIQ@2026` *(client-side demo gate for portfolio showcase)*

---

## ML Pipeline & Test Results (`ml/train_models.py`)

Trained on **6,000 orders over 90 days** with a strict **chronological 60% / 20% / 20% split** (all imputers, encoders, and scalers fit **on train only** — zero leakage), capturing realistic monsoon distribution shift (`38.3%` train → `45.5%` test late rate):

| Task | Model | Key Metric (Test Set) |
|---|---|---|
| Late-Risk Classification | Naive Baseline | ROC-AUC `0.500` |
| Late-Risk Classification | L2 Logistic Regression | ROC-AUC `0.8804` |
| Late-Risk Classification | Gradient Boosted Trees | ROC-AUC `0.8799` |
| ETA Regression | Mean Baseline | MAE `21.25 min` |
| ETA Regression | Ridge Regression | MAE `6.93 min` |
| ETA Regression | **Gradient Boosted Trees** | **MAE `6.54 min`** (`80%` conformal band: **`79.1%`** coverage) |

Models are exported to `public/model_artifacts.json` so inference runs in **<1ms directly in the browser** — even offline!

*(Note: Maps, GPS coordinates, street routing, weather, and Google Maps links are real & live; active orders and training history are synthetic data modeled after Indian delivery patterns and can be replaced via CSV upload.)*

---

## Run Locally
```bash
# Optional: retrain ML models
python ml/train_models.py

# Install & start dev server (laptop + phone on same Wi-Fi)
npm install
npm run dev
```
