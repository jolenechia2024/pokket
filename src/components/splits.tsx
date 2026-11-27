import { useState, useEffect, useRef, useCallback } from "react";
import {
  fmt,
  sgd,
  uid,
  personBalances,
  personNames,
  type Expense,
  type LedgerEntry,
  type Trip,
} from "@/lib/store";
import {
  Input,
  Sheet,
  RateHint,
  CurrencySelect,
  useCurrencyRate,
  type TripUpd,
} from "./primitives";
import { GroupSplitter } from "./groups";

function levenshtein(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i]![j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1]![j - 1]!
          : 1 + Math.min(dp[i - 1]![j]!, dp[i]![j - 1]!, dp[i - 1]![j - 1]!);
  return dp[m]![n]!;
}

function runningBalances(
  entries: LedgerEntry[],
): Array<{ entry: LedgerEntry; balanceAfter: number }> {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  return sorted.map((entry) => {
    const sign = entry.direction === "owed_to_me" ? 1 : -1;
    running = Math.round((running + sign * entry.amountSGD) * 100) / 100;
    return { entry, balanceAfter: running };
  });
}

function EditLedgerEntry({
  entry,
  trip,
  updateTrip,
  onClose,
  onDelete,
}: {
  entry: LedgerEntry;
  trip: Trip;
  updateTrip: TripUpd;
  onClose: () => void;
  onDelete: () => void;
}) {
  const [amt, setAmt] = useState(String(entry.originalAmount));
  const [currency, setCurrency] = useState(entry.currency);
  const [note, setNote] = useState(entry.note);
  const [direction, setDirection] = useState<"owed_to_me" | "i_owe">(entry.direction);
  const {
    fetchedRate,
    fetching: fetchingRate,
    effectiveRate,
  } = useCurrencyRate(currency, trip.currency, trip.rate);

  const save = () => {
    const a = parseFloat(amt);
    if (!a || a <= 0) return;
    const amountSGD = Math.round(a * effectiveRate * 100) / 100;
    updateTrip((t) => ({
      ...t,
      ledger: t.ledger.map((e) =>
        e.id === entry.id
          ? { ...e, note, direction, originalAmount: a, currency, rate: effectiveRate, amountSGD }
          : e,
      ),
    }));
    onClose();
  };

  return (
    <Sheet onClose={onClose} z="z-50">
      <p className="label-caps mb-4">edit {entry.type}</p>
      <div className="space-y-3">
        <div className="flex rounded-xl border p-1 text-xs font-semibold">
          {(["owed_to_me", "i_owe"] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDirection(d)}
              className={`flex-1 rounded-lg py-2 transition ${
                direction === d
                  ? d === "owed_to_me"
                    ? "bg-primary text-primary-foreground"
                    : "bg-accent text-accent-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {d === "owed_to_me" ? "they owe me" : "i owe"}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input type="number" value={amt} onChange={setAmt} placeholder="Amount" />
          <CurrencySelect value={currency} onChange={setCurrency} />
        </div>
        <RateHint fetching={fetchingRate} rate={fetchedRate} currency={currency} />
        <p className="text-right font-mono text-sm text-primary">
          ≈ S${fmt((parseFloat(amt) || 0) * effectiveRate)}
        </p>
        <Input value={note} onChange={setNote} placeholder="For what?" />
        <div className="flex gap-2 pt-1">
          <button
            onClick={onDelete}
            className="rounded-xl border border-accent/50 px-4 py-3 text-sm font-semibold text-accent"
          >
            Delete
          </button>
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

function PersonLedgerModal({
  personKey,
  trip,
  updateTrip,
  onClose,
}: {
  personKey: string;
  trip: Trip;
  updateTrip: TripUpd;
  onClose: () => void;
}) {
  const allNames = personNames(trip.ledger);
  const displayName = allNames[personKey] ?? personKey;
  const bals = personBalances(trip.ledger);
  const balance = bals[personKey] ?? 0;

  const entries = trip.ledger.filter((e) => e.person.trim().toLowerCase() === personKey);
  const withBals = runningBalances(entries).reverse();

  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  const [deletePending, setDeletePending] = useState<LedgerEntry | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [settleAmt, setSettleAmt] = useState(Math.abs(balance).toFixed(2));
  const [settleConfirm, setSettleConfirm] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(displayName);
  const [confirmMerge, setConfirmMerge] = useState<{ trimmed: string; into: string } | null>(null);

  useEffect(() => {
    setSettleAmt(Math.abs(balance).toFixed(2));
  }, [balance]);

  const requestDelete = (entry: LedgerEntry) => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    setDeletePending(entry);
    deleteTimer.current = setTimeout(() => {
      updateTrip((t) => ({ ...t, ledger: t.ledger.filter((e) => e.id !== entry.id) }));
      setDeletePending(null);
    }, 5000);
  };

  const undoDelete = () => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    setDeletePending(null);
  };

  const settleAmtNum = parseFloat(settleAmt) || 0;
  const newBalAfterSettle =
    balance > 0
      ? Math.round((balance - settleAmtNum) * 100) / 100
      : Math.round((balance + settleAmtNum) * 100) / 100;
  const willFlip =
    (balance > 0 && newBalAfterSettle < -0.005) || (balance < 0 && newBalAfterSettle > 0.005);

  const doSettle = () => {
    if (!settleAmtNum || settleAmtNum <= 0) return;
    if (willFlip && !settleConfirm) {
      setSettleConfirm(true);
      return;
    }
    const dir: "owed_to_me" | "i_owe" = balance > 0 ? "i_owe" : "owed_to_me";
    updateTrip((t) => ({
      ...t,
      ledger: [
        {
          id: uid(),
          person: displayName,
          type: "payment",
          direction: dir,
          amountSGD: Math.round(settleAmtNum * 100) / 100,
          originalAmount: Math.round(settleAmtNum * 100) / 100,
          currency: "SGD",
          rate: 1,
          note: "settle up",
          date: new Date().toISOString(),
        },
        ...t.ledger,
      ],
    }));
    setSettleConfirm(false);
    setSettleAmt("0.00");
  };

  const applyRename = (trimmed: string) => {
    updateTrip((t) => ({
      ...t,
      ledger: t.ledger.map((e) =>
        e.person.trim().toLowerCase() === personKey ? { ...e, person: trimmed } : e,
      ),
    }));
    onClose();
  };

  const doRename = () => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed.toLowerCase() === personKey) {
      setEditingName(false);
      return;
    }
    const existingKey = trimmed.toLowerCase();
    const willMerge = existingKey in allNames && existingKey !== personKey;
    if (willMerge) {
      setConfirmMerge({ trimmed, into: allNames[existingKey] ?? existingKey });
    } else {
      applyRename(trimmed);
    }
  };

  const share = async () => {
    const bills = entries.filter((e) => e.type === "bill");
    const list = bills.map((e) => `  · ${e.note || "bill"}: S$${fmt(e.amountSGD)}`).join("\n");
    const msg =
      balance > 0
        ? `hey ${displayName}!! Pokket bot official notice: u owe me S$${fmt(balance)} total.\n${list}\nno pressure but also... pay me pls`
        : `hey ${displayName}!! Pokket confessional — i owe u S$${fmt(Math.abs(balance))} total.\n${list}\nit's coming i promise`;
    if (navigator.share) await navigator.share({ text: msg }).catch(() => {});
    else await navigator.clipboard.writeText(msg).catch(() => {});
  };

  const visibleWithBals = withBals.filter(({ entry }) => entry.id !== deletePending?.id);

  return (
    <>
      <Sheet
        onClose={onClose}
        className="p-5 pb-10"
        style={{ maxHeight: "85dvh", overflowY: "auto" }}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {editingName ? (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") doRename();
                    if (e.key === "Escape") setEditingName(false);
                  }}
                  className="min-w-0 flex-1 rounded-xl border bg-muted px-3 py-2 text-sm font-semibold outline-none focus:border-primary"
                />
                <button
                  onClick={doRename}
                  className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"
                >
                  OK
                </button>
                <button
                  onClick={() => setEditingName(false)}
                  className="rounded-xl border px-3 py-2 text-sm text-muted-foreground"
                >
                  ✕
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setNewName(displayName);
                  setEditingName(true);
                }}
                className="text-left"
              >
                <p className="text-base font-bold">{displayName}</p>
                <p className="text-xs text-muted-foreground">tap to rename</p>
              </button>
            )}
          </div>
          <div
            className={`shrink-0 rounded-xl px-3 py-1.5 font-mono text-sm font-bold ${
              balance > 0.005
                ? "bg-primary/10 text-primary"
                : balance < -0.005
                  ? "bg-accent/10 text-accent"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {balance > 0.005
              ? `owes me S$${fmt(balance)}`
              : balance < -0.005
                ? `I owe S$${fmt(Math.abs(balance))}`
                : "settled"}
          </div>
        </div>

        {confirmMerge && (
          <div className="mb-4 rounded-xl border p-3">
            <p className="mb-3 text-sm text-muted-foreground">
              Merge with existing "{confirmMerge.into}"? All entries will be combined.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setConfirmMerge(null);
                  setEditingName(false);
                }}
                className="flex-1 rounded-xl border py-2 text-sm text-muted-foreground"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  applyRename(confirmMerge.trimmed);
                  setConfirmMerge(null);
                }}
                className="flex-1 rounded-xl bg-primary py-2 text-sm font-bold text-primary-foreground"
              >
                Merge
              </button>
            </div>
          </div>
        )}

        {Math.abs(balance) > 0.005 && (
          <div className="mb-4 space-y-3 rounded-xl border p-4">
            <p className="label-caps">settle up · SGD only</p>
            {settleConfirm ? (
              <div className="space-y-2">
                <p className="text-sm text-accent">
                  {balance > 0
                    ? `This overpays — ${displayName}'s balance flips. You'll owe them S$${fmt(Math.abs(newBalAfterSettle))}.`
                    : `This overpays — ${displayName} will owe you S$${fmt(Math.abs(newBalAfterSettle))}.`}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSettleConfirm(false)}
                    className="flex-1 rounded-xl border py-2.5 text-sm text-muted-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={doSettle}
                    className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={settleAmt}
                  onChange={(v) => {
                    setSettleAmt(v);
                    setSettleConfirm(false);
                  }}
                  placeholder="Amount"
                />
                <button
                  onClick={doSettle}
                  className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
                >
                  Settle
                </button>
              </div>
            )}
          </div>
        )}

        {deletePending && (
          <div className="mb-3 flex items-center gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3">
            <span className="flex-1 text-sm text-accent">
              "{deletePending.note || deletePending.type}" deleted
            </span>
            <button onClick={undoDelete} className="text-sm font-semibold text-primary">
              Undo
            </button>
          </div>
        )}

        <div className="space-y-2">
          {visibleWithBals.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">no entries yet.</p>
          ) : (
            visibleWithBals.map(({ entry, balanceAfter }) => (
              <div key={entry.id} className="rounded-xl border bg-card p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                        entry.type === "payment"
                          ? "bg-muted text-muted-foreground"
                          : entry.direction === "owed_to_me"
                            ? "bg-primary/10 text-primary"
                            : "bg-accent/10 text-accent"
                      }`}
                    >
                      {entry.type === "payment"
                        ? "payment"
                        : entry.direction === "owed_to_me"
                          ? "they owe"
                          : "I owe"}
                    </span>
                    <p className="mt-1 truncate text-sm font-medium">
                      {entry.note || (entry.type === "payment" ? "settle up" : "bill")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(entry.date).toLocaleDateString("en-SG", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {entry.currency !== "SGD" &&
                        ` · ${entry.currency} ${fmt(entry.originalAmount)}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`font-mono text-sm font-bold ${entry.direction === "owed_to_me" ? "text-primary" : "text-accent"}`}
                    >
                      {entry.direction === "owed_to_me" ? "+" : "-"}S${fmt(entry.amountSGD)}
                    </p>
                    <p
                      className={`font-mono text-xs ${
                        balanceAfter > 0.005
                          ? "text-primary"
                          : balanceAfter < -0.005
                            ? "text-accent"
                            : "text-muted-foreground"
                      }`}
                    >
                      bal: {balanceAfter > 0 ? "+" : ""}S${fmt(balanceAfter)}
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex justify-end gap-3">
                  <button
                    onClick={() => setEditingEntry(entry)}
                    className="text-xs text-muted-foreground hover:text-primary"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => requestDelete(entry)}
                    className="text-xs text-muted-foreground hover:text-accent"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex gap-2">
          {entries.length > 0 && (
            <button
              onClick={share}
              className="flex-1 rounded-xl border py-3 text-sm font-semibold text-muted-foreground"
            >
              Share
            </button>
          )}
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border py-3 text-sm font-semibold text-muted-foreground"
          >
            Close
          </button>
        </div>
      </Sheet>

      {editingEntry && (
        <EditLedgerEntry
          entry={editingEntry}
          trip={trip}
          updateTrip={updateTrip}
          onClose={() => setEditingEntry(null)}
          onDelete={() => {
            requestDelete(editingEntry);
            setEditingEntry(null);
          }}
        />
      )}
    </>
  );
}

export function SplitView({
  trip,
  updateTrip,
  preFillExpense,
  onPreFillConsumed,
}: {
  trip: Trip;
  updateTrip: TripUpd;
  preFillExpense?: Expense | null;
  onPreFillConsumed?: () => void;
}) {
  const [mode, setMode] = useState<"individual" | "group">("individual");
  const [addDir, setAddDir] = useState<"owed_to_me" | "i_owe">("owed_to_me");
  const [name, setName] = useState("");
  const [amt, setAmt] = useState("");
  const [note, setNote] = useState("");
  const [addCurrency, setAddCurrency] = useState(trip.currency);
  const [activePerson, setActivePerson] = useState<string | null>(null);
  const [settledOpen, setSettledOpen] = useState(false);
  const [nearSuggestion, setNearSuggestion] = useState<{ typed: string; near: string } | null>(
    null,
  );

  const {
    fetchedRate: addFetchedRate,
    fetching: fetchingAdd,
    effectiveRate: addEffectiveRate,
  } = useCurrencyRate(addCurrency, trip.currency, trip.rate);

  const onPreFillConsumedStable = useCallback(() => onPreFillConsumed?.(), [onPreFillConsumed]);

  useEffect(() => {
    if (!preFillExpense) return;
    setMode("individual");
    setAddDir("owed_to_me");
    setAmt(String(Math.round(sgd(preFillExpense) * 100) / 100));
    setAddCurrency("SGD");
    setNote(preFillExpense.note || preFillExpense.category);
    setName("");
    onPreFillConsumedStable();
  }, [preFillExpense, onPreFillConsumedStable]);

  const bals = personBalances(trip.ledger);
  const names = personNames(trip.ledger);
  const existingNames = Object.values(names);

  const allActive = Object.keys(bals).filter((key) =>
    trip.ledger.some((e) => e.person.trim().toLowerCase() === key),
  );
  const activePeople = allActive
    .filter((k) => Math.abs(bals[k] ?? 0) > 0.005)
    .sort((a, b) => Math.abs(bals[b] ?? 0) - Math.abs(bals[a] ?? 0));
  const settledPeople = allActive.filter((k) => Math.abs(bals[k] ?? 0) <= 0.005);

  const totalOwedToMe = activePeople
    .filter((k) => (bals[k] ?? 0) > 0)
    .reduce((a, k) => a + (bals[k] ?? 0), 0);
  const totalIOwe = activePeople
    .filter((k) => (bals[k] ?? 0) < 0)
    .reduce((a, k) => a + Math.abs(bals[k] ?? 0), 0);
  const net = Math.round((totalOwedToMe - totalIOwe) * 100) / 100;

  const commitAdd = (finalName: string) => {
    const a = parseFloat(amt);
    if (!a || a <= 0) return;
    const amountSGD = Math.round(a * addEffectiveRate * 100) / 100;
    if (amountSGD <= 0) return;
    updateTrip((t) => ({
      ...t,
      ledger: [
        {
          id: uid(),
          person: finalName,
          type: "bill",
          direction: addDir,
          amountSGD,
          originalAmount: a,
          currency: addCurrency,
          rate: addEffectiveRate,
          note,
          date: new Date().toISOString(),
        },
        ...t.ledger,
      ],
    }));
    setName("");
    setAmt("");
    setNote("");
  };

  const add = () => {
    const a = parseFloat(amt);
    if (!name.trim() || !a || a <= 0) return;
    const personKey = name.trim().toLowerCase();
    const near = existingNames.find(
      (n) =>
        n.toLowerCase() !== personKey &&
        Math.min(n.length, name.trim().length) >= 5 &&
        levenshtein(n.toLowerCase(), personKey) <= 2,
    );
    if (near) {
      setNearSuggestion({ typed: name.trim(), near });
      return;
    }
    commitAdd(name.trim());
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex rounded-full border p-1 text-xs font-semibold">
        {(["individual", "group"] as const).map((m) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`flex-1 rounded-full py-1.5 uppercase tracking-widest transition ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            {m}
          </button>
        ))}
      </div>

      {mode === "group" && <GroupSplitter trip={trip} updateTrip={updateTrip} />}

      {mode === "individual" && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="label-caps">owed to me</p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${totalOwedToMe > 0 ? "text-primary" : "text-muted-foreground"}`}
              >
                S${fmt(totalOwedToMe, 0)}
              </p>
            </div>
            <div>
              <p className="label-caps">i owe</p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${totalIOwe > 0 ? "text-accent" : "text-muted-foreground"}`}
              >
                S${fmt(totalIOwe, 0)}
              </p>
            </div>
            <div>
              <p className="label-caps">net</p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${net > 0 ? "text-primary" : net < 0 ? "text-accent" : "text-muted-foreground"}`}
              >
                {net >= 0 ? "+" : ""}S${fmt(Math.abs(net), 0)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex rounded-xl border p-1 text-xs font-semibold">
              <button
                onClick={() => setAddDir("owed_to_me")}
                className={`flex-1 rounded-lg py-2.5 transition ${addDir === "owed_to_me" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                I paid, they owe
              </button>
              <button
                onClick={() => setAddDir("i_owe")}
                className={`flex-1 rounded-lg py-2.5 transition ${addDir === "i_owe" ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
              >
                they paid, I owe
              </button>
            </div>
            <div className="relative">
              <input
                list="person-names"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={addDir === "owed_to_me" ? "Who owes you" : "Who you owe"}
                className="w-full rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
              <datalist id="person-names">
                {existingNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div className="flex gap-2">
              <Input value={amt} onChange={setAmt} placeholder="Amount" type="number" />
              <CurrencySelect
                value={addCurrency}
                onChange={setAddCurrency}
                className="rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
            <RateHint fetching={fetchingAdd} rate={addFetchedRate} currency={addCurrency} />
            <Input value={note} onChange={setNote} placeholder="For what?" />
            <button
              onClick={add}
              disabled={fetchingAdd || addEffectiveRate === 0}
              className="w-full rounded-xl bg-primary py-3 text-sm font-bold uppercase tracking-widest text-primary-foreground disabled:opacity-40"
            >
              Add
            </button>
          </div>

          {nearSuggestion && (
            <div className="rounded-xl border p-3">
              <p className="mb-3 text-sm text-muted-foreground">
                "{nearSuggestion.typed}" looks like existing "{nearSuggestion.near}".
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    commitAdd(nearSuggestion.typed);
                    setNearSuggestion(null);
                  }}
                  className="flex-1 rounded-xl border py-2 text-xs text-muted-foreground"
                >
                  Keep "{nearSuggestion.typed}"
                </button>
                <button
                  onClick={() => {
                    commitAdd(nearSuggestion.near);
                    setNearSuggestion(null);
                  }}
                  className="flex-1 rounded-xl bg-primary py-2 text-xs font-bold text-primary-foreground"
                >
                  Use "{nearSuggestion.near}"
                </button>
              </div>
            </div>
          )}

          {allActive.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              no splits yet. add someone above.
            </p>
          ) : (
            <div className="space-y-2">
              {activePeople.map((key) => {
                const bal = bals[key] ?? 0;
                return (
                  <button
                    key={key}
                    onClick={() => setActivePerson(key)}
                    className="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{names[key] ?? key}</p>
                    </div>
                    <span
                      className={`font-mono text-sm font-bold ${bal > 0 ? "text-primary" : "text-accent"}`}
                    >
                      {bal > 0 ? "owes " : "you owe "}S${fmt(Math.abs(bal))}
                    </span>
                    <span className="text-xs text-muted-foreground">›</span>
                  </button>
                );
              })}
            </div>
          )}

          {settledPeople.length > 0 && (
            <div className="border-t pt-3">
              <button
                onClick={() => setSettledOpen((o) => !o)}
                className="flex w-full items-center justify-between"
              >
                <p className="label-caps">settled ({settledPeople.length})</p>
                <span className="text-xs text-muted-foreground">{settledOpen ? "▲" : "▼"}</span>
              </button>
              {settledOpen && (
                <div className="mt-3 space-y-2">
                  {settledPeople.map((key) => (
                    <button
                      key={key}
                      onClick={() => setActivePerson(key)}
                      className="flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left opacity-60"
                    >
                      <span className="flex-1 text-sm">{names[key] ?? key}</span>
                      <span className="font-mono text-xs text-muted-foreground">settled</span>
                      <span className="text-xs text-muted-foreground">›</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activePerson !== null && (
            <PersonLedgerModal
              personKey={activePerson}
              trip={trip}
              updateTrip={updateTrip}
              onClose={() => setActivePerson(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
