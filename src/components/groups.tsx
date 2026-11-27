import { useState, useEffect, useRef } from "react";
import {
  fmt,
  uid,
  type LedgerEntry,
  type Trip,
  type SavedGroup,
  type GroupExpenseRecord,
} from "@/lib/store";
import {
  Input,
  Sheet,
  RateHint,
  CurrencySelect,
  useCurrencyRate,
  type TripUpd,
} from "./primitives";

function getSharesSGD(exp: GroupExpenseRecord): Record<string, number> {
  if (exp.splitMode === "equal") {
    const n = exp.participants.length;
    if (n === 0) return {};
    const base = Math.floor((exp.totalSGD / n) * 100) / 100;
    const rem = Math.round((exp.totalSGD - base * n) * 100) / 100;
    const result: Record<string, number> = {};
    exp.participants.forEach((p, i) => {
      result[p] = i === 0 ? base + rem : base;
    });
    return result;
  } else {
    const keys = Object.keys(exp.shares).filter((k) => (exp.shares[k] ?? 0) > 0);
    const totalOrig = keys.reduce((a, k) => a + (exp.shares[k] ?? 0), 0);
    if (totalOrig <= 0) return {};
    const result: Record<string, number> = {};
    let sumSGD = 0;
    keys.forEach((k) => {
      const s = Math.round(((exp.shares[k] ?? 0) / totalOrig) * exp.totalSGD * 100) / 100;
      result[k] = s;
      sumSGD += s;
    });
    const rem = Math.round((exp.totalSGD - sumSGD) * 100) / 100;
    if (keys.length > 0) {
      const fk = keys[0]!;
      result[fk] = Math.round(((result[fk] ?? 0) + rem) * 100) / 100;
    }
    return result;
  }
}

function computeNets(
  activeMembers: string[],
  expenses: GroupExpenseRecord[],
): Record<string, number> {
  const nets: Record<string, number> = {};
  activeMembers.forEach((m) => {
    nets[m] = 0;
  });
  expenses.forEach((exp) => {
    const shares = getSharesSGD(exp);
    activeMembers.forEach((m) => {
      const paid = exp.paidBy === m ? exp.totalSGD : 0;
      nets[m] = Math.round(((nets[m] ?? 0) + paid - (shares[m] ?? 0)) * 100) / 100;
    });
  });
  return nets;
}

function GroupEditor({
  group,
  onUpdateGroup,
  onBack,
  onDelete,
  trip,
  updateTrip,
}: {
  group: SavedGroup;
  onUpdateGroup: (g: SavedGroup) => void;
  onBack: () => void;
  onDelete: () => void;
  trip: Trip;
  updateTrip: TripUpd;
}) {
  const groupRef = useRef(group);
  groupRef.current = group;

  const [members, setMembers] = useState<string[]>(group.members);
  const [newMember, setNewMember] = useState("");
  const [expenses, setExpenses] = useState<GroupExpenseRecord[]>(group.expenses);
  const [summary, setSummary] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  const [expPaidBy, setExpPaidBy] = useState("You");
  const [expTotal, setExpTotal] = useState("");
  const [expCurrency, setExpCurrency] = useState(trip.currency);
  const [expNote, setExpNote] = useState("");
  const [expSplitMode, setExpSplitMode] = useState<"equal" | "unequal">("equal");
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [expShares, setExpShares] = useState<Record<string, string>>({});
  const [splitOptionsOpen, setSplitOptionsOpen] = useState(false);
  const [addingExpense, setAddingExpense] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const {
    fetchedRate: gFetchedRate,
    fetching: gFetching,
    effectiveRate: gEffectiveRate,
  } = useCurrencyRate(expCurrency, trip.currency, trip.rate);

  useEffect(() => {
    onUpdateGroup({ ...groupRef.current, members, expenses });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, expenses]);

  const activeMembers = members.filter((m) => m.trim());

  useEffect(() => {
    setExpParticipants(activeMembers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members.join(",")]);

  const expTotalNum = parseFloat(expTotal) || 0;
  const expTotalSGD = Math.round(expTotalNum * gEffectiveRate * 100) / 100;
  const sharesSum = activeMembers.reduce((a, m) => a + (parseFloat(expShares[m] ?? "") || 0), 0);
  const unassigned = Math.round((expTotalNum - sharesSum) * 100) / 100;

  const canAdd =
    expTotalNum > 0 &&
    (expSplitMode === "equal" ? expParticipants.length >= 2 : Math.abs(unassigned) < 0.005);

  const resetForm = () => {
    setEditingExpenseId(null);
    setExpTotal("");
    setExpNote("");
    setExpShares({});
    setExpSplitMode("equal");
    setExpParticipants(activeMembers);
    setSplitOptionsOpen(false);
  };

  const loadForEdit = (exp: GroupExpenseRecord) => {
    setEditingExpenseId(exp.id);
    setExpPaidBy(exp.paidBy);
    setExpTotal(String(exp.total));
    setExpCurrency(exp.currency);
    setExpNote(exp.note);
    setExpSplitMode(exp.splitMode);
    setExpParticipants(exp.participants);
    const sharesStr: Record<string, string> = {};
    Object.entries(exp.shares).forEach(([k, v]) => {
      sharesStr[k] = String(v);
    });
    setExpShares(sharesStr);
    setSplitOptionsOpen(true);
    setAddingExpense(true);
  };

  const submitExpense = () => {
    if (!canAdd) return;
    const sharesNum: Record<string, number> = {};
    if (expSplitMode === "unequal") {
      activeMembers.forEach((m) => {
        const v = parseFloat(expShares[m] ?? "") || 0;
        if (v > 0) sharesNum[m] = v;
      });
    }
    const newExp: GroupExpenseRecord = {
      id: editingExpenseId ?? uid(),
      paidBy: expPaidBy,
      total: expTotalNum,
      totalSGD: expTotalSGD,
      currency: expCurrency,
      note: expNote,
      splitMode: expSplitMode,
      participants:
        expSplitMode === "equal"
          ? expParticipants
          : activeMembers.filter((m) => (parseFloat(expShares[m] ?? "") || 0) > 0),
      shares: sharesNum,
    };
    if (editingExpenseId) {
      setExpenses((prev) => prev.map((e) => (e.id === editingExpenseId ? newExp : e)));
    } else {
      setExpenses((prev) => [...prev, newExp]);
    }
    onUpdateGroup({ ...groupRef.current, members, expenses, addedToSplits: false });
    resetForm();
  };

  const splitRestEqually = () => {
    if (unassigned <= 0.005) return;
    const emptyMembers = activeMembers.filter((m) => !(parseFloat(expShares[m] ?? "") > 0));
    if (emptyMembers.length === 0) return;
    const perPerson = Math.floor((unassigned / emptyMembers.length) * 100) / 100;
    const remainder = Math.round((unassigned - perPerson * emptyMembers.length) * 100) / 100;
    setExpShares((prev) => {
      const next = { ...prev };
      emptyMembers.forEach((m, i) => {
        next[m] = String(Math.round((perPerson + (i === 0 ? remainder : 0)) * 100) / 100);
      });
      return next;
    });
  };

  const nets = computeNets(activeMembers, expenses);

  const transfers: { from: string; to: string; amount: number }[] = [];
  {
    const creds = Object.entries(nets)
      .filter(([, v]) => v > 0.005)
      .map(([n, a]) => ({ n, a }))
      .sort((a, b) => b.a - a.a);
    const debts = Object.entries(nets)
      .filter(([, v]) => v < -0.005)
      .map(([n, a]) => ({ n, a: -a }))
      .sort((a, b) => b.a - a.a);
    let ci = 0,
      di = 0;
    while (ci < creds.length && di < debts.length) {
      const cr = creds[ci]!,
        de = debts[di]!;
      const t = Math.min(cr.a, de.a);
      if (t > 0.005) transfers.push({ from: de.n, to: cr.n, amount: Math.round(t * 100) / 100 });
      cr.a -= t;
      de.a -= t;
      if (cr.a < 0.005) ci++;
      if (de.a < 0.005) di++;
    }
  }

  const createGroupSplits = () => {
    const myLegs = transfers.filter((t) => t.from === "You" || t.to === "You");
    if (myLegs.length === 0) return;
    const expNotes =
      expenses
        .map((e) => e.note)
        .filter(Boolean)
        .join(", ") || "group bill";
    const myBills: LedgerEntry[] = myLegs.map((t) => ({
      id: uid(),
      person: t.from === "You" ? t.to : t.from,
      type: "bill" as const,
      direction: (t.from === "You" ? "i_owe" : "owed_to_me") as "i_owe" | "owed_to_me",
      amountSGD: t.amount,
      originalAmount: t.amount,
      currency: "SGD",
      rate: 1,
      note: `Group: ${expNotes}`,
      date: new Date().toISOString(),
    }));
    updateTrip((t) => ({ ...t, ledger: [...myBills, ...t.ledger] }));
    onUpdateGroup({ ...groupRef.current, members, expenses, addedToSplits: true });
    setSummary(
      myLegs
        .map((t) =>
          t.from === "You"
            ? `hey ${t.to}!! Pokket bot has determined i owe u S$${fmt(t.amount)} from our group tab. on my way bestie`
            : `hey ${t.from}!! Pokket bot settlement notice: u owe me S$${fmt(t.amount)} from our group tab. whenever ur ready`,
        )
        .join("\n"),
    );
  };

  const shareSummary = async () => {
    if (navigator.share) await navigator.share({ text: summary }).catch(() => {});
    else await navigator.clipboard.writeText(summary).catch(() => {});
  };

  const deleteExpense = (id: string) => {
    const next = expenses.filter((e) => e.id !== id);
    setExpenses(next);
    onUpdateGroup({ ...groupRef.current, members, expenses: next, addedToSplits: false });
  };

  const shareGroupChat = async () => {
    const totalSGD = expenses.reduce((a, e) => a + e.totalSGD, 0);
    const lines = transfers.map((t) => `  ${t.from} → ${t.to}: S$${fmt(t.amount)}`).join("\n");
    const msg =
      transfers.length === 0
        ? `${group.name} tab: all settled up! S$${fmt(totalSGD, 0)} total across ${expenses.length} expense${expenses.length !== 1 ? "s" : ""}`
        : `${group.name} tab\n\nwho pays who:\n${lines}\n\ntotal: S$${fmt(totalSGD, 0)}`;
    if (navigator.share) await navigator.share({ text: msg }).catch(() => {});
    else await navigator.clipboard.writeText(msg).catch(() => {});
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground">
          ←
        </button>
        <p className="flex-1 truncate font-semibold">{group.name}</p>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {activeMembers.map((m) => (
            <span
              key={m}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${m === "You" ? "border-primary/60 text-primary" : ""}`}
            >
              {m}
              {m !== "You" && (
                <button
                  onClick={() => setMembers((prev) => prev.filter((x) => x !== m))}
                  className="text-muted-foreground hover:text-accent"
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Input value={newMember} onChange={setNewMember} placeholder="Add person" />
          <button
            onClick={() => {
              const n = newMember.trim();
              if (n && !members.includes(n)) {
                setMembers((m) => [...m, n]);
                setNewMember("");
              }
            }}
            className="rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
          >
            Add
          </button>
        </div>
      </div>

      {activeMembers.length >= 2 && (
        <button
          onClick={() => setAddingExpense(true)}
          className="w-full rounded-xl border border-primary py-3 text-sm font-semibold text-primary"
        >
          + Add expense
        </button>
      )}

      {expenses.length > 0 && (
        <div className="space-y-4">
          <div className="divide-y">
            {expenses.map((exp) => (
              <div key={exp.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{exp.note || "expense"}</p>
                  <p className="text-xs text-muted-foreground">
                    {exp.paidBy} paid
                    {exp.currency !== "SGD" ? ` · ${exp.currency} ${fmt(exp.total, 0)}` : ""}
                    {" · "}S${fmt(exp.totalSGD, 0)}
                  </p>
                </div>
                <button
                  onClick={() => loadForEdit(exp)}
                  className="shrink-0 text-xs text-muted-foreground hover:text-primary"
                >
                  Edit
                </button>
                <button
                  onClick={() => deleteExpense(exp.id)}
                  className="shrink-0 text-xs text-muted-foreground hover:text-accent"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-4 border-t pt-3">
            <div>
              <p className="label-caps mb-2">who pays who</p>
              {transfers.length === 0 ? (
                <p className="text-sm text-muted-foreground">all settled up</p>
              ) : (
                <div className="space-y-1">
                  {transfers.map((t, i) => (
                    <div key={i} className="flex items-center gap-2 py-1 text-sm">
                      <span
                        className={
                          t.from === "You" ? "font-semibold text-accent" : "text-muted-foreground"
                        }
                      >
                        {t.from}
                      </span>
                      <span className="text-xs text-muted-foreground">→</span>
                      <span
                        className={
                          t.to === "You" ? "font-semibold text-primary" : "text-muted-foreground"
                        }
                      >
                        {t.to}
                      </span>
                      <span className="ml-auto font-mono text-sm font-semibold">
                        S${fmt(t.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => setBreakdownOpen((o) => !o)}
              className="flex w-full items-center justify-between text-xs text-muted-foreground"
            >
              <span>per person breakdown</span>
              <span>{breakdownOpen ? "▲" : "▼"}</span>
            </button>

            {breakdownOpen && (
              <div className="space-y-3 border-t pt-3">
                {activeMembers.map((m) => {
                  const paid = expenses
                    .filter((e) => e.paidBy === m)
                    .reduce((a, e) => a + e.totalSGD, 0);
                  const owes = expenses.reduce((a, e) => a + (getSharesSGD(e)[m] ?? 0), 0);
                  const net = Math.round((paid - owes) * 100) / 100;
                  return (
                    <div key={m} className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-semibold ${m === "You" ? "text-primary" : ""}`}
                        >
                          {m}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          paid S${fmt(paid, 0)} · share S${fmt(owes, 0)}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-bold">
                        {net > 0.005 ? (
                          <span className="text-primary">+S${fmt(net)}</span>
                        ) : net < -0.005 ? (
                          <span className="text-accent">-S${fmt(-net)}</span>
                        ) : (
                          <span className="text-muted-foreground">settled</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {summary ? (
              <div className="space-y-2 rounded-xl border bg-muted p-4">
                <p className="whitespace-pre-line font-mono text-xs">{summary}</p>
                <div className="flex gap-2">
                  <button
                    onClick={shareSummary}
                    className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground"
                  >
                    Share
                  </button>
                  <button
                    onClick={() => setSummary("")}
                    className="rounded-xl border px-4 py-2.5 text-sm text-muted-foreground"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                {transfers.some((t) => t.from === "You" || t.to === "You") && (
                  <button
                    onClick={createGroupSplits}
                    disabled={group.addedToSplits}
                    className="flex-1 rounded-xl border border-primary py-2.5 text-sm font-semibold text-primary disabled:opacity-40"
                  >
                    {group.addedToSplits ? "Added" : "Add to splits"}
                  </button>
                )}
                <button
                  onClick={shareGroupChat}
                  className="flex-1 rounded-xl border py-2.5 text-sm font-semibold text-muted-foreground"
                >
                  Share to group
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {expenses.length === 0 && activeMembers.length >= 2 && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          add an expense to see who owes who
        </p>
      )}

      <button onClick={onDelete} className="w-full pt-2 text-sm text-accent/60 hover:text-accent">
        Delete group
      </button>

      {addingExpense && (
        <Sheet
          onClose={() => {
            setAddingExpense(false);
            resetForm();
          }}
          className="p-5 pb-8"
          style={{ maxHeight: "85dvh", overflowY: "auto" }}
        >
          <p className="label-caps mb-4">{editingExpenseId ? "edit expense" : "add expense"}</p>
          <div className="space-y-3">
            <select
              value={expPaidBy}
              onChange={(e) => setExpPaidBy(e.target.value)}
              className="w-full rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
            >
              {activeMembers.map((m) => (
                <option key={m} className="bg-background">
                  {m}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <Input value={expTotal} onChange={setExpTotal} placeholder="Amount" type="number" />
              <CurrencySelect
                value={expCurrency}
                onChange={setExpCurrency}
                className="rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
            <RateHint fetching={gFetching} rate={gFetchedRate} currency={expCurrency} />
            <Input value={expNote} onChange={setExpNote} placeholder="What for?" />

            <button
              onClick={() => setSplitOptionsOpen((o) => !o)}
              className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs text-muted-foreground"
            >
              <span>
                Split ·{" "}
                {expSplitMode === "equal"
                  ? `equal, ${expParticipants.length} people`
                  : "custom amounts"}
              </span>
              <span>{splitOptionsOpen ? "▲" : "▼"}</span>
            </button>

            {splitOptionsOpen && (
              <div className="space-y-3 rounded-xl border bg-muted/30 p-3">
                <div className="flex rounded-lg border p-0.5 text-xs font-semibold">
                  {(["equal", "unequal"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setExpSplitMode(m)}
                      className={`flex-1 rounded-md py-1.5 capitalize transition ${expSplitMode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                    >
                      {m === "unequal" ? "custom" : m}
                    </button>
                  ))}
                </div>

                {expSplitMode === "equal" ? (
                  <div>
                    <p className="mb-2 text-xs text-muted-foreground">Who's splitting this?</p>
                    <div className="flex flex-wrap gap-2">
                      {activeMembers.map((m) => {
                        const checked = expParticipants.includes(m);
                        return (
                          <button
                            key={m}
                            onClick={() =>
                              setExpParticipants((prev) =>
                                checked ? prev.filter((x) => x !== m) : [...prev, m],
                              )
                            }
                            className={`rounded-full border px-3 py-1 text-xs transition ${checked ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}
                          >
                            {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground">
                        Amount per person ({expCurrency})
                      </p>
                      {unassigned > 0.005 && (
                        <button
                          onClick={splitRestEqually}
                          className="rounded-lg border border-primary px-2 py-1 text-xs font-semibold text-primary"
                        >
                          split rest equally
                        </button>
                      )}
                    </div>
                    <div className="space-y-2">
                      {activeMembers.map((m) => (
                        <div
                          key={m}
                          className="flex items-center gap-2 rounded-xl border bg-muted px-3 py-2.5"
                        >
                          <span
                            className={`min-w-0 flex-1 truncate text-sm font-medium ${m === "You" ? "text-primary" : ""}`}
                          >
                            {m}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {expCurrency}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            value={expShares[m] ?? ""}
                            onChange={(e) =>
                              setExpShares((prev) => ({ ...prev, [m]: e.target.value }))
                            }
                            placeholder="0"
                            className="w-24 shrink-0 bg-transparent text-right text-sm outline-none"
                          />
                        </div>
                      ))}
                    </div>
                    <p
                      className={`text-right font-mono text-xs ${Math.abs(unassigned) < 0.005 ? "text-primary" : "text-accent"}`}
                    >
                      unassigned: {expCurrency} {fmt(Math.abs(unassigned))}
                      {unassigned < -0.005 ? " (over!)" : ""}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => {
                  setAddingExpense(false);
                  resetForm();
                }}
                className="rounded-xl border px-4 py-3 text-sm text-muted-foreground"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  submitExpense();
                  setAddingExpense(false);
                }}
                disabled={!canAdd}
                className="flex-1 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
              >
                {editingExpenseId ? "Save" : "Add"}
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

export function GroupSplitter({ trip, updateTrip }: { trip: Trip; updateTrip: TripUpd }) {
  const groups = trip.groups;
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedGroup | null>(null);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [creatingNew, setCreatingNew] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const setGroups = (fn: (prev: SavedGroup[]) => SavedGroup[]) => {
    updateTrip((t) => ({ ...t, groups: fn(t.groups) }));
  };

  const confirmCreateGroup = () => {
    const name = newGroupName.trim();
    if (!name) return;
    const g: SavedGroup = { id: uid(), name, members: ["You"], expenses: [], addedToSplits: false };
    setGroups((prev) => [...prev, g]);
    setSelectedGroupId(g.id);
    setCreatingNew(false);
    setNewGroupName("");
  };

  const deleteGroup = (g: SavedGroup) => {
    setGroups((prev) => prev.filter((x) => x.id !== g.id));
    if (selectedGroupId === g.id) setSelectedGroupId(null);
    setPendingDelete(g);
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    deleteTimerRef.current = setTimeout(() => setPendingDelete(null), 5000);
  };

  const undoDelete = () => {
    if (!pendingDelete) return;
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    setGroups((prev) => [...prev, pendingDelete]);
    setPendingDelete(null);
  };

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? null;

  return (
    <div className="space-y-4">
      {pendingDelete && (
        <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">"{pendingDelete.name}" deleted</span>
          <button onClick={undoDelete} className="font-semibold text-primary">
            Undo
          </button>
        </div>
      )}

      {selectedGroup ? (
        <GroupEditor
          group={selectedGroup}
          onUpdateGroup={(g) => setGroups((prev) => prev.map((x) => (x.id === g.id ? g : x)))}
          onBack={() => setSelectedGroupId(null)}
          onDelete={() => deleteGroup(selectedGroup)}
          trip={trip}
          updateTrip={updateTrip}
        />
      ) : (
        <>
          {groups.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">no groups yet</p>
          ) : (
            <div className="space-y-2">
              {groups.map((g) => (
                <div key={g.id} className="flex items-center gap-3 rounded-xl border px-4 py-3">
                  {renamingId === g.id ? (
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => {
                        const v = renameValue.trim();
                        if (v)
                          setGroups((prev) =>
                            prev.map((x) => (x.id === g.id ? { ...x, name: v } : x)),
                          );
                        setRenamingId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      className="min-w-0 flex-1 rounded-lg border bg-muted px-2 py-1 text-sm outline-none focus:border-primary"
                    />
                  ) : (
                    <button
                      onClick={() => setSelectedGroupId(g.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-medium">{g.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {g.members.length} people · {g.expenses.length} expense
                        {g.expenses.length !== 1 ? "s" : ""}
                        {g.addedToSplits ? " · added to splits" : ""}
                      </p>
                    </button>
                  )}
                  {renamingId !== g.id && (
                    <>
                      <button
                        onClick={() => {
                          setRenamingId(g.id);
                          setRenameValue(g.name);
                        }}
                        className="shrink-0 text-xs text-muted-foreground hover:text-primary"
                      >
                        Rename
                      </button>
                      <button
                        onClick={() => deleteGroup(g)}
                        className="shrink-0 text-xs text-muted-foreground hover:text-accent"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          {creatingNew ? (
            <div className="flex gap-2">
              <input
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") confirmCreateGroup();
                  if (e.key === "Escape") {
                    setCreatingNew(false);
                    setNewGroupName("");
                  }
                }}
                placeholder="Group name"
                className="min-w-0 flex-1 rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
              <button
                onClick={confirmCreateGroup}
                disabled={!newGroupName.trim()}
                className="rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
              >
                Create
              </button>
              <button
                onClick={() => {
                  setCreatingNew(false);
                  setNewGroupName("");
                }}
                className="rounded-xl border px-3 text-sm text-muted-foreground"
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              onClick={() => setCreatingNew(true)}
              className="w-full rounded-xl border border-primary py-2.5 text-sm font-semibold text-primary"
            >
              + New group
            </button>
          )}
        </>
      )}
    </div>
  );
}
