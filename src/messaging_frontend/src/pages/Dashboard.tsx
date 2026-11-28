import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  GraduationCap,
  Lightbulb,
  ListChecks,
  MapPin,
  MessageCircle,
  PiggyBank,
  Settings2,
  Sparkles,
  Target,
  Trophy,
  WalletCards,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { useAuth } from "@/context/AppContext";
import {
  getDashboard,
  saveItem,
  unsaveItem,
  updateDashboardSections,
} from "@/lib/api";
import type {
  DashboardData,
  DiscoveryItem,
  Opportunity,
  WalletBill,
} from "@/lib/api";
import {
  DISCOVERY_META,
  OPPORTUNITY_LABELS,
  dueLabel,
  formatShortDate,
  formatZAR,
  percent,
} from "@/lib/engage";

function Section({
  id,
  title,
  eyebrow,
  action,
  children,
}: {
  id: string;
  title: string;
  eyebrow: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`dash-section dash-${id}`}>
      <header className="dash-section-head">
        <div>
          <p className="dash-eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function BillRow({ bill }: { bill: WalletBill }) {
  const overdue = new Date(`${bill.due_on}T12:00:00`) < new Date();
  return (
    <div className="dash-day-row">
      <span className={`dash-date-badge ${overdue ? "is-overdue" : ""}`}>
        <strong>{formatShortDate(bill.due_on).split(" ")[0]}</strong>
        <small>{formatShortDate(bill.due_on).split(" ")[1]}</small>
      </span>
      <div className="dash-day-copy">
        <p>{bill.name}</p>
        <span>{dueLabel(bill.due_on)}</span>
      </div>
      <strong className="dash-day-amount">{formatZAR(bill.amount_cents)}</strong>
    </div>
  );
}

function DiscoveryMini({
  item,
  saved,
  onToggle,
}: {
  item: DiscoveryItem;
  saved: boolean;
  onToggle: () => void;
}) {
  const meta = DISCOVERY_META[item.category] ?? DISCOVERY_META.places;
  return (
    <article className="dash-discovery-row">
      <span className={`dash-emoji dash-tint-${meta.tint}`}>{item.emoji}</span>
      <div className="dash-discovery-copy">
        <span>{meta.label}{item.date ? ` · ${formatShortDate(item.date)}` : ""}</span>
        <h3>{item.title}</h3>
        <p><MapPin className="h-3 w-3" /> {item.city}</p>
      </div>
      <button
        type="button"
        className={`dash-save ${saved ? "is-saved" : ""}`}
        onClick={onToggle}
        aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
      >
        {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
      </button>
    </article>
  );
}

function OpportunityRow({
  item,
  saved,
  onToggle,
}: {
  item: Opportunity;
  saved: boolean;
  onToggle: () => void;
}) {
  const Icon =
    item.type === "bursary"
      ? GraduationCap
      : item.type === "job"
        ? BriefcaseBusiness
        : Target;
  return (
    <article className="dash-opportunity-row">
      <span className={`dash-opp-icon dash-opp-${item.type}`}><Icon className="h-4 w-4" /></span>
      <div className="dash-opportunity-copy">
        <div className="dash-opp-top">
          <span className={`dash-type dash-type-${item.type}`}>{OPPORTUNITY_LABELS[item.type] ?? item.type}</span>
          {item.closes_on && <span className="dash-opp-date"><Clock3 className="h-3 w-3" /> {formatShortDate(item.closes_on)}</span>}
        </div>
        <h3>{item.title}</h3>
        <p>{item.organisation} · {item.location}</p>
      </div>
      <div className="dash-opp-actions">
        <button
          type="button"
          className={`dash-save ${saved ? "is-saved" : ""}`}
          onClick={onToggle}
          aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
        >
          {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
        </button>
        {item.url && (
          <a href={item.url} target="_blank" rel="noreferrer" className="dash-open" aria-label={`Open ${item.title}`}>
            <ArrowUpRight className="h-4 w-4" />
          </a>
        )}
      </div>
    </article>
  );
}

function Dashboard() {
  const { currentUser } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [customising, setCustomising] = useState(false);
  const [draftSections, setDraftSections] = useState<string[]>([]);
  const [savingSections, setSavingSections] = useState(false);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [challengeDone, setChallengeDone] = useState(false);

  const challengeKey = useMemo(
    () => (data ? `engage_challenge_${data.date}` : ""),
    [data],
  );

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getDashboard();
      setData(result);
      setDraftSections(result.sections);
      setChallengeDone(
        Boolean(challengeKey && window.localStorage.getItem(challengeKey)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (challengeKey) {
      setChallengeDone(Boolean(window.localStorage.getItem(challengeKey)));
    }
  }, [challengeKey]);

  const toggleSave = async (item: DiscoveryItem | Opportunity, kind: "discovery" | "opportunity") => {
    if (!data) return;
    const isSaved = data.saved_ids.includes(item.id);
    try {
      if (isSaved) {
        await unsaveItem(item.id, kind);
      } else {
        await saveItem(item.id, kind);
      }
      const nextSavedIds = isSaved
        ? data.saved_ids.filter((id) => id !== item.id)
        : [...data.saved_ids, item.id];
      setData({
        ...data,
        saved_ids: nextSavedIds,
        progress: { ...data.progress, saved_count: nextSavedIds.length },
        discover: data.discover.map((entry) =>
          entry.id === item.id ? { ...entry, saved: !isSaved } : entry,
        ),
        opportunities: data.opportunities.map((entry) =>
          entry.id === item.id ? { ...entry, saved: !isSaved } : entry,
        ),
        explore: data.explore.map((entry) =>
          entry.id === item.id ? { ...entry, saved: !isSaved } : entry,
        ),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update saved items.");
    }
  };

  const saveSections = async () => {
    if (!data || draftSections.length === 0) return;
    setSavingSections(true);
    try {
      const result = await updateDashboardSections(draftSections);
      setData({ ...data, sections: result.sections });
      setCustomising(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your dashboard.");
    } finally {
      setSavingSections(false);
    }
  };

  const toggleChallenge = () => {
    if (!challengeKey) return;
    if (challengeDone) window.localStorage.removeItem(challengeKey);
    else window.localStorage.setItem(challengeKey, "1");
    setChallengeDone(!challengeDone);
  };

  const firstName = data?.first_name ?? currentUser?.display_name.split(/\s+/)[0] ?? "";
  const localHour = new Date().getHours();
  const localGreeting = localHour < 12 ? "Good morning" : localHour < 18 ? "Good afternoon" : "Good evening";
  const budgetPercent = data ? percent(data.progress.budget_spent_cents, data.progress.budget_total_cents) : 0;
  const goalPercent = data?.progress.active_goal
    ? percent(data.progress.active_goal.saved_cents, data.progress.active_goal.target_cents)
    : 0;

  const content = (id: string) => {
    if (!data) return null;
    if (id === "day") {
      return (
        <Section
          id="day"
          eyebrow="Your Day"
          title="A gentle look ahead."
          action={<Link className="dash-link" to="/wallet">Open wallet <ChevronRight className="h-3.5 w-3.5" /></Link>}
        >
          {data.day.bills.length === 0 && data.day.events.length === 0 ? (
            <div className="dash-empty">
              <CalendarDays className="h-6 w-6" />
              <p>Nothing pressing today. Add a bill or find something to look forward to.</p>
              <div className="dash-empty-actions">
                <Link to="/wallet">Add a bill</Link>
                <Link to="/discover">Find an event</Link>
              </div>
            </div>
          ) : (
            <div className="dash-day-list">
              {data.day.bills.map((bill) => <BillRow key={bill.id} bill={bill} />)}
              {data.day.events.slice(0, 2).map((event) => {
                const meta = DISCOVERY_META[event.category] ?? DISCOVERY_META.events;
                return (
                  <div className="dash-day-row" key={event.id}>
                    <span className={`dash-date-badge is-event dash-tint-${meta.tint}`}>
                      <strong>{formatShortDate(event.date).split(" ")[0]}</strong>
                      <small>{formatShortDate(event.date).split(" ")[1]}</small>
                    </span>
                    <div className="dash-day-copy">
                      <p>{event.title}</p>
                      <span>{event.city}{event.price ? ` · ${event.price}` : ""}</span>
                    </div>
                    <span className="dash-event-emoji">{event.emoji}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      );
    }
    if (id === "discover") {
      return (
        <Section
          id="discover"
          eyebrow="Discover"
          title="Worth leaving the house for."
          action={<Link className="dash-link" to="/discover">Explore all <ChevronRight className="h-3.5 w-3.5" /></Link>}
        >
          <div className="dash-list">
            {data.discover.map((item) => (
              <DiscoveryMini
                key={item.id}
                item={item}
                saved={data.saved_ids.includes(item.id)}
                onToggle={() => void toggleSave(item, "discovery")}
              />
            ))}
          </div>
        </Section>
      );
    }
    if (id === "opportunities") {
      return (
        <Section
          id="opportunities"
          eyebrow="Opportunities"
          title="Your next move."
          action={<Link className="dash-link" to="/discover?tab=opportunities">See all <ChevronRight className="h-3.5 w-3.5" /></Link>}
        >
          <div className="dash-list">
            {data.opportunities.map((item) => (
              <OpportunityRow
                key={item.id}
                item={item}
                saved={data.saved_ids.includes(item.id)}
                onToggle={() => void toggleSave(item, "opportunity")}
              />
            ))}
          </div>
        </Section>
      );
    }
    if (id === "entertainment") {
      return (
        <Section
          id="entertainment"
          eyebrow="Entertainment"
          title="A small daily detour."
        >
          <div className="dash-quiz">
            <div className="dash-quiz-top">
              <span><Sparkles className="h-3.5 w-3.5" /> Daily quiz · {data.quiz.category}</span>
              <span className="dash-quiz-count">1 question</span>
            </div>
            <h3>{data.quiz.question}</h3>
            <div className="dash-quiz-options">
              {data.quiz.options.map((option, index) => {
                const answered = quizChoice !== null;
                const isCorrect = index === data.quiz.answer;
                const isPicked = index === quizChoice;
                return (
                  <button
                    type="button"
                    key={option}
                    onClick={() => setQuizChoice(index)}
                    disabled={answered}
                    className={`dash-quiz-option ${answered && isCorrect ? "is-correct" : ""} ${answered && isPicked && !isCorrect ? "is-wrong" : ""}`}
                  >
                    <span>{String.fromCharCode(65 + index)}</span>
                    {option}
                    {answered && isCorrect && <Check className="ml-auto h-4 w-4" />}
                    {answered && isPicked && !isCorrect && <X className="ml-auto h-4 w-4" />}
                  </button>
                );
              })}
            </div>
            {quizChoice !== null && (
              <p className={`dash-quiz-note ${quizChoice === data.quiz.answer ? "is-correct" : "is-wrong"}`}>
                {quizChoice === data.quiz.answer ? "Correct. " : "Not quite. "}
                {data.quiz.explanation}
              </p>
            )}
          </div>

          <div className={`dash-challenge ${challengeDone ? "is-done" : ""}`}>
            <span className="dash-challenge-icon">{challengeDone ? <Check className="h-4 w-4" /> : <ListChecks className="h-4 w-4" />}</span>
            <div>
              <p>{data.challenge.title}</p>
              <span>{data.challenge.description}</span>
            </div>
            <button type="button" onClick={toggleChallenge}>
              {challengeDone ? "Done" : "Mark done"}
            </button>
          </div>
        </Section>
      );
    }
    if (id === "progress") {
      return (
        <Section
          id="progress"
          eyebrow="Your Progress"
          title="Small things, compounding."
          action={<Link className="dash-link" to="/wallet">Wallet <ChevronRight className="h-3.5 w-3.5" /></Link>}
        >
          <div className="dash-progress-grid">
            <div className="dash-progress-card">
              <div className="dash-progress-top">
                <span><WalletCards className="h-3.5 w-3.5" /> Monthly budget</span>
                <strong>{formatZAR(data.progress.budget_spent_cents)} <small>/ {formatZAR(data.progress.budget_total_cents)}</small></strong>
              </div>
              <div className="dash-progress-track"><span style={{ width: `${budgetPercent}%` }} /></div>
              <p>{data.progress.budget_total_cents ? `${budgetPercent}% used this month` : "No budget set yet"}</p>
            </div>
            <div className="dash-progress-card">
              <div className="dash-progress-top">
                <span><PiggyBank className="h-3.5 w-3.5" /> {data.progress.active_goal?.name ?? "Savings"}</span>
                <strong>{formatZAR(data.progress.active_goal?.saved_cents ?? data.progress.saved_cents)}</strong>
              </div>
              <div className="dash-progress-track is-clay"><span style={{ width: `${goalPercent}%` }} /></div>
              <p>{data.progress.active_goal ? `${goalPercent}% of ${formatZAR(data.progress.active_goal.target_cents)}` : "Start a savings goal"}</p>
            </div>
          </div>
          <div className="dash-achievements">
            <span className="dash-achievements-label"><Trophy className="h-3.5 w-3.5" /> Achievements</span>
            <div>
              {data.progress.achievements.map((achievement) => (
                <span className="dash-achievement" key={achievement}>{achievement}</span>
              ))}
            </div>
          </div>
          <div className="dash-saved-count">
            <BookmarkCheck className="h-4 w-4" />
            <span><strong>{data.progress.saved_count}</strong> discoveries saved for later</span>
            <Link to="/discover">Browse</Link>
          </div>
        </Section>
      );
    }
    if (id === "explore") {
      return (
        <Section
          id="explore"
          eyebrow="Explore"
          title="Places, tastes and independents."
          action={<Link className="dash-link" to="/discover">See more <ChevronRight className="h-3.5 w-3.5" /></Link>}
        >
          <div className="dash-explore-grid">
            {data.explore.map((item) => {
              const meta = DISCOVERY_META[item.category] ?? DISCOVERY_META.places;
              return (
                <a
                  key={item.id}
                  href={item.url ?? undefined}
                  target={item.url ? "_blank" : undefined}
                  rel={item.url ? "noreferrer" : undefined}
                  className={`dash-explore-tile dash-tint-${meta.tint}`}
                >
                  <span>{item.emoji}</span>
                  <strong>{item.title}</strong>
                  <small>{item.city}</small>
                </a>
              );
            })}
          </div>
        </Section>
      );
    }
    return null;
  };

  return (
    <div className="dash-page">
      <AppNav />
      <main className="dash-shell">
        {loading ? (
          <div className="dash-loading">
            <div className="dash-skeleton dash-skeleton-hero" />
            <div className="dash-skeleton-grid">
              <div className="dash-skeleton" />
              <div className="dash-skeleton" />
              <div className="dash-skeleton" />
            </div>
          </div>
        ) : error && !data ? (
          <div className="dash-error">
            <Lightbulb className="h-6 w-6" />
            <h1>We could not open your dashboard.</h1>
            <p>{error}</p>
            <button type="button" onClick={() => void loadDashboard()}>Try again</button>
          </div>
        ) : data ? (
          <>
            <section className="dash-hero">
              <div className="dash-hero-copy">
                <p className="dash-date"><CalendarDays className="h-3.5 w-3.5" /> {data.date_label}</p>
                <h1>{localGreeting}, <em>{firstName}.</em></h1>
                <p className="dash-hero-lede">
                  A little look at your day, a few things worth discovering, and one small step forward.
                </p>
              </div>
              <div className="dash-hero-actions">
                <button type="button" className="dash-customise" onClick={() => { setDraftSections(data.sections); setCustomising(true); }}>
                  <Settings2 className="h-4 w-4" /> Customise
                </button>
                <Link to="/chat" className="dash-primary"><MessageCircle className="h-4 w-4" /> Open messages</Link>
              </div>
            </section>

            <section className="dash-stats">
              <div className="dash-stat">
                <span><WalletCards className="h-3.5 w-3.5" /> Spent this month</span>
                <strong>{formatZAR(data.wallet.expense_cents)}</strong>
                <small>{data.wallet.month_label}</small>
              </div>
              <div className="dash-stat">
                <span><Target className="h-3.5 w-3.5" /> Budget left</span>
                <strong>{formatZAR(data.wallet.budget_left_cents)}</strong>
                <small>{data.wallet.budget_total_cents ? "across your categories" : "set a budget to begin"}</small>
              </div>
              <div className="dash-stat">
                <span><PiggyBank className="h-3.5 w-3.5" /> Saved so far</span>
                <strong>{formatZAR(data.progress.saved_cents)}</strong>
                <small>{data.wallet.goals.length} goals</small>
              </div>
              <div className="dash-stat">
                <span><BookmarkCheck className="h-3.5 w-3.5" /> Discoveries saved</span>
                <strong>{data.progress.saved_count}</strong>
                <small>places, events and ideas</small>
              </div>
            </section>

            <div className="dash-grid">
              {data.sections.map((section) => (
                <div key={section} className={`dash-cell dash-cell-${section}`}>
                  {content(section)}
                </div>
              ))}
            </div>

            <footer className="dash-footer">
              <span>Engage / Your day, your way</span>
              <span>Made for South Africa</span>
            </footer>
          </>
        ) : null}
      </main>

      {customising && data && (
        <div className="engage-modal-backdrop" role="presentation" onClick={() => setCustomising(false)}>
          <div className="engage-modal" role="dialog" aria-modal="true" aria-label="Customise dashboard" onClick={(event) => event.stopPropagation()}>
            <div className="engage-modal-head">
              <div>
                <p className="dash-eyebrow">Customise</p>
                <h2>Make this space yours.</h2>
              </div>
              <button type="button" onClick={() => setCustomising(false)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <p className="engage-modal-lede">Choose which sections show up on your dashboard.</p>
            <div className="engage-section-list">
              {data.available_sections.map((section) => {
                const checked = draftSections.includes(section.id);
                return (
                  <button
                    type="button"
                    key={section.id}
                    className={`engage-section-option ${checked ? "is-checked" : ""}`}
                    onClick={() =>
                      setDraftSections((current) =>
                        checked
                          ? current.filter((id) => id !== section.id)
                          : [...current, section.id],
                      )
                    }
                  >
                    <span className="engage-check">{checked && <Check className="h-3.5 w-3.5" />}</span>
                    <span>
                      <strong>{section.label}</strong>
                      <small>{section.description}</small>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="engage-modal-actions">
              <button type="button" className="dash-customise" onClick={() => setCustomising(false)}>Cancel</button>
              <button type="button" className="dash-primary" disabled={savingSections || draftSections.length === 0} onClick={() => void saveSections()}>
                {savingSections ? "Saving…" : "Save dashboard"}
              </button>
            </div>
          </div>
        </div>
      )}
      {error && data && (
        <div className="dash-toast" role="status">{error}<button type="button" onClick={() => setError("")}><X className="h-3.5 w-3.5" /></button></div>
      )}
    </div>
  );
}

export default Dashboard;
