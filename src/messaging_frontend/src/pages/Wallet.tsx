import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  Check,
  CreditCard,
  Landmark,
  Plus,
  Receipt,
  Repeat,
  ShieldCheck,
  Target,
  Trash2,
  WalletCards,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import {
  createWalletBill,
  createWalletSubscription,
  deleteWalletBill,
  deleteWalletBudget,
  deleteWalletSubscription,
  getWalletSummary,
  saveWalletBudget,
  updateWalletBill,
  updateWalletSubscription,
} from "@/lib/api";
import type { WalletBill, WalletSummary } from "@/lib/api";
import {
  WALLET_CATEGORIES,
  dueLabel,
  formatShortDate,
  formatZAR,
  parseZAR,
  percent,
} from "@/lib/engage";

type Tab = "overview" | "budgets" | "bills" | "subscriptions";

const TABS: Array<{ id: Tab; label: string; icon: typeof WalletCards }> = [
  { id: "overview", label: "Reminders", icon: BellRing },
  { id: "budgets", label: "Budget", icon: WalletCards },
  { id: "bills", label: "Bills", icon: CalendarDays },
  { id: "subscriptions", label: "Subscriptions", icon: Repeat },
];

type Reminder = {
  kind: "bill" | "subscription";
  id: string;
  name: string;
  amount_cents: number;
  date: string;
  bill?: WalletBill;
};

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

function remindersFor(summary: WalletSummary): Reminder[] {
  const reminders: Reminder[] = [];
  for (const bill of summary.bills) {
    if (!bill.paid) {
      reminders.push({
        kind: "bill",
        id: bill.id,
        name: bill.name,
        amount_cents: bill.amount_cents,
        date: bill.due_on,
        bill,
      });
    }
  }
  for (const subscription of summary.subscriptions) {
    if (subscription.active && subscription.next_charge_on) {
      reminders.push({
        kind: "subscription",
        id: subscription.id,
        name: subscription.name,
        amount_cents: subscription.amount_cents,
        date: subscription.next_charge_on,
      });
    }
  }
  return reminders.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

function committedThisMonth(summary: WalletSummary): number {
  const bills = summary.bills
    .filter((bill) => !bill.paid && bill.due_on.startsWith(summary.month))
    .reduce((total, bill) => total + bill.amount_cents, 0);
  return bills + summary.subscription_monthly_cents;
}

function Wallet() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");

  const [budgetCategory, setBudgetCategory] = useState("Food");
  const [budgetAmount, setBudgetAmount] = useState("");

  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subCycle, setSubCycle] = useState<"monthly" | "yearly">("monthly");
  const [subNext, setSubNext] = useState("");

  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDue, setBillDue] = useState(today());
  const [billRepeat, setBillRepeat] = useState<"once" | "monthly" | "yearly">("monthly");

  const refresh = async () => {
    setSummary(await getWalletSummary());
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

  const addBudget = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(budgetAmount);
    if (!cents) return;
    void run(async () => {
      await saveWalletBudget({ category: budgetCategory, limit_cents: cents });
      setBudgetAmount("");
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

  const reminders = useMemo(() => (summary ? remindersFor(summary) : []), [summary]);
  const committed = summary ? committedThisMonth(summary) : 0;
  const nextReminder = reminders[0];
  const planned = summary?.budget_total_cents ?? 0;
  const leftToPlan = planned - committed;
  const committedPercent = planned ? percent(committed, planned) : 0;
  const activeSubscriptions = summary?.subscriptions.filter((entry) => entry.active).length ?? 0;

  return (
    <div className="wallet-page">
      <AppNav />
      <main className="wallet-shell">
        <header className="hub-page-heading">
          <h1>Wallet</h1>
          <div className="hub-page-actions">
            <button type="button" className="dash-customise" onClick={() => setTab("budgets")}><Plus className="h-4 w-4" /> Set budget</button>
            <button type="button" className="dash-primary" onClick={() => setTab("bills")}><CalendarDays className="h-4 w-4" /> Add a bill</button>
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
                <span><WalletCards className="h-3.5 w-3.5" /> Budget planned</span>
                <strong>{formatZAR(planned)}</strong>
                <small>{planned ? summary.month_label : "set a budget to begin"}</small>
              </div>
              <div className="wallet-stat">
                <span><Receipt className="h-3.5 w-3.5" /> Committed this month</span>
                <strong>{formatZAR(committed)}</strong>
                <small>bills and subscriptions due</small>
              </div>
              <div className="wallet-stat">
                <span><Target className="h-3.5 w-3.5" /> Left to plan</span>
                <strong className={planned && leftToPlan < 0 ? "is-negative" : ""}>
                  {planned ? formatZAR(leftToPlan) : "Not set"}
                </strong>
                <small>{planned ? "budget minus committed" : "add a budget in the tab below"}</small>
              </div>
              <div className="wallet-stat">
                <span><CalendarDays className="h-3.5 w-3.5" /> Next due</span>
                <strong>{nextReminder ? formatShortDate(nextReminder.date) : "Nothing due"}</strong>
                <small>{nextReminder ? `${nextReminder.name} · ${formatZAR(nextReminder.amount_cents)}` : "register a bill to get reminders"}</small>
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
              <div className="wallet-two-col">
                <section className="wallet-card">
                  <header className="wallet-card-head">
                    <div>
                      <h2>Coming up.</h2>
                    </div>
                    <button type="button" className="wallet-card-link" onClick={() => setTab("bills")}>Manage bills <ArrowRight className="h-3.5 w-3.5" /></button>
                  </header>
                  {reminders.length === 0 ? (
                    <EmptyState
                      icon={BellRing}
                      title="Nothing due soon"
                      copy="Register a bill or a subscription and its due date will show up here as a reminder."
                      action={<button type="button" className="wallet-text-button" onClick={() => setTab("bills")}><Plus className="h-3.5 w-3.5" /> Register a bill</button>}
                    />
                  ) : (
                    <div className="wallet-bill-list">
                      {reminders.slice(0, 6).map((reminder) => (
                        <div className="wallet-bill-row" key={`${reminder.kind}-${reminder.id}`}>
                          <span className="wallet-bill-date"><strong>{formatShortDate(reminder.date).split(" ")[0]}</strong><small>{formatShortDate(reminder.date).split(" ")[1]}</small></span>
                          <div>
                            <p>{reminder.name}</p>
                            <span>{dueLabel(reminder.date)} · {reminder.kind === "bill" ? "Bill" : "Subscription"}</span>
                          </div>
                          <strong>{formatZAR(reminder.amount_cents)}</strong>
                          {reminder.kind === "bill" && reminder.bill && (
                            <button type="button" onClick={() => void run(() => updateWalletBill(reminder.bill!.id, true))} disabled={busy} aria-label={`Mark ${reminder.name} paid`}>
                              <Check className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="wallet-card">
                  <header className="wallet-card-head">
                    <div>
                      <h2>{summary.month_label}.</h2>
                    </div>
                    <button type="button" className="wallet-card-link" onClick={() => setTab("budgets")}>Edit budget <ArrowRight className="h-3.5 w-3.5" /></button>
                  </header>
                  {planned === 0 && summary.bills.length === 0 && activeSubscriptions === 0 ? (
                    <EmptyState
                      icon={WalletCards}
                      title="No plan yet"
                      copy="Set a monthly budget, then register the bills and subscriptions it has to cover."
                      action={<button type="button" className="wallet-text-button" onClick={() => setTab("budgets")}><Plus className="h-3.5 w-3.5" /> Set a budget</button>}
                    />
                  ) : (
                    <>
                      <div className="wallet-plan-rows">
                        <div><span>Budget planned</span><strong>{formatZAR(planned)}</strong></div>
                        <div><span>Committed this month</span><strong>{formatZAR(committed)}</strong></div>
                        <div><span>Left to plan</span><strong className={planned && leftToPlan < 0 ? "is-negative" : ""}>{planned ? formatZAR(leftToPlan) : "Not set"}</strong></div>
                        <div><span>Subscriptions per month</span><strong>{formatZAR(summary.subscription_monthly_cents)}</strong></div>
                      </div>
                      {planned > 0 && (
                        <div className="wallet-plan-track-wrap">
                          <div className="wallet-progress is-sage">
                            <span style={{ width: `${Math.min(100, committedPercent)}%` }} />
                          </div>
                          <small>{committedPercent}% of your budget is committed</small>
                        </div>
                      )}
                    </>
                  )}
                </section>
              </div>
            )}

            {tab === "budgets" && (
              <div className="wallet-two-col">
                <form className="wallet-form" onSubmit={addBudget}>
                  <div className="wallet-form-head"><div><h2>Set a budget.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Category">
                      <select className="wallet-input" value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)}>
                        {WALLET_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                      </select>
                    </Field>
                    <Field label="Planned amount"><input className="wallet-input" value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(budgetAmount)}><Plus className="h-4 w-4" /> Save budget</button>
                  <p className="wallet-form-note"><ShieldCheck className="h-3.5 w-3.5" /> Budgets are planned amounts. Bills and subscriptions you register count as committed against them.</p>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><h2>Planned for {summary.month_label}.</h2></div><span className="wallet-card-note">{formatZAR(planned)} total</span></header>
                  {summary.budgets.length === 0 ? (
                    <EmptyState icon={WalletCards} title="No budget yet" copy="Pick a category and plan what it gets this month." />
                  ) : (
                    <div className="wallet-budget-list">
                      {summary.budgets.map((budget) => (
                        <div className="wallet-budget-row" key={budget.id}>
                          <div className="wallet-budget-top">
                            <strong>{budget.category}</strong>
                            <span>{formatZAR(budget.limit_cents)} planned</span>
                            <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletBudget(budget.id))} aria-label={`Delete ${budget.category} budget`}><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === "subscriptions" && (
              <div className="wallet-two-col">
                <form className="wallet-form" onSubmit={addSubscription}>
                  <div className="wallet-form-head"><div><h2>Track subscriptions.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Name"><input className="wallet-input" value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Music, internet, gym…" maxLength={80} required /></Field>
                    <Field label="Amount"><input className="wallet-input" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Cycle">
                      <select className="wallet-input" value={subCycle} onChange={(e) => setSubCycle(e.target.value as "monthly" | "yearly")}>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </Field>
                    <Field label="Next charge" hint="We will remind you before this date"><input className="wallet-input" type="date" value={subNext} onChange={(e) => setSubNext(e.target.value)} /></Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(subAmount) || !subName.trim()}><Plus className="h-4 w-4" /> Add subscription</button>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><h2>What keeps leaving.</h2></div><span className="wallet-card-note">{formatZAR(summary.subscription_monthly_cents)}/mo</span></header>
                  {summary.subscriptions.length === 0 ? (
                    <EmptyState icon={Repeat} title="Nothing recurring yet" copy="Register the things that quietly leave every month and we will remind you before the next charge." />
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
                  <div className="wallet-form-head"><div><h2>We will remind you.</h2></div></div>
                  <div className="wallet-form-grid is-single">
                    <Field label="Name"><input className="wallet-input" value={billName} onChange={(e) => setBillName(e.target.value)} placeholder="Electricity, rent, internet…" maxLength={80} required /></Field>
                    <Field label="Amount"><input className="wallet-input" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                    <Field label="Due date" hint="It will appear in your reminders before this date"><input className="wallet-input" type="date" value={billDue} onChange={(e) => setBillDue(e.target.value)} required /></Field>
                    <Field label="Repeats">
                      <select className="wallet-input" value={billRepeat} onChange={(e) => setBillRepeat(e.target.value as "once" | "monthly" | "yearly")}>
                        <option value="once">Once</option>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </Field>
                  </div>
                  <button type="submit" className="wallet-submit" disabled={busy || !parseZAR(billAmount) || !billName.trim()}><Plus className="h-4 w-4" /> Register bill</button>
                </form>
                <section className="wallet-card">
                  <header className="wallet-card-head"><div><h2>Nothing slipping through.</h2></div><span className="wallet-card-note">{summary.upcoming_bills.length} upcoming</span></header>
                  {summary.bills.length === 0 ? (
                    <EmptyState icon={CalendarDays} title="No bills registered yet" copy="Add rent, electricity or anything with a due date. It will show up in your reminders." />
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

            <p className="wallet-disclaimer"><ShieldCheck className="h-3.5 w-3.5" /> Engage reminds you here and on your dashboard. It does not connect to your bank or move money.</p>
          </>
        ) : (
          <div className="wallet-error">
            <Landmark className="h-6 w-6" />
            <h2>We could not open your wallet.</h2>
            <p>{error || "Try refreshing the page."}</p>
          </div>
        )}

      </main>
    </div>
  );
}

export default Wallet;
