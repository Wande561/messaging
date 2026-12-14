import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Check,
  ChevronLeft,
  Disc3,
  ImagePlus,
  LogOut,
  MessageSquare,
  Music2,
  MoreVertical,
  Plus,
  Send,
  Sparkles,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { useAuth } from "@/context/AppContext";
import { useRealtime } from "@/hooks/useRealtime";
import {
  addCrewMember,
  addCrewPotEntry,
  addCrewReelItem,
  getCrew,
  getCrewAux,
  getCrewPot,
  getCrewRecap,
  getCrewReel,
  getConversationMessages,
  sendConversationMessage,
  mediaUrl,
  reactCrewAux,
  removeCrewMember,
  searchUsers,
  shareCrewAux,
  uploadAttachment,
} from "@/lib/api";
import type {
  AuxToday,
  CrewDetail,
  CrewPotSummary,
  CrewRecap,
  CrewReelItem,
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

type Tab = "home" | "pot" | "aux" | "reel" | "chat" | "recap";

const QUICK_SECTIONS: Array<{ label: string; tab: Tab }> = [
  { label: "Pot", tab: "pot" },
  { label: "Pass the Aux", tab: "aux" },
  { label: "Reel", tab: "reel" },
];

const SECTION_TITLES: Record<Tab, string> = {
  home: "Crew home",
  pot: "Pot",
  aux: "Pass the Aux",
  reel: "Reel",
  chat: "Crew chat",
  recap: "Recap",
};

function formatMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, 1).toLocaleDateString("en-ZA", {
    month: "long",
    year: "numeric",
  });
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
      {aux.entry ? (
        <div className="aux-now">
          <div className="aux-now-art">
            {aux.entry.cover_url ? (
              <img src={aux.entry.cover_url} alt="" />
            ) : (
              <Disc3 className="h-7 w-7" />
            )}
          </div>
          <div className="aux-now-copy">
            <span className="aux-now-label">Today · {formatDate(aux.entry.for_date)}</span>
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
          <h3>{aux.turn_user_name ?? "Someone"} is up next</h3>
          <p>You can add a song when it&apos;s your turn.</p>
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
                  {entry.cover_url ? <img src={entry.cover_url} alt="" /> : <Music2 className="h-4 w-4" />}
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
            <span>Songs this month</span>
            <small>{aux.month_playlist.length} {aux.month_playlist.length === 1 ? "song" : "songs"}</small>
          </summary>
          {aux.month_artists.length > 0 && <p className="aux-month-artists">{aux.month_artists.join(" · ")}</p>}
          <div className="aux-playlist-list">
            {aux.month_playlist.map((entry) => (
              <div key={entry.id} className="aux-playlist-row">
                <span className="aux-playlist-art">
                  {entry.cover_url ? <img src={entry.cover_url} alt="" /> : <Music2 className="h-4 w-4" />}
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

function CrewSectionDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div className="engage-modal-backdrop crew-section-backdrop" role="presentation" onClick={onClose}>
      <section
        className="engage-modal crew-sections-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="engage-modal-head">
          <div>
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={`Close ${title}`}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="crew-sections-body">{children}</div>
      </section>
    </div>
  );
}

function CrewDangerDialog({
  title,
  description,
  confirmLabel,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="engage-modal-backdrop" role="presentation" onClick={onCancel}>
      <section
        className="engage-modal crew-dialog crew-danger-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="engage-modal-head">
          <div>
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="engage-modal-lede">{description}</p>
        {error && <p className="crew-error" role="alert">{error}</p>}
        <div className="engage-modal-actions">
          <button type="button" className="dash-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="dash-primary crew-danger-confirm" onClick={onConfirm} disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

function CrewDetailPage() {
  const { crewId = "" } = useParams();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const sectionMenuRef = useRef<HTMLDetailsElement>(null);
  const requestedTab = params.get("tab");
  const tab: Tab = requestedTab && Object.prototype.hasOwnProperty.call(SECTION_TITLES, requestedTab) ? requestedTab as Tab : "home";
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [crewActionBusy, setCrewActionBusy] = useState(false);
  const [crewActionError, setCrewActionError] = useState("");

  const [crew, setCrew] = useState<CrewDetail | null>(null);
  const [aux, setAux] = useState<AuxToday | null>(null);
  const [pot, setPot] = useState<CrewPotSummary | null>(null);
  const [reel, setReel] = useState<CrewReelItem[]>([]);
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
          getCrewPot(crewId),
          getCrewReel(crewId),
          getCrewRecap(crewId),
        ]);
        if (cancelled) return;
        const [auxResult, potResult, reelResult, recapResult] = results;
        if (auxResult.status === "fulfilled") setAux(auxResult.value);
        if (potResult.status === "fulfilled") setPot(potResult.value);
        if (reelResult.status === "fulfilled") setReel(reelResult.value);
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
  const nextLead = crew?.role === "owner" ? crew.members.find((member) => member.id !== currentUser?.id) : undefined;
  const leaveCrew = async () => {
    if (!currentUser) {
      setCrewActionError("Please sign in again to leave this crew.");
      return;
    }
    setCrewActionBusy(true);
    setCrewActionError("");
    try {
      await removeCrewMember(crewId, currentUser.id);
      navigate("/crews");
    } catch (err) {
      setCrewActionError(err instanceof Error ? err.message : "Unable to leave this crew.");
    } finally {
      setCrewActionBusy(false);
    }
  };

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
      <main className="crews-shell crew-detail-shell crew-chat-shell">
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
              <button type="button" className="crew-section-danger" onClick={() => {
                setConfirmLeave(true);
                setCrewActionError("");
                if (sectionMenuRef.current) sectionMenuRef.current.open = false;
              }}><LogOut className="h-3.5 w-3.5" /> Leave crew</button>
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

        {tab !== "home" && (
          <CrewSectionDialog title={SECTION_TITLES[tab]} onClose={() => setTab("home")}>
            {tab === "aux" && <AuxCard crewId={crewId} aux={aux} onChange={setAux} />}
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
          </CrewSectionDialog>
        )}
      </main>

      {confirmLeave && (
        <CrewDangerDialog
          title="Leave this crew?"
          description={crew.role === "owner" ? nextLead ? `You will lose access to this crew's chat, plans, pot, reel and crew life. ${nextLead.display_name} will become the lead.` : "You will lose access to this crew. Because you're the only member, the crew will be removed." : "You will lose access to this crew's chat, plans, pot, reel and crew life. You can only rejoin if someone invites you again."}
          confirmLabel="Leave crew"
          busy={crewActionBusy}
          error={crewActionError}
          onCancel={() => { if (!crewActionBusy) { setConfirmLeave(false); setCrewActionError(""); } }}
          onConfirm={() => void leaveCrew()}
        />
      )}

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
        <section className="pot-overview" aria-label="Pot summary">
          <div className="pot-balance">
            <span>Balance</span>
            <strong>{formatZAR(pot.balance_cents)}</strong>
          </div>
        </section>
      )}

      <section className="pot-panel">
        <form className="crew-form pot-form" onSubmit={add}>
          <div className="crew-segmented" role="group" aria-label="Transaction type">
            <button type="button" aria-pressed={kind === "contribution"} className={kind === "contribution" ? "is-active" : ""} onClick={() => setKind("contribution")}>Contribution</button>
            <button type="button" aria-pressed={kind === "expense"} className={kind === "expense" ? "is-active" : ""} onClick={() => setKind("expense")}>Expense</button>
          </div>
          <div className="pot-fields">
            <label className="pot-field"><span>Amount</span><input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="R 0" aria-label="Amount" inputMode="decimal" /></label>
            <label className="pot-field"><span>Note</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note" aria-label="Note (optional)" maxLength={160} /></label>
          </div>
          <button type="submit" className="dash-primary" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Adding…" : `Add ${kind}`}</button>
        </form>
        {error && <p className="crew-error">{error}</p>}
      </section>

      <section className="pot-panel pot-history-panel">
        <header className="pot-history-head"><h2>Recent</h2></header>
        {!pot || pot.entries.length === 0 ? (
          <p className="pot-empty">No transactions yet.</p>
        ) : (
          <div className="pot-list">
            {pot.entries.map((entry) => (
              <div key={entry.id} className="pot-row">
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
      <form className="crew-form reel-form" onSubmit={post}>
        <label className="reel-caption">
          <span>Caption</span>
          <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a caption or note" aria-label="Caption or note" rows={3} maxLength={1000} />
        </label>
        <div className="reel-actions">
          <label className="crew-file">
            <ImagePlus className="h-4 w-4" />
            <span>{file ? file.name : "Add a photo"}</span>
            <input type="file" accept="image/*" aria-label="Add a photo" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" className="dash-primary" disabled={busy || (!text.trim() && !file)}><Plus className="h-4 w-4" /> {busy ? "Adding…" : "Add to reel"}</button>
        </div>
      </form>
      {error && <p className="crew-error">{error}</p>}

      {reel.length === 0 ? (
        <p className="reel-empty">No photos or notes yet.</p>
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

export default CrewDetailPage;
