import { useEffect, useState } from "react";

export const CATEGORIES = [
  "Food",
  "Transport",
  "Travel",
  "Rent",
  "Groceries",
  "Shopping",
  "Sports",
  "Gifts",
  "Fun",
  "Admin",
  "Other",
] as const;

export const CURRENCIES = [
  "AED",
  "AUD",
  "CAD",
  "CHF",
  "CNY",
  "CZK",
  "DKK",
  "EUR",
  "GBP",
  "HKD",
  "HUF",
  "IDR",
  "ILS",
  "INR",
  "JPY",
  "KRW",
  "MXN",
  "MYR",
  "NOK",
  "NZD",
  "PHP",
  "PLN",
  "SEK",
  "SGD",
  "THB",
  "TRY",
  "TWD",
  "USD",
  "VND",
  "ZAR",
] as const;

type Category = (typeof CATEGORIES)[number];

export const CAT_EMOJI: Record<string, string> = {
  Food: "🍜",
  Transport: "🚆",
  Travel: "✈️",
  Rent: "🏠",
  Groceries: "🛒",
  Shopping: "🛍️",
  Sports: "🏃",
  Gifts: "🎁",
  Fun: "🎉",
  Admin: "📋",
  Other: "✦",
};

export type Expense = {
  id: string;
  amount: number;
  currency: string;
  rate: number;
  category: string;
  note: string;
  method: "card" | "cash";
  trip: string;
  date: string;
};

// Legacy type — kept only for migration
type Split = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  note: string;
  paid: boolean;
  direction?: "owed_to_me" | "i_owe";
};

export type LedgerEntry = {
  id: string;
  person: string;
  type: "bill" | "payment";
  direction: "owed_to_me" | "i_owe";
  amountSGD: number;
  originalAmount: number;
  currency: string;
  rate: number;
  note: string;
  date: string;
};

export type Recurring = {
  id: string;
  label: string;
  amount: number;
  category: string;
  lastAdded: string;
};

export type GroupExpenseRecord = {
  id: string;
  paidBy: string;
  total: number;
  totalSGD: number;
  currency: string;
  note: string;
  splitMode: "equal" | "unequal";
  participants: string[];
  shares: Record<string, number>;
};

export type SavedGroup = {
  id: string;
  name: string;
  members: string[];
  expenses: GroupExpenseRecord[];
  addedToSplits: boolean;
};

export type Sperrkonto = {
  depositLocal: number;
  monthlyLocal: number;
  startMonth: string; // "YYYY-MM"
  payoutsReceived: number;
  depositSgd?: number; // manual SGD override — bypasses rate conversion
};

export type Trip = {
  id: string;
  name: string;
  budgetSgd: number;
  start: string;
  end: string;
  currency: string;
  rate: number;
  cashWithdrawn: number;
  subTrips: string[]; // country/destination labels within this trip
  activeSubTrip: string; // tag applied to new expenses
  expenses: Expense[];
  ledger: LedgerEntry[];
  recurring: Recurring[];
  groups: SavedGroup[];
  sperrkonto?: Sperrkonto;
};

export type State = {
  trips: Trip[];
  activeTripId: string;
  theme?: string;
  colorMode?: "light" | "dark" | "auto";
};

// Shape of the old jccash-v1 storage format — used only in migration
type OldState = {
  budgetSgd?: number;
  start?: string;
  end?: string;
  currency?: string;
  rate?: number;
  trips?: string[];
  activeTrip?: string;
  cashWithdrawn?: number;
  expenses?: Expense[];
  splits?: Split[];
  ledger?: LedgerEntry[];
  recurring?: Recurring[];
  theme?: string;
  colorMode?: "light" | "dark" | "auto";
};

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const plus = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

export const uid = () => Math.random().toString(36).slice(2, 10);

const KEY = "pokket-v2";

function makeDefaultTrip(): Trip {
  return {
    id: uid(),
    name: "",
    budgetSgd: 0,
    start: today(),
    end: plus(120),
    currency: "EUR",
    rate: 0,
    cashWithdrawn: 0,
    subTrips: ["General"],
    activeSubTrip: "General",
    expenses: [],
    ledger: [],
    recurring: [],
    groups: [],
  };
}

function makeDefault(): State {
  return { trips: [], activeTripId: "" };
}

// Migrate old Split[] to LedgerEntry[]. Used inside migrateV1toV2.
function migrateSplits(splits: Split[]): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  for (const sp of splits) {
    const dir = sp.direction ?? "owed_to_me";
    entries.push({
      id: sp.id,
      person: sp.name.trim(),
      type: "bill",
      direction: dir,
      amountSGD: Math.round(sp.amount * 100) / 100,
      originalAmount: sp.amount,
      currency: "SGD",
      rate: 1,
      note: sp.note,
      date: new Date().toISOString(),
    });
    if (sp.paid) {
      const oppositeDir: "owed_to_me" | "i_owe" = dir === "owed_to_me" ? "i_owe" : "owed_to_me";
      entries.push({
        id: uid(),
        person: sp.name.trim(),
        type: "payment",
        direction: oppositeDir,
        amountSGD: Math.round(sp.amount * 100) / 100,
        originalAmount: sp.amount,
        currency: "SGD",
        rate: 1,
        note: "settled",
        date: new Date().toISOString(),
      });
    }
  }
  return entries;
}

// Migrate old flat jccash-v1 format to Trip-based State.
export function migrateV1toV2(raw: string, groupsRaw: string | null): State {
  const old = JSON.parse(raw) as OldState;

  // Apply splits→ledger migration if it hadn't run in v1
  let globalLedger: LedgerEntry[] = old.ledger ?? [];
  if ((old.splits?.length ?? 0) > 0 && globalLedger.length === 0) {
    globalLedger = migrateSplits(old.splits ?? []);
  }

  const groups: SavedGroup[] = (() => {
    if (groupsRaw) {
      try {
        return JSON.parse(groupsRaw) as SavedGroup[];
      } catch {
        /* ignore */
      }
    }
    return [];
  })();

  const tripNames: string[] = old.trips?.length ? old.trips : ["Daily life"];
  const activeName = old.activeTrip ?? tripNames[0] ?? "Daily life";

  // Partition expenses by their existing trip label
  const expensesByTrip: Record<string, Expense[]> = {};
  for (const name of tripNames) expensesByTrip[name] = [];
  for (const e of old.expenses ?? []) {
    const bucket = e.trip && tripNames.includes(e.trip) ? e.trip : activeName;
    expensesByTrip[bucket]!.push(e);
  }

  const newTrips: Trip[] = tripNames.map((name) => {
    const isActive = name === activeName;
    return {
      id: uid(),
      name,
      budgetSgd: isActive ? (old.budgetSgd ?? 0) : 0,
      start: isActive ? (old.start ?? today()) : today(),
      end: isActive ? (old.end ?? plus(120)) : plus(120),
      currency: isActive ? (old.currency ?? "EUR") : "EUR",
      rate: isActive ? (old.rate ?? 0) : 0,
      cashWithdrawn: isActive ? (old.cashWithdrawn ?? 0) : 0,
      subTrips: [name],
      activeSubTrip: name,
      expenses: expensesByTrip[name] ?? [],
      ledger: isActive ? globalLedger : [],
      recurring: isActive ? (old.recurring ?? []) : [],
      groups: isActive ? groups : [],
    };
  });

  const activeId = newTrips.find((t) => t.name === activeName)?.id ?? newTrips[0]!.id;

  const result: State = { trips: newTrips, activeTripId: activeId };
  if (old.theme) result.theme = old.theme;
  if (old.colorMode) result.colorMode = old.colorMode;
  return result;
}

function applyRecurring(s: State): State {
  const month = today().slice(0, 7);
  let changed = false;
  const trips = s.trips.map((trip) => {
    if (trip.recurring.length === 0) return trip;
    let tripChanged = false;
    const expenses = [...trip.expenses];
    const recurring = trip.recurring.map((r) => {
      if (r.lastAdded === month) return r;
      tripChanged = true;
      expenses.unshift({
        id: uid(),
        amount: r.amount,
        currency: trip.currency,
        rate: trip.rate,
        category: r.category,
        note: `${r.label} (monthly)`,
        method: "card",
        trip: trip.activeSubTrip || trip.name,
        date: new Date().toISOString(),
      });
      return { ...r, lastAdded: month };
    });
    if (!tripChanged) return trip;
    changed = true;
    return { ...trip, expenses, recurring };
  });
  return changed ? { ...s, trips } : s;
}

export function useStore() {
  const [state, setState] = useState<State>(makeDefault);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        setState(applyRecurring(JSON.parse(raw) as State));
      } else {
        // Try jccash-v2 (key rename migration)
        const v2Raw = localStorage.getItem("jccash-v2");
        if (v2Raw) {
          const s = applyRecurring(JSON.parse(v2Raw) as State);
          localStorage.setItem(KEY, JSON.stringify(s));
          localStorage.removeItem("jccash-v2");
          setState(s);
        } else {
          // Try jccash-v1 (data model migration)
          const v1Raw = localStorage.getItem("jccash-v1");
          if (v1Raw) {
            const groupsRaw = localStorage.getItem("jccash-groups-v2");
            const s = applyRecurring(migrateV1toV2(v1Raw, groupsRaw));
            localStorage.setItem(KEY, JSON.stringify(s));
            localStorage.removeItem("jccash-v1");
            localStorage.removeItem("jccash-groups-v2");
            localStorage.removeItem("jccash-group-v1");
            setState(s);
          } else {
            setState(applyRecurring(makeDefault()));
          }
        }
      }
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, ready]);

  const update = (fn: (s: State) => State) => setState((s) => applyRecurring(fn(s)));

  const updateTrip = (tripId: string, fn: (t: Trip) => Trip) =>
    setState((s) =>
      applyRecurring({
        ...s,
        trips: s.trips.map((t) => (t.id === tripId ? fn(t) : t)),
      }),
    );

  return { state, update, updateTrip, ready };
}

export const sgd = (e: Expense) => e.amount * e.rate;

// Returns net balance per person. Positive = they owe me, negative = I owe them.
export function personBalances(ledger: LedgerEntry[]): Record<string, number> {
  const bal: Record<string, number> = {};
  for (const e of ledger) {
    const key = e.person.trim().toLowerCase();
    if (!(key in bal)) bal[key] = 0;
    const sign = e.direction === "owed_to_me" ? 1 : -1;
    bal[key] = Math.round(((bal[key] ?? 0) + sign * e.amountSGD) * 100) / 100;
  }
  return bal;
}

// Canonical display name (first seen casing)
export function personNames(ledger: LedgerEntry[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const e of ledger) {
    const key = e.person.trim().toLowerCase();
    if (!(key in names)) names[key] = e.person.trim();
  }
  return names;
}

export function stats(trip: Trip) {
  const bals = personBalances(trip.ledger ?? []);
  const owedToMe = Object.values(bals)
    .filter((v) => v > 0)
    .reduce((a, v) => a + v, 0);
  const iOwe = Object.values(bals)
    .filter((v) => v < 0)
    .reduce((a, v) => a + Math.abs(v), 0);
  const spent = trip.expenses.reduce((a, e) => a + sgd(e), 0) - owedToMe + iOwe;
  const sk = trip.sperrkonto;
  const lockedSgd = sk
    ? (() => {
        const skRate =
          sk.depositSgd && sk.depositLocal > 0 ? sk.depositSgd / sk.depositLocal : trip.rate;
        return Math.max(0, sk.depositLocal - sk.payoutsReceived * sk.monthlyLocal) * skRate;
      })()
    : 0;
  const effectiveBudget = Math.max(0, trip.budgetSgd - lockedSgd);
  const left = effectiveBudget - spent;
  const end = new Date(trip.end + "T23:59:59").getTime();
  const daysLeft = Math.max(1, Math.ceil((end - Date.now()) / 864e5));
  const t = today();
  const spentToday = trip.expenses
    .filter((e) => e.date.slice(0, 10) === t)
    .reduce((a, e) => a + sgd(e), 0);
  const perDay = (left + spentToday) / daysLeft;
  const cashSpent = trip.expenses
    .filter((e) => e.method === "cash" && e.currency === trip.currency)
    .reduce((a, e) => a + e.amount, 0);
  const burnoutDate: Date | null = (() => {
    if (spent <= 0 || left <= 0) return null;
    const startMs = new Date(trip.start).getTime();
    const daysElapsed = Math.max(1, (Date.now() - startMs) / 864e5);
    const daysToEmpty = left / (spent / daysElapsed);
    const forecast = new Date(Date.now() + daysToEmpty * 864e5);
    return forecast < new Date(trip.end + "T23:59:59") ? forecast : null;
  })();
  return {
    spent,
    left,
    effectiveBudget,
    daysLeft,
    perDay,
    todayLeft: perDay - spentToday,
    perWeek: perDay * 7,
    cashLeft: trip.cashWithdrawn - cashSpent,
    burnoutDate,
    owedToMe,
    iOwe,
  };
}

export const fmt = (n: number, d = 2) =>
  n.toLocaleString("en-SG", { minimumFractionDigits: d, maximumFractionDigits: d });

export function exportCsv(trips: Trip[]) {
  const rows = [
    ["date", "amount", "currency", "rate_to_sgd", "sgd", "category", "method", "trip", "note"],
  ];
  for (const trip of trips) {
    trip.expenses.forEach((e) =>
      rows.push([
        e.date,
        String(e.amount),
        e.currency,
        String(e.rate),
        sgd(e).toFixed(2),
        e.category,
        e.method,
        trip.name,
        e.note,
      ]),
    );
  }
  const csv = rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `pokket-${today()}.csv`;
  a.click();
}
