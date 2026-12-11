import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  Disc3,
  ImagePlus,
  ListChecks,
  MessageSquare,
  Music2,
  MoreVertical,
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
import { useRealtime } from "@/hooks/useRealtime";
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
  getConversationMessages,
  sendConversationMessage,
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
  ChatMessage,
  RealtimeEvent,
} from "@/lib/api";
import {
  formatDate,
  formatShortDate,
  formatZAR,
  parseZAR,
} from "@/lib/engage";

function initials(value: string) {
  return value.split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase();
}

type Tab = "home" | "plans" | "pot" | "aux" | "reel" | "chat" | "recap" | "life";

const QUICK_SECTIONS: Array<{ label: string; tab: Tab }> = [
  { label: "Plans", tab: "plans" },
  { label: "Pot", tab: "pot" },
  { label: "Pass the Aux", tab: "aux" },
  { label: "Reel", tab: "reel" },
  { label: "Crew life", tab: "life" },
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
          <h2>Daily song</h2>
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
            <span className="aux-turn-badge">Your turn</span>
            <h3>Add today&apos;s song</h3>
            <p>Choose one song for the crew today.</p>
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
            <h3>{aux.turn_user_name ?? "Someone"} added today&apos;s song.</h3>
            <p>You can add the next song when it&apos;s your turn.</p>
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
            <span><Sparkles className="h-3.5 w-3.5" /> Songs this month</span>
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
          <div><p className="dash-eyebrow">Crew</p><h2>Invite people</h2></div>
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
          {query.trim().length >= 2 && results.length === 0 && <p className="crew-muted">No matches.</p>}
        </div>
        {error && <p className="crew-error">{error}</p>}
      </div>
    </div>
  );
}

function CrewConversationPreview({ conversationId }: { conversationId: string | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(Boolean(conversationId));
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const messageListRef = useRef<HTMLDivElement>(null);

  const addOrUpdateMessage = (incoming: ChatMessage) => {
    setMessages((current) => [
      ...current.filter((message) => message.id !== incoming.id),
      incoming,
    ].sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at)).slice(-30));
  };

  const handleRealtime = (event: RealtimeEvent) => {
    if (!conversationId || !("conversation_id" in event) || event.conversation_id !== conversationId) return;
    if (event.type === "message.new" || event.type === "message.acknowledged" || event.type === "message.reaction") {
      addOrUpdateMessage(event.message);
    } else if (event.type === "message.deleted") {
      setMessages((current) => current.map((message) => message.id === event.message_id
        ? { ...message, is_deleted: true, content: "", attachments: [] }
        : message));
    }
  };

  const { connected, send: sendRealtime } = useRealtime({ enabled: Boolean(conversationId), onEvent: handleRealtime });
  const sendRealtimeRef = useRef(sendRealtime);
  sendRealtimeRef.current = sendRealtime;

  useEffect(() => {
    if (connected && conversationId) {
      sendRealtimeRef.current({ type: "conversation.join", conversation_id: conversationId });
    }
  }, [connected, conversationId]);

  useEffect(() => {
    let cancelled = false;
    if (!conversationId) {
      setMessages([]);
      setLoading(false);
      setError("");
      setDraft("");
      return;
    }

    setLoading(true);
    setError("");
    setMessages([]);
    getConversationMessages(conversationId, { limit: 30 })
      .then((page) => {
        if (cancelled) return;
        const recent = [...page.items]
          .sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at))
          .slice(-30);
        setMessages(recent);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load messages.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  useEffect(() => {
    messageListRef.current?.scrollTo({ top: messageListRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const submitMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!conversationId || !content || sending) return;
    setSending(true);
    setError("");
    try {
      const message = await sendConversationMessage(conversationId, content, crypto.randomUUID());
      addOrUpdateMessage(message);
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const messageTime = (value: string) => new Date(value).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="crew-panel crew-home-conversation">
      <header className="crew-panel-head crew-conversation-head">
        <h2>Conversation</h2>
      </header>
      {loading ? (
        <p className="crew-muted">Loading messages…</p>
      ) : !conversationId ? (
        <div className="crew-conversation-empty"><MessageSquare className="h-5 w-5" /><p>No conversation is linked to this crew.</p></div>
      ) : (
        <>
          <div className="crew-conversation-messages" ref={messageListRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="crew-conversation-empty"><MessageSquare className="h-5 w-5" /><p>No messages yet. Start the conversation.</p></div>
            ) : messages.map((message) => {
              const attachmentText = message.attachments.some((attachment) => attachment.kind === "image") ? "Shared a photo" : "Shared a file";
              const content = message.is_deleted ? "Message deleted" : message.content.trim() || (message.attachments.length ? attachmentText : "Message");
              return (
                <article key={message.id} className={`crew-conversation-message ${message.is_mine ? "is-mine" : ""}`}>
                  {!message.is_mine && <div className="crew-conversation-meta"><strong>{message.sender.display_name}</strong></div>}
                  <p>{content}</p>
                  <time className="crew-conversation-time">{messageTime(message.created_at)}</time>
                </article>
              );
            })}
          </div>
          {error && <p className="crew-error crew-conversation-error">{error}</p>}
          <form className="crew-conversation-composer" onSubmit={submitMessage}>
            <textarea
              aria-label="Write a message"
              placeholder="Write a message"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={sending}
            />
            <button type="submit" aria-label="Send message" disabled={!draft.trim() || sending}>
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      )}
    </section>
  );
}

function CrewDetailPage() {
  const { crewId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const sectionMenuRef = useRef<HTMLDetailsElement>(null);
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
    const closeOnOutsideClick = (event: PointerEvent) => {
      const menu = sectionMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && sectionMenuRef.current?.open) {
        sectionMenuRef.current.open = false;
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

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
            <h3>Unable to load crew</h3>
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
      <main className={`crews-shell crew-detail-shell ${tab === "home" ? "crew-chat-shell" : ""}`}>
        <div className="crew-detail-topline">
          <Link to="/crews" className="crew-back"><ChevronLeft className="h-3.5 w-3.5" /> All crews</Link>
          <details ref={sectionMenuRef} className="crew-section-menu">
            <summary aria-label="More crew sections" title="More crew sections"><MoreVertical className="h-5 w-5" /></summary>
            <div className="crew-section-menu-list">
              {crew.role === "owner" && (
                <button type="button" onClick={() => {
                  setInviting(true);
                  if (sectionMenuRef.current) sectionMenuRef.current.open = false;
                }}>Invite people</button>
              )}
              {QUICK_SECTIONS.map((section) => (
                <button
                  type="button"
                  key={section.label}
                  className={tab === section.tab ? "is-current" : ""}
                  onClick={(event) => {
                    setTab(section.tab);
                    if (sectionMenuRef.current) sectionMenuRef.current.open = false;
                  }}
                >
                  {section.label}
                </button>
              ))}
            </div>
          </details>
        </div>

        <header className="crew-header">
          <span className="crew-header-emoji">
            {crew.avatar_url ? <img src={mediaUrl(crew.avatar_url)} alt="" /> : initials(crew.name)}
          </span>
          <div className="crew-header-copy">
            <h1>{crew.name}</h1>
            <p className="crew-header-description">{crew.description?.trim() || ""}</p>
          </div>
        </header>

        {tab === "home" && (
          <div className="crew-home">
            <div className="crew-home-layout">
              <section className="crew-home-members">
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
              <CrewConversationPreview conversationId={crew.conversation_id} />
            </div>
          </div>
        )}

        {tab === "aux" && <AuxCard crewId={crewId} aux={aux} onChange={setAux} />}
        {tab === "plans" && <PlansTab crewId={crewId} plans={plans} setPlans={setPlans} />}
        {tab === "pot" && <PotTab crewId={crewId} pot={pot} setPot={setPot} />}
        {tab === "reel" && <ReelTab crewId={crewId} reel={reel} setReel={setReel} />}
        {tab === "chat" && (
          <section className="crew-panel crew-chat-panel">
            <span className="crew-chat-icon"><Send className="h-7 w-7" /></span>
            <h2>Crew chat</h2>
            <p>Send messages and share photos with crew members.</p>
            {crew.conversation_id ? (
              <Link className="dash-primary" to={`/chat?c=${crew.conversation_id}`}><Send className="h-4 w-4" /> Open crew chat</Link>
            ) : (
              <p className="crew-muted">No chat is set up for this crew.</p>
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
        <div className="crew-panel-head"><div><p className="dash-eyebrow">Plans</p><h2>Add a plan</h2></div><CalendarDays className="h-4 w-4" /></div>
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
        <div className="crew-panel-head"><div><p className="dash-eyebrow">Plans</p><h2>All plans</h2></div><span>{plans.length}</span></div>
        {plans.length === 0 ? (
          <p className="crew-muted">No plans yet.</p>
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
    <div className="crew-pot-page">
      {pot && (
        <section className="crew-panel pot-overview">
          <div className="pot-overview-title"><p className="dash-eyebrow">Shared pot</p><h2>Current balance</h2><strong>{formatZAR(pot.balance_cents)}</strong></div>
          <div className="pot-split">
            <div><span>Contributions</span><strong>{formatZAR(pot.contributions_total_cents)}</strong></div>
            <div><span>Expenses</span><strong>{formatZAR(pot.expenses_total_cents)}</strong></div>
          </div>
        </section>
      )}

      <div className="crew-two-col pot-content">
        <section className="crew-panel">
          <header className="crew-panel-head pot-section-head"><h2>Add transaction</h2></header>
          <form className="crew-form pot-form" onSubmit={add}>
            <div className="crew-segmented" role="group" aria-label="Transaction type">
              <button type="button" aria-pressed={kind === "contribution"} className={kind === "contribution" ? "is-active" : ""} onClick={() => setKind("contribution")}>Contribution</button>
              <button type="button" aria-pressed={kind === "expense"} className={kind === "expense" ? "is-active" : ""} onClick={() => setKind("expense")}>Expense</button>
            </div>
            <label className="pot-field"><span>Amount</span><input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="R 0" aria-label="Amount" inputMode="decimal" /></label>
            <label className="pot-field"><span>Note <small>Optional</small></span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note" aria-label="Note (optional)" maxLength={160} /></label>
            <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Adding…" : `Add ${kind}`}</button>
          </form>
          {error && <p className="crew-error">{error}</p>}
        </section>

        <section className="crew-panel pot-history-panel">
          <header className="crew-panel-head pot-section-head"><h2>Transactions</h2><span className="pot-count">{pot?.entries.length ?? 0}</span></header>
          {!pot || pot.entries.length === 0 ? (
            <div className="pot-empty">
              <PiggyBank className="h-5 w-5" />
              <strong>No transactions yet</strong>
              <p>Contributions and expenses will appear here.</p>
            </div>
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
        <div className="crew-panel-head"><div><p className="dash-eyebrow">Reel</p><h2>Photos and notes</h2></div><ImagePlus className="h-4 w-4" /></div>
        <form className="crew-form" onSubmit={post}>
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a caption or note" rows={3} maxLength={1000} />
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
        <div className="crews-empty"><ImagePlus className="h-7 w-7" /><h3>No photos or notes yet.</h3><p>Add a photo or note to the crew reel.</p></div>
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
    return <div className="crews-empty"><Trophy className="h-7 w-7" /><h3>No recap yet.</h3><p>A recap appears after the crew has plans, songs, or reel posts.</p></div>;
  }
  const topArtists = recap.top_artists;
  return (
    <section className="crew-panel crew-recap">
      <div className="crew-panel-head">
        <div><p className="dash-eyebrow">Recap</p><h2>{formatMonth(recap.month)} recap</h2></div>
        <Trophy className="h-4 w-4" />
      </div>
      <div className="crew-recap-grid">
        <div><strong>{recap.plans}</strong><span>plans</span></div>
        <div><strong>{recap.completed_plans}</strong><span>completed</span></div>
        <div><strong>{recap.aux_songs}</strong><span>songs</span></div>
        <div><strong>{formatZAR(recap.pot_contributions_cents)}</strong><span>contributed</span></div>
        <div><strong>{recap.reel_items}</strong><span>photos and notes</span></div>
        <div><strong>{recap.milestones}</strong><span>milestones</span></div>
      </div>
      {topArtists.length > 0 && <p className="aux-soundtrack"><Sparkles className="h-3.5 w-3.5" /> Top artists this month: {topArtists.join(" · ")}</p>}
      <p className="crew-muted crew-recap-note">
        {recap.member_count} members · {recap.traditions} traditions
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
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Bucket list</p><h2>Shared list</h2></div><ListChecks className="h-4 w-4" /></div>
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
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Polls</p><h2>Crew polls</h2></div><Vote className="h-4 w-4" /></div>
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
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Milestones</p><h2>Crew milestones</h2></div><Trophy className="h-4 w-4" /></div>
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
          <div className="crew-panel-head"><div><p className="dash-eyebrow">Traditions</p><h2>Saved traditions</h2></div><Sparkles className="h-4 w-4" /></div>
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
