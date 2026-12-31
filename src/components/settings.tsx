import { useState, useEffect, type ChangeEvent } from "react";
import {
  CATEGORIES,
  CURRENCIES,
  CAT_EMOJI,
  exportCsv,
  fmt,
  uid,
  migrateV1toV2,
  type Trip,
  type State,
  type Sperrkonto,
} from "@/lib/store";
import { Input, Sheet, THEMES, type TripUpd, type StateUpd } from "./primitives";

// ─── App-level settings content — used inside AppSheet ───────────────────────

function AppSettingsContent({
  state,
  update,
  isDark,
  onClose,
}: {
  state: State;
  update: StateUpd;
  isDark: boolean;
  onClose?: () => void;
}) {
  const setGlobal = <K extends keyof State>(k: K, v: State[K]) => update((s) => ({ ...s, [k]: v }));

  const [pendingRestore, setPendingRestore] = useState<State | null>(null);
  const [restoreError, setRestoreError] = useState("");

  const backup = async () => {
    const json = JSON.stringify(state, null, 2);
    const filename = `pokket-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], filename, { type: "application/json" });
    if (typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Pokket backup" });
      } catch {
        // user cancelled — not an error
      }
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      a.download = filename;
      a.click();
    }
  };

  const readRestore = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError("");
    setPendingRestore(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result;
        if (typeof text !== "string") throw new Error();
        const data = JSON.parse(text);
        if (data.trips?.[0]?.id) {
          setPendingRestore(data as State);
        } else {
          const { _groups, ...oldData } = data;
          const groupsRaw = _groups ? JSON.stringify(_groups) : null;
          const migrated = migrateV1toV2(JSON.stringify(oldData), groupsRaw);
          setPendingRestore(migrated);
        }
      } catch {
        setRestoreError("Invalid backup file — check the JSON and try again.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="divide-y overflow-hidden rounded-2xl border">
      <div className="flex items-center gap-3 bg-card px-4 py-3">
        <span className="flex-1 text-sm">Color mode</span>
        <div className="flex rounded-lg border bg-muted p-0.5 text-xs font-semibold">
          {(["auto", "dark", "light"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setGlobal("colorMode", m)}
              className={`rounded-md px-2.5 py-1 capitalize ${(state.colorMode ?? "auto") === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 bg-card px-4 py-3">
        <span className="flex-1 text-sm">Accent</span>
        <div className="flex gap-2.5">
          {Object.entries(THEMES).map(([key, t]) => (
            <button
              key={key}
              onClick={() => setGlobal("theme", key)}
              title={t.label}
              className={`size-7 rounded-full transition-all ${(state.theme ?? "green") === key ? "scale-110 ring-2 ring-offset-2 ring-offset-background" : "opacity-60"}`}
              style={{
                background: isDark ? t.dark.primary : t.light.primary,
                outlineColor: isDark ? t.dark.primary : t.light.primary,
              }}
            />
          ))}
        </div>
      </div>
      <button
        onClick={backup}
        className="flex w-full items-center gap-3 bg-card px-4 py-3 text-left active:bg-muted"
      >
        <span className="flex-1 text-sm">Backup all trips</span>
        <span className="text-xs text-muted-foreground">Save JSON</span>
      </button>
      <div>
        <label className="flex cursor-pointer items-center gap-3 bg-card px-4 py-3 active:bg-muted">
          <span className="flex-1 text-sm">Restore</span>
          <span className="text-xs text-muted-foreground">From JSON</span>
          <input type="file" accept=".json" className="hidden" onChange={readRestore} />
        </label>
        {restoreError && (
          <div className="border-t bg-card px-4 py-2">
            <p className="text-xs text-accent">{restoreError}</p>
          </div>
        )}
        {pendingRestore && (
          <div className="border-t bg-card px-4 py-3">
            <p className="mb-3 text-sm text-muted-foreground">
              This replaces all trips on this device.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPendingRestore(null)}
                className="flex-1 rounded-xl border py-2.5 text-sm text-muted-foreground"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  update(() => pendingRestore);
                  setPendingRestore(null);
                  onClose?.();
                }}
                className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground"
              >
                Replace
              </button>
            </div>
          </div>
        )}
      </div>
      <button
        onClick={() => exportCsv(state.trips)}
        className="flex w-full items-center gap-3 bg-card px-4 py-3 text-left active:bg-muted"
      >
        <span className="flex-1 text-sm">Export CSV</span>
        <span className="text-xs text-muted-foreground">Spreadsheet</span>
      </button>
    </div>
  );
}

// ─── Per-trip settings tab ────────────────────────────────────────────────────

export function Settings({
  trip,
  updateTrip,
  state,
  update,
  isDark,
  onDeleteTrip,
}: {
  trip: Trip;
  updateTrip: TripUpd;
  state: State;
  update: StateUpd;
  isDark: boolean;
  onDeleteTrip: () => void;
}) {
  const setTrip = <K extends keyof Trip>(k: K, v: Trip[K]) => updateTrip((t) => ({ ...t, [k]: v }));

  const [subTripInput, setSubTripInput] = useState("");
  const [rl, setRl] = useState("");
  const [ra, setRa] = useState("");
  const [rc, setRc] = useState("Rent");
  const [fetching, setFetching] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(trip.budgetSgd ? String(trip.budgetSgd) : "");
  const [rateDraft, setRateDraft] = useState(trip.rate ? String(trip.rate) : "");
  const [cashDraft, setCashDraft] = useState(String(trip.cashWithdrawn ?? 0));
  const [tripNameDraft, setTripNameDraft] = useState(trip.name);
  const [rateError, setRateError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [skDeposit, setSkDeposit] = useState(
    trip.sperrkonto ? String(trip.sperrkonto.depositLocal) : "",
  );
  const [skMonthly, setSkMonthly] = useState(
    trip.sperrkonto ? String(trip.sperrkonto.monthlyLocal) : "",
  );
  const [skDepositSgd, setSkDepositSgd] = useState(
    trip.sperrkonto?.depositSgd ? String(trip.sperrkonto.depositSgd) : "",
  );

  useEffect(() => {
    setRateDraft(trip.rate ? String(trip.rate) : "");
  }, [trip.rate]);

  useEffect(() => {
    setTripNameDraft(trip.name);
  }, [trip.name]);

  useEffect(() => {
    setSkDeposit(trip.sperrkonto ? String(trip.sperrkonto.depositLocal) : "");
    setSkMonthly(trip.sperrkonto ? String(trip.sperrkonto.monthlyLocal) : "");
    setSkDepositSgd(trip.sperrkonto?.depositSgd ? String(trip.sperrkonto.depositSgd) : "");
  }, [trip.sperrkonto?.depositLocal, trip.sperrkonto?.monthlyLocal, trip.sperrkonto?.depositSgd]);

  const fetchRate = async () => {
    if (trip.currency === "SGD") {
      setTrip("rate", 1);
      return;
    }
    setFetching(true);
    setRateError("");
    try {
      const cur = trip.currency.toLowerCase();
      let res = await fetch(
        `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${cur}.json`,
      ).catch(() => null);
      if (!res || !res.ok)
        res = await fetch(`https://latest.currency-api.pages.dev/v1/currencies/${cur}.json`);
      if (!res.ok) throw new Error();
      const data = (await res.json()) as Record<string, Record<string, number>>;
      const r = data[cur]?.["sgd"];
      if (!r) throw new Error();
      setTrip("rate", Math.round(r * 10000) / 10000);
    } catch {
      setRateError("Could not fetch — check connection");
    } finally {
      setFetching(false);
    }
  };

  return (
    <div className="animate-in fade-in space-y-6 duration-500">
      {/* Trip */}
      <div>
        <p className="label-caps mb-2 px-1">Trip</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">Name</span>
            <input
              value={tripNameDraft}
              onChange={(e) => setTripNameDraft(e.target.value)}
              onBlur={() => {
                const v = tripNameDraft.trim();
                if (v) setTrip("name", v);
              }}
              className="w-40 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">Total (SGD)</span>
            <input
              type="number"
              value={budgetDraft}
              onChange={(e) => setBudgetDraft(e.target.value)}
              onBlur={() => setTrip("budgetSgd", parseFloat(budgetDraft) || 0)}
              className="w-28 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">Start</span>
            <input
              type="date"
              value={trip.start}
              onChange={(e) => setTrip("start", e.target.value)}
              className="rounded-lg border bg-muted px-2 py-1 text-xs outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">End</span>
            <input
              type="date"
              value={trip.end}
              onChange={(e) => setTrip("end", e.target.value)}
              className="rounded-lg border bg-muted px-2 py-1 text-xs outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Currency */}
      <div>
        <p className="label-caps mb-2 px-1">Currency</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">Trip currency</span>
            <select
              value={trip.currency}
              onChange={(e) => {
                setTrip("currency", e.target.value);
                setRateError("");
              }}
              className="rounded-lg border bg-muted px-2 py-1 text-sm outline-none focus:border-primary"
            >
              {CURRENCIES.map((c) => (
                <option key={c} className="bg-background">
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">1 {trip.currency} = ? SGD</span>
            <div className="flex gap-1.5">
              <input
                type="number"
                value={rateDraft}
                onChange={(e) => setRateDraft(e.target.value)}
                onBlur={() => setTrip("rate", parseFloat(rateDraft) || 0)}
                className="w-20 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
              />
              <button
                onClick={fetchRate}
                disabled={fetching || !trip.currency}
                className="rounded-lg border border-primary px-2.5 py-1 text-xs font-semibold text-primary disabled:opacity-40"
              >
                {fetching ? "..." : "Fetch"}
              </button>
            </div>
          </div>
          {rateError && (
            <div className="bg-card px-4 py-2">
              <p className="text-xs text-accent">{rateError}</p>
            </div>
          )}
          <div className="flex items-center gap-3 bg-card px-4 py-3">
            <span className="flex-1 text-sm">Cash withdrawn ({trip.currency})</span>
            <input
              type="number"
              min="0"
              value={cashDraft}
              onChange={(e) => setCashDraft(e.target.value)}
              onBlur={() => setTrip("cashWithdrawn", Math.max(0, parseFloat(cashDraft) || 0))}
              className="w-24 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* Blocked account */}
      <div>
        <p className="label-caps mb-2 px-1">Blocked account</p>
        {trip.sperrkonto ? (
          <div className="divide-y overflow-hidden rounded-2xl border">
            <div className="bg-card px-4 py-3">
              <span className="text-sm">Total deposit</span>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  value={skDeposit}
                  onChange={(e) => setSkDeposit(e.target.value)}
                  onBlur={() =>
                    updateTrip((t) => ({
                      ...t,
                      sperrkonto: { ...t.sperrkonto!, depositLocal: parseFloat(skDeposit) || 0 },
                    }))
                  }
                  placeholder={trip.currency}
                  className="w-24 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
                />
                <span className="text-sm text-muted-foreground">{trip.currency}</span>
                <span className="text-xs text-muted-foreground">=</span>
                <span className="text-xs text-muted-foreground">S$</span>
                <input
                  type="number"
                  value={skDepositSgd}
                  onChange={(e) => setSkDepositSgd(e.target.value)}
                  onBlur={() => {
                    const v = parseFloat(skDepositSgd) || 0;
                    updateTrip((t) => {
                      const { depositSgd: _d, ...rest } = t.sperrkonto!;
                      return {
                        ...t,
                        sperrkonto: v > 0 ? { ...rest, depositSgd: v } : (rest as Sperrkonto),
                      };
                    });
                  }}
                  placeholder="optional"
                  className="w-24 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex items-center gap-3 bg-card px-4 py-3">
              <span className="flex-1 text-sm">Monthly payout ({trip.currency})</span>
              <input
                type="number"
                value={skMonthly}
                onChange={(e) => setSkMonthly(e.target.value)}
                onBlur={() =>
                  updateTrip((t) => ({
                    ...t,
                    sperrkonto: { ...t.sperrkonto!, monthlyLocal: parseFloat(skMonthly) || 0 },
                  }))
                }
                className="w-24 rounded-lg border bg-muted px-2 py-1 text-right text-sm outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center gap-3 bg-card px-4 py-3">
              <span className="flex-1 text-sm">First payout month</span>
              <input
                type="month"
                value={trip.sperrkonto.startMonth}
                onChange={(e) =>
                  updateTrip((t) => ({
                    ...t,
                    sperrkonto: { ...t.sperrkonto!, startMonth: e.target.value },
                  }))
                }
                className="rounded-lg border bg-muted px-2 py-1 text-xs outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center gap-3 bg-card px-4 py-3">
              <span className="flex-1 text-sm text-muted-foreground">
                Payouts received: {trip.sperrkonto.payoutsReceived} of{" "}
                {trip.sperrkonto.monthlyLocal > 0
                  ? Math.floor(trip.sperrkonto.depositLocal / trip.sperrkonto.monthlyLocal)
                  : 0}
              </span>
              {trip.sperrkonto.payoutsReceived > 0 && (
                <button
                  onClick={() =>
                    updateTrip((t) => ({
                      ...t,
                      sperrkonto: {
                        ...t.sperrkonto!,
                        payoutsReceived: Math.max(0, t.sperrkonto!.payoutsReceived - 1),
                      },
                    }))
                  }
                  className="text-xs text-muted-foreground active:text-accent"
                >
                  undo
                </button>
              )}
            </div>
            <button
              onClick={() => updateTrip(({ sperrkonto: _sk, ...rest }) => rest as Trip)}
              className="flex w-full items-center px-4 py-3 text-left active:bg-muted"
            >
              <span className="text-sm text-accent">Remove blocked account</span>
            </button>
          </div>
        ) : (
          <button
            onClick={() =>
              updateTrip((t) => ({
                ...t,
                sperrkonto: {
                  depositLocal: 0,
                  monthlyLocal: 0,
                  startMonth: new Date().toISOString().slice(0, 7),
                  payoutsReceived: 0,
                } satisfies Sperrkonto,
              }))
            }
            className="w-full rounded-2xl border bg-card px-4 py-3 text-left text-sm text-primary active:bg-muted"
          >
            Add blocked account
          </button>
        )}
      </div>

      {/* Destinations */}
      <div>
        <p className="label-caps mb-2 px-1">Destinations</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          {trip.subTrips.length > 0 && (
            <div className="flex flex-wrap gap-2 bg-card px-4 py-3">
              {trip.subTrips.map((s) => (
                <span
                  key={s}
                  className="flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-xs"
                >
                  {s}
                  <button
                    onClick={() =>
                      updateTrip((t) => {
                        const subTrips = t.subTrips.filter((x) => x !== s);
                        return {
                          ...t,
                          subTrips,
                          activeSubTrip:
                            t.activeSubTrip === s ? (subTrips[0] ?? t.name) : t.activeSubTrip,
                        };
                      })
                    }
                    className="text-muted-foreground hover:text-accent"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 bg-card px-4 py-3">
            <input
              value={subTripInput}
              onChange={(e) => setSubTripInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && subTripInput && !trip.subTrips.includes(subTripInput)) {
                  updateTrip((t) => ({
                    ...t,
                    subTrips: [...t.subTrips, subTripInput],
                    activeSubTrip: subTripInput,
                  }));
                  setSubTripInput("");
                }
              }}
              placeholder="Add destination"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <button
              onClick={() => {
                if (subTripInput && !trip.subTrips.includes(subTripInput)) {
                  updateTrip((t) => ({
                    ...t,
                    subTrips: [...t.subTrips, subTripInput],
                    activeSubTrip: subTripInput,
                  }));
                }
                setSubTripInput("");
              }}
              className="rounded-lg bg-primary px-3 py-1 text-xs font-bold text-primary-foreground"
            >
              Add
            </button>
          </div>
        </div>
      </div>

      {/* Monthly costs */}
      <div>
        <p className="label-caps mb-2 px-1">Monthly costs</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          {trip.recurring.map((r) => (
            <div key={r.id} className="flex items-center gap-3 bg-card px-4 py-3">
              <span className="text-base">{CAT_EMOJI[r.category]}</span>
              <span className="flex-1 text-sm">{r.label}</span>
              <span className="font-mono text-sm text-muted-foreground">
                {trip.currency} {fmt(r.amount)}
              </span>
              <button
                onClick={() =>
                  updateTrip((t) => ({
                    ...t,
                    recurring: t.recurring.filter((x) => x.id !== r.id),
                  }))
                }
                className="text-muted-foreground hover:text-accent"
              >
                ✕
              </button>
            </div>
          ))}
          <div className="space-y-2 bg-card px-4 py-3">
            <Input value={rl} onChange={setRl} placeholder="Label" />
            <div className="flex gap-2">
              <Input type="number" value={ra} onChange={setRa} placeholder="Amount" />
              <select
                value={rc}
                onChange={(e) => setRc(e.target.value)}
                className="rounded-lg border bg-muted px-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} className="bg-background">
                    {c}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  if (rl && +ra)
                    updateTrip((t) => ({
                      ...t,
                      recurring: [
                        ...t.recurring,
                        { id: uid(), label: rl, amount: +ra, category: rc, lastAdded: "" },
                      ],
                    }));
                  setRl("");
                  setRa("");
                }}
                className="rounded-lg bg-primary px-3 py-1 text-xs font-bold text-primary-foreground"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* App settings */}
      <div>
        <p className="label-caps mb-2 px-1">App settings</p>
        <AppSettingsContent state={state} update={update} isDark={isDark} />
      </div>

      {/* Danger zone */}
      <div>
        <p className="label-caps mb-2 px-1">Danger zone</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          <div className="bg-card">
            {confirmClear ? (
              <div className="px-4 py-3">
                <p className="mb-3 text-sm text-accent">
                  Clear all expenses and splits for "{trip.name}"?
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmClear(false)}
                    className="flex-1 rounded-xl border py-2.5 text-sm text-muted-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      updateTrip((t) => ({ ...t, expenses: [], ledger: [] }));
                      setConfirmClear(false);
                    }}
                    className="flex-1 rounded-xl bg-accent py-2.5 text-sm font-bold text-white"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmClear(true)}
                className="flex w-full items-center px-4 py-3 text-left active:bg-muted"
              >
                <span className="flex-1 text-sm text-accent">Clear trip data</span>
              </button>
            )}
          </div>
          <div className="bg-card">
            {confirmDelete ? (
              <div className="px-4 py-3">
                <p className="mb-3 text-sm text-accent">
                  Delete "{trip.name}"? All expenses, splits and groups in this trip will be gone.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 rounded-xl border py-2.5 text-sm text-muted-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={onDeleteTrip}
                    className="flex-1 rounded-xl bg-accent py-2.5 text-sm font-bold text-white"
                  >
                    Delete trip
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="flex w-full items-center px-4 py-3 text-left active:bg-muted"
              >
                <span className="flex-1 text-sm text-accent">Delete this trip</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── App settings sheet — used from the trip list gear icon ──────────────────

export function AppSheet({
  state,
  update,
  isDark,
  onClose,
}: {
  state: State;
  update: StateUpd;
  isDark: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet onClose={onClose} className="max-h-[85dvh] overflow-y-auto p-5 pb-10">
      <p className="label-caps mb-5">App settings</p>
      <AppSettingsContent state={state} update={update} isDark={isDark} onClose={onClose} />
    </Sheet>
  );
}
