import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUp,
  Lightbulb,
  BellRing,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { NearbyPlaces } from "@/components/NearbyPlaces";
import { StatusStrip } from "@/components/StatusStrip";
import { EngageMark } from "@/components/EngageMark";
import { getDashboard } from "@/lib/api";
import type { DashboardData } from "@/lib/api";
import {
  dueLabel,
  formatShortDate,
  formatZAR,
  percent,
} from "@/lib/engage";

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={`dash-${id}`} className={`dash-section dash-${id}`}>
      <header className="dash-section-head">
        <div>
          <h2>{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await getDashboard();
      setData(result);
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

  const featuredCrew = data?.crews[0];
  const aux = data?.aux ?? null;

  const content = (id: string) => {
    if (!data) return null;
    if (id === "crews") {
      return (
        <Section id="crews" title={featuredCrew ? featuredCrew.name : "Your people."}>
          <div className="dash-crew-copy">
            <p>
              {featuredCrew?.description ||
                "Make plans, share experiences and do more together."}
            </p>
            <div className="dash-crew-actions">
              <Link
                className="dash-crew-button"
                to={featuredCrew ? `/crews/${featuredCrew.id}` : "/crews"}
              >
                {featuredCrew ? "Open crew" : "Create a crew"} <ArrowRight className="h-4 w-4" />
              </Link>
              {data.crews.length > 1 && (
                <Link className="dash-crew-all" to="/crews">
                  All {data.crews.length} crews
                </Link>
              )}
            </div>
            {featuredCrew && (
              <p className="dash-crew-count">
                {featuredCrew.member_count} {featuredCrew.member_count === 1 ? "person" : "people"}
              </p>
            )}
          </div>
          <div className="dash-crew-collage" aria-hidden="true">
            <span className="dash-collage-photo is-main"><img src="/crew-group.jpg" alt="" /></span>
          </div>
        </Section>
      );
    }
    if (id === "aux") {
      return (
        <section id="dash-aux" className="dash-section dash-aux">
          <div className="dash-auxsec">
            <div className="dash-auxsec-main">
              {featuredCrew && aux ? (
                <>
                  {aux.entry ? (
                    <>
                      <p className="dash-auxsec-song">{aux.entry.song_title}</p>
                      <p className="dash-auxsec-meta">
                        {aux.entry.artist ? `${aux.entry.artist} · ` : ""}
                        passed by {aux.entry.user_name}
                      </p>
                      <div className="dash-auxsec-reactions">
                        {aux.entry.reactions.map((reaction) => (
                          <span
                            key={reaction.emoji}
                            className={reaction.count > 0 ? "is-lit" : ""}
                          >
                            {reaction.emoji} {reaction.count}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="dash-auxsec-song">
                        {aux.is_my_turn
                          ? "The aux is yours."
                          : `${aux.turn_user_name ?? "Someone"} has the aux.`}
                      </p>
                      <p className="dash-auxsec-meta">
                        One song. One person. Every day.
                      </p>
                    </>
                  )}
                  <p className="dash-auxsec-count">
                    {aux.month_song_count} {aux.month_song_count === 1 ? "song" : "songs"} this month
                  </p>
                  <Link className="dash-auxsec-button" to={`/crews/${featuredCrew.id}?tab=home`}>
                    Open Pass the Aux <ArrowRight className="h-4 w-4" />
                  </Link>
                </>
              ) : (
                <>
                  <p className="dash-auxsec-song">Pass the aux with your crew.</p>
                  <p className="dash-auxsec-meta">
                    One person, one song, every day.
                  </p>
                  <Link className="dash-auxsec-button" to="/crews">
                    Create a crew <ArrowRight className="h-4 w-4" />
                  </Link>
                </>
              )}
            </div>
            <div className="dash-auxsec-week">
              <p className="dash-auxsec-week-head">This week</p>
              {featuredCrew && aux && aux.playlist.length > 0 ? (
                <div className="dash-auxsec-list">
                  {aux.playlist.slice(0, 4).map((entry) => (
                    <div key={entry.id} className="dash-auxsec-row">
                      <span className="dash-auxsec-date">
                        {formatShortDate(entry.for_date)}
                      </span>
                      <span className="dash-auxsec-row-copy">
                        <strong>{entry.song_title}</strong>
                        <small>{entry.artist || entry.user_name}</small>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="dash-auxsec-empty">No songs yet this week.</p>
              )}
            </div>
          </div>
        </section>
      );
    }
    if (id === "discover") {
      return (
        <Section
          id="discover"
          title="Around you."
          action={<Link className="dash-link" to="/discover">Explore all <ArrowRight className="h-3.5 w-3.5" /></Link>}
        >
          <NearbyPlaces limit={3} />
        </Section>
      );
    }
    if (id === "progress") {
      const planned = data.wallet.budget_total_cents;
      const committed =
        data.wallet.bills
          .filter((bill) => !bill.paid && bill.due_on.startsWith(data.wallet.month))
          .reduce((total, bill) => total + bill.amount_cents, 0) +
        data.wallet.subscription_monthly_cents;
      const committedPercent = planned ? percent(committed, planned) : 0;
      const upcomingStops = [
        ...data.wallet.bills
          .filter((bill) => !bill.paid)
          .map((bill) => ({
            name: bill.name,
            amount_cents: bill.amount_cents,
            date: bill.due_on,
            kind: "Bill",
          })),
        ...data.wallet.subscriptions
          .filter((subscription) => subscription.active && subscription.next_charge_on)
          .map((subscription) => ({
            name: subscription.name,
            amount_cents: subscription.amount_cents,
            date: subscription.next_charge_on as string,
            kind: "Subscription",
          })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      const nextStop = upcomingStops[0];
      const hasAnythingRegistered =
        data.wallet.bills.length > 0 || data.wallet.subscriptions.length > 0;
      return (
        <Section id="progress" title="The month so far.">
          <div className="dash-ledger">
            <div className="dash-ledger-figures">
              <div>
                <small>Budget planned</small>
                <strong>{planned ? formatZAR(planned) : "Not set"}</strong>
              </div>
              <div>
                <small>Committed this month</small>
                <strong>{formatZAR(committed)}</strong>
              </div>
              <div>
                <small>Left to plan</small>
                <strong>{planned ? formatZAR(planned - committed) : "Not set"}</strong>
              </div>
            </div>
            {planned > 0 && (
              <div className="dash-ledger-bar">
                <div>
                  <span>Committed against your budget</span>
                  <span>{committedPercent}%</span>
                </div>
                <div className="dash-ledger-track">
                  <span style={{ width: `${Math.min(100, committedPercent)}%` }} />
                </div>
              </div>
            )}
            <div className="dash-ledger-foot">
              <BellRing className="h-5 w-5" />
              <div>
                <strong>
                  {nextStop
                    ? `${nextStop.name} due ${dueLabel(nextStop.date)}`
                    : planned === 0
                      ? "Set your monthly budget."
                      : "Nothing due soon."}
                </strong>
                <small>
                  {nextStop
                    ? `${formatZAR(nextStop.amount_cents)} · ${nextStop.kind}`
                    : hasAnythingRegistered
                      ? "You are clear for now."
                      : "Register a bill or subscription and we will remind you here."}
                </small>
              </div>
              <Link className="dash-ledger-wallet" to="/wallet">
                Wallet <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Section>
      );
    }
    return null;
  };

  return (
    <div className="dash-page" id="top">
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
            <StatusStrip />

            <div className="dash-grid">
              {data.sections.filter((section) => section !== "explore").map((section) => (
                <div key={section} className={`dash-cell dash-cell-${section}`}>
                  {content(section)}
                </div>
              ))}
            </div>
          </>
        ) : null}
      </main>


      <footer className="landing-footer dash-footer">
        <div className="dash-footer-inner">
          <div className="dash-footer-top">
            <div className="landing-footer-brand">
              <Link to="/" className="landing-footer-logo" aria-label="Engage home">
                <span className="landing-footer-mark"><EngageMark /></span>
                <span>Engage</span>
              </Link>
              <Link to="/chat" className="landing-footer-cta">
                Open messages <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <nav className="landing-footer-col" aria-label="Engage">
              <p>Engage</p>
              <Link to="/dashboard">Dashboard</Link>
              <Link to="/crews">Crews</Link>
              <Link to="/chat">Messages</Link>
              <Link to="/discover">Discover</Link>
              <Link to="/wallet">Wallet</Link>
            </nav>

            <nav className="landing-footer-col" aria-label="Account">
              <p>Account</p>
              <Link to="/settings">Settings</Link>
              <Link to="/people">Find people</Link>
              <Link to="/settings">Privacy and blocking</Link>
              <a href="mailto:hello@engage.app">Contact us</a>
            </nav>
          </div>

          <div className="dash-footer-bottom">
            <div className="landing-footer-legal">
              <span>2026 © Engage</span>
              <span>Made for here.</span>
            </div>
            <a className="dash-footer-top-link" href="#top">
              Back to top <ArrowUp className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </footer>
      {error && data && (
        <div className="dash-toast" role="status">{error}<button type="button" onClick={() => setError("")}><X className="h-3.5 w-3.5" /></button></div>
      )}
    </div>
  );
}

export default Dashboard;
