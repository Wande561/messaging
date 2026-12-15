import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  AudioLines,
  ChevronLeft,
  Disc3,
  Folder,
  HandCoins,
  ImagePlus,
  LogOut,
  MessageCircle,
  MessageSquare,
  MoreVertical,
  Music2,
  Play,
  Plus,
  Send,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { useAuth } from "@/context/AppContext";
import { useRealtime } from "@/hooks/useRealtime";
import {
  addCrewMember,
  addCrewPotEntry,
  getCrew,
  getCrewAux,
  getCrewPot,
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
  CrewMember,
  CrewReelItem,
  UserSearchResult,
  ChatMessage,
  RealtimeEvent,
} from "@/lib/api";
import { formatShortDate, formatZAR, parseZAR } from "@/lib/engage";

function initials(value: string) {
  return value.split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase();
}

function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

type Tab = "chat" | "pot" | "aux" | "files" | "members";

const CREW_TABS: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "pot", label: "Pot", icon: HandCoins },
  { id: "aux", label: "Pass the Aux", icon: AudioLines },
  { id: "files", label: "Files", icon: Folder },
  { id: "members", label: "Members", icon: Users },
];

function resolveTab(value: string | null): Tab {
  if (value === "reel") return "files";
  if (value === "plans") return "pot";
  if (value === "home" || value === "recap") return "chat";
  return CREW_TABS.some((item) => item.id === value) ? (value as Tab) : "chat";
}

function MemberFace({
  member,
  name,
  size = "small",
}: {
  member?: CrewMember;
  name: string;
  size?: "small" | "large";
}) {
  return (
    <span className={`crew-v2-face is-${size}`}>
      {member?.avatar_url ? (
        <img src={mediaUrl(member.avatar_url) ?? undefined} alt="" />
      ) : (
        <span>{initials(member?.display_name ?? name)}</span>
      )}
    </span>
  );
}

function AuxShareForm({
  crewId,
  onShared,
}: {
  crewId: string;
  onShared: (next: AuxToday) => void;
}) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const share = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !url.trim()) {
      setError("A song title and a link are needed.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      onShared(await shareCrewAux(crewId, {
        song_title: title.trim(),
        artist: artist.trim(),
        url: url.trim(),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to pass the aux.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="crew-v2-share" onSubmit={share}>
      <label>
        <span>Song title</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Sundress" maxLength={160} autoFocus />
      </label>
      <label>
        <span>Artist</span>
        <input value={artist} onChange={(event) => setArtist(event.target.value)} placeholder="A$AP Rocky" maxLength={160} />
      </label>
      <label className="is-wide">
        <span>Link to the song</span>
        <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://open.spotify.com/track/…" maxLength={2000} />
      </label>
      {error && <p className="crew-error" role="alert">{error}</p>}
      <button type="submit" className="crew-v2-pill is-primary" disabled={busy}>
        <Music2 /> {busy ? "Passing…" : "Pass the aux"}
      </button>
    </form>
  );
}

function AuxView({
  aux,
  members,
  onAdd,
  onReact,
}: {
  aux: AuxToday | null;
  members: CrewMember[];
  onAdd: () => void;
  onReact: (entryId: string, emoji: string) => void;
}) {
  const entry = aux?.entry ?? null;
  const turnMember = aux?.turn_user_id ? members.find((member) => member.id === aux.turn_user_id) : undefined;
  const turnName = turnMember?.display_name ?? aux?.turn_user_name ?? "Someone";
  const isMyTurn = Boolean(aux?.is_my_turn);
  const monthSongs = aux?.month_playlist ?? [];
  const monthCount = aux?.month_song_count ?? monthSongs.length;

  return (
    <div className="crew-v2-view">
      <section className="crew-v2-hero is-aux is-aux-hero">
        <h2>{entry ? entry.song_title : `${turnName} is up next.`}</h2>
        <p className="crew-v2-hero-copy">
          {entry
            ? `${entry.artist || "Unknown artist"} · passed by ${entry.user_name}`
            : `The aux is with ${turnName} today. Add yours when it comes around.`}
        </p>
        <div className="crew-v2-actions">
          {entry ? (
            <a className="crew-v2-pill is-primary" href={entry.url} target="_blank" rel="noreferrer">
              <Play /> Play song
            </a>
          ) : (
            <button type="button" className="crew-v2-pill is-primary" onClick={onAdd} disabled={!isMyTurn}>
              <Music2 /> Add song
            </button>
          )}
        </div>
      </section>

      {entry && (
        <div className="crew-v2-reactions" aria-label="React to today's song">
          {entry.reactions.map((reaction) => (
            <button
              type="button"
              key={reaction.emoji}
              className={reaction.reacted_by_me ? "is-active" : ""}
              onClick={() => onReact(entry.id, reaction.emoji)}
              aria-label={`React ${reaction.emoji}`}
              aria-pressed={reaction.reacted_by_me}
            >
              <span>{reaction.emoji}</span>
              {reaction.count > 0 && <small>{reaction.count}</small>}
            </button>
          ))}
        </div>
      )}

      <section className="crew-v2-month" id="crew-aux-month">
        <header>
          <h2>This month</h2>
          <span>{monthCount} {monthCount === 1 ? "song" : "songs"}</span>
        </header>
        {monthSongs.length === 0 ? (
          <p className="crew-v2-empty">No songs this month yet. The first pass starts the playlist.</p>
        ) : (
          monthSongs.map((song) => (
            <article className="crew-v2-track" key={song.id}>
              <div className="crew-v2-track-art">
                {song.cover_url ? <img src={song.cover_url} alt="" /> : <Music2 />}
                {song.url && (
                  <a className="crew-v2-track-play" href={song.url} target="_blank" rel="noreferrer" aria-label={`Play ${song.song_title}`}>
                    <Play />
                  </a>
                )}
              </div>
              <div className="crew-v2-track-copy">
                <strong>{song.song_title}</strong>
                <small>{song.artist || "Unknown artist"}</small>
                <span>Added by {song.user_name} · {formatShortDate(song.for_date)}</span>
              </div>
              {song.url && (
                <a className="crew-v2-track-more" href={song.url} target="_blank" rel="noreferrer" aria-label={`Open ${song.song_title}`}>
                  <MoreVertical />
                </a>
              )}
            </article>
          ))
        )}
      </section>
    </div>
  );
}

function PotForm({
  crewId,
  kind,
  onSaved,
}: {
  crewId: string;
  kind: "contribution" | "expense";
  onSaved: (next: CrewPotSummary) => void;
}) {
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
      onSaved(await addCrewPotEntry(crewId, { kind, amount_cents: cents, note: note.trim() }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update the pot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="crew-v2-pot-form" onSubmit={add}>
      <label>
        <span>Amount</span>
        <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="R 0" inputMode="decimal" autoFocus />
      </label>
      <label>
        <span>Note</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder={kind === "contribution" ? "What's it for?" : "What did it cover?"} maxLength={160} />
      </label>
      {error && <p className="crew-error" role="alert">{error}</p>}
      <button type="submit" className="crew-v2-pill is-primary" disabled={busy}>
        <Plus /> {busy ? "Adding…" : kind === "contribution" ? "Add to the pot" : "Record expense"}
      </button>
    </form>
  );
}

function PotView({
  pot,
  onAdd,
}: {
  pot: CrewPotSummary | null;
  onAdd: () => void;
}) {
  const entries = pot?.entries ?? [];
  return (
    <div className="crew-v2-view">
      <section className="crew-v2-hero is-pot is-pot-hero">
        <h2>The Pot</h2>
        <p className="crew-v2-pot-balance">
          <strong>{formatZAR(pot?.balance_cents ?? 0)}</strong>
          <span>in the pot</span>
        </p>
        <div className="crew-v2-actions">
          <button type="button" className="crew-v2-pill is-primary" onClick={onAdd}>
            <Plus /> Add money
          </button>
        </div>
      </section>

      <section className="crew-v2-month">
        <header>
          <h2>Recent</h2>
          <span>{entries.length} {entries.length === 1 ? "entry" : "entries"}</span>
        </header>
        {entries.length === 0 ? (
          <p className="crew-v2-empty">Nothing in the pot yet. Add the first contribution.</p>
        ) : (
          entries.map((entry) => (
            <article className="crew-v2-entry" key={entry.id}>
              <span className={`crew-v2-entry-icon is-${entry.kind}`}>
                {entry.kind === "contribution" ? <ArrowDownLeft /> : <ArrowUpRight />}
              </span>
              <div className="crew-v2-entry-copy">
                <strong>{entry.note || (entry.kind === "contribution" ? "Contribution" : "Expense")}</strong>
                <small>{entry.display_name} · {formatShortDate(entry.occurred_on)}</small>
              </div>
              <span className={`crew-v2-entry-amount is-${entry.kind}`}>
                {entry.kind === "contribution" ? "+" : "−"}{formatZAR(entry.amount_cents)}
              </span>
            </article>
          ))
        )}
      </section>
    </div>
  );
}

type CrewSharedMedia = {
  id: string;
  url: string;
  text: string | null;
  display_name: string;
  created_at: string;
  is_video: boolean;
};

function extractCrewSharedMedia(messages: ChatMessage[]): CrewSharedMedia[] {
  return messages.flatMap((message) => message.attachments
    .filter((attachment) => attachment.kind === "image" || attachment.content_type.startsWith("video/"))
    .map((attachment) => ({
      id: attachment.id,
      url: attachment.url,
      text: message.content || null,
      display_name: message.sender.display_name,
      created_at: message.created_at,
      is_video: attachment.content_type.startsWith("video/"),
    })));
}

function FilesView({
  conversationId,
  reel,
}: {
  conversationId: string | null;
  reel: CrewReelItem[];
}) {
  const [sharedMedia, setSharedMedia] = useState<CrewSharedMedia[]>([]);
  const [loadingSharedMedia, setLoadingSharedMedia] = useState(false);
  const [loadingOlderMedia, setLoadingOlderMedia] = useState(false);
  const [sharedMediaError, setSharedMediaError] = useState("");
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [nextCursor, setNextCursor] = useState<{ before: string; beforeId: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!conversationId) {
      setSharedMedia([]);
      setHasOlderMessages(false);
      setNextCursor(null);
      return;
    }
    const loadSharedMedia = async () => {
      setLoadingSharedMedia(true);
      setSharedMediaError("");
      try {
        const page = await getConversationMessages(conversationId, { limit: 100 });
        if (!cancelled) {
          setSharedMedia(extractCrewSharedMedia(page.items));
          setHasOlderMessages(page.has_more && Boolean(page.next_before && page.next_before_id));
          setNextCursor(page.next_before && page.next_before_id
            ? { before: page.next_before, beforeId: page.next_before_id }
            : null);
        }
      } catch (err) {
        if (!cancelled) setSharedMediaError(err instanceof Error ? err.message : "Unable to load shared media.");
      } finally {
        if (!cancelled) setLoadingSharedMedia(false);
      }
    };
    void loadSharedMedia();
    return () => { cancelled = true; };
  }, [conversationId]);

  const loadOlderMedia = async () => {
    if (!conversationId || !nextCursor || !hasOlderMessages || loadingOlderMedia) return;
    setLoadingOlderMedia(true);
    setSharedMediaError("");
    try {
      let cursor = nextCursor;
      let hasMore: boolean = hasOlderMessages;
      let olderMedia: CrewSharedMedia[] = [];
      while (hasMore && olderMedia.length === 0) {
        const page = await getConversationMessages(conversationId, { limit: 100, ...cursor });
        olderMedia = extractCrewSharedMedia(page.items);
        hasMore = page.has_more && Boolean(page.next_before && page.next_before_id);
        if (page.next_before && page.next_before_id) {
          cursor = { before: page.next_before, beforeId: page.next_before_id };
        } else {
          break;
        }
      }
      setSharedMedia((current) => [...current, ...olderMedia]);
      setHasOlderMessages(hasMore);
      setNextCursor(hasMore ? cursor : null);
    } catch (err) {
      setSharedMediaError(err instanceof Error ? err.message : "Unable to load older shared media.");
    } finally {
      setLoadingOlderMedia(false);
    }
  };

  const items = [
    ...reel.map((item) => ({
      id: item.id,
      url: item.attachment_url,
      text: item.text,
      display_name: item.display_name,
      created_at: item.created_at,
      is_video: false,
    })),
    ...sharedMedia,
  ].sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at));

  return (
    <div className="crew-v2-view">
      <section className="crew-v2-month">
        <header>
          <h2>Shared media</h2>
          <span>{items.length} {items.length === 1 ? "item" : "items"}</span>
        </header>
        {sharedMediaError && items.length === 0 ? (
          <p className="crew-error" role="alert">{sharedMediaError}</p>
        ) : loadingSharedMedia && items.length === 0 ? (
          <p className="crew-v2-empty">Loading shared media…</p>
        ) : items.length === 0 ? (
          <p className="crew-v2-empty">Pictures and reels shared in chat will appear here.</p>
        ) : (
          <div className="crew-reel-grid">
            {items.map((item) => (
              <article key={item.id} className="reel-card">
                {item.url && (item.is_video ? (
                  <video src={mediaUrl(item.url) ?? undefined} controls preload="metadata" />
                ) : (
                  <img src={mediaUrl(item.url) ?? undefined} alt={item.text ?? "Shared in crew chat"} />
                ))}
                <div className="reel-card-body">
                  {item.text && <p>{item.text}</p>}
                  <span>{item.display_name} · {formatTimestamp(item.created_at)}</span>
                </div>
              </article>
            ))}
          </div>
        )}
        {sharedMediaError && items.length > 0 && <p className="crew-error" role="alert">{sharedMediaError}</p>}
        {hasOlderMessages && (
          <button type="button" className="crew-v2-load-older-media" onClick={() => void loadOlderMedia()} disabled={loadingOlderMedia}>
            {loadingOlderMedia ? "Loading older media…" : "Load older media"}
          </button>
        )}
      </section>
    </div>
  );
}

function MembersView({
  crew,
  onInvite,
}: {
  crew: CrewDetail;
  onInvite: () => void;
}) {
  return (
    <div className="crew-v2-view">
      <section className="crew-v2-member-panel">
        <div className="crew-v2-member-list">
          {crew.members.map((member) => (
            <div className="crew-v2-member" key={member.id}>
              <MemberFace member={member} name={member.display_name} />
              <div className="crew-v2-member-copy">
                <strong>{member.display_name}</strong>
                <small>@{member.username}</small>
              </div>
              <span className={`crew-v2-role ${member.role === "owner" ? "is-owner" : ""}`}>
                {member.role === "owner" ? "Lead" : "Member"}
              </span>
            </div>
          ))}
        </div>
        {crew.role === "owner" && (
          <button type="button" className="crew-v2-pill is-primary crew-v2-invite" onClick={onInvite}>
            <Plus /> Invite people
          </button>
        )}
      </section>
    </div>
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
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [olderCursor, setOlderCursor] = useState<{ before: string; beforeId: string } | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const messageListRef = useRef<HTMLDivElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const scrollRestoreRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);

  const addOrUpdateMessage = (incoming: ChatMessage) => {
    setMessages((current) => [
      ...current.filter((message) => message.id !== incoming.id),
      incoming,
    ].sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at)));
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
      setHasOlderMessages(false);
      setOlderCursor(null);
      return;
    }

    setLoading(true);
    setError("");
    setMessages([]);
    setHasOlderMessages(false);
    setOlderCursor(null);
    getConversationMessages(conversationId, { limit: 30 })
      .then((page) => {
        if (cancelled) return;
        const recent = [...page.items]
          .sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at))
          .slice(-30);
        setMessages(recent);
        setHasOlderMessages(page.has_more && Boolean(page.next_before && page.next_before_id));
        setOlderCursor(page.next_before && page.next_before_id
          ? { before: page.next_before, beforeId: page.next_before_id }
          : null);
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
    const list = messageListRef.current;
    if (!list) return;
    if (scrollRestoreRef.current) {
      const previous = scrollRestoreRef.current;
      list.scrollTop = previous.scrollTop + (list.scrollHeight - previous.scrollHeight);
      scrollRestoreRef.current = null;
      return;
    }
    list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const loadOlderMessages = async () => {
    if (!conversationId || !olderCursor || !hasOlderMessages || loadingOlderMessages) return;
    const list = messageListRef.current;
    if (list) scrollRestoreRef.current = { scrollHeight: list.scrollHeight, scrollTop: list.scrollTop };
    setLoadingOlderMessages(true);
    setError("");
    try {
      const page = await getConversationMessages(conversationId, { limit: 30, ...olderCursor });
      setMessages((current) => Array.from(new Map([...page.items, ...current].map((message) => [message.id, message])).values())
        .sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at)));
      setHasOlderMessages(page.has_more && Boolean(page.next_before && page.next_before_id));
      setOlderCursor(page.next_before && page.next_before_id
        ? { before: page.next_before, beforeId: page.next_before_id }
        : null);
    } catch (err) {
      scrollRestoreRef.current = null;
      setError(err instanceof Error ? err.message : "Unable to load older messages.");
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const submitMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!conversationId || (!content && !attachmentFile) || sending) return;
    setSending(true);
    setError("");
    try {
      const attachment = attachmentFile ? await uploadAttachment(attachmentFile) : null;
      const message = await sendConversationMessage(conversationId, content, crypto.randomUUID(), {
        attachmentIds: attachment ? [attachment.id] : [],
      });
      addOrUpdateMessage(message);
      setDraft("");
      setAttachmentFile(null);
      if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const messageTime = (value: string) => new Date(value).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="crew-v2-chat-panel">
      {loading ? (
        <p className="crew-muted">Loading messages…</p>
      ) : !conversationId ? (
        <div className="crew-conversation-empty"><MessageSquare className="h-5 w-5" /><p>No conversation is linked to this crew.</p></div>
      ) : (
        <>
          <div className="crew-conversation-messages" ref={messageListRef} aria-live="polite">
            {hasOlderMessages && (
              <button type="button" className="crew-conversation-load-older" onClick={() => void loadOlderMessages()} disabled={loadingOlderMessages}>
                {loadingOlderMessages ? "Loading earlier messages…" : "Load earlier messages"}
              </button>
            )}
            {messages.length === 0 ? (
              <div className="crew-conversation-empty"><MessageSquare className="h-5 w-5" /><p>No messages yet. Start the conversation.</p></div>
            ) : messages.map((message) => {
              const attachmentText = message.attachments.some((attachment) => attachment.content_type.startsWith("video/"))
                ? "Shared a reel"
                : message.attachments.some((attachment) => attachment.kind === "image")
                  ? "Shared a photo"
                  : "Shared a file";
              const content = message.is_deleted ? "Message deleted" : message.content.trim() || (message.attachments.length ? attachmentText : "Message");
              return (
                <article key={message.id} className={`crew-conversation-message ${message.is_mine ? "is-mine" : ""}`}>
                  {!message.is_mine && <div className="crew-conversation-meta"><strong>{message.sender.display_name}</strong></div>}
                  <p>{content}</p>
                  {!message.is_deleted && message.attachments.map((attachment) => (
                    attachment.kind === "image" ? (
                      <img className="crew-chat-attachment-image" key={attachment.id} src={mediaUrl(attachment.url)} alt={attachment.filename ?? "Shared image"} />
                    ) : attachment.content_type.startsWith("video/") ? (
                      <video className="crew-chat-attachment-video" key={attachment.id} src={mediaUrl(attachment.url)} controls preload="metadata" />
                    ) : (
                      <a className="crew-chat-attachment-file" key={attachment.id} href={mediaUrl(attachment.url)} target="_blank" rel="noreferrer">
                        {attachment.filename ?? "Open attachment"}
                      </a>
                    )
                  ))}
                  <time className="crew-conversation-time">{messageTime(message.created_at)}</time>
                </article>
              );
            })}
          </div>
          {error && <p className="crew-error crew-conversation-error">{error}</p>}
          <form className="crew-conversation-composer" onSubmit={submitMessage}>
            <label className="crew-chat-upload" title={attachmentFile?.name ?? "Upload a picture or reel"}>
              <ImagePlus />
              <span>{attachmentFile ? "Ready" : "Upload"}</span>
              <input
                ref={attachmentInputRef}
                type="file"
                accept="image/*,video/mp4,video/webm,video/quicktime"
                aria-label="Upload a picture or reel"
                onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)}
                disabled={sending}
              />
            </label>
            <textarea
              aria-label="Write a message"
              placeholder="Write a message"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={sending}
            />
            <button type="submit" aria-label="Send message" disabled={(!draft.trim() && !attachmentFile) || sending}>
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
  const tab = resolveTab(params.get("tab"));
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [crewActionBusy, setCrewActionBusy] = useState(false);
  const [crewActionError, setCrewActionError] = useState("");
  const [potAction, setPotAction] = useState<"contribution" | "expense" | null>(null);
  const [sharingAux, setSharingAux] = useState(false);

  const [crew, setCrew] = useState<CrewDetail | null>(null);
  const [aux, setAux] = useState<AuxToday | null>(null);
  const [pot, setPot] = useState<CrewPotSummary | null>(null);
  const [reel, setReel] = useState<CrewReelItem[]>([]);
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
        ]);
        if (cancelled) return;
        const [auxResult, potResult, reelResult] = results;
        if (auxResult.status === "fulfilled") setAux(auxResult.value);
        if (potResult.status === "fulfilled") setPot(potResult.value);
        if (reelResult.status === "fulfilled") setReel(reelResult.value);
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
    if (next === "chat") copy.delete("tab");
    else copy.set("tab", next);
    setParams(copy, { replace: true });
  };

  const memberIds = useMemo(() => crew?.members.map((member) => member.id) ?? [], [crew]);
  const nextLead = crew?.role === "owner" ? crew.members.find((member) => member.id !== currentUser?.id) : undefined;

  const reactToAux = async (entryId: string, emoji: string) => {
    try {
      setAux(await reactCrewAux(crewId, entryId, emoji));
    } catch {
      // A failed reaction leaves the current song on screen.
    }
  };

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
        <main className="crews-shell crew-v2">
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
        <main className="crews-shell crew-v2">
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

  const tabs = CREW_TABS.map((item) => item.id === "members"
    ? { ...item, label: `${crew.members.length} ${crew.members.length === 1 ? "member" : "members"}` }
    : item);

  return (
    <div className="crews-page">
      <AppNav />
      <main className={`crews-shell crew-detail-shell crew-v2${tab === "chat" ? " crew-v2-chat-shell" : ""}`}>
        <div className="crew-detail-topline">
          <Link to="/crews" className="crew-back"><ChevronLeft className="h-3.5 w-3.5" /> My Crews</Link>
          <details ref={sectionMenuRef} className="crew-section-menu">
            <summary aria-label="Crew options" title="Crew options"><MoreVertical className="h-5 w-5" /></summary>
            <div className="crew-section-menu-list">
              {crew.role === "owner" && (
                <button type="button" onClick={() => {
                  setInviting(true);
                  if (sectionMenuRef.current) sectionMenuRef.current.open = false;
                }}>Invite people</button>
              )}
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

        <nav className="crew-v2-tabs" aria-label="Crew sections">
          {tabs.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`crew-v2-tab ${tab === item.id ? "is-active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <item.icon />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {tab === "chat" && (
          <div className="crew-v2-view crew-v2-chat">
            <CrewConversationPreview conversationId={crew.conversation_id} />
          </div>
        )}
        {tab === "pot" && (
          <PotView pot={pot} onAdd={() => setPotAction("contribution")} />
        )}
        {tab === "aux" && (
          <AuxView aux={aux} members={crew.members} onAdd={() => setSharingAux(true)} onReact={(entryId, emoji) => void reactToAux(entryId, emoji)} />
        )}
        {tab === "files" && <FilesView conversationId={crew.conversation_id} reel={reel} />}
        {tab === "members" && <MembersView crew={crew} onInvite={() => setInviting(true)} />}
      </main>

      {confirmLeave && (
        <CrewDangerDialog
          title="Leave this crew?"
          description={crew.role === "owner" ? nextLead ? `You will lose access to this crew's chat, pot, aux, reel and crew life. ${nextLead.display_name} will become the lead.` : "You will lose access to this crew. Because you're the only member, the crew will be removed." : "You will lose access to this crew's chat, pot, aux, reel and crew life. You can only rejoin if someone invites you again."}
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

      {sharingAux && (
        <CrewSectionDialog title="Pass the Aux" onClose={() => setSharingAux(false)}>
          <AuxShareForm
            crewId={crewId}
            onShared={(next) => {
              setAux(next);
              setSharingAux(false);
            }}
          />
        </CrewSectionDialog>
      )}

      {potAction && (
        <CrewSectionDialog
          title={potAction === "contribution" ? "Add to the pot" : "Cover a cost"}
          onClose={() => setPotAction(null)}
        >
          <PotForm
            crewId={crewId}
            kind={potAction}
            onSaved={(next) => {
              setPot(next);
              setPotAction(null);
            }}
          />
        </CrewSectionDialog>
      )}
    </div>
  );
}

export default CrewDetailPage;
