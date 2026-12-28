import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  MapPin,
  Moon,
  Radar,
  Route,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { LiveRadarView } from './components/LiveRadarView';
import { PredictorView } from './components/PredictorView';
import { SmartRouterView } from './components/SmartRouterView';
import { AdminPanel, type AdminTab } from './components/AdminPanel';
import { AdminLogin } from './components/AdminLogin';
import { INDIAN_CITIES, type IndianCity } from './data/indianCities';
import { fetchLiveWeather, type LiveWeather } from './lib/liveWeather';
import type { ActiveOrder, ModelArtifacts, OrderInput, WeatherType } from './types';

type UserTab = 'track' | 'eta' | 'route';
type WorkspaceMode = 'user' | 'admin';

const DEFAULT_SIM_INPUT: OrderInput = {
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

const USER_NAV: { id: UserTab; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'track', label: 'Live Track', short: 'Track', icon: Radar },
  { id: 'eta', label: 'Check ETA', short: 'ETA', icon: Clock },
  { id: 'route', label: 'Best Route', short: 'Route', icon: Route },
];

function mapFleetToCity(rawFleet: ActiveOrder[], city: IndianCity): ActiveOrder[] {
  const n = city.nodes.length;
  return rawFleet.map((o, idx) => {
    const orig = city.nodes[(idx * 3) % n];
    const dest = city.nodes[(idx * 3 + Math.max(2, (idx % 4) + 2)) % n];
    return {
      ...o,
      origin: orig.id,
      dest: dest.id,
      zone: dest.zone,
    };
  });
}

export default function App() {
  const [artifacts, setArtifacts] = useState<ModelArtifacts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('user');
  const [adminAuthed, setAdminAuthed] = useState(
    () => typeof window !== 'undefined' && sessionStorage.getItem('routeiq_admin_auth') === '1'
  );
  const [activeShock, setActiveShock] = useState<'normal' | 'ipl' | 'monsoon' | 'diwali'>('normal');
  const [userTab, setUserTab] = useState<UserTab>('track');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [darkMode, setDarkMode] = useState(true);

  const [cityId, setCityId] = useState<IndianCity['id']>('bengaluru');
  const city = useMemo(
    () => INDIAN_CITIES.find((c) => c.id === cityId) ?? INDIAN_CITIES[0],
    [cityId]
  );

  const [liveWeather, setLiveWeather] = useState<LiveWeather | null>(null);
  const [fleet, setFleet] = useState<ActiveOrder[]>([]);
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherType>('Clear');
  const [trafficBoost, setTrafficBoost] = useState(0.1);
  const [isSimRunning, setIsSimRunning] = useState(true);
  const [riskThreshold, setRiskThreshold] = useState(0.45);

  const [simInput, setSimInput] = useState<OrderInput>(DEFAULT_SIM_INPUT);
  const [routeOrigin, setRouteOrigin] = useState('BLR5');
  const [routeDest, setRouteDest] = useState('BLR11');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    fetch('./model_artifacts.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load model_artifacts.json');
        return res.json();
      })
      .then((data: ModelArtifacts) => {
        setArtifacts(data);
        const mapped = mapFleetToCity(data.active_fleet, INDIAN_CITIES[0]);
        setFleet(mapped);
        setSelectedOrderId(mapped[2]?.order_id ?? mapped[0]?.order_id ?? null);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  useEffect(() => {
    if (artifacts) {
      const mapped = mapFleetToCity(artifacts.active_fleet, city);
      setFleet(mapped);
      setResolvedIds(new Set());
      setRouteOrigin(city.nodes[0].id);
      setRouteDest(city.nodes[Math.min(5, city.nodes.length - 1)].id);
    }
    let cancelled = false;
    fetchLiveWeather(city.center[0], city.center[1], city.name).then((w) => {
      if (!cancelled && w) setLiveWeather(w);
    });
    return () => {
      cancelled = true;
    };
  }, [city, artifacts]);

  useEffect(() => {
    if (!isSimRunning || fleet.length === 0) return;
    const timer = window.setInterval(() => {
      setFleet((prev) =>
        prev.map((o) => {
          const speed = o.vehicle === 'Scooter' ? 0.011 : o.vehicle === 'Car' ? 0.01 : 0.008;
          const next = o.progress + speed * (weather === 'Heavy Storm' ? 0.65 : 1);
          return { ...o, progress: next >= 0.96 ? 0.06 : next };
        })
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSimRunning, fleet.length, weather]);

  const handleReassignCourier = (orderId: string) => {
    setFleet((prev) =>
      prev.map((o) =>
        o.order_id === orderId
          ? {
              ...o,
              active_orders_courier: 1,
              vehicle: o.vehicle === 'Bike' || o.vehicle === 'Scooter' ? 'EV Van' : o.vehicle,
              prep_time_min: Math.max(6, (o.prep_time_min ?? 12) - 5),
              road_incident: 0,
            }
          : o
      )
    );
    setResolvedIds((prev) => new Set(prev).add(orderId));
  };

  const applyShock = (shock: 'normal' | 'ipl' | 'monsoon' | 'diwali') => {
    setActiveShock(shock);
    if (!artifacts) return;
    const base = mapFleetToCity(artifacts.active_fleet, city);
    setResolvedIds(new Set());
    if (shock === 'normal') {
      setWeather('Clear');
      setTrafficBoost(0.08);
      setFleet(base);
    } else if (shock === 'ipl') {
      setWeather('Clear');
      setTrafficBoost(0.32);
      setFleet(
        base.map((o) => ({
          ...o,
          prep_time_min: Math.min(34, (o.prep_time_min ?? 12) + 6),
          hub_backlog: Math.min(0.95, o.hub_backlog + 0.25),
          active_orders_courier: Math.min(5, o.active_orders_courier + 1),
        }))
      );
    } else if (shock === 'monsoon') {
      setWeather('Heavy Storm');
      setTrafficBoost(0.28);
      setFleet(
        base.map((o, i) => ({
          ...o,
          is_bridge_route: i % 2 === 0 ? 1 : o.is_bridge_route,
          road_incident: i % 3 === 0 ? 1 : o.road_incident,
        }))
      );
    } else {
      // Diwali festival rush
      setWeather('Cloudy');
      setTrafficBoost(0.38);
      setFleet(
        base.map((o) => ({
          ...o,
          prep_time_min: Math.min(34, (o.prep_time_min ?? 12) + 9),
          hub_backlog: Math.min(0.95, o.hub_backlog + 0.35),
          active_orders_courier: Math.min(6, o.active_orders_courier + 2),
        }))
      );
    }
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070b14] p-6 text-center text-slate-200">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
          <h1 className="text-lg font-bold text-rose-300">Could not load ML artifacts</h1>
          <p className="mt-2 text-xs text-slate-300">{error}</p>
        </div>
      </div>
    );
  }

  if (!artifacts) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#070b14] text-slate-200">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-cyan-500/30 border-t-cyan-400" />
        <p className="text-sm font-medium text-slate-400">Starting RouteIQ…</p>
      </div>
    );
  }

  const activeUserNav = USER_NAV.find((n) => n.id === userTab)!;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070b14] dark:text-slate-100">
      {/* Unified Sleek Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur-xl dark:border-white/10 dark:bg-[#070b14]/85">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-4 py-3 sm:px-6">
          {/* Brand */}
          <button
            onClick={() => {
              setMode('user');
              setUserTab('track');
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <img src="./icon.svg" alt="RouteIQ" className="h-9 w-9 rounded-xl shadow" />
            <div>
              <div className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                Route<span className="text-cyan-500">IQ</span>
                <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-500">
                  IN
                </span>
              </div>
              <div className="hidden text-[10px] font-medium text-slate-400 sm:block">
                Smart Delivery Delay &amp; Route AI
              </div>
            </div>
          </button>

          {/* Desktop Center Navigation (User App: Just 3 Simple Tabs!) */}
          {mode === 'user' && (
            <nav className="hidden items-center gap-1 rounded-2xl bg-slate-100 p-1 md:flex dark:bg-white/[0.06]">
              {USER_NAV.map((item) => {
                const Icon = item.icon;
                const active = userTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setUserTab(item.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right Controls: City + Admin Toggle + Theme */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.05]">
              <MapPin className="h-3.5 w-3.5 text-cyan-500" />
              <select
                value={cityId}
                onChange={(e) => setCityId(e.target.value as IndianCity['id'])}
                className="bg-transparent text-xs font-bold text-slate-900 outline-none dark:text-white"
              >
                {INDIAN_CITIES.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={() => setMode((m) => (m === 'user' ? 'admin' : 'user'))}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                mode === 'admin'
                  ? 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/25'
                  : 'border border-indigo-500/35 bg-indigo-500/10 text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-300'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {mode === 'admin' ? 'Admin Mode' : 'Admin Panel'}
              </span>
              <span className="sm:hidden">Admin</span>
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1400px] px-4 pt-5 pb-24 sm:px-6 md:pb-10">
        {mode === 'admin' ? (
          !adminAuthed ? (
            <AdminLogin
              onSuccess={() => setAdminAuthed(true)}
              onCancel={() => setMode('user')}
            />
          ) : (
            <AdminPanel
              artifacts={artifacts}
              city={city}
              darkMode={darkMode}
              liveWeather={liveWeather}
              weather={weather}
              trafficBoost={trafficBoost}
              fleet={fleet}
              resolvedIds={resolvedIds}
              onResolveOrder={(id) => setResolvedIds((prev) => new Set(prev).add(id))}
              onReassignCourier={handleReassignCourier}
              onResetActions={() => {
                setResolvedIds(new Set());
                setActiveShock('normal');
                setFleet(mapFleetToCity(artifacts.active_fleet, city));
              }}
              riskThreshold={riskThreshold}
              onChangeThreshold={setRiskThreshold}
              onBackToApp={() => setMode('user')}
              onSignOut={() => {
                sessionStorage.removeItem('routeiq_admin_auth');
                setAdminAuthed(false);
                setMode('user');
              }}
              activeShock={activeShock}
              onApplyShock={applyShock}
              activeTab={adminTab}
              onChangeTab={setAdminTab}
            />
          )
        ) : (
          <>
            {/* Simple Mobile Page Label */}
            <div className="mb-3 flex items-center justify-between md:hidden">
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {activeUserNav.label}
              </h1>
              <span className="text-[11px] text-slate-400">
                {city.name} · OpenStreetMap
              </span>
            </div>

            {userTab === 'track' && (
              <LiveRadarView
                artifacts={artifacts}
                city={city}
                darkMode={darkMode}
                liveWeather={liveWeather}
                onApplyLiveWeather={() => {
                  if (liveWeather) setWeather(liveWeather.mappedWeather);
                }}
                fleet={fleet}
                selectedOrderId={selectedOrderId}
                onSelectOrder={setSelectedOrderId}
                weather={weather}
                onChangeWeather={setWeather}
                trafficBoost={trafficBoost}
                onChangeTrafficBoost={setTrafficBoost}
                isSimRunning={isSimRunning}
                onToggleSim={() => setIsSimRunning((s) => !s)}
                riskThreshold={riskThreshold}
                onOpenRouterForOrder={(origin, dest) => {
                  setRouteOrigin(origin);
                  setRouteDest(dest);
                  setUserTab('route');
                }}
                onOpenSimulatorForOrder={(order) => {
                  setSimInput({
                    distance_km: order.distance_km,
                    weather: order.weather,
                    vehicle: order.vehicle,
                    zone: order.zone,
                    time_slot: order.time_slot,
                    is_weekend: order.is_weekend,
                    order_items: order.order_items,
                    active_orders_courier: order.active_orders_courier,
                    traffic_index: order.traffic_index,
                    prep_time_min: order.prep_time_min,
                    driver_rating: order.driver_rating,
                    road_incident: order.road_incident,
                    is_bridge_route: order.is_bridge_route,
                    hub_backlog: order.hub_backlog,
                    sla_target_min: order.sla_target_min,
                  });
                  setUserTab('eta');
                }}
              />
            )}

            {userTab === 'eta' && (
              <PredictorView
                artifacts={artifacts}
                input={simInput}
                onChangeInput={setSimInput}
                riskThreshold={riskThreshold}
              />
            )}

            {userTab === 'route' && (
              <SmartRouterView
                artifacts={artifacts}
                city={city}
                darkMode={darkMode}
                originId={routeOrigin}
                destId={routeDest}
                onChangeOrigin={setRouteOrigin}
                onChangeDest={setRouteDest}
                weather={weather}
                onChangeWeather={setWeather}
                trafficBoost={trafficBoost}
                onChangeTrafficBoost={setTrafficBoost}
              />
            )}
          </>
        )}
      </main>

      {/* Clean Mobile Bottom Bar (Only 3 Tabs in User App, or Quick Admin Return) */}
      <nav className="pb-safe fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 pt-2 backdrop-blur-xl md:hidden dark:border-white/10 dark:bg-[#0b1020]/95">
        {mode === 'user' ? (
          USER_NAV.map((item) => {
            const Icon = item.icon;
            const active = userTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setUserTab(item.id)}
                className={`flex min-w-[76px] flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'text-cyan-600 dark:text-cyan-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.short}</span>
              </button>
            );
          })
        ) : (
          <button
            onClick={() => setMode('user')}
            className="flex items-center gap-2 rounded-xl bg-indigo-500 px-6 py-2 text-xs font-bold text-white"
          >
            Back to User App
          </button>
        )}
      </nav>
    </div>
  );
}
