import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, Check, ChevronDown, CircleDashed, ImagePlus, Pencil, Plus, Settings2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AppNav } from "@/components/AppNav";
import { StatusViewer } from "@/components/StatusViewer";
import { useAuth } from "@/context/AppContext";
import {
  STATUS_BG_COLORS,
  createStatus,
  deleteStatus,
  getConversations,
  getMyStatuses,
  getStatusFeed,
  getStatusViewers,
  getStatusSettings,
  updateStatusSettings,
  mediaUrl,
  uploadAttachment,
} from "@/lib/api";
import type { ConversationParticipant, StatusAudience, StatusGroup, StatusItem, StatusViewerInfo } from "@/lib/api";
import { timeAgo } from "@/lib/engage";
import { contactName } from "@/lib/chat";
import { Input } from "@/components/ui/input";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function Avatar({ name, src }: { name: string; src: string | null }) {
  return (
    <span className="status-avatar">
      {src ? <img src={mediaUrl(src) ?? undefined} alt="" /> : initials(name)}
    </span>
  );
}

function formatStatusTime(value: string) {
  const date = new Date(value);
  const time = date.toLocaleTimeString("en-ZA", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return `Today at ${time}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday at ${time}`;
  return `${date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" })} at ${time}`;
}

function StatusPage() {
  const { currentUser } = useAuth();
  const currentUserId = currentUser?.id;
  const [feed, setFeed] = useState<StatusGroup[]>([]);
  const [mine, setMine] = useState<StatusItem[]>([]);
  const [ownStatusSeenIds, setOwnStatusSeenIds] = useState<Set<string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audience, setAudience] = useState<StatusAudience | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [statusContacts, setStatusContacts] = useState<ConversationParticipant[]>([]);
  const [excludedUserIds, setExcludedUserIds] = useState<string[]>([]);
  const [sharedWithUserIds, setSharedWithUserIds] = useState<string[]>([]);
  const [privacySearch, setPrivacySearch] = useState("");
  const [viewersFor, setViewersFor] = useState<StatusItem | null>(null);
  const [viewers, setViewers] = useState<StatusViewerInfo[]>([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState("");
  const [viewer, setViewer] = useState<{ groups: StatusGroup[]; start: number } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(true);
  const [viewedOpen, setViewedOpen] = useState(true);

  const [kind, setKind] = useState<"photo" | "text">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [text, setText] = useState("");
  const [bgColor, setBgColor] = useState<string>(STATUS_BG_COLORS[0]);

  const visibleStatusContacts = useMemo(() => {
    const term = privacySearch.trim().toLowerCase();
    if (!term) return statusContacts;
    return statusContacts.filter((person) =>
      `${person.nickname ?? ""} ${person.display_name} ${person.username}`.toLowerCase().includes(term),
    );
  }, [privacySearch, statusContacts]);

  const feedRows = feed.map((group, index) => ({ group, index }));
  const recentFeed = feedRows.filter(({ group }) => !group.viewed_all);
  const viewedFeed = feedRows.filter(({ group }) => group.viewed_all);
  const hasNewOwnStatus = ownStatusSeenIds !== null && mine.some((status) => !ownStatusSeenIds.has(status.id));

  const load = useCallback(async () => {
    const [feedResult, mineResult] = await Promise.allSettled([getStatusFeed(), getMyStatuses()]);
    if (feedResult.status === "fulfilled") setFeed(feedResult.value);
    if (mineResult.status === "fulfilled") setMine(mineResult.value);
  }, []);

  useEffect(() => {
    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load status."))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    if (!currentUserId) return;
    try {
      const saved = localStorage.getItem(`engage:status:own-seen:${currentUserId}`);
      const ids: unknown = saved ? JSON.parse(saved) : [];
      setOwnStatusSeenIds(new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []));
    } catch {
      setOwnStatusSeenIds(new Set());
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const openSettings = async () => {
    setSettingsOpen(true); setSettingsError(""); setSettingsBusy(true);
    try {
      const [settings, current, archived] = await Promise.all([
        getStatusSettings(),
        getConversations(false),
        getConversations(true),
      ]);
      setAudience(settings.audience);
      const contacts = new Map<string, ConversationParticipant>();
      for (const conversation of [...current, ...archived]) {
        for (const person of conversation.participants) {
          if (person.id !== currentUser?.id) contacts.set(person.id, person);
        }
      }
      const contactIds = new Set(contacts.keys());
      setExcludedUserIds(settings.excluded_user_ids.filter((id) => contactIds.has(id)));
      setSharedWithUserIds(settings.shared_with_user_ids.filter((id) => contactIds.has(id)));
      setStatusContacts([...contacts.values()].sort((a, b) => contactName(a).localeCompare(contactName(b))));
    }
    catch { setSettingsError("Unable to load status settings. Please try again."); }
    finally { setSettingsBusy(false); }
  };

  const saveAudience = async (
    value: StatusAudience,
    excluded = excludedUserIds,
    sharedWith = sharedWithUserIds,
  ) => {
    setSettingsBusy(true); setSettingsError("");
    try {
      const saved = await updateStatusSettings({
        audience: value,
        excluded_user_ids: excluded,
        shared_with_user_ids: sharedWith,
      });
      setAudience(saved.audience);
      setExcludedUserIds(saved.excluded_user_ids);
      setSharedWithUserIds(saved.shared_with_user_ids);
    }
    catch { setSettingsError("Unable to save status settings. Please try again."); }
    finally { setSettingsBusy(false); }
  };

  const changeAudienceContact = (personId: string) => {
    if (audience === "exclude") {
      const next = excludedUserIds.includes(personId)
        ? excludedUserIds.filter((id) => id !== personId)
        : [...excludedUserIds, personId];
      void saveAudience(audience, next, sharedWithUserIds);
    } else if (audience === "only_share_with") {
      const next = sharedWithUserIds.includes(personId)
        ? sharedWithUserIds.filter((id) => id !== personId)
        : [...sharedWithUserIds, personId];
      void saveAudience(audience, excludedUserIds, next);
    }
  };

  const openViewers = async (item: StatusItem) => {
    setViewersFor(item); setViewers([]); setViewersError(""); setViewersLoading(true);
    try { setViewers(await getStatusViewers(item.id)); }
    catch { setViewersError("Unable to load viewers. Please try again."); }
    finally { setViewersLoading(false); }
  };

  const post = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (kind === "photo" && !file) {
      setError("Choose a photo first.");
      return;
    }
    if (kind === "text" && !text.trim()) {
      setError("Write something for your status.");
      return;
    }
    setBusy(true);
    try {
      if (kind === "photo") {
        const attachment = await uploadAttachment(file as File);
        await createStatus({
          kind: "photo",
          attachment_id: attachment.id,
          caption: caption.trim() || null,
        });
        setFile(null);
        setCaption("");
      } else {
        await createStatus({ kind: "text", text: text.trim(), bg_color: bgColor });
        setText("");
      }
      await load();
      setComposerOpen(false);
      setNotice("Status posted. It disappears after 24 hours.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to post your status.");
    } finally {
      setBusy(false);
    }
  };

  const removeStatus = async (statusId: string) => {
    setBusy(true);
    setError("");
    try {
      await deleteStatus(statusId);
      await load();
      setViewer(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete this status.");
    } finally {
      setBusy(false);
    }
  };

  const openMine = () => {
    if (!currentUser || mine.length === 0) return;
    const seenIds = new Set(mine.map((status) => status.id));
    setOwnStatusSeenIds(seenIds);
    try {
      localStorage.setItem(`engage:status:own-seen:${currentUser.id}`, JSON.stringify([...seenIds]));
    } catch { /* Keep the current session usable if storage is unavailable. */ }
    const oldestFirst = [...mine].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    setViewer({
      groups: [
        {
          user_id: currentUser.id,
          username: currentUser.username,
          display_name: currentUser.display_name,
          avatar_url: currentUser.avatar_url,
          viewed_all: false,
          statuses: oldestFirst,
        },
      ],
      start: 0,
    });
  };

  const renderStatusRows = (rows: Array<{ group: StatusGroup; index: number }>) => (
    <div className="status-contact-list">
      {rows.map(({ group, index }) => {
        const latest = group.statuses[group.statuses.length - 1];
        return (
          <button
            key={group.user_id}
            type="button"
            className="status-person-row"
            onClick={() => setViewer({ groups: feed, start: index })}
          >
            <span className={`status-ring ${group.viewed_all ? "is-viewed" : ""}`}>
              <Avatar name={group.display_name} src={group.avatar_url} />
            </span>
            <span className="status-person-copy">
              <strong>{group.display_name}</strong>
              {latest && <small>{formatStatusTime(latest.created_at)}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="status-page">
      <AppNav />
      <main className="status-shell">
        <div className="status-layout">
          <aside className="status-contacts">
            <div className="status-contacts-title">
              <h1>Status</h1>
              <button type="button" className="status-settings-button" onClick={() => void openSettings()} aria-label="Status settings" title="Status settings">
                <Settings2 size={18} />
              </button>
            </div>
            {error && <p className="status-error" role="alert">{error}</p>}
            {notice && <p className="status-notice"><Check className="h-4 w-4" /> {notice}</p>}

            <div className="status-my-entry">
              <button
                type="button"
                className="status-person-row status-my-row"
                onClick={() => {
                  if (mine.length) openMine();
                  else { setKind("photo"); setComposerOpen(true); }
                }}
              >
                <span className={`status-ring status-ring-self is-mine ${mine.length ? "has-status" : ""} ${hasNewOwnStatus ? "is-new" : "is-viewed"}`}>
                  <Avatar name={currentUser?.display_name ?? "You"} src={currentUser?.avatar_url ?? null} />
                </span>
                <span className="status-person-copy">
                  <strong>My status</strong>
                  <small>{mine.length ? `${mine.length} update${mine.length === 1 ? "" : "s"}` : "Click to add status update"}</small>
                </span>
              </button>
              <button
                type="button"
                className="status-mine-add"
                onClick={() => { setKind("photo"); setComposerOpen(true); }}
                aria-label="Add a status"
                title="Add a status"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="status-feed-sections">
              <section className="status-feed-section">
                <div className="status-section-heading">
                  <h2 className="status-recent-heading">Recent updates</h2>
                  <button
                    type="button"
                    className="status-section-toggle"
                    aria-expanded={recentOpen}
                    aria-controls="recent-status-updates"
                    aria-label={`${recentOpen ? "Collapse" : "Expand"} recent updates`}
                    onClick={() => setRecentOpen((open) => !open)}
                  >
                    <ChevronDown className={recentOpen ? "is-open" : ""} size={17} />
                  </button>
                </div>
                <div id="recent-status-updates" className="status-section-content" hidden={!recentOpen}>
                  {loading ? (
                    <p className="status-muted status-sidebar-note">Loading statuses…</p>
                  ) : recentFeed.length ? (
                    renderStatusRows(recentFeed)
                  ) : (
                    <p className="status-muted status-sidebar-note">No recent updates.</p>
                  )}
                </div>
              </section>
              <section className="status-feed-section">
                <div className="status-section-heading">
                  <h2 className="status-recent-heading">Viewed updates</h2>
                  <button
                    type="button"
                    className="status-section-toggle"
                    aria-expanded={viewedOpen}
                    aria-controls="viewed-status-updates"
                    aria-label={`${viewedOpen ? "Collapse" : "Expand"} viewed updates`}
                    onClick={() => setViewedOpen((open) => !open)}
                  >
                    <ChevronDown className={viewedOpen ? "is-open" : ""} size={17} />
                  </button>
                </div>
                <div id="viewed-status-updates" className="status-section-content" hidden={!viewedOpen}>
                  {loading ? null : viewedFeed.length ? (
                    renderStatusRows(viewedFeed)
                  ) : (
                    <p className="status-muted status-sidebar-note">No viewed updates.</p>
                  )}
                </div>
              </section>
            </div>
          </aside>

          <section className="status-main">
            <div className="status-main-empty">
              <CircleDashed className="status-main-icon" />
              <h2>Share statuses</h2>
              <p>{mine.length ? "Select My status to view your updates." : "Share photos and text updates that disappear after 24 hours."}</p>
              <div className="status-create-actions">
                <button type="button" onClick={() => { setKind("text"); setComposerOpen(true); }}>
                  <Pencil className="h-4 w-4" /> Text status
                </button>
                <button type="button" onClick={() => { setKind("photo"); setComposerOpen(true); }}>
                  <Camera className="h-4 w-4" /> Photo or video
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent className="status-dialog status-compose-dialog">
          <DialogHeader><DialogTitle>Create a status</DialogTitle><DialogDescription>Choose a photo or share a short text update.</DialogDescription></DialogHeader>
          <form className="status-composer" onSubmit={post}>
            <div className="status-segments" role="tablist" aria-label="Status type">
              <button type="button" className={kind === "photo" ? "is-active" : ""} onClick={() => setKind("photo")}><ImagePlus className="h-4 w-4" /> Photo</button>
              <button type="button" className={kind === "text" ? "is-active" : ""} onClick={() => setKind("text")}>Text</button>
            </div>
            {kind === "photo" ? (
              <>
                <label className={`status-photo-drop ${preview ? "has-preview" : ""}`}>
                  {preview ? <img src={preview} alt="" /> : <><ImagePlus className="h-7 w-7" /><span>Choose a photo</span></>}
                  <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                </label>
                <input className="status-input" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Add a caption (optional)" maxLength={500} />
              </>
            ) : (
              <>
                <div className="status-text-preview" style={{ background: bgColor }}><p>{text.trim() || "Your words here"}</p></div>
                <textarea className="status-input" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a status..." maxLength={280} rows={3} />
                <div className="status-swatches" aria-label="Background colour">
                  {STATUS_BG_COLORS.map((color) => <button key={color} type="button" className={color === bgColor ? "is-active" : ""} style={{ background: color }} onClick={() => setBgColor(color)} aria-label={`Background ${color}`} />)}
                </div>
                <p className="status-counter">{text.length}/280</p>
              </>
            )}
            {error && <p className="status-error" role="alert">{error}</p>}
            <button type="submit" className="status-post" disabled={busy}><Plus className="h-4 w-4" /> {busy ? "Posting…" : "Post status"}</button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="status-dialog">
          <DialogHeader><DialogTitle>Status privacy</DialogTitle><DialogDescription>Choose who can see your active and future statuses.</DialogDescription></DialogHeader>
          {settingsError && <p role="alert" className="status-dialog-error">{settingsError}</p>}
          {audience && <fieldset className="status-privacy-options" disabled={settingsBusy}>
            <legend className="sr-only">Who can see your statuses</legend>
            <label><input type="radio" name="status-audience" checked={audience === "conversations"} onChange={() => void saveAudience("conversations")} /><span><strong>My contacts</strong><small>People you share a conversation with.</small></span></label>
            <label><input type="radio" name="status-audience" checked={audience === "exclude"} onChange={() => void saveAudience("exclude")} /><span><strong>My contacts except…</strong><small>Hide your status from selected people.</small></span></label>
            <label><input type="radio" name="status-audience" checked={audience === "only_share_with"} onChange={() => void saveAudience("only_share_with")} /><span><strong>Only share with…</strong><small>Show your status only to selected people.</small></span></label>
          </fieldset>}
          {audience && audience !== "conversations" && (
            <div className="status-audience-picker">
              <Input value={privacySearch} onChange={(event) => setPrivacySearch(event.target.value)} placeholder="Find a contact" aria-label="Find a contact" />
              <div className="status-audience-contacts">
                {visibleStatusContacts.map((person) => {
                  const selected = audience === "exclude"
                    ? excludedUserIds.includes(person.id)
                    : sharedWithUserIds.includes(person.id);
                  return (
                    <label key={person.id}>
                      <input type="checkbox" checked={selected} onChange={() => changeAudienceContact(person.id)} disabled={settingsBusy} />
                      <Avatar name={contactName(person)} src={person.avatar_url} />
                      <span><strong>{contactName(person)}</strong><small>@{person.username}</small></span>
                    </label>
                  );
                })}
                {visibleStatusContacts.length === 0 && <p className="status-muted">No contacts found.</p>}
              </div>
            </div>
          )}
          {settingsBusy && <p role="status">Saving or loading…</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(viewersFor)} onOpenChange={(open) => { if (!open) setViewersFor(null); }}>
        <DialogContent className="status-dialog">
          <DialogHeader><DialogTitle>Status views</DialogTitle><DialogDescription>People who viewed this status. Your own views aren’t counted.</DialogDescription></DialogHeader>
          {viewersLoading ? <p role="status">Loading viewers…</p> : viewersError ? <p role="alert" className="status-dialog-error">{viewersError}</p> : viewers.length === 0 ? <p className="status-muted">No views yet.</p> : <ul className="status-viewers-list">{viewers.map((person) => <li key={person.id}><Avatar name={person.display_name} src={person.avatar_url} /><span><strong>{person.display_name}</strong><small>@{person.username} · {timeAgo(person.viewed_at)}</small></span></li>)}</ul>}
        </DialogContent>
      </Dialog>

      {viewer && currentUser && (
        <StatusViewer
          groups={viewer.groups}
          startGroup={viewer.start}
          currentUserId={currentUser.id}
          onViewers={(statusId) => {
            const status = mine.find((item) => item.id === statusId);
            if (status) void openViewers(status);
          }}
          onDelete={(statusId) => void removeStatus(statusId)}
          onClose={() => {
            setViewer(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

export default StatusPage;
