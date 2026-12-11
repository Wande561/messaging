import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ImagePlus, Plus, Search, Users, X } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { useAuth } from "@/context/AppContext";
import { createCrew, deleteAttachment, getConversations, getCrews, mediaUrl, searchUsers, uploadAttachment } from "@/lib/api";
import type { Conversation, CrewSummary, UserSearchResult } from "@/lib/api";
import { CREW_COLORS } from "@/lib/engage";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatCrewTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

function crewPreview(crew: CrewSummary, conversation?: Conversation) {
  const message = conversation?.last_message;
  if (!message) return crew.description?.trim() || "No messages yet";
  if (message.is_deleted) return `${message.is_mine ? "You" : message.sender.display_name}: Message deleted`;
  const text = message.content.trim() || (message.attachments.some((attachment) => attachment.kind === "image")
    ? "Photo"
    : message.attachments.length ? "File" : "New message");
  return `${message.is_mine ? "You" : message.sender.display_name}: ${text}`;
}

function NewCrewDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (crew: CrewSummary) => void;
}) {
  const { currentUser } = useAuth();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<string>(CREW_COLORS[0]);
  const [picture, setPicture] = useState<File | null>(null);
  const [picturePreview, setPicturePreview] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selected, setSelected] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!picture) {
      setPicturePreview(null);
      return;
    }
    const url = URL.createObjectURL(picture);
    setPicturePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setSearching(true);
      try {
        const page = await searchUsers(term, 1, 8);
        if (!cancelled) {
          setResults(page.items.filter((item) => item.id !== currentUser?.id));
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, currentUser?.id]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError("Give your crew a name.");
      return;
    }
    setSaving(true);
    setError("");
    let avatarAttachmentId: string | undefined;
    try {
      if (picture) {
        avatarAttachmentId = (await uploadAttachment(picture)).id;
      }
      const crew = await createCrew({
        name: name.trim(),
        description: description.trim() || null,
        color,
        avatar_attachment_id: avatarAttachmentId,
        member_ids: selected.map((person) => person.id),
      });
      onCreated(crew);
    } catch (err) {
      if (avatarAttachmentId) {
        void deleteAttachment(avatarAttachmentId).catch(() => undefined);
      }
      setError(err instanceof Error ? err.message : "Unable to create the crew.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="engage-modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="engage-modal crew-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Start a crew"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="engage-modal-head">
          <div>
            <p className="dash-eyebrow">New crew</p>
            <h2>Create a crew</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <p className="engage-modal-lede">Set a name, add a description, and invite people.</p>

        <label className="crew-field">
          <span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Sunday People" autoFocus />
        </label>
        <label className="crew-field">
          <span>Description</span>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} placeholder="Add a description (optional)" />
        </label>

        <div className="crew-field">
          <span>Crew picture</span>
          <label className="crew-picture-picker">
            {picturePreview ? <img src={picturePreview} alt="Crew picture preview" /> : <ImagePlus className="h-6 w-6" />}
            <span>{picture ? picture.name : "Choose a photo"}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => setPicture(event.target.files?.[0] ?? null)} />
          </label>
        </div>

        <div className="crew-field">
          <span>Color</span>
          <div className="crew-color-picker">
            {CREW_COLORS.map((value) => (
              <button type="button" key={value} className={`crew-color crew-color-${value} ${color === value ? "is-active" : ""}`} onClick={() => setColor(value)} aria-label={value} />
            ))}
          </div>
        </div>

        <div className="crew-field">
          <span>Invite people</span>
          <label className="crew-search">
            <Search className="h-4 w-4" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name or username" />
          </label>
          {selected.length > 0 && (
            <div className="crew-selected">
              {selected.map((person) => (
                <button type="button" key={person.id} onClick={() => setSelected((current) => current.filter((item) => item.id !== person.id))}>
                  {person.display_name} <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
          {(searching || results.length > 0) && (
            <div className="crew-search-results">
              {searching ? <p>Searching…</p> : results.filter((person) => !selected.some((item) => item.id === person.id)).map((person) => (
                <button type="button" key={person.id} onClick={() => { setSelected((current) => [...current, person]); setQuery(""); setResults([]); }}>
                  <span className="crew-result-avatar">
                    {person.avatar_url ? <img src={mediaUrl(person.avatar_url) ?? undefined} alt="" /> : initials(person.display_name)}
                  </span>
                  <span><strong>{person.display_name}</strong><small>@{person.username}</small></span>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="crew-error">{error}</p>}
        <div className="engage-modal-actions">
          <button type="button" className="dash-customise" onClick={onClose}>Cancel</button>
          <button type="submit" className="dash-primary" disabled={saving}>{saving ? "Creating…" : "Create crew"}</button>
        </div>
      </form>
    </div>
  );
}

function Crews() {
  const [crews, setCrews] = useState<CrewSummary[]>([]);
  const [conversationsById, setConversationsById] = useState<Record<string, Conversation>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.allSettled([getCrews(), getConversations()])
      .then(([crewResult, conversationResult]) => {
        if (crewResult.status === "rejected") {
          throw crewResult.reason;
        }
        setCrews(crewResult.value);
        if (conversationResult.status === "fulfilled") {
          setConversationsById(Object.fromEntries(conversationResult.value.map((conversation) => [conversation.id, conversation])));
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load your crews."))
      .finally(() => setLoading(false));
  }, []);

  const sortedCrews = [...crews].sort((left, right) => {
    const leftConversation = left.conversation_id ? conversationsById[left.conversation_id] : undefined;
    const rightConversation = right.conversation_id ? conversationsById[right.conversation_id] : undefined;
    return Date.parse(rightConversation?.last_active_at ?? right.created_at) - Date.parse(leftConversation?.last_active_at ?? left.created_at);
  });

  return (
    <div className="crews-page">
      <AppNav />
      <main className="crews-shell crews-index-shell">
        <header className="hub-page-heading">
          <h1>Crews</h1>
          <button type="button" className="dash-primary crew-start-button" onClick={() => setCreating(true)} aria-label="Start a crew"><Plus className="h-4 w-4" /><span>Start a crew</span></button>
        </header>

        {loading ? (
          <div className="crews-list" aria-label="Loading crews">
            {[0, 1, 2].map((index) => (
              <div key={index} className="crew-list-row crew-list-loading" aria-hidden="true">
                <span className="crew-list-avatar" />
                <span className="crew-list-copy"><i /><i /></span>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="crews-empty"><Users className="h-7 w-7" /><h3>We could not load your crews.</h3><p>{error}</p></div>
        ) : crews.length === 0 ? (
          <div className="crews-empty">
            <Users className="h-7 w-7" />
            <h3>No crews yet.</h3>
            <p>Create a crew to plan, chat, share photos, and manage a shared pot.</p>
            <button type="button" className="dash-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Start your first crew</button>
          </div>
        ) : (
          <>
            <div className="crews-list">
              {sortedCrews.map((crew) => {
                const conversation = crew.conversation_id ? conversationsById[crew.conversation_id] : undefined;
                const lastActive = conversation?.last_message?.created_at ?? conversation?.last_active_at ?? crew.created_at;
                const preview = crewPreview(crew, conversation);
                return (
                  <Link key={crew.id} to={`/crews/${crew.id}`} className="crew-list-row">
                    <span className="crew-list-avatar">
                      {crew.avatar_url ? <img src={mediaUrl(crew.avatar_url) ?? undefined} alt="" /> : initials(crew.name)}
                    </span>
                    <span className="crew-list-copy">
                      <span className="crew-list-heading">
                        <strong>{crew.name}</strong>
                        <time dateTime={lastActive}>{formatCrewTime(lastActive)}</time>
                      </span>
                      <span className="crew-list-preview-row">
                        <span className="crew-list-preview">{preview}</span>
                        {Boolean(conversation?.unread_count) && <span className="crew-list-unread" aria-label={`${conversation?.unread_count} unread messages`}>{conversation?.unread_count}</span>}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </main>

      {creating && (
        <NewCrewDialog
          onClose={() => setCreating(false)}
          onCreated={(crew) => {
            setCrews((current) => [crew, ...current]);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

export default Crews;
