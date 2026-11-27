import { createFileRoute } from "@tanstack/react-router";
import capybaraLogo from "@/assets/capybara-logo.png";
import { Wallet, ArrowLeftRight, Users, Trash2, Settings as GearIcon } from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import {
  fmt,
  stats,
  uid,
  useStore,
  today,
  plus,
  type Expense,
  type Trip,
  type State,
} from "@/lib/store";
import {
  THEMES,
  Sheet,
  CurrencySelect,
  type TripUpd,
  type StateUpd,
} from "@/components/primitives";
import { Home, QuickAdd } from "@/components/expenses";
import { Stats } from "@/components/stats";
import { SplitView } from "@/components/splits";
import { Settings, AppSheet } from "@/components/settings";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pokket" },
      {
        name: "description",
        content:
          "Log spending in 2 taps, see SGD equivalents and how much you can spend per day. Offline, no login.",
      },
      { property: "og:title", content: "Pokket" },
      {
        property: "og:description",
        content: "Two-tap expense logging with daily budget left, multi-currency and split bills.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: App,
});

type Tab = "home" | "stats" | "split" | "settings";

function App() {
  const { state, update, updateTrip, ready } = useStore();
  const [viewMode, setViewMode] = useState<"selector" | "trip">("selector");
  const [systemDark, setSystemDark] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const colorMode = state.colorMode ?? "auto";
  const isDark = colorMode === "dark" || (colorMode === "auto" && systemDark);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.remove("light");
    } else {
      document.documentElement.classList.add("light");
    }
  }, [isDark]);

  const themeKey = state.theme ?? "green";
  const themeEntry = THEMES[themeKey] ?? THEMES["green"];
  const themeVariant = isDark ? themeEntry!.dark : themeEntry!.light;
  const themeVars = {
    "--primary": themeVariant.primary,
    "--primary-foreground": themeVariant.foreground,
    "--ring": themeVariant.primary,
  } as React.CSSProperties;

  if (!ready) return <div className="min-h-dvh" style={themeVars} />;

  const activeTrip = state.trips.find((t) => t.id === state.activeTripId) ?? state.trips[0];

  if (viewMode === "selector" || !activeTrip) {
    return (
      <div className="relative min-h-dvh" style={themeVars}>
        <Blobs />
        <TripSelector
          state={state}
          update={update}
          isDark={isDark}
          onSelectTrip={(id) => {
            update((s) => ({ ...s, activeTripId: id }));
            setViewMode("trip");
          }}
        />
      </div>
    );
  }

  const tripUpd: TripUpd = (fn) => updateTrip(activeTrip.id, fn);

  return (
    <div className="relative min-h-dvh" style={themeVars}>
      <Blobs />
      <TripView
        trip={activeTrip}
        tripUpd={tripUpd}
        state={state}
        update={update}
        updateTrip={updateTrip}
        isDark={isDark}
        onBack={() => setViewMode("selector")}
      />
    </div>
  );
}

function Blobs() {
  return (
    <div className="pointer-events-none fixed inset-0">
      <div className="absolute -top-1/2 -left-1/4 h-[100vh] w-[80vw] rounded-full bg-primary/10 blur-[160px]" />
      <div className="absolute top-1/3 -right-1/4 h-[80vh] w-[70vw] rounded-full bg-accent/8 blur-[160px]" />
    </div>
  );
}

const fmtDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-SG", { day: "numeric", month: "short" });

function TripSelector({
  state,
  update,
  isDark,
  onSelectTrip,
}: {
  state: State;
  update: StateUpd;
  isDark: boolean;
  onSelectTrip: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAppSettings, setShowAppSettings] = useState(false);

  const deleteTrip = (id: string) => {
    update((s) => {
      const trips = s.trips.filter((t) => t.id !== id);
      return { ...s, trips, activeTripId: trips[0]?.id ?? "" };
    });
    setConfirmDeleteId(null);
  };

  if (state.trips.length === 0) {
    return (
      <div className="relative mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-8 pb-16 pt-12">
        <button
          onClick={() => setShowAppSettings(true)}
          className="absolute right-6 top-6 rounded-xl p-2 text-muted-foreground active:bg-muted"
          aria-label="App settings"
        >
          <GearIcon className="size-5" />
        </button>
        <img src={capybaraLogo} alt="Pokket" className="mb-4 size-28 rounded-2xl" />
        <p className="label-caps mb-7">Pokket</p>
        <h1 className="mb-3 text-center text-2xl font-bold leading-snug">
          Know what you can spend today.
        </h1>
        <p className="mb-8 max-w-xs text-center text-sm leading-relaxed text-muted-foreground">
          Log expenses in two taps. Your daily allowance updates in real time.
        </p>
        <button
          onClick={() => setCreating(true)}
          className="mb-10 w-full rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground active:scale-[0.98]"
        >
          Start your first trip
        </button>
        <div className="w-full space-y-5">
          {(
            [
              {
                Icon: Wallet,
                title: "Daily budget",
                desc: "See exactly how much you can spend each day.",
              },
              {
                Icon: ArrowLeftRight,
                title: "Any currency",
                desc: "Auto-converted to SGD at live rates.",
              },
              { Icon: Users, title: "Split bills", desc: "Track who owes who across the trip." },
            ] as const
          ).map(({ Icon, title, desc }) => (
            <div key={title} className="flex items-center gap-4">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15">
                <Icon className="size-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-muted-foreground">{desc}</p>
              </div>
            </div>
          ))}
        </div>
        {creating && (
          <NewTripSheet
            onClose={() => setCreating(false)}
            onCreate={(trip) => {
              update((s) => ({ ...s, trips: [...s.trips, trip], activeTripId: trip.id }));
              onSelectTrip(trip.id);
            }}
          />
        )}
        {showAppSettings && (
          <AppSheet
            state={state}
            update={update}
            isDark={isDark}
            onClose={() => setShowAppSettings(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative mx-auto max-w-md px-5 pb-32 pt-6">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img
            src={capybaraLogo}
            alt="Pokket"
            width={1024}
            height={1024}
            className="size-9 rounded-lg"
          />
          <span className="text-sm font-semibold uppercase tracking-[0.25em]">Pokket</span>
        </div>
        <button
          onClick={() => setShowAppSettings(true)}
          className="rounded-xl p-2 text-muted-foreground active:bg-muted"
          aria-label="App settings"
        >
          <GearIcon className="size-5" />
        </button>
      </header>

      <p className="label-caps mb-4">your trips</p>

      <div className="space-y-3">
        {state.trips.map((trip) => {
          const st = stats(trip);
          const pct =
            trip.budgetSgd > 0 ? Math.min(100, Math.max(0, (st.spent / trip.budgetSgd) * 100)) : 0;
          const pendingDelete = confirmDeleteId === trip.id;
          return (
            <div key={trip.id} className="glass rounded-2xl transition">
              <button
                onClick={() => onSelectTrip(trip.id)}
                className="w-full p-5 text-left active:scale-[0.98]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{trip.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {fmtDate(trip.start)} → {fmtDate(trip.end)} · {st.daysLeft}d left
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold">S${fmt(st.spent, 0)}</p>
                    {trip.budgetSgd > 0 && (
                      <p className="text-xs text-muted-foreground">of {fmt(trip.budgetSgd, 0)}</p>
                    )}
                  </div>
                </div>
                {trip.budgetSgd > 0 && (
                  <div className="mt-3 h-1.5 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </button>
              <div className="flex items-center border-t px-5 py-2.5">
                {pendingDelete ? (
                  <>
                    <span className="flex-1 text-xs text-accent">delete "{trip.name}"?</span>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="mr-3 text-xs text-muted-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => deleteTrip(trip.id)}
                      className="text-xs font-semibold text-accent"
                    >
                      Delete
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteId(trip.id)}
                    className="ml-auto p-1 text-muted-foreground/50 hover:text-accent"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <button
        onClick={() => setCreating(true)}
        className="mt-4 w-full rounded-2xl border border-primary py-3 text-sm font-semibold text-primary"
      >
        + New trip
      </button>

      {creating && (
        <NewTripSheet
          onClose={() => setCreating(false)}
          onCreate={(trip) => {
            update((s) => ({ ...s, trips: [...s.trips, trip], activeTripId: trip.id }));
            onSelectTrip(trip.id);
          }}
        />
      )}
      {showAppSettings && (
        <AppSheet
          state={state}
          update={update}
          isDark={isDark}
          onClose={() => setShowAppSettings(false)}
        />
      )}
    </div>
  );
}

function NewTripSheet({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (trip: Trip) => void;
}) {
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(plus(30));
  const [currency, setCurrency] = useState("EUR");

  const save = () => {
    const tripName = name.trim() || "My Trip";
    const newTrip: Trip = {
      id: uid(),
      name: tripName,
      budgetSgd: parseFloat(budget) || 0,
      start,
      end,
      currency,
      rate: 0,
      cashWithdrawn: 0,
      subTrips: [tripName],
      activeSubTrip: tripName,
      expenses: [],
      ledger: [],
      recurring: [],
      groups: [],
    };
    onCreate(newTrip);
  };

  return (
    <Sheet onClose={onClose}>
      <p className="label-caps mb-4">new trip</p>
      <div className="space-y-3">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Trip name"
          className="w-full rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
        />
        <div className="flex gap-2">
          <input
            type="number"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="Budget (SGD)"
            className="min-w-0 flex-1 rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
          />
          <CurrencySelect value={currency} onChange={setCurrency} />
        </div>
        <div className="flex gap-2">
          <div className="flex flex-1 flex-col gap-1">
            <p className="px-1 text-xs text-muted-foreground">Start</p>
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <p className="px-1 text-xs text-muted-foreground">End</p>
            <input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>
        <button
          onClick={save}
          className="w-full rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
        >
          Create trip
        </button>
      </div>
    </Sheet>
  );
}

function TripView({
  trip,
  tripUpd,
  state,
  update,
  updateTrip,
  isDark,
  onBack,
}: {
  trip: Trip;
  tripUpd: TripUpd;
  state: State;
  update: StateUpd;
  updateTrip: (id: string, fn: (t: Trip) => Trip) => void;
  isDark: boolean;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("home");
  const [adding, setAdding] = useState(false);
  const [preFillSplit, setPreFillSplit] = useState<Expense | null>(null);

  const handleSplitFromExpense = (expense: Expense) => {
    setPreFillSplit(expense);
    setTab("split");
  };
  const handlePreFillConsumed = useCallback(() => setPreFillSplit(null), []);

  const handleDeleteTrip = () => {
    update((s) => {
      const trips = s.trips.filter((t) => t.id !== trip.id);
      return {
        ...s,
        trips,
        activeTripId: trips[0]?.id ?? "",
      };
    });
    onBack();
  };

  return (
    <div className="relative mx-auto max-w-md px-5 pb-32 pt-6">
      <header className="mb-6 flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
          aria-label="All trips"
        >
          <span className="text-lg leading-none">←</span>
          <div className="flex items-center gap-2">
            <img
              src={capybaraLogo}
              alt="Pokket"
              width={1024}
              height={1024}
              className="size-9 rounded-lg"
            />
            <span className="text-sm font-semibold uppercase tracking-[0.25em] text-foreground">
              {trip.name}
            </span>
          </div>
        </button>
        {trip.subTrips.length > 1 && (
          <select
            value={trip.activeSubTrip}
            onChange={(e) => tripUpd((t) => ({ ...t, activeSubTrip: e.target.value }))}
            className="rounded-full border bg-muted px-3 py-1.5 text-xs text-muted-foreground outline-none"
          >
            {trip.subTrips.map((s) => (
              <option key={s} className="bg-background">
                {s}
              </option>
            ))}
          </select>
        )}
      </header>

      {tab === "home" && (
        <Home
          trip={trip}
          updateTrip={tripUpd}
          onSplitExpense={handleSplitFromExpense}
          onSeeAll={() => setTab("stats")}
        />
      )}
      {tab === "stats" && (
        <Stats trip={trip} updateTrip={tripUpd} onSplitExpense={handleSplitFromExpense} />
      )}
      {tab === "split" && (
        <SplitView
          trip={trip}
          updateTrip={tripUpd}
          preFillExpense={preFillSplit}
          onPreFillConsumed={handlePreFillConsumed}
        />
      )}
      {tab === "settings" && (
        <Settings
          trip={trip}
          updateTrip={tripUpd}
          state={state}
          update={update}
          isDark={isDark}
          onDeleteTrip={handleDeleteTrip}
        />
      )}

      {adding && <QuickAdd trip={trip} updateTrip={tripUpd} onClose={() => setAdding(false)} />}

      <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md px-4 pb-4">
        <div className="glass flex items-center justify-around px-2 py-2">
          {(["home", "stats"] as Tab[]).map((t) => (
            <NavBtn key={t} t={t} tab={tab} setTab={setTab} />
          ))}
          <button
            onClick={() => setAdding(true)}
            aria-label="Add expense"
            className="-mt-8 grid size-14 place-items-center rounded-full bg-primary text-2xl font-bold text-primary-foreground shadow-[0_0_30px_-4px_var(--primary)] ring-4 ring-background transition active:scale-90"
          >
            +
          </button>
          {(["split", "settings"] as Tab[]).map((t) => (
            <NavBtn key={t} t={t} tab={tab} setTab={setTab} />
          ))}
        </div>
      </nav>
    </div>
  );
}

function NavBtn({ t, tab, setTab }: { t: Tab; tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <button
      onClick={() => setTab(t)}
      className={`rounded-xl px-3 py-2 text-xs font-semibold uppercase tracking-widest transition ${tab === t ? "text-primary" : "text-muted-foreground"}`}
    >
      {t}
    </button>
  );
}
