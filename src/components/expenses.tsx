import { useState } from "react";
import { CATEGORIES, CAT_EMOJI, fmt, sgd, stats, uid, type Expense, type Trip } from "@/lib/store";
import {
  SwipeRow,
  useCurrencyRate,
  Input,
  Sheet,
  RateHint,
  CurrencySelect,
  type TripUpd,
} from "./primitives";

export function Home({
  trip,
  updateTrip,
  onSplitExpense,
  onSeeAll,
}: {
  trip: Trip;
  updateTrip: TripUpd;
  onSplitExpense: (e: Expense) => void;
  onSeeAll: () => void;
}) {
  const st = stats(trip);
  const { effectiveRate: skRate } = useCurrencyRate(trip.currency, trip.currency, trip.rate);
  const pct =
    st.effectiveBudget > 0 ? Math.min(100, Math.max(0, (st.spent / st.effectiveBudget) * 100)) : 0;
  const over = st.todayLeft < 0;
  const recent = trip.expenses.slice(0, 8);
  const [editing, setEditing] = useState<Expense | null>(null);

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
      <section className="glass relative overflow-hidden p-7">
        <div className="absolute -right-20 -top-20 size-56 rotate-12 rounded-3xl bg-primary/20 blur-2xl" />
        <p className="label-caps relative">don't spend more than</p>
        <div className="relative mt-3 font-mono text-6xl font-bold tabular-nums">
          <span className="tracking-tighter">S${fmt(Math.max(0, st.perDay), 0)}</span>
          <span className="ml-1.5 text-2xl font-normal tracking-wide text-muted-foreground">
            /day
          </span>
        </div>
        <p className="relative mt-2 text-sm text-muted-foreground">
          {st.daysLeft} days left
          {st.burnoutDate && (
            <span className="text-accent">
              {" "}
              · going broke by{" "}
              {st.burnoutDate.toLocaleDateString("en-SG", {
                day: "numeric",
                month: "short",
              })}
            </span>
          )}
        </p>
        <div className="relative mt-6 h-2 rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${over || st.left < 0 ? "bg-accent" : "bg-gradient-to-r from-primary to-accent"}`}
            style={{ width: `${pct}%` }}
          />
          {[25, 50, 75].map((m) => (
            <div
              key={m}
              className="absolute inset-y-0 w-px bg-background/60"
              style={{ left: `${m}%` }}
            />
          ))}
        </div>
        <div className="relative mt-3 flex justify-between font-mono text-xs text-muted-foreground">
          <span>
            S${fmt(st.spent, 0)} of {fmt(st.effectiveBudget, 0)}
          </span>
          <span className={over ? "text-accent" : "text-primary"}>
            {over ? `S$${fmt(-st.todayLeft)} over today` : `S$${fmt(st.todayLeft)} left today`}
          </span>
        </div>
      </section>

      <div className="glass overflow-hidden">
        <div
          className={`p-4 ${trip.sperrkonto && trip.sperrkonto.depositLocal > 0 ? "border-b" : ""}`}
        >
          <p className="label-caps">cash left</p>
          <p className={`mt-0.5 font-mono font-bold ${st.cashLeft < 0 ? "text-accent" : ""}`}>
            {trip.currency} {fmt(st.cashLeft, 0)}
          </p>
          {skRate > 0 && (
            <p className="font-mono text-xs text-muted-foreground">
              S${fmt(st.cashLeft * skRate, 0)}
            </p>
          )}
        </div>
        {trip.sperrkonto &&
          trip.sperrkonto.depositLocal > 0 &&
          (() => {
            const sk = trip.sperrkonto;
            // ceil so a remainder payout is also claimable (e.g. 5124/992 = 5 full + 164 leftover)
            const totalMonths =
              sk.monthlyLocal > 0 ? Math.ceil(sk.depositLocal / sk.monthlyLocal) : 0;
            const lockedLocal = Math.max(0, sk.depositLocal - sk.payoutsReceived * sk.monthlyLocal);
            const displayRate =
              sk.depositSgd && sk.depositLocal > 0 ? sk.depositSgd / sk.depositLocal : skRate;
            const lockedSgd = lockedLocal * displayRate;
            // Local date avoids UTC offset flipping the month before 8am on the 1st
            const now = new Date();
            const [sy, sm] = sk.startMonth.split("-").map(Number);
            const monthsElapsed = Math.max(
              0,
              (now.getFullYear() - sy) * 12 + (now.getMonth() + 1 - sm) + 1,
            );
            // Expatrio caps backlog at 3 months — older unclaimed payouts are forfeited
            const payoutsAvailable = Math.min(totalMonths, Math.min(monthsElapsed, sk.payoutsReceived + 3));
            const payoutDue = sk.payoutsReceived < payoutsAvailable;
            return (
              <div className="flex items-center justify-between p-4">
                <div>
                  <p className="label-caps">locked</p>
                  {lockedLocal > 0 ? (
                    <>
                      <p className="mt-0.5 font-mono font-bold">
                        {trip.currency} {fmt(lockedLocal, 0)}
                      </p>
                      {displayRate > 0 && (
                        <p className="font-mono text-xs text-muted-foreground">
                          S${fmt(lockedSgd, 0)}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-0.5 text-sm text-muted-foreground">all unlocked</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {sk.payoutsReceived > 0 && (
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
                      className="rounded-lg border px-3 py-1.5 text-xs text-muted-foreground"
                    >
                      undo
                    </button>
                  )}
                  {sk.payoutsReceived < totalMonths && (
                    <button
                      disabled={!payoutDue}
                      onClick={() =>
                        updateTrip((t) => ({
                          ...t,
                          sperrkonto: {
                            ...t.sperrkonto!,
                            payoutsReceived: Math.min(
                              payoutsAvailable,
                              t.sperrkonto!.payoutsReceived + 1,
                            ),
                          },
                        }))
                      }
                      className="rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary disabled:opacity-30"
                    >
                      payout received
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
      </div>

      <section className="pt-1">
        <div className="mb-3 flex items-center justify-between">
          <p className="label-caps">recent</p>
          {trip.expenses.length > 8 && (
            <button onClick={onSeeAll} className="text-xs text-primary">
              see all ({trip.expenses.length})
            </button>
          )}
        </div>
        {recent.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            nothing here yet. pretending it didn't happen?
          </p>
        )}
        <div className="space-y-px">
          {recent.map((e) => (
            <SwipeRow
              key={e.id}
              onDelete={() =>
                updateTrip((t) => ({ ...t, expenses: t.expenses.filter((x) => x.id !== e.id) }))
              }
            >
              <div
                className="flex cursor-pointer items-center gap-3 bg-background px-1 py-3"
                onClick={() => setEditing(e)}
              >
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
                  {CAT_EMOJI[e.category]}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-sm font-medium">{e.note || e.category}</p>
                  <p className="lowercase text-xs text-muted-foreground">
                    {e.method} · {e.trip} ·{" "}
                    {new Date(e.date).toLocaleDateString("en-SG", {
                      day: "numeric",
                      month: "short",
                    })}
                  </p>
                </div>
                <div className="text-right leading-tight">
                  <p className="font-mono text-sm font-semibold">
                    {e.currency} {fmt(e.amount)}
                  </p>
                  <p className="font-mono text-xs text-primary">S${fmt(sgd(e))}</p>
                </div>
              </div>
            </SwipeRow>
          ))}
        </div>
      </section>

      {editing && (
        <EditExpense
          expense={editing}
          trip={trip}
          updateTrip={updateTrip}
          onClose={() => setEditing(null)}
          onSplit={(e) => {
            setEditing(null);
            onSplitExpense(e);
          }}
        />
      )}
    </div>
  );
}

export function QuickAdd({
  trip,
  updateTrip,
  onClose,
}: {
  trip: Trip;
  updateTrip: TripUpd;
  onClose: () => void;
}) {
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<"card" | "cash">("card");
  const [currency, setCurrency] = useState(trip.currency);
  const {
    fetchedRate,
    fetching: fetchingRate,
    effectiveRate,
  } = useCurrencyRate(currency, trip.currency, trip.rate);
  const n = parseFloat(amt) || 0;

  const press = (k: string) => {
    if (k === "⌫") return setAmt((a) => a.slice(0, -1));
    if (k === "." && amt.includes(".")) return;
    if ((amt.split(".")[1]?.length ?? 0) >= 2) return;
    setAmt((a) => {
      if (a === "0" && k !== ".") return k;
      return a + k;
    });
  };

  const save = (category: string) => {
    if (n <= 0) return;
    if (effectiveRate === 0 && currency !== "SGD") return;
    updateTrip((t) => ({
      ...t,
      expenses: [
        {
          id: uid(),
          amount: n,
          currency,
          rate: effectiveRate,
          category,
          note,
          method,
          trip: t.activeSubTrip || t.name,
          date: new Date().toISOString(),
        },
        ...t.expenses,
      ],
    }));
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <div className="flex items-baseline justify-between">
        <CurrencySelect
          value={currency}
          onChange={setCurrency}
          className="rounded-lg border bg-muted px-2 py-1 font-mono text-sm text-muted-foreground outline-none focus:border-primary"
        />
        <span className="font-mono text-5xl font-bold tabular-nums">{amt || "0"}</span>
      </div>
      {currency !== trip.currency && currency !== "SGD" ? (
        <div className="mt-1 flex items-center justify-between">
          <span className="font-mono text-xs text-muted-foreground">
            {fetchingRate
              ? "fetching rate..."
              : fetchedRate
                ? `1 ${currency} = ${fetchedRate} SGD`
                : "rate unavailable"}
          </span>
          <p className="font-mono text-sm text-primary">≈ S${fmt(n * effectiveRate)}</p>
        </div>
      ) : (
        <p className="mt-1 text-right font-mono text-sm text-primary">
          ≈ S${fmt(n * effectiveRate)}
        </p>
      )}
      <div className="mt-4 grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map((k) => (
          <button
            key={k}
            onClick={() => press(k)}
            className="h-12 rounded-xl bg-muted font-mono text-lg active:bg-secondary"
          >
            {k}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="spending on what again?"
          className="min-w-0 flex-1 rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
        />
        <div className="flex rounded-xl border bg-muted p-1 text-xs font-semibold">
          {(["card", "cash"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMethod(m)}
              className={`rounded-lg px-3 capitalize ${method === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <p className="label-caps mb-2 mt-4">what did you do</p>
      <div className="grid grid-cols-4 gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            disabled={n <= 0}
            onClick={() => save(c)}
            className="flex flex-col items-center gap-1 rounded-xl border bg-muted py-2.5 text-xs transition active:scale-95 enabled:hover:border-primary disabled:opacity-40"
          >
            <span className="text-lg">{CAT_EMOJI[c]}</span>
            {c}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function EditExpense({
  expense,
  trip,
  updateTrip,
  onClose,
  onSplit,
}: {
  expense: Expense;
  trip: Trip;
  updateTrip: TripUpd;
  onClose: () => void;
  onSplit?: (e: Expense) => void;
}) {
  const [amt, setAmt] = useState(String(expense.amount));
  const [currency, setCurrency] = useState(expense.currency);
  const [note, setNote] = useState(expense.note);
  const [method, setMethod] = useState<"card" | "cash">(expense.method);
  const [category, setCategory] = useState(expense.category);
  const [subTrip, setSubTrip] = useState(expense.trip);
  const [date, setDate] = useState(expense.date.slice(0, 10));
  const {
    fetchedRate,
    fetching: fetchingRate,
    effectiveRate,
  } = useCurrencyRate(currency, trip.currency, trip.rate);

  const save = () => {
    const n = parseFloat(amt);
    if (!n) return;
    updateTrip((t) => ({
      ...t,
      expenses: t.expenses.map((e) =>
        e.id === expense.id
          ? {
              ...e,
              amount: n,
              currency,
              rate: effectiveRate,
              note,
              method,
              category,
              trip: subTrip,
              date: date ? new Date(date).toISOString() : e.date,
            }
          : e,
      ),
    }));
    onClose();
  };

  const del = () => {
    updateTrip((t) => ({ ...t, expenses: t.expenses.filter((e) => e.id !== expense.id) }));
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <p className="label-caps mb-4">edit expense</p>
      <div className="space-y-3">
        <div className="flex gap-2">
          <Input type="number" value={amt} onChange={setAmt} placeholder="Amount" />
          <CurrencySelect value={currency} onChange={setCurrency} />
        </div>
        {currency !== trip.currency && (
          <RateHint fetching={fetchingRate} rate={fetchedRate} currency={currency} />
        )}
        <p className="text-right font-mono text-sm text-primary">
          ≈ S${fmt((parseFloat(amt) || 0) * effectiveRate)}
        </p>
        <Input value={note} onChange={setNote} placeholder="Note" />
        <div className="flex gap-2">
          <div className="flex flex-1 rounded-xl border bg-muted p-1 text-xs font-semibold">
            {(["card", "cash"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`flex-1 rounded-lg py-2 capitalize ${method === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {m}
              </button>
            ))}
          </div>
          {trip.subTrips.length > 1 && (
            <select
              value={subTrip}
              onChange={(e) => setSubTrip(e.target.value)}
              className="flex-1 rounded-xl border bg-muted px-3 text-sm outline-none focus:border-primary"
            >
              {trip.subTrips.map((s) => (
                <option key={s} className="bg-background">
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>
        <Input type="date" value={date} onChange={setDate} className="px-2 py-2 text-xs" />
        <div className="grid grid-cols-4 gap-2 pt-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs transition ${category === c ? "border-primary bg-primary/10 text-primary" : "bg-muted"}`}
            >
              <span className="text-lg">{CAT_EMOJI[c]}</span>
              {c}
            </button>
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          <button
            onClick={del}
            className="rounded-xl border border-accent/50 px-4 py-3 text-sm font-semibold text-accent"
          >
            Delete
          </button>
          {onSplit && (
            <button
              onClick={() => onSplit(expense)}
              className="rounded-xl border border-primary/50 px-4 py-3 text-sm font-semibold text-primary"
            >
              Split
            </button>
          )}
          <button
            onClick={save}
            disabled={fetchingRate || (effectiveRate === 0 && currency !== "SGD")}
            className="flex-1 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </div>
    </Sheet>
  );
}
