import { useState } from "react";
import { CATEGORIES, CAT_EMOJI, fmt, sgd, type Expense, type Trip } from "@/lib/store";
import { CHART, SwipeRow, type TripUpd } from "./primitives";
import { EditExpense } from "./expenses";

export function Stats({
  trip,
  updateTrip,
  onSplitExpense,
}: {
  trip: Trip;
  updateTrip: TripUpd;
  onSplitExpense: (e: Expense) => void;
}) {
  const [subTripFilter, setSubTripFilter] = useState("All");
  const [period, setPeriod] = useState("all");
  const [view, setView] = useState<"breakdown" | "recap" | "log">("breakdown");
  const [search, setSearch] = useState("");
  const [editingLog, setEditingLog] = useState<Expense | null>(null);

  // Sub-trip values derived from actual expense tags within this trip
  const subTripValues = [...new Set(trip.expenses.map((e) => e.trip))].filter(Boolean).sort();

  const months = [...new Set(trip.expenses.map((e) => e.date.slice(0, 7)))].sort((a, b) =>
    b.localeCompare(a),
  );
  const fmtMonth = (m: string) =>
    new Date(m + "-02").toLocaleDateString("en-SG", { month: "short", year: "numeric" });

  const list = trip.expenses.filter((e) => {
    if (subTripFilter !== "All" && e.trip !== subTripFilter) return false;
    if (period !== "all" && e.date.slice(0, 7) !== period) return false;
    return true;
  });
  const total = list.reduce((a, e) => a + sgd(e), 0);
  const rows = CATEGORIES.map((c, i) => ({
    c,
    color: CHART[i],
    v: list.filter((e) => e.category === c).reduce((a, e) => a + sgd(e), 0),
  }))
    .filter((r) => r.v > 0)
    .sort((a, b) => b.v - a.v);
  let acc = 0;
  const grad = rows
    .map((r) => {
      const s = acc;
      acc += (r.v / total) * 100;
      return `${r.color} ${s}% ${acc}%`;
    })
    .join(",");
  const cash = list.filter((e) => e.method === "cash").reduce((a, e) => a + sgd(e), 0);

  const biggest = list.length > 0 ? list.reduce((a, e) => (sgd(e) > sgd(a) ? e : a)) : null;
  const byDay: Record<string, number> = {};
  list.forEach((e) => {
    const d = e.date.slice(0, 10);
    byDay[d] = (byDay[d] ?? 0) + sgd(e);
  });
  const dayEntries = Object.entries(byDay).sort((a, b) => b[1] - a[1]);
  const activeDays = dayEntries.length;
  const avgPerActiveDay = activeDays > 0 ? total / activeDays : 0;

  const subTripTotals = subTripValues
    .map((s) => ({ s, v: list.filter((e) => e.trip === s).reduce((a, e) => a + sgd(e), 0) }))
    .filter((r) => r.v > 0)
    .sort((a, b) => b.v - a.v);

  const allMonths = [...new Set(trip.expenses.map((e) => e.date.slice(0, 7)))].sort();
  const monthlyTotals = allMonths
    .map((m) => ({
      m,
      v: list.filter((e) => e.date.slice(0, 7) === m).reduce((a, e) => a + sgd(e), 0),
    }))
    .filter((x) => x.v > 0);
  const maxMonthly = Math.max(...monthlyTotals.map((x) => x.v), 1);

  const q = search.toLowerCase();
  const logList = list
    .filter(
      (e) =>
        !q ||
        e.note.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.trip.toLowerCase().includes(q),
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex rounded-full border p-1 text-xs font-semibold">
        {(["breakdown", "recap", "log"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex-1 rounded-full py-1.5 uppercase tracking-widest transition ${view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        {subTripValues.length > 1 && (
          <select
            value={subTripFilter}
            onChange={(e) => setSubTripFilter(e.target.value)}
            className="flex-1 rounded-full border bg-muted px-3 py-2 text-xs text-muted-foreground outline-none focus:border-primary"
          >
            {["All", ...subTripValues].map((s) => (
              <option key={s} className="bg-background">
                {s}
              </option>
            ))}
          </select>
        )}
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="flex-1 rounded-full border bg-muted px-3 py-2 text-xs text-muted-foreground outline-none focus:border-primary"
        >
          <option value="all" className="bg-background">
            All time
          </option>
          {months.map((m) => (
            <option key={m} value={m} className="bg-background">
              {fmtMonth(m)}
            </option>
          ))}
        </select>
      </div>

      {view === "breakdown" && (
        <>
          <section className="glass p-6">
            <p className="label-caps">where it's going</p>
            {total === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                either you haven't spent anything, or you're in denial.
              </p>
            ) : (
              <>
                <div
                  className="relative mx-auto my-6 size-44 rounded-full"
                  style={{ background: `conic-gradient(${grad})` }}
                >
                  <div className="absolute inset-5 grid place-items-center rounded-full bg-background text-center">
                    <div>
                      <p className="font-mono text-2xl font-bold">S${fmt(total, 0)}</p>
                      <p className="text-xs text-muted-foreground">total</p>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  {rows.map((r) => (
                    <div key={r.c} className="flex items-center gap-3 text-sm">
                      <span className="size-2.5 rounded-full" style={{ background: r.color }} />
                      <span className="flex-1">{r.c}</span>
                      <span className="font-mono text-muted-foreground">
                        S${fmt(r.v, 0)} · {Math.round((r.v / total) * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {period === "all" && monthlyTotals.length >= 2 && (
            <section className="pt-2">
              <p className="label-caps mb-4">by month</p>
              <div className="space-y-2">
                {monthlyTotals.map(({ m, v }) => (
                  <div key={m} className="relative overflow-hidden rounded-lg">
                    <div
                      className="absolute inset-y-0 left-0 rounded-lg bg-primary/15"
                      style={{ width: `${(v / maxMonthly) * 100}%` }}
                    />
                    <div className="relative flex items-center justify-between px-3 py-2.5 text-sm">
                      <span className="text-muted-foreground">{fmtMonth(m)}</span>
                      <span className="font-mono font-semibold">S${fmt(v, 0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {subTripTotals.length > 1 && (
            <section className="pt-2">
              <p className="label-caps mb-4">by destination</p>
              <div className="space-y-2">
                {subTripTotals.map(({ s, v }) => (
                  <div key={s} className="relative overflow-hidden rounded-lg">
                    <div
                      className="absolute inset-y-0 left-0 rounded-lg bg-primary/10"
                      style={{ width: `${(v / (subTripTotals[0]?.v ?? 1)) * 100}%` }}
                    />
                    <div className="relative flex items-center justify-between px-3 py-2.5 text-sm">
                      <span>{s}</span>
                      <span className="font-mono text-muted-foreground">S${fmt(v, 0)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="grid grid-cols-2 gap-4 pt-2">
            <div>
              <p className="label-caps">card</p>
              <p className="mt-1 font-mono text-lg font-bold">S${fmt(total - cash, 0)}</p>
            </div>
            <div>
              <p className="label-caps">cash</p>
              <p className="mt-1 font-mono text-lg font-bold">S${fmt(cash, 0)}</p>
            </div>
          </section>
        </>
      )}

      {view === "recap" && (
        <div className="space-y-3">
          {total === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              no data. good for you, or concerning, hard to say.
            </p>
          ) : (
            <>
              <section className="glass p-8 text-center" style={{ borderColor: "var(--accent)" }}>
                <p className="label-caps mb-4 text-accent">biggest splurge</p>
                {biggest ? (
                  <>
                    <p className="font-mono text-5xl font-bold text-accent">
                      S${fmt(sgd(biggest), 0)}
                    </p>
                    <p className="mt-3 text-sm text-foreground/80">
                      {biggest.note || biggest.category}
                    </p>
                    <p className="mt-1 label-caps text-muted-foreground">
                      {new Date(biggest.date).toLocaleDateString("en-SG", {
                        day: "numeric",
                        month: "short",
                      })}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">—</p>
                )}
              </section>

              {dayEntries.length > 0 && (
                <section className="glass p-5" style={{ borderColor: "oklch(0.65 0.18 260)" }}>
                  <p className="label-caps mb-4" style={{ color: "oklch(0.65 0.18 260)" }}>
                    wildest days
                  </p>
                  <div className="space-y-2">
                    {dayEntries.slice(0, 5).map(([day, v], i) => (
                      <div key={day} className="flex items-center gap-3 text-sm">
                        <span className="w-5 font-mono text-xs text-muted-foreground">
                          #{i + 1}
                        </span>
                        <span className="flex-1 text-muted-foreground">
                          {new Date(day + "T12:00:00").toLocaleDateString("en-SG", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          })}
                        </span>
                        <span
                          className="font-mono font-semibold"
                          style={i === 0 ? { color: "oklch(0.78 0.18 260)" } : undefined}
                        >
                          S${fmt(v, 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="grid grid-cols-2 gap-3">
                <section
                  className="glass p-6 text-center"
                  style={{ borderColor: "var(--primary)" }}
                >
                  <p className="label-caps mb-3 text-primary">avg / day</p>
                  <p className="font-mono text-3xl font-bold text-primary">
                    S${fmt(avgPerActiveDay, 0)}
                  </p>
                  <p className="mt-1 label-caps text-muted-foreground">the daily damage</p>
                </section>
                <section
                  className="glass p-6 text-center"
                  style={{ borderColor: "oklch(0.75 0.18 80)" }}
                >
                  <p className="label-caps mb-3" style={{ color: "oklch(0.75 0.18 80)" }}>
                    days out
                  </p>
                  <p
                    className="font-mono text-3xl font-bold"
                    style={{ color: "oklch(0.82 0.18 80)" }}
                  >
                    {activeDays}
                  </p>
                  <p className="mt-1 label-caps text-muted-foreground">poor choices</p>
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {view === "log" && (
        <div className="space-y-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="search notes, categories, destinations..."
            className="w-full rounded-xl border bg-muted px-4 py-3 text-sm outline-none focus:border-primary"
          />
          {logList.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {search ? "nothing matches. try something else." : "no expenses yet."}
            </p>
          ) : (
            <div className="space-y-px">
              {logList.map((e) => (
                <SwipeRow
                  key={e.id}
                  onDelete={() =>
                    updateTrip((t) => ({
                      ...t,
                      expenses: t.expenses.filter((x) => x.id !== e.id),
                    }))
                  }
                >
                  <div
                    className="flex cursor-pointer items-center gap-3 bg-background px-1 py-3"
                    onClick={() => setEditingLog(e)}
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
          )}
        </div>
      )}

      {editingLog && (
        <EditExpense
          expense={editingLog}
          trip={trip}
          updateTrip={updateTrip}
          onClose={() => setEditingLog(null)}
          onSplit={(e) => {
            setEditingLog(null);
            onSplitExpense(e);
          }}
        />
      )}
    </div>
  );
}
