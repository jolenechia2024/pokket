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
} from "@/lib/store";
import { Input, THEMES, type TripUpd, type StateUpd } from "./primitives";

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
  const setGlobal = <K extends keyof State>(k: K, v: State[K]) => update((s) => ({ ...s, [k]: v }));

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

  useEffect(() => {
    setRateDraft(trip.rate ? String(trip.rate) : "");
  }, [trip.rate]);

  useEffect(() => {
    setTripNameDraft(trip.name);
  }, [trip.name]);

  const fetchRate = async () => {
    if (trip.currency === "SGD") {
      setTrip("rate", 1);
      return;
    }
    setFetching(true);
    setRateError("");
    try {
      const res = await fetch(
        `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${trip.currency.toLowerCase()}.json`,
      );
      if (!res.ok) throw new Error();
      const data = (await res.json()) as Record<string, Record<string, number>>;
      const r = data[trip.currency.toLowerCase()]?.["sgd"];
      if (!r) throw new Error();
      setTrip("rate", Math.round(r * 10000) / 10000);
    } catch {
      setRateError("Could not fetch — check connection");
    } finally {
      setFetching(false);
    }
  };

  const backup = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }),
    );
    a.download = `pokket-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const restore = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result;
        if (typeof text !== "string") return;
        const data = JSON.parse(text);
        if (data.trips?.[0]?.id) {
          update(() => data as State);
        } else {
          // Old pre-refactor backup format
          const { _groups, ...oldData } = data;
          const groupsRaw = _groups ? JSON.stringify(_groups) : null;
          const migrated = migrateV1toV2(JSON.stringify(oldData), groupsRaw);
          update(() => migrated);
        }
      } catch {
        /* ignore invalid file */
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="animate-in fade-in space-y-6 duration-500">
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
        </div>
      </div>

      <div>
        <p className="label-caps mb-2 px-1">Budget</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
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

      <div>
        <p className="label-caps mb-2 px-1">Currency & rate</p>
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

      <div>
        <p className="label-caps mb-2 px-1">Monthly costs · auto-added</p>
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
                  updateTrip((t) => ({ ...t, recurring: t.recurring.filter((x) => x.id !== r.id) }))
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

      <div>
        <p className="label-caps mb-2 px-1">Appearance</p>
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
        </div>
      </div>

      <div>
        <p className="label-caps mb-2 px-1">Data</p>
        <div className="divide-y overflow-hidden rounded-2xl border">
          <button
            onClick={backup}
            className="flex w-full items-center gap-3 bg-card px-4 py-3 text-left active:bg-muted"
          >
            <span className="flex-1 text-sm">Backup all trips</span>
            <span className="text-xs text-muted-foreground">Download JSON</span>
          </button>
          <label className="flex cursor-pointer items-center gap-3 bg-card px-4 py-3 active:bg-muted">
            <span className="flex-1 text-sm">Restore</span>
            <span className="text-xs text-muted-foreground">From JSON</span>
            <input type="file" accept=".json" className="hidden" onChange={restore} />
          </label>
          <button
            onClick={() => exportCsv(state.trips)}
            className="flex w-full items-center gap-3 bg-card px-4 py-3 text-left active:bg-muted"
          >
            <span className="flex-1 text-sm">Export CSV</span>
            <span className="text-xs text-muted-foreground">Spreadsheet</span>
          </button>
          <button
            onClick={() => {
              if (confirm("Clear expenses and splits for this trip?"))
                updateTrip((t) => ({ ...t, expenses: [], ledger: [] }));
            }}
            className="flex w-full items-center bg-card px-4 py-3 text-left active:bg-muted"
          >
            <span className="flex-1 text-sm text-accent">Clear trip data</span>
          </button>
        </div>
        <p className="label-caps mt-3 text-center">offline · stays on device</p>
      </div>

      <div>
        <p className="label-caps mb-2 px-1">Danger zone</p>
        <div className="overflow-hidden rounded-2xl border">
          {confirmDelete ? (
            <div className="bg-card px-4 py-3">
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
              className="flex w-full items-center bg-card px-4 py-3 text-left active:bg-muted"
            >
              <span className="flex-1 text-sm text-accent">Delete this trip</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
