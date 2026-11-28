import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleDollarSign,
  CreditCard,
  Landmark,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  ShieldCheck,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  WalletCards,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import {
  contributeToGoal,
  createWalletBill,
  createWalletGoal,
  createWalletSubscription,
  createWalletTransaction,
  deleteWalletBill,
  deleteWalletBudget,
  deleteWalletGoal,
  deleteWalletSubscription,
  deleteWalletTransaction,
  getWalletSummary,
  getWalletTransactions,
  saveWalletBudget,
  updateWalletBill,
  updateWalletSubscription,
} from "@/lib/api";
import type {
  WalletBill,
  WalletGoal,
  WalletSummary,
  WalletTransaction,
} from "@/lib/api";
import {
  WALLET_CATEGORIES,
  dueLabel,
  formatDate,
  formatShortDate,
  formatZAR,
  parseZAR,
  percent,
} from "@/lib/engage";

type Tab = "overview" | "expenses" | "budgets" | "goals" | "subscriptions" | "bills";

const TABS: Array<{ id: Tab; label: string; icon: typeof WalletCards }> = [
  { id: "overview", label: "Overview", icon: WalletCards },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "budgets", label: "Budgets", icon: TrendingDown },
  { id: "goals", label: "Goals", icon: Target },
  { id: "subscriptions", label: "Subscriptions", icon: Repeat },
  { id: "bills", label: "Bills", icon: CalendarDays },
];

const today = () => new Date().toISOString().slice(0, 10);

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="wallet-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function EmptyState({ icon: Icon, title, copy, action }: { icon: typeof WalletCards; title: string; copy: string; action?: React.ReactNode }) {
  return (
    <div className="wallet-empty">
      <span><Icon className="h-5 w-5" /></span>
      <h3>{title}</h3>
      <p>{copy}</p>
      {action}
    </div>
  );
}

function Progress({ value, tone = "sage" }: { value: number; tone?: "sage" | "clay" }) {
  return (
    <div className={`wallet-progress is-${tone}`}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

function GoalCard({ goal, onContribute, onDelete, busy }: { goal: WalletGoal; onContribute: (amount: number) => Promise<void>; onDelete: () => Promise<void>; busy: boolean }) {
  const [amount, setAmount] = useState("");
  const pct = percent(goal.saved_cents, goal.target_cents);
  return (
    <article className="wallet-goal">
      <div className="wallet-goal-top">
        <span className="wallet-goal-icon"><PiggyBank className="h-4 w-4" /></span>
        <div>
          <h3>{goal.name}</h3>
          <p>{goal.target_date ? `Target ${formatDate(goal.target_date)}` : "No deadline"}</p>
        </div>
        <button type="button" className="wallet-icon-button" onClick={() => void onDelete()} aria-label={`Delete ${goal.name}`}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="wallet-goal-amounts">
        <strong>{formatZAR(goal.saved_cents)}</strong>
        <span>of {formatZAR(goal.target_cents)}</span>
        <em>{pct}%</em>
      </div>
      <Progress value={pct} />
      {goal.saved_cents < goal.target_cents ? (
        <form
          className="wallet-contribute"
          onSubmit={(event) => {
            event.preventDefault();
            const cents = parseZAR(amount);
            if (!cents) return;
            void onContribute(cents).then(() => setAmount(""));
          }}
        >
          <input
            className="wallet-input"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="Add to goal"
            inputMode="decimal"
            aria-label={`Add to ${goal.name}`}
          />
          <button type="submit" disabled={busy || !parseZAR(amount)}>Add</button>
        </form>
      ) : (
        <p className="wallet-goal-complete"><Check className="h-3.5 w-3.5" /> Goal reached</p>
      )}
    </article>
  );
}

function Wallet() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");

  const [txKind, setTxKind] = useState<"expense" | "income">("expense");
  const [txAmount, setTxAmount] = useState("");
  const [txCategory, setTxCategory] = useState("Food");
  const [txDescription, setTxDescription] = useState("");
  const [txDate, setTxDate] = useState(today());

  const [budgetCategory, setBudgetCategory] = useState("Food");
  const [budgetAmount, setBudgetAmount] = useState("");

  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalDate, setGoalDate] = useState("");

  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subCycle, setSubCycle] = useState<"monthly" | "yearly">("monthly");
  const [subNext, setSubNext] = useState("");

  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDue, setBillDue] = useState(today());
  const [billRepeat, setBillRepeat] = useState<"once" | "monthly" | "yearly">("monthly");

  const refresh = async () => {
    const [nextSummary, nextTransactions] = await Promise.all([
      getWalletSummary(),
      getWalletTransactions(),
    ]);
    setSummary(nextSummary);
    setTransactions(nextTransactions);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    refresh()
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load your wallet.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const addTransaction = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(txAmount);
    if (!cents) return;
    void run(async () => {
      await createWalletTransaction({
        kind: txKind,
        amount_cents: cents,
        category: txCategory,
        description: txDescription.trim(),
        occurred_on: txDate,
      });
      setTxAmount("");
      setTxDescription("");
    });
  };

  const addBudget = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(budgetAmount);
    if (!cents) return;
    void run(async () => {
      await saveWalletBudget({ category: budgetCategory, limit_cents: cents });
      setBudgetAmount("");
    });
  };

  const addGoal = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(goalTarget);
    if (!cents || !goalName.trim()) return;
    void run(async () => {
      await createWalletGoal({
        name: goalName.trim(),
        target_cents: cents,
        target_date: goalDate || null,
      });
      setGoalName("");
      setGoalTarget("");
      setGoalDate("");
    });
  };

  const addSubscription = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(subAmount);
    if (!cents || !subName.trim()) return;
    void run(async () => {
      await createWalletSubscription({
        name: subName.trim(),
        amount_cents: cents,
        cycle: subCycle,
        next_charge_on: subNext || null,
      });
      setSubName("");
      setSubAmount("");
      setSubNext("");
    });
  };

  const addBill = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(billAmount);
    if (!cents || !billName.trim()) return;
    void run(async () => {
      await createWalletBill({
        name: billName.trim(),
        amount_cents: cents,
        due_on: billDue,
        repeat_rule: billRepeat,
      });
      setBillName("");
      setBillAmount("");
    });
  };

  const spending = useMemo(
    () => [...(summary?.categories ?? [])].sort((a, b) => b.spent_cents - a.spent_cents),
    [summary],
  );
  const maxSpend = spending.reduce((max, entry) => Math.max(max, entry.spent_cents), 0);

  return (
    <div className="wallet-page">
      <AppNav />
      <main className="wallet-shell">
        <header className="wallet-hero">
          <div>
            <p className="dash-eyebrow">Engage Wallet / {summary?.month_label ?? "This month"}</p>
            <h1>Your money, <em>with a little more calm.</em></h1>
            <p className="wallet-lede">
              Budgets, spending, savings and the small recurring things — all in one private place.
              This is a personal tracker, not a bank.
            </p>
          </div>
          <div className="wallet-hero-actions">
            <button type="button" className="dash-customise" onClick={() => setTab("expenses")}>
              <Plus className="h-4 w-4" /> Add expense
            </button>
            <button type="button" className="dash-primary" onClick={() => setTab("bills")}>
              <CalendarDays className="h-4 w-4" /> Add a bill
            </button>
          </div>
        </header>

        {error && (
          <div className="wallet-alert" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>Dismiss</button>
          </div>
        )}

        {loading && !summary ? (
          <div className="wallet-loading">
            <div className="dash-skeleton" />
            <div className="dash-skeleton" />
            <div className="dash-skeleton" />
          </div>
        ) : summary ? (
          <>
            <section className="wallet-stats">
              <div className="wallet-stat">
                <span><TrendingDown className="h-3.5 w-3.5" /> Spent this month</span>
                <strong>{formatZAR(summary.expense_cents)}</strong>
                <small>{summary.month_label}</small>
              </div>
              <div className="wallet-stat">
                <span><TrendingUp className="h-3.5 w-3.5" /> Income this month</span>
                <strong>{formatZAR(summary.income_cents)}</strong>
                <small>{transactions.filter((tx) => tx.kind === "income").length} income entries</small>
              </div>
              <div className="wallet-stat">
                <span><WalletCards className="h-3.5 w-3.5" /> Left of budget</span>
                <strong className={summary.budget_left_cents < 0 ? "is-negative" : ""}>{formatZAR(summary.budget_left_cents)}</strong>
                <small>{summary.budget_total_cents ? `${percent(summary.expense_cents, summary.budget_total_cents)}% of ${formatZAR(summary.budget_total_cents)}` : "No budget yet"}</small>
              </div>
              <div className="wallet-stat">
                <span><PiggyBank className="h-3.5 w-3.5" /> Put away</span>
                <strong>{formatZAR(summary.saved_cents)}</strong>
                <small>{summary.goals.length} savings goals</small>
              </div>
            </section>

            <nav className="wallet-tabs" aria-label="Wallet sections">
              {TABS.map((entry) => (
                <button
                  type="button"
                  key={entry.id}
                  className={tab === entry.id ? "is-active" : ""}
                  onClick={() => setTab(entry.id)}
                >
                  <entry.icon className="h-4 w-4" /> {entry.label}
                </button>
              ))}
            </nav>

            {tab === "overview" && (
              <div className="wallet-overview">
                <section className="wallet-card wallet-spending">
                  <header className="wallet-card-head">
                    <div>
                      <p className="dash-eyebrow">This month</p>
                      <h2>Where it is going.</h2>
                    </div>
                    <span className="wallet-card-note">{summary.month_label}</span>
                  </header>
                  {spending.length === 0 ? (
                    <EmptyState
                      icon={Receipt}
                      title="No spending yet"
                      copy="Add your first expense and a clearer picture starts to form."
                      action={<button type="button" className="wallet-text-button" onClick={() => setTab("expenses")}><Plus className="h-3.5 w-3.5" /> Add an expense</button>}
                    />
                  ) : (
                    <div className="wallet-bars">
                      {spending.slice(0, 7).map((entry) => (
                        <div className="wallet-bar-row" key={entry.category}>
                          <div className="wallet-bar-label">
                            <span>{entry.category}</span>
                            <strong>{formatZAR(entry.spent_cents)}</strong>
                          </div>
                          <div className="wallet-bar-track">
                            <span style={{ width: `${maxSpend ? Math.max(4, Math.round((entry.spent_cents / maxSpend) * 100)) : 0}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="wallet-card wallet-recent">
                  <header className="wallet-card-head">
                    <div>
                      <p className="dash-eyebrow">Recent</p>
                      <h2>Money in, money out.</h2>
                    </div>
                    <button type="button" className="wallet-card-link" onClick={() => setTab("expenses")}>All expenses <ArrowRight className="h-3.5 w-3.5" /></button>
                  </header>
                  {summary.recent_transactions.length === 0 ? (
                    <EmptyState icon={CircleDollarSign} title="Nothing logged yet" copy="Expenses and income will appear here." />
                  ) : (
                    <div className="wallet-tx-list">
                      {summary.recent_transactions.map((tx) => (
                        <div className="wallet-tx" key={tx.id}>
                          <span className={`wallet-tx-icon ${tx.kind === "income" ? "is-income" : ""}`}>
                            {tx.kind === "income" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                          </span>
                          <div>
                            <p>{tx.description || tx.category}</p>
                            <span>{tx.category} · {formatShortDate(tx.occurred_on)}</span>
                          </div>
                          <strong className={tx.kind === "income" ? "is-income" : ""}>
                            {tx.kind === "income" ? "+" : "−"}{formatZAR(tx.amount_cents)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="wallet-card wallet-upcoming">
                  <header className="wallet-card-head">
                    <div>
                      <p className="dash-eyebrow">Upcoming</p>
                      <h2>Bills on the horizon.</h2>
                    </div>
                    <button type="button" className="wallet-card-link" onClick={() => setTab("bills")}>Manage bills <ArrowRight className="h-3.5 w-3.5" /></button>
                  </header>
                  {summary.upcoming_bills.length === 0 ? (
                    <EmptyState icon={CalendarDays} title="No bills waiting" copy="Add recurring bills to see them here." />
                  ) : (
                    <div className="wallet-bill-list">
                      {summary.upcoming_bills.slice(0, 4).map((bill) => (
                        <div className="wallet-bill-row" key={bill.id}>
                          <span className="wallet-bill-date"><strong>{formatShortDate(bill.due_on).split(" ")[0]}</strong><small>{formatShortDate(bill.due_on).split(" ")[1]}</small></span>
                          <div><p>{bill.name}</p><span>{dueLabel(bill.due_on)} · {bill.repeat_rule}</span></div>
                          <strong>{formatZAR(bill.amount_cents)}</strong>
                          <button type="button" onClick={() => void run(() => updateWalletBill(bill.id, true))} disabled={busy} aria-label={`Mark ${bill.name} paid`}>
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="wallet-card wallet-goals-mini">
                  <header className="wallet-card-head">
                    <div>
                      <p className="dash-eyebrow">Your progress</p>
                      <h2>Savings, slowly.</h2>
                    </div>
                    <button type="button" className="wallet-card-link" onClick={() => setTab("goals")}>All goals <ArrowRight className="h-3.5 w-3.5" /></button>
                  </header>
                  {summary.goals.length === 0 ? (
                    <EmptyState icon={Target} title="No goals yet" copy="Give your savings a direction." action={<button type="button" className="wallet-text-button" onClick={() => setTab("goals")}><Plus className="h-3.5 w-3.5" /> Start a goal</button>} />
                  ) : (
                    <div className="wallet-mini-goals">
                      {summary.goals.slice(0, 2).map((goal) => (
                        <button type="button" key={goal.id} className="wallet-mini-goal" onClick={() => setTab("goals")}>
                          <span><PiggyBank className="h-4 w-4" /></span>
                          <div><strong>{goal.name}</strong><small>{formatZAR(goal.saved_cents)} of {formatZAR(goal.target_cents)}</small></div>
                          <em>{percent(goal.saved_cents, goal.target_cents)}%</em>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="wallet-sub-note">
                    <Repeat className="h-4 w-4" />
                    <span><strong>{formatZAR(summary.subscription_monthly_cents)}</strong> a month in subscriptions</span>
                  </div>
                </section>
              </div>
            )}

            {tab === "expenses" && (
              <div className="wallet-panel">
                <form className="wallet-form" onSubmit={addTransaction}>
                  <div className="wallet-form-head">
                    <div><p className="dash-eyebrow">Add an entry</p><h2>Money in, money out.</h2></div>
                    <div className="wallet-kind-toggle">
                      <button type="button" className={txKind === "expense" ? "is-active" : ""} onClick={() => setTxKind("expense")}>Expense</button>
                      <button type="button" className={txKind === "income" ? "is-active" : ""} onClick={() => setTxKind("income")}>Income</button>
                    </div>
                  </div>
                  <div className="wallet-form-grid">
                    <Field label="Amount"><input className="wallet-input" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Category">
                      <select className="wallet-input" value={txCategory} onChange={(e) => setTxCategory(e.target.value)}>
                        {WALLET_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                      </select>
                    </Field>
                    <Field label="Date"><input className="wallet-input" type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} required /></Field>
                    <Field label="Note"><input className="wallet-input" value={txDescription} onChange={(e) => setTxDescription(e.target.value)} placeholder="What was it for?" maxLength={160} /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(txAmount)}>
                    <Plus className="h-4 w-4" /> {busy ? "Saving…" : "Add entry"}
                  </button>
                </form>

                <section className="wallet-card">
                  <header className="wallet-card-head">
                    <div><p className="dash-eyebrow">History</p><h2>Every entry.</h2></div>
                    <span className="wallet-card-note">{transactions.length} total</span>
                  </header>
                  {transactions.length === 0 ? (
                    <EmptyState icon={Receipt} title="No entries yet" copy="The first one is the hardest." />
                  ) : (
                    <div className="wallet-tx-table">
                      {transactions.map((tx) => (
                        <div className="wallet-tx" key={tx.id}>
                          <span className={`wallet-tx-icon ${tx.kind === "income" ? "is-income" : ""}`}>
                            {tx.kind === "income" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                          </span>
                          <div><p>{tx.description || tx.category}</p><span>{tx.category} · {formatDate(tx.occurred_on)}</span></div>
                          <strong className={tx.kind === "income" ? "is-income" : ""}>{tx.kind === "income" ? "+" : "−"}{formatZAR(tx.amount_cents)}</strong>
                          <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletTransaction(tx.id))} aria-label="Delete entry"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === "budgets" && (
              <div className="wallet-two-col">
                <form className="wallet-form" onSubmit={addBudget}>
                  <div className="wallet-form-head"><div><p className="dash-eyebrow">Set a limit</p><h2>A monthly plan.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Category">
                      <select className="wallet-input" value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)}>
                        {WALLET_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                      </select>
                    </Field>
                    <Field label="Monthly limit"><input className="wallet-input" value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(budgetAmount)}><Plus className="h-4 w-4" /> Save budget</button>
                  <p className="wallet-form-note"><ShieldCheck className="h-3.5 w-3.5" /> Budgets are personal and only visible to you.</p>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><p className="dash-eyebrow">Your limits</p><h2>This month.</h2></div><span className="wallet-card-note">{summary.budgets.length} categories</span></header>
                  {summary.budgets.length === 0 ? (
                    <EmptyState icon={TrendingDown} title="No budgets yet" copy="Pick one category and give it a gentle ceiling." />
                  ) : (
                    <div className="wallet-budget-list">
                      {summary.budgets.map((budget) => {
                        const spent = summary.categories.find((entry) => entry.category === budget.category)?.spent_cents ?? 0;
                        const pct = percent(spent, budget.limit_cents);
                        return (
                          <div className="wallet-budget-row" key={budget.id}>
                            <div className="wallet-budget-top">
                              <strong>{budget.category}</strong>
                              <span>{formatZAR(spent)} of {formatZAR(budget.limit_cents)}</span>
                              <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletBudget(budget.id))} aria-label={`Delete ${budget.category} budget`}><Trash2 className="h-3.5 w-3.5" /></button>
                            </div>
                            <Progress value={pct} tone={pct >= 90 ? "clay" : "sage"} />
                            <small>{pct}% used · {formatZAR(Math.max(0, budget.limit_cents - spent))} left</small>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === "goals" && (
              <div className="wallet-goals-layout">
                <form className="wallet-form" onSubmit={addGoal}>
                  <div className="wallet-form-head"><div><p className="dash-eyebrow">A direction</p><h2>Start a goal.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="What are you saving for?"><input className="wallet-input" value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="A trip to the coast" maxLength={80} required /></Field>
                    <Field label="Target amount"><input className="wallet-input" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Target date" hint="Optional"><input className="wallet-input" type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(goalTarget) || !goalName.trim()}><Plus className="h-4 w-4" /> Create goal</button>
                </form>
                <div className="wallet-goal-grid">
                  {summary.goals.length === 0 ? (
                    <EmptyState icon={Target} title="No goals yet" copy="Small, regular amounts add up faster than you think." />
                  ) : (
                    summary.goals.map((goal) => (
                      <GoalCard
                        key={goal.id}
                        goal={goal}
                        busy={busy}
                        onContribute={async (amount) => { await run(() => contributeToGoal(goal.id, amount)); }}
                        onDelete={async () => { await run(() => deleteWalletGoal(goal.id)); }}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === "subscriptions" && (
              <div className="wallet-two-col">
                <form className="wallet-form" onSubmit={addSubscription}>
                  <div className="wallet-form-head"><div><p className="dash-eyebrow">The small drains</p><h2>Track subscriptions.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Name"><input className="wallet-input" value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Music, internet, gym…" maxLength={80} required /></Field>
                    <Field label="Amount"><input className="wallet-input" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Cycle">
                      <select className="wallet-input" value={subCycle} onChange={(e) => setSubCycle(e.target.value as "monthly" | "yearly")}>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </Field>
                    <Field label="Next charge" hint="Optional"><input className="wallet-input" type="date" value={subNext} onChange={(e) => setSubNext(e.target.value)} /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(subAmount) || !subName.trim()}><Plus className="h-4 w-4" /> Add subscription</button>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><p className="dash-eyebrow">Recurring</p><h2>What keeps leaving.</h2></div><span className="wallet-card-note">{formatZAR(summary.subscription_monthly_cents)}/mo</span></header>
                  {summary.subscriptions.length === 0 ? (
                    <EmptyState icon={Repeat} title="Nothing recurring yet" copy="Add the things that quietly leave every month." />
                  ) : (
                    <div className="wallet-sub-list">
                      {summary.subscriptions.map((sub) => (
                        <div className={`wallet-sub-row ${sub.active ? "" : "is-paused"}`} key={sub.id}>
                          <span className="wallet-sub-icon"><CreditCard className="h-4 w-4" /></span>
                          <div><strong>{sub.name}</strong><span>{sub.cycle} · {sub.next_charge_on ? `next ${formatShortDate(sub.next_charge_on)}` : "no date"}</span></div>
                          <strong>{formatZAR(sub.amount_cents)}</strong>
                          <button type="button" className={`wallet-pill-toggle ${sub.active ? "is-on" : ""}`} onClick={() => void run(() => updateWalletSubscription(sub.id, !sub.active))}>
                            {sub.active ? "Active" : "Paused"}
                          </button>
                          <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletSubscription(sub.id))} aria-label={`Delete ${sub.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === "bills" && (
              <div className="wallet-two-col">
                <form className="wallet-form" onSubmit={addBill}>
                  <div className="wallet-form-head"><div><p className="dash-eyebrow">Reminders</p><h2>What is coming.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Name"><input className="wallet-input" value={billName} onChange={(e) => setBillName(e.target.value)} placeholder="Electricity, rent, internet…" maxLength={80} required /></Field>
                    <Field label="Amount"><input className="wallet-input" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Due date"><input className="wallet-input" type="date" value={billDue} onChange={(e) => setBillDue(e.target.value)} required /></Field>
                    <Field label="Repeats">
                      <select className="wallet-input" value={billRepeat} onChange={(e) => setBillRepeat(e.target.value as "once" | "monthly" | "yearly")}>
                        <option value="once">Once</option>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(billAmount) || !billName.trim()}><Plus className="h-4 w-4" /> Add reminder</button>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><p className="dash-eyebrow">All bills</p><h2>Nothing slipping through.</h2></div><span className="wallet-card-note">{summary.upcoming_bills.length} upcoming</span></header>
                  {summary.bills.length === 0 ? (
                    <EmptyState icon={CalendarDays} title="No bills yet" copy="Add rent, electricity or anything with a due date." />
                  ) : (
                    <div className="wallet-bill-management">
                      {summary.bills.map((bill) => (
                        <div className={`wallet-bill-manage ${bill.paid ? "is-paid" : ""}`} key={bill.id}>
                          <span className="wallet-bill-date"><strong>{formatShortDate(bill.due_on).split(" ")[0]}</strong><small>{formatShortDate(bill.due_on).split(" ")[1]}</small></span>
                          <div><strong>{bill.name}</strong><span>{dueLabel(bill.due_on)} · {bill.repeat_rule}</span></div>
                          <strong>{formatZAR(bill.amount_cents)}</strong>
                          <button type="button" className={`wallet-pill-toggle ${bill.paid ? "is-on" : ""}`} onClick={() => void run(() => updateWalletBill(bill.id, !bill.paid))}>
                            {bill.paid ? "Paid" : "Mark paid"}
                          </button>
                          <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletBill(bill.id))} aria-label={`Delete ${bill.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            <p className="wallet-disclaimer"><ShieldCheck className="h-3.5 w-3.5" /> Engage Wallet is a personal budgeting tool. It does not connect to your bank or move money.</p>
          </>
        ) : (
          <div className="wallet-error">
            <Landmark className="h-6 w-6" />
            <h2>We could not open your wallet.</h2>
            <p>{error || "Try refreshing the page."}</p>
          </div>
        )}

        <footer className="dash-footer">
          <span>Engage / Wallet</span>
          <span>Your money, your business</span>
        </footer>
      </main>
    </div>
  );
}

export default Wallet;
