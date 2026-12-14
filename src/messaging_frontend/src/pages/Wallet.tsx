import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  BellRing,
  CalendarDays,
  Check,
  ChevronDown,
  CreditCard,
  Landmark,
  Plus,
  Repeat,
  Trash2,
  WalletCards,
  X,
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
  dueLabel,
  formatShortDate,
  formatZAR,
  parseZAR,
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

function Wallet() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [addKind, setAddKind] = useState<"bill" | "subscription">("bill");
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [billDialogOpen, setBillDialogOpen] = useState(false);

  const [budgetCategory, setBudgetCategory] = useState("");
  const [budgetAmount, setBudgetAmount] = useState("");

  const [subName, setSubName] = useState("");
  const [subAmount, setSubAmount] = useState("");
  const [subCycle, setSubCycle] = useState<"monthly" | "yearly">("monthly");
  const [subNext, setSubNext] = useState("");

  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billDue, setBillDue] = useState(today());
  const [billRepeat, setBillRepeat] = useState<"once" | "monthly" | "yearly">("monthly");

  const openTab = (next: Tab) => {
    setTab(next);
    setCollapsed(false);
  };

  const openBudgetDialog = () => {
    setError("");
    setBudgetCategory("");
    setBudgetAmount("");
    setBudgetDialogOpen(true);
  };

  const openBillDialog = (kind: "bill" | "subscription") => {
    setError("");
    setAddKind(kind);
    setBillDialogOpen(true);
  };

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
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addBudget = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(budgetAmount);
    if (!cents || !budgetCategory.trim()) return;
    void run(async () => {
      await saveWalletBudget({ category: budgetCategory.trim(), limit_cents: cents });
      setBudgetAmount("");
    }).then((saved) => {
      if (saved) setBudgetDialogOpen(false);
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
    }).then((saved) => {
      if (saved) setBillDialogOpen(false);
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
    }).then((saved) => {
      if (saved) setBillDialogOpen(false);
    });
  };

  const reminders = useMemo(() => (summary ? remindersFor(summary) : []), [summary]);
  const planned = summary?.budget_total_cents ?? 0;

  const panels: Record<Tab, React.ReactNode> | null = summary ? {
    overview: (
      <section className="wallet-card">
        {reminders.length === 0 ? (
          <EmptyState
            icon={BellRing}
            title="Nothing due soon"
            copy="Add a bill or subscription to see its due date here."
            action={<button type="button" className="wallet-text-button" onClick={() => openBillDialog("bill")}><Plus className="h-3.5 w-3.5" /> Add a bill</button>}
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
    ),
    budgets: (
      <section className="wallet-card">
        {summary.budgets.length === 0 ? (
          <EmptyState
            icon={WalletCards}
            title="No budget yet"
            copy="Choose a category and set its monthly limit."
            action={<button type="button" className="wallet-text-button" onClick={openBudgetDialog}><Plus className="h-3.5 w-3.5" /> Add a budget</button>}
          />
        ) : (
          <>
            <div className="wallet-budget-list">
              {summary.budgets.map((budget) => (
                <div className="wallet-budget-row" key={budget.id}>
                  <span className="wallet-budget-icon"><WalletCards className="h-4 w-4" /></span>
                  <div>
                    <strong>{budget.category}</strong>
                    <span>Monthly budget</span>
                  </div>
                  <strong>{formatZAR(budget.limit_cents)}</strong>
                  <button type="button" className="wallet-icon-button" onClick={() => void run(() => deleteWalletBudget(budget.id))} aria-label={`Delete ${budget.category} budget`}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
            <p className="wallet-budget-total">{formatZAR(planned)} total</p>
          </>
        )}
      </section>
    ),
    bills: (
      <section className="wallet-card">
        <header className="wallet-card-head is-meta"><span className="wallet-card-note">{summary.upcoming_bills.length} upcoming</span></header>
        {summary.bills.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No bills yet"
            copy="Add a bill to track its due date and payment status."
            action={<button type="button" className="wallet-text-button" onClick={() => openBillDialog("bill")}><Plus className="h-3.5 w-3.5" /> Add a bill</button>}
          />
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
    ),
    subscriptions: (
      <section className="wallet-card">
        {summary.subscriptions.length === 0 ? (
          <EmptyState
            icon={Repeat}
            title="No subscriptions yet"
            copy="Add a subscription to track its amount and next charge date."
            action={<button type="button" className="wallet-text-button" onClick={() => openBillDialog("subscription")}><Plus className="h-3.5 w-3.5" /> Add a subscription</button>}
          />
        ) : (
          <div className="wallet-sub-list">
            {summary.subscriptions.map((sub) => (
              <div className={`wallet-sub-row ${sub.active ? "" : "is-paused"}`} key={sub.id}>
                {sub.next_charge_on ? (
                  <span className="wallet-bill-date"><strong>{formatShortDate(sub.next_charge_on).split(" ")[0]}</strong><small>{formatShortDate(sub.next_charge_on).split(" ")[1]}</small></span>
                ) : (
                  <span className="wallet-sub-icon"><CreditCard className="h-4 w-4" /></span>
                )}
                <div><strong>{sub.name}</strong><span>{sub.next_charge_on ? `${dueLabel(sub.next_charge_on)} · ${sub.cycle}` : `${sub.cycle} · no date`}</span></div>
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
    ),
  } : null;

  return (
    <div className="wallet-page">
      <AppNav />
      <main className="wallet-shell">
        <header className="hub-page-heading">
          <h1>Wallet</h1>
          <div className="hub-page-actions">
            <button type="button" className="dash-customise" onClick={openBudgetDialog}><Plus className="h-4 w-4" /> Add a budget</button>
            <button type="button" className="dash-primary" onClick={() => openBillDialog("bill")}><CalendarDays className="h-4 w-4" /> Add a bill</button>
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
          <div className="wallet-sections">
            {TABS.map((entry) => {
              const isActive = tab === entry.id;
              const isOpen = isActive && !collapsed;
              return (
                <section className={`wallet-section ${isOpen ? "is-open" : ""}`} key={entry.id}>
                  <button
                    type="button"
                    className="wallet-section-toggle"
                    aria-expanded={isOpen}
                    aria-controls={`wallet-panel-${entry.id}`}
                    onClick={() => {
                      if (isActive) setCollapsed((value) => !value);
                      else openTab(entry.id);
                    }}
                  >
                    <span className="wallet-section-label">
                      <span className="wallet-section-icon"><entry.icon /></span>
                      {entry.label}
                    </span>
                    <ChevronDown className={isOpen ? "is-open" : ""} size={18} />
                  </button>
                  {isOpen && (
                    <div id={`wallet-panel-${entry.id}`} className="wallet-section-panel">
                      {panels?.[entry.id]}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="wallet-error">
            <Landmark className="h-6 w-6" />
            <h2>Unable to load wallet</h2>
            <p>{error || "Try refreshing the page."}</p>
          </div>
        )}

      </main>

      {budgetDialogOpen && (
        <div className="engage-modal-backdrop" role="presentation" onClick={() => setBudgetDialogOpen(false)}>
          <form
            className="engage-modal wallet-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-budget-dialog-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={addBudget}
          >
            <div className="engage-modal-head">
              <div>
                <h2 id="wallet-budget-dialog-title">Add a budget</h2>
              </div>
              <button type="button" onClick={() => setBudgetDialogOpen(false)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <p className="engage-modal-lede">Set a monthly spending limit for a category.</p>
            <div className="wallet-form-grid is-single wallet-dialog-grid">
              <Field label="Category">
                <input className="wallet-input" value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)} placeholder="e.g. Groceries" required />
              </Field>
              <Field label="Amount"><input className="wallet-input" value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
            </div>
            {error && <p className="wallet-dialog-error">{error}</p>}
            <div className="engage-modal-actions">
              <button type="button" className="dash-customise" onClick={() => setBudgetDialogOpen(false)}>Cancel</button>
              <button type="submit" className="dash-primary" disabled={busy || !parseZAR(budgetAmount) || !budgetCategory.trim()}>{busy ? "Saving…" : "Save budget"}</button>
            </div>
          </form>
        </div>
      )}

      {billDialogOpen && (
        <div className="engage-modal-backdrop" role="presentation" onClick={() => setBillDialogOpen(false)}>
          <form
            className="engage-modal wallet-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-bill-dialog-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={addKind === "bill" ? addBill : addSubscription}
          >
            <div className="engage-modal-head">
              <div>
                <h2 id="wallet-bill-dialog-title">{addKind === "bill" ? "Add a bill" : "Add a subscription"}</h2>
              </div>
              <button type="button" onClick={() => setBillDialogOpen(false)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <p className="engage-modal-lede">Enter the details and classify this as a bill or a subscription.</p>
            <div className="wallet-kind-toggle wallet-dialog-kind" role="group" aria-label="Classify as a bill or subscription">
              <button type="button" className={addKind === "bill" ? "is-active" : ""} aria-pressed={addKind === "bill"} onClick={() => setAddKind("bill")}>Bill</button>
              <button type="button" className={addKind === "subscription" ? "is-active" : ""} aria-pressed={addKind === "subscription"} onClick={() => setAddKind("subscription")}>Subscription</button>
            </div>
            <div className="wallet-form-grid is-single wallet-dialog-grid">
              {addKind === "bill" ? (
                <>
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
                </>
              ) : (
                <>
                  <Field label="Name"><input className="wallet-input" value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Music, internet, gym…" maxLength={80} required /></Field>
                  <Field label="Amount"><input className="wallet-input" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} placeholder="R 0" inputMode="decimal" required /></Field>
                  <Field label="Cycle">
                    <select className="wallet-input" value={subCycle} onChange={(e) => setSubCycle(e.target.value as "monthly" | "yearly")}>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                  </Field>
                  <Field label="Next charge"><input className="wallet-input" type="date" value={subNext} onChange={(e) => setSubNext(e.target.value)} /></Field>
                </>
              )}
            </div>
            {error && <p className="wallet-dialog-error">{error}</p>}
            <div className="engage-modal-actions">
              <button type="button" className="dash-customise" onClick={() => setBillDialogOpen(false)}>Cancel</button>
              <button
                type="submit"
                className="dash-primary"
                disabled={busy || (addKind === "bill" ? !parseZAR(billAmount) || !billName.trim() : !parseZAR(subAmount) || !subName.trim())}
              >
                {busy ? "Saving…" : addKind === "bill" ? "Add bill" : "Add subscription"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default Wallet;
