import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  Disc3,
  ImagePlus,
  ListChecks,
  Music2,
  PiggyBank,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Vote,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import {
  addCrewBucketItem,
  addCrewMember,
  addCrewMilestone,
  addCrewPotEntry,
  addCrewReelItem,
  addCrewTradition,
  createCrewPlan,
  createCrewPoll,
  deleteCrewBucketItem,
  getCrew,
  getCrewAux,
  getCrewBucket,
  getCrewMilestones,
  getCrewPlans,
  getCrewPolls,
  getCrewPot,
  getCrewRecap,
  getCrewReel,
  getCrewTraditions,
  mediaUrl,
  reactCrewAux,
  rsvpCrewPlan,
  searchUsers,
  shareCrewAux,
  toggleCrewBucketItem,
  updateCrewPlan,
  uploadAttachment,
  voteCrewPoll,
} from "@/lib/api";
import type {
  AuxToday,
  CrewBucketItem,
  CrewDetail,
  CrewMilestone,
  CrewPlan,
  CrewPoll,
  CrewPotSummary,
  CrewRecap,
  CrewReelItem,
  CrewTradition,
  UserSearchResult,
} from "@/lib/api";
import {
  formatDate,
  formatShortDate,
  formatZAR,
  parseZAR,
} from "@/lib/engage";

type Tab = "home" | "plans" | "pot" | "reel" | "chat" | "recap" | "life";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "plans", label: "Plans" },
  { id: "pot", label: "Pot" },
  { id: "reel", label: "Reel" },
  { id: "chat", label: "Chat" },
  { id: "recap", label: "Recap" },
  { id: "life", label: "Crew life" },
];

function formatDateTime(value: string | null) {
  if (!value) return "Date to be decided";
  return new Date(value).toLocaleString("en-ZA", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, 1).toLocaleDateString("en-ZA", {
    month: "long",
    year: "numeric",
  });
}

function toDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function AuxCard({
  crewId,
  aux,
  onChange,
}: {
  crewId: string;
  aux: AuxToday | null;
  onChange: (next: AuxToday) => void;
}) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!aux) return null;

  const react = async (entryId: string, emoji: string) => {
    try {
      onChange(await reactCrewAux(crewId, entryId, emoji));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to react.");
    }
  };

  const share = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !url.trim()) {
      setError("A song title and a link are needed.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const next = await shareCrewAux(crewId, {
        song_title: title.trim(),
        artist: artist.trim(),
        url: url.trim(),
      });
      onChange(next);
      setTitle("");
      setArtist("");
      setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to pass the aux.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="crew-aux">
      <div className="crew-aux-head">
        <div>
          <p className="dash-eyebrow">Pass the Aux</p>
          <h2>One song a day.</h2>
        </div>
        <span className="crew-aux-meta">
          <Music2 className="h-3.5 w-3.5" />
          {aux.month_song_count} this month
        </span>
      </div>

      {aux.entry ? (
        <div className="aux-now">
          <div className="aux-now-art">
            {aux.entry.cover_url ? (
              <img src={aux.entry.cover_url} alt="" />
            ) : (
              <Disc3 className="h-10 w-10" />
            )}
          </div>
          <div className="aux-now-copy">
            <span className="aux-now-label">Today&apos;s aux · {formatDate(aux.entry.for_date)}</span>
            <h3>{aux.entry.song_title}</h3>
            <p>{aux.entry.artist || "Unknown artist"} · passed by {aux.entry.user_name}</p>
            <div className="aux-reactions">
              {aux.entry.reactions.map((reaction) => (
                <button
                  type="button"
                  key={reaction.emoji}
                  className={reaction.reacted_by_me ? "is-active" : ""}
                  onClick={() => void react(aux.entry!.id, reaction.emoji)}
                  aria-label={`React ${reaction.emoji}`}
                >
                  <span>{reaction.emoji}</span>
                  {reaction.count > 0 && <small>{reaction.count}</small>}
                </button>
              ))}
            </div>
            <a className="aux-open" href={aux.entry.url} target="_blank" rel="noreferrer">
              Play the song <Music2 className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      ) : aux.is_my_turn ? (
        <form className="aux-share" onSubmit={share}>
          <div className="aux-share-copy">
            <span className="aux-turn-badge">The aux is yours</span>
            <h3>What are we playing today?</h3>
            <p>Pick one song. The crew gets it for the whole day.</p>
          </div>
          <div className="aux-share-fields">
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Song title" maxLength={160} aria-label="Song title" />
            <input value={artist} onChange={(event) => setArtist(event.target.value)} placeholder="Artist" maxLength={160} aria-label="Artist" />
            <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Link to the song" maxLength={2000} aria-label="Song link" />
            <button type="submit" className="dash-primary" disabled={busy}>
              <Send className="h-4 w-4" /> {busy ? "Passing…" : "Pass the aux"}
            </button>
          </div>
          {error && <p className="crew-error">{error}</p>}
        </form>
      ) : (
        <div className="aux-waiting">
          <span className="aux-waiting-icon"><Music2 className="h-6 w-6" /></span>
          <div>
            <h3>{aux.turn_user_name ?? "Someone"} has the aux today.</h3>
            <p>One song, one turn. Check back tomorrow for yours.</p>
          </div>
        </div>
      )}

      {aux.playlist.length > 0 && (
        <div className="aux-playlist">
          <div className="aux-playlist-head">
            <span>This week</span>
            <small>{aux.playlist.length} songs</small>
          </div>
          <div className="aux-playlist-list">
            {aux.playlist.map((entry) => (
              <div key={entry.id} className="aux-playlist-row">
                <span className="aux-playlist-art">
                  {entry.cover_url ? <img src={entry.cover_url} alt="" /> : <Music2 className="h-3.5 w-3.5" />}
                </span>
                <div>
                  <strong>{entry.song_title}</strong>
                  <small>{entry.artist || entry.user_name}</small>
                </div>
                <span className="aux-playlist-day">{formatShortDate(entry.for_date)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {aux.month_playlist.length > 0 && (
        <details className="aux-month">
          <summary>
            <span><Sparkles className="h-3.5 w-3.5" /> Soundtrack of us</span>
            <small>{aux.month_playlist.length} {aux.month_playlist.length === 1 ? "song" : "songs"}</small>
          </summary>
          {aux.month_artists.length > 0 && <p className="aux-month-artists">{aux.month_artists.join(" · ")}</p>}
          <div className="aux-playlist-list">
            {aux.month_playlist.map((entry) => (
              <div key={entry.id} className="aux-playlist-row">
                <span className="aux-playlist-art">
                  {entry.cover_url ? <img src={entry.cover_url} alt="" /> : <Music2 className="h-3.5 w-3.5" />}
                </span>
                <div>
                  <strong>{entry.song_title}</strong>
                  <small>{entry.artist || entry.user_name}</small>
                </div>
                <span className="aux-playlist-day">{formatShortDate(entry.for_date)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      {error && !aux.is_my_turn && <p className="crew-error">{error}</p>}
    </section>
  );
}

function InviteDialog({
  crewId,
  existingIds,
  onClose,
  onUpdated,
}: {
  crewId: string;
  existingIds: string[];
  onClose: () => void;
  onUpdated: (crew: CrewDetail) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      try {
        const page = await searchUsers(term, 1, 8);
        if (!cancelled) setResults(page.items.filter((item) => !existingIds.includes(item.id)));
      } catch {
        if (!cancelled) setResults([]);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, existingIds]);

  const invite = async (userId: string) => {
    setBusy(true);
    setError("");
    try {
      onUpdated(await addCrewMember(crewId, userId));
      setQuery("");
      setResults([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this person.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="engage-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="engage-modal crew-dialog" role="dialog" aria-modal="true" aria-label="Invite someone" onClick={(event) => event.stopPropagation()}>
        <div className="engage-modal-head">
          <div><p className="dash-eyebrow">Crew</p><h2>Add someone.</h2></div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <label className="crew-search">
          <Users className="h-4 w-4" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or username" autoFocus />
        </label>
        <div className="crew-search-results">
          {results.map((person) => (
            <button type="button" key={person.id} disabled={busy} onClick={() => void invite(person.id)}>
              <span className="crew-result-avatar">
                {person.avatar_url ? <img src={mediaUrl(person.avatar_url) ?? undefined} alt="" /> : person.display_name.charAt(0)}
              </span>
              <span><strong>{person.display_name}</strong><small>@{person.username}</small></span>
              <Plus className="h-3.5 w-3.5" />
            </button>
          ))}
          {query.trim().length >= 2 && results.length === 0 && <p className="crew-muted">No one found yet.</p>}
        </div>
        {error && <p className="crew-error">{error}</p>}
      </div>
    </div>
  );
}

function CrewDetailPage() {
  const { crewId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "home";

  const [crew, setCrew] = useState<CrewDetail | null>(null);
  const [aux, setAux] = useState<AuxToday | null>(null);
  const [plans, setPlans] = useState<CrewPlan[]>([]);
  const [pot, setPot] = useState<CrewPotSummary | null>(null);
  const [reel, setReel] = useState<CrewReelItem[]>([]);
  const [bucket, setBucket] = useState<CrewBucketItem[]>([]);
  const [polls, setPolls] = useState<CrewPoll[]>([]);
  const [milestones, setMilestones] = useState<CrewMilestone[]>([]);
  const [traditions, setTraditions] = useState<CrewTradition[]>([]);
  const [recap, setRecap] = useState<CrewRecap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    getCrew(crewId)
      .then(async (detail) => {
        if (cancelled) return;
        setCrew(detail);
        const results = await Promise.allSettled([
          getCrewAux(crewId),
          getCrewPlans(crewId),
          getCrewPot(crewId),
          getCrewReel(crewId),
          getCrewBucket(crewId),
          getCrewPolls(crewId),
          getCrewMilestones(crewId),
          getCrewTraditions(crewId),
          getCrewRecap(crewId),
        ]);
        if (cancelled) return;
        const [auxResult, plansResult, potResult, reelResult, bucketResult, pollsResult, milestonesResult, traditionsResult, recapResult] = results;
        if (auxResult.status === "fulfilled") setAux(auxResult.value);
        if (plansResult.status === "fulfilled") setPlans(plansResult.value);
        if (potResult.status === "fulfilled") setPot(potResult.value);
        if (reelResult.status === "fulfilled") setReel(reelResult.value);
        if (bucketResult.status === "fulfilled") setBucket(bucketResult.value);
        if (pollsResult.status === "fulfilled") setPolls(pollsResult.value);
        if (milestonesResult.status === "fulfilled") setMilestones(milestonesResult.value);
        if (traditionsResult.status === "fulfilled") setTraditions(traditionsResult.value);
        if (recapResult.status === "fulfilled") setRecap(recapResult.value);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to open this crew.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [crewId]);

  const setTab = (next: Tab) => {
    const copy = new URLSearchParams(params);
    if (next === "home") copy.delete("tab");
    else copy.set("tab", next);
    setParams(copy, { replace: true });
  };

  const memberIds = useMemo(() => crew?.members.map((member) => member.id) ?? [], [crew]);

  if (loading) {
    return (
      <div className="crews-page">
        <AppNav />
        <main className="crews-shell">
          <div className="crews-skeleton crews-skeleton-hero" />
          <div className="crews-grid"><div className="crews-skeleton" /><div className="crews-skeleton" /></div>
        </main>
      </div>
    );
  }

  if (error || !crew) {
    return (
      <div className="crews-page">
        <AppNav />
        <main className="crews-shell">
          <div className="crews-empty">
            <Users className="h-7 w-7" />
            <h3>We could not open this crew.</h3>
            <p>{error || "It may have been removed."}</p>
            <Link className="dash-primary" to="/crews"><ChevronLeft className="h-4 w-4" /> Back to crews</Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="crews-page">
      <AppNav />
      <main className="crews-shell crew-detail-shell">
        <Link to="/crews" className="crew-back"><ChevronLeft className="h-3.5 w-3.5" /> All crews</Link>

        <header className={`crew-header dash-tint-${crew.color}`}>
          <span className="crew-header-emoji">{crew.emoji}</span>
          <div className="crew-header-copy">
            <p className="dash-eyebrow">Crew / {crew.member_count} people</p>
            <h1>{crew.name}</h1>
            <p>{crew.description ?? "A private space for your people."}</p>
          </div>
          <div className="crew-header-actions">
            {crew.role === "owner" && (
              <button type="button" className="dash-customise" onClick={() => setInviting(true)}>
                <Plus className="h-4 w-4" /> Invite
              </button>
            )}
            {crew.conversation_id && (
              <Link className="dash-primary" to={`/chat?c=${crew.conversation_id}`}>
                <Send className="h-4 w-4" /> Crew chat
              </Link>
            )}
          </div>
        </header>

        <nav className="crew-tabs" aria-label="Crew sections">
          {TABS.map((entry) => (
            <button type="button" key={entry.id} className={tab === entry.id ? "is-active" : ""} onClick={() => setTab(entry.id)}>
              {entry.label}
            </button>
          ))}
        </nav>

        {tab === "home" && (
          <div className="crew-home">
            <AuxCard crewId={crewId} aux={aux} onChange={setAux} />
            <div className="crew-home-side">
              <section className="crew-panel">
                <div className="crew-panel-head"><div><p className="dash-eyebrow">The crew</p><h2>Who is here.</h2></div><span>{crew.member_count}</span></div>
                <div className="crew-members">
                  {crew.members.map((member) => (
                    <div key={member.id} className="crew-member">
                      <span className="crew-member-avatar">
                        {member.avatar_url ? <img src={mediaUrl(member.avatar_url) ?? undefined} alt="" /> : member.display_name.charAt(0)}
                      </span>
                      <div><strong>{member.display_name}</strong><small>@{member.username}</small></div>
                      {member.role === "owner" && <span className="crew-owner">Lead</span>}
                    </div>
                  ))}
                </div>
              </section>

              {recap && (
                <section className="crew-panel crew-recap-mini">
                  <div className="crew-panel-head"><div><p className="dash-eyebrow">Recap</p><h2>{formatMonth(recap.month)}</h2></div><Trophy className="h-4 w-4" /></div>
                  <div className="crew-recap-mini-grid">
                    <div><strong>{recap.aux_songs}</strong><span>aux songs</span></div>
                    <div><strong>{recap.plans}</strong><span>plans</span></div>
                    <div><strong>{formatZAR(recap.pot_contributions_cents)}</strong><span>into the pot</span></div>
                    <div><strong>{recap.milestones}</strong><span>milestones</span></div>
                  </div>
                  <button type="button" className="crew-link-button" onClick={() => setTab("life")}>See the full recap</button>
                </section>
              )}
            </div>
          </div>
        )}

        {tab === "plans" && <PlansTab crewId={crewId} plans={plans} setPlans={setPlans} />}
        {tab === "pot" && <PotTab crewId={crewId} pot={pot} setPot={setPot} />}
        {tab === "reel" && <ReelTab crewId={crewId} reel={reel} setReel={setReel} />}
        {tab === "chat" && (
          <section className="crew-panel crew-chat-panel">
            <span className="crew-chat-icon"><Send className="h-7 w-7" /></span>
            <h2>The crew chat lives here.</h2>
            <p>Messages, replies, photos and reactions stay in the same conversation as the rest of your crew.</p>
            {crew.conversation_id ? (
              <Link className="dash-primary" to={`/chat?c=${crew.conversation_id}`}><Send className="h-4 w-4" /> Open crew chat</Link>
            ) : (
              <p className="crew-muted">This crew does not have a chat yet.</p>
            )}
            <div className="crew-chat-people">
              {crew.members.map((member) => (
                <span key={member.id} className="crew-chat-person">
                  {member.avatar_url ? <img src={mediaUrl(member.avatar_url) ?? undefined} alt="" /> : member.display_name.charAt(0)}
                  {member.display_name.split(" ")[0]}
                </span>
              ))}
            </div>
          </section>
        )}
        {tab === "recap" && <RecapTab recap={recap} />}
        {tab === "life" && (
          <LifeTab
            crewId={crewId}
            bucket={bucket}
            setBucket={setBucket}
            polls={polls}
            setPolls={setPolls}
            milestones={milestones}
            setMilestones={setMilestones}
            traditions={traditions}
            setTraditions={setTraditions}
          />
        )}
      </main>

      {inviting && (
        <InviteDialog
          crewId={crewId}
          existingIds={memberIds}
          onClose={() => setInviting(false)}
          onUpdated={(next) => {
            setCrew(next);
            setInviting(false);
          }}
        />
      )}
    </div>
  );
}

function PlansTab({
  crewId,
  plans,
  setPlans,
}: {
  crewId: string;
  plans: CrewPlan[];
  setPlans: (next: CrewPlan[]) => void;
}) {
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError("");
    try {
      const plan = await createCrewPlan(crewId, {
        title: title.trim(),
        description: description.trim() || null,
        location: location.trim() || null,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        status: startsAt ? "confirmed" : "idea",
      });
      setPlans([plan, ...plans]);
      setTitle("");
      setLocation("");
      setStartsAt("");
      setDescription("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this plan.");
    } finally {
      setBusy(false);
    }
  };

  const rsvp = async (plan: CrewPlan, status: "going" | "maybe" | "out") => {
    try {
      const next = await rsvpCrewPlan(crewId, plan.id, status);
      setPlans(plans.map((item) => item.id === plan.id ? next : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update your RSVP.");
    }
  };

  const toggleDone = async (plan: CrewPlan) => {
    try {
      const next = await updateCrewPlan(crewId, plan.id, { status: plan.status === "done" ? "confirmed" : "done" });
      setPlans(plans.map((item) => item.id === plan.id ? next : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this plan.");
    }
  };

  return (
    <div className="crew-two-col">
      <section className="crew-panel">
        <div className="crew-panel-head"><div><p className="dash-eyebrow">Plans</p><h2>Make it real.</h2></div><CalendarDays className="h-4 w-4" /></div>
        <form className="crew-form" onSubmit={create}>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What is the plan?" maxLength={120} />
          <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Where?" maxLength={160} />
          <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} aria-label="When" />
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Anything the crew should know" rows={2} maxLength={2000} />
          <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Adding…" : "Add plan"}</button>
        </form>
        {error && <p className="crew-error">{error}</p>}
      </section>

      <section className="crew-panel">
        <div className="crew-panel-head"><div><p className="dash-eyebrow">The plan</p><h2>Coming up.</h2></div><span>{plans.length}</span></div>
        {plans.length === 0 ? (
          <p className="crew-muted">No plans yet. Add the first one.</p>
        ) : (
          <div className="crew-list">
            {plans.map((plan) => (
              <article key={plan.id} className={`crew-plan ${plan.status === "done" ? "is-done" : ""}`}>
                <div className="crew-plan-top">
                  <span className={`crew-status crew-status-${plan.status}`}>{plan.status}</span>
                  <span className="crew-plan-date">{formatDateTime(plan.starts_at)}</span>
                </div>
                <h3>{plan.title}</h3>
                {plan.location && <p className="crew-plan-loc">{plan.location}</p>}
                {plan.description && <p className="crew-plan-desc">{plan.description}</p>}
                <div className="crew-plan-foot">
                  <div className="crew-rsvp">
                    {(["going", "maybe", "out"] as const).map((status) => (
                      <button type="button" key={status} className={plan.my_status === status ? "is-active" : ""} onClick={() => void rsvp(plan, status)}>
                        {status === "going" ? <Check className="h-3 w-3" /> : null}
                        {status}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="crew-link-button" onClick={() => void toggleDone(plan)}>
                    {plan.status === "done" ? "Reopen" : "Mark done"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function PotTab({
  crewId,
  pot,
  setPot,
}: {
  crewId: string;
  pot: CrewPotSummary | null;
  setPot: (next: CrewPotSummary) => void;
}) {
  const [kind, setKind] = useState<"contribution" | "expense">("contribution");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const cents = parseZAR(amount);
    if (!cents) {
      setError("Add an amount.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      setPot(await addCrewPotEntry(crewId, { kind, amount_cents: cents, note: note.trim() }));
      setAmount("");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update the pot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crew-two-col">
      <section className="crew-panel">
        <div className="crew-panel-head"><div><p className="dash-eyebrow">The Pot</p><h2>Money, clearly kept.</h2></div><PiggyBank className="h-4 w-4" /></div>
        {pot && (
          <div className="pot-summary">
            <div className="pot-balance"><span>Balance</span><strong>{formatZAR(pot.balance_cents)}</strong></div>
            <div className="pot-split">
              <div><span>In</span><strong>{formatZAR(pot.contributions_total_cents)}</strong></div>
              <div><span>Out</span><strong>{formatZAR(pot.expenses_total_cents)}</strong></div>
            </div>
          </div>
        )}
        <form className="crew-form" onSubmit={add}>
          <div className="crew-segmented">
            <button type="button" className={kind === "contribution" ? "is-active" : ""} onClick={() => setKind("contribution")}>Contribution</button>
            <button type="button" className={kind === "expense" ? "is-active" : ""} onClick={() => setKind("expense")}>Expense</button>
          </div>
          <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="R250" aria-label="Amount" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="What is it for?" maxLength={160} />
          <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Adding…" : `Add ${kind}`}</button>
        </form>
        {error && <p className="crew-error">{error}</p>}
      </section>

      <section className="crew-panel">
        <div className="crew-panel-head"><div><p className="dash-eyebrow">History</p><h2>Every cent, visible.</h2></div><span>{pot?.entries.length ?? 0}</span></div>
        {!pot || pot.entries.length === 0 ? (
          <p className="crew-muted">The pot is empty. Add the first contribution.</p>
        ) : (
          <div className="crew-list">
            {pot.entries.map((entry) => (
              <div key={entry.id} className="pot-row">
                <span className={`pot-row-icon pot-row-${entry.kind}`}>{entry.kind === "contribution" ? "+" : "−"}</span>
                <div><strong>{entry.note || (entry.kind === "contribution" ? "Contribution" : "Expense")}</strong><small>{entry.display_name} · {formatDate(entry.occurred_on)}</small></div>
                <span className={`pot-row-amount pot-row-${entry.kind}`}>{entry.kind === "contribution" ? "+" : "−"}{formatZAR(entry.amount_cents)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ReelTab({
  crewId,
  reel,
  setReel,
}: {
  crewId: string;
  reel: CrewReelItem[];
  setReel: (next: CrewReelItem[]) => void;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const post = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() && !file) {
      setError("Add a note or a photo.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let attachmentId: string | null = null;
      if (file) {
        const attachment = await uploadAttachment(file);
        attachmentId = attachment.id;
      }
      const item = await addCrewReelItem(crewId, { text: text.trim() || null, attachment_id: attachmentId });
      setReel([item, ...reel]);
      setText("");
      setFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add to the reel.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crew-reel">
      <section className="crew-panel">
        <div className="crew-panel-head"><div><p className="dash-eyebrow">Reel</p><h2>Keep the good ones.</h2></div><ImagePlus className="h-4 w-4" /></div>
        <form className="crew-form" onSubmit={post}>
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="A moment worth remembering…" rows={3} maxLength={1000} />
          <label className="crew-file">
            <ImagePlus className="h-4 w-4" />
            {file ? file.name : "Add a photo"}
            <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Adding…" : "Add to reel"}</button>
        </form>
        {error && <p className="crew-error">{error}</p>}
      </section>

      {reel.length === 0 ? (
        <div className="crews-empty"><ImagePlus className="h-7 w-7" /><h3>The reel is waiting.</h3><p>Add the first photo or note from your crew.</p></div>
      ) : (
        <div className="crew-reel-grid">
          {reel.map((item) => (
            <article key={item.id} className="reel-card">
              {item.attachment_url && <img src={mediaUrl(item.attachment_url) ?? undefined} alt="" />}
              <div className="reel-card-body">
                {item.text && <p>{item.text}</p>}
                <span>{item.display_name} · {formatDate(item.created_at)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function RecapTab({ recap }: { recap: CrewRecap | null }) {
  if (!recap) {
    return <div className="crews-empty"><Trophy className="h-7 w-7" /><h3>No recap yet.</h3><p>Once the crew has a few plans, songs and moments, the month will show up here.</p></div>;
  }
  const topArtists = recap.top_artists;
  return (
    <section className="crew-panel crew-recap">
      <div className="crew-panel-head">
        <div><p className="dash-eyebrow">Recap</p><h2>{formatMonth(recap.month)} in review.</h2></div>
        <Trophy className="h-4 w-4" />
      </div>
      <div className="crew-recap-grid">
        <div><strong>{recap.plans}</strong><span>plans made</span></div>
        <div><strong>{recap.completed_plans}</strong><span>plans done</span></div>
        <div><strong>{recap.aux_songs}</strong><span>aux songs</span></div>
        <div><strong>{formatZAR(recap.pot_contributions_cents)}</strong><span>into the pot</span></div>
        <div><strong>{recap.reel_items}</strong><span>reel moments</span></div>
        <div><strong>{recap.milestones}</strong><span>milestones</span></div>
      </div>
      {topArtists.length > 0 && <p className="aux-soundtrack"><Sparkles className="h-3.5 w-3.5" /> Soundtrack of us: {topArtists.join(" · ")}</p>}
      <p className="crew-muted crew-recap-note">
        {recap.member_count} people, {recap.traditions} traditions, and one month of the small things that make a crew.
      </p>
    </section>
  );
}

function LifeTab({
  crewId,
  bucket,
  setBucket,
  polls,
  setPolls,
  milestones,
  setMilestones,
  traditions,
  setTraditions,
}: {
  crewId: string;
  bucket: CrewBucketItem[];
  setBucket: (next: CrewBucketItem[]) => void;
  polls: CrewPoll[];
  setPolls: (next: CrewPoll[]) => void;
  milestones: CrewMilestone[];
  setMilestones: (next: CrewMilestone[]) => void;
  traditions: CrewTradition[];
  setTraditions: (next: CrewTradition[]) => void;
}) {
  const [bucketTitle, setBucketTitle] = useState("");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", "", ""]);
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneNote, setMilestoneNote] = useState("");
  const [milestoneDate, setMilestoneDate] = useState("");
  const [traditionTitle, setTraditionTitle] = useState("");
  const [traditionCadence, setTraditionCadence] = useState("Weekly");
  const [traditionNext, setTraditionNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const addBucket = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bucketTitle.trim()) return;
    try {
      const item = await addCrewBucketItem(crewId, bucketTitle.trim());
      setBucket([item, ...bucket]);
      setBucketTitle("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this.");
    }
  };

  const toggleBucket = async (item: CrewBucketItem) => {
    try {
      const next = await toggleCrewBucketItem(crewId, item.id);
      setBucket(bucket.map((entry) => entry.id === item.id ? next : entry));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this.");
    }
  };

  const removeBucket = async (item: CrewBucketItem) => {
    try {
      await deleteCrewBucketItem(crewId, item.id);
      setBucket(bucket.filter((entry) => entry.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove this.");
    }
  };

  const addPoll = async (event: React.FormEvent) => {
    event.preventDefault();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean);
    if (!pollQuestion.trim() || options.length < 2) {
      setError("Add a question and at least two options.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const poll = await createCrewPoll(crewId, pollQuestion.trim(), options);
      setPolls([poll, ...polls]);
      setPollQuestion("");
      setPollOptions(["", "", ""]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create the poll.");
    } finally {
      setBusy(false);
    }
  };

  const vote = async (poll: CrewPoll, index: number) => {
    try {
      const next = await voteCrewPoll(crewId, poll.id, index);
      setPolls(polls.map((entry) => entry.id === poll.id ? next : entry));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to vote.");
    }
  };

  const addMilestone = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!milestoneTitle.trim()) return;
    try {
      const item = await addCrewMilestone(crewId, {
        title: milestoneTitle.trim(),
        note: milestoneNote.trim() || null,
        achieved_on: milestoneDate || null,
      });
      setMilestones([item, ...milestones]);
      setMilestoneTitle("");
      setMilestoneNote("");
      setMilestoneDate("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this milestone.");
    }
  };

  const addTradition = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!traditionTitle.trim()) return;
    try {
      const item = await addCrewTradition(crewId, {
        title: traditionTitle.trim(),
        cadence: traditionCadence,
        next_on: traditionNext || null,
      });
      setTraditions([item, ...traditions]);
      setTraditionTitle("");
      setTraditionNext("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this tradition.");
    }
  };

  return (
    <div className="crew-life">
      <div className="crew-two-col">
        <section className="crew-panel">
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Bucket list</p><h2>Things to do together.</h2></div><ListChecks className="h-4 w-4" /></div>
          <form className="crew-inline-form" onSubmit={addBucket}>
            <input value={bucketTitle} onChange={(event) => setBucketTitle(event.target.value)} placeholder="Weekend in the berg" maxLength={160} />
            <button type="submit" className="dash-primary"><Plus className="h-4 w-4" /></button>
          </form>
          <div className="crew-list">
            {bucket.map((item) => (
              <div key={item.id} className={`bucket-row ${item.done ? "is-done" : ""}`}>
                <button type="button" className="bucket-check" onClick={() => void toggleBucket(item)} aria-label={item.done ? "Mark as not done" : "Mark as done"}>
                  {item.done && <Check className="h-3 w-3" />}
                </button>
                <span>{item.title}</span>
                <button type="button" className="crew-icon-button" onClick={() => void removeBucket(item)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            {bucket.length === 0 && <p className="crew-muted">Nothing on the list yet.</p>}
          </div>
        </section>

        <section className="crew-panel">
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Polls</p><h2>Decide together.</h2></div><Vote className="h-4 w-4" /></div>
          <form className="crew-form" onSubmit={addPoll}>
            <input value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="Where should we go next?" maxLength={160} />
            {pollOptions.map((option, index) => (
              <input key={index} value={option} onChange={(event) => setPollOptions((current) => current.map((value, position) => position === index ? event.target.value : value))} placeholder={`Option ${index + 1}`} maxLength={100} />
            ))}
            <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Creating…" : "Create poll"}</button>
          </form>
          <div className="crew-list">
            {polls.map((poll) => (
              <article key={poll.id} className="poll-card">
                <h3>{poll.question}</h3>
                <div className="poll-options">
                  {poll.options.map((option, index) => {
                    const count = poll.counts[index] ?? 0;
                    const share = poll.total_votes ? Math.round((count / poll.total_votes) * 100) : 0;
                    return (
                      <button type="button" key={option} className={poll.my_vote === index ? "is-active" : ""} onClick={() => void vote(poll, index)}>
                        <span className="poll-bar" style={{ width: `${share}%` }} />
                        <span className="poll-option-label">{option}</span>
                        <span className="poll-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
                <small>{poll.total_votes} {poll.total_votes === 1 ? "vote" : "votes"} · {poll.created_by_name}</small>
              </article>
            ))}
            {polls.length === 0 && <p className="crew-muted">No polls yet.</p>}
          </div>
        </section>
      </div>

      <div className="crew-two-col">
        <section className="crew-panel">
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Milestones</p><h2>Worth marking.</h2></div><Trophy className="h-4 w-4" /></div>
          <form className="crew-form" onSubmit={addMilestone}>
            <input value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} placeholder="Five years of friendship" maxLength={120} />
            <input value={milestoneNote} onChange={(event) => setMilestoneNote(event.target.value)} placeholder="A note (optional)" maxLength={500} />
            <input type="date" value={milestoneDate} onChange={(event) => setMilestoneDate(event.target.value)} aria-label="Date" />
            <button type="submit" className="dash-primary"><Plus className="h-4 w-4" /> Add milestone</button>
          </form>
          <div className="crew-list">
            {milestones.map((item) => (
              <div key={item.id} className="milestone-row">
                <span className="milestone-dot" />
                <div><strong>{item.title}</strong>{item.note && <p>{item.note}</p>}<small>{formatDate(item.achieved_on)}</small></div>
              </div>
            ))}
            {milestones.length === 0 && <p className="crew-muted">No milestones yet.</p>}
          </div>
        </section>

        <section className="crew-panel">
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Traditions</p><h2>The things you always do.</h2></div><Sparkles className="h-4 w-4" /></div>
          <form className="crew-form" onSubmit={addTradition}>
            <input value={traditionTitle} onChange={(event) => setTraditionTitle(event.target.value)} placeholder="Sunday lunch" maxLength={120} />
            <select value={traditionCadence} onChange={(event) => setTraditionCadence(event.target.value)} aria-label="Cadence">
              <option>Weekly</option>
              <option>Monthly</option>
              <option>Yearly</option>
              <option>Whenever</option>
            </select>
            <input type="date" value={traditionNext} onChange={(event) => setTraditionNext(event.target.value)} aria-label="Next date" />
            <button type="submit" className="dash-primary"><Plus className="h-4 w-4" /> Add tradition</button>
          </form>
          <div className="crew-list">
            {traditions.map((item) => (
              <div key={item.id} className="tradition-row">
                <span className="tradition-cadence">{item.cadence}</span>
                <strong>{item.title}</strong>
                {item.next_on && <small>Next {formatDate(item.next_on)}</small>}
              </div>
            ))}
            {traditions.length === 0 && <p className="crew-muted">No traditions yet.</p>}
          </div>
        </section>
      </div>

      {error && <p className="crew-error">{error}</p>}
    </div>
  );
}

export default CrewDetailPage;
