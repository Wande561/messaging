import { useCallback, useEffect, useState } from "react";
import { Check, Eye, ImagePlus, Plus, Settings2, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AppNav } from "@/components/AppNav";
import { StatusViewer } from "@/components/StatusViewer";
import { useAuth } from "@/context/AppContext";
import {
  STATUS_BG_COLORS,
  createStatus,
  deleteStatus,
  getMyStatuses,
  getStatusFeed,
  getStatusViewers,
  getStatusSettings,
  updateStatusSettings,
  mediaUrl,
  uploadAttachment,
} from "@/lib/api";
import type { StatusAudience, StatusGroup, StatusItem, StatusViewerInfo } from "@/lib/api";
import { timeAgo } from "@/lib/engage";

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

function StatusPage() {
  const { currentUser } = useAuth();
  const [feed, setFeed] = useState<StatusGroup[]>([]);
  const [mine, setMine] = useState<StatusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audience, setAudience] = useState<StatusAudience | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [viewersFor, setViewersFor] = useState<StatusItem | null>(null);
  const [viewers, setViewers] = useState<StatusViewerInfo[]>([]);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState("");
  const [viewer, setViewer] = useState<{ groups: StatusGroup[]; start: number } | null>(null);

  const [kind, setKind] = useState<"photo" | "text">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [text, setText] = useState("");
  const [bgColor, setBgColor] = useState<string>(STATUS_BG_COLORS[0]);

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
    try { setAudience((await getStatusSettings()).audience); }
    catch { setSettingsError("Unable to load status settings. Please try again."); }
    finally { setSettingsBusy(false); }
  };

  const changeAudience = async (value: StatusAudience) => {
    setSettingsBusy(true); setSettingsError("");
    try { setAudience((await updateStatusSettings(value)).audience); }
    catch { setSettingsError("Unable to save status settings. Please try again."); }
    finally { setSettingsBusy(false); }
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete this status.");
    } finally {
      setBusy(false);
    }
  };

  const openMine = () => {
    if (!currentUser) return;
    setViewer({
      groups: [
        {
          user_id: currentUser.id,
          username: currentUser.username,
          display_name: currentUser.display_name,
          avatar_url: currentUser.avatar_url,
          viewed_all: false,
          statuses: mine,
        },
      ],
      start: 0,
    });
  };

  return (
    <div className="status-page">
      <AppNav />
      <main className="status-shell">
        <header className="status-hero">
          <div className="status-title-row"><h1>Status</h1><button type="button" className="status-settings-button" onClick={() => void openSettings()}><Settings2 size={17} /> Status settings</button></div>
          <p>Photos and notes from the people you talk to. Everything here disappears after 24 hours.</p>
        </header>

        {error && <p className="status-error" role="alert">{error}</p>}
        {notice && <p className="status-notice"><Check className="h-4 w-4" /> {notice}</p>}

        <div className="status-layout">
          <div className="status-column">
            <form className="status-composer" onSubmit={post}>
              <h2>Share a status</h2>
              <p className="status-composer-help">Share a photo or a note for 24 hours.</p>
              <div className="status-segments" role="tablist" aria-label="Status type">
                <button
                  type="button"
                  className={kind === "photo" ? "is-active" : ""}
                  onClick={() => setKind("photo")}
                >
                  <ImagePlus className="h-4 w-4" /> Photo
                </button>
                <button
                  type="button"
                  className={kind === "text" ? "is-active" : ""}
                  onClick={() => setKind("text")}
                >
                  Text
                </button>
              </div>

              {kind === "photo" ? (
                <>
                  <label className={`status-photo-drop ${preview ? "has-preview" : ""}`}>
                    {preview ? (
                      <img src={preview} alt="" />
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7" />
                        <span>Choose a photo</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    />
                  </label>
                  <input
                    className="status-input"
                    value={caption}
                    onChange={(event) => setCaption(event.target.value)}
                    placeholder="Add a caption (optional)"
                    maxLength={500}
                  />
                </>
              ) : (
                <>
                  <div className="status-text-preview" style={{ background: bgColor }}>
                    <p>{text.trim() || "Your words here"}</p>
                  </div>
                  <textarea
                    className="status-input"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    placeholder="Write a status..."
                    maxLength={280}
                    rows={3}
                  />
                  <div className="status-swatches" aria-label="Background colour">
                    {STATUS_BG_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={color === bgColor ? "is-active" : ""}
                        style={{ background: color }}
                        onClick={() => setBgColor(color)}
                        aria-label={`Background ${color}`}
                      />
                    ))}
                  </div>
                  <p className="status-counter">{text.length}/280</p>
                </>
              )}

              <button type="submit" className="status-post" disabled={busy}>
                <Plus className="h-4 w-4" /> {busy ? "Posting..." : "Post status"}
              </button>
            </form>

            <section className="status-mine">
              <h2>Your status</h2>
              {mine.length === 0 ? (
                <p className="status-muted">Nothing posted yet. Your status shows here for 24 hours.</p>
              ) : (
                mine.map((status) => (
                  <div key={status.id} className="status-mine-row">
                    <button
                      type="button"
                      className="status-mine-thumb"
                      style={status.kind === "text" ? { background: status.bg_color } : undefined}
                      onClick={openMine}
                      aria-label="View your status"
                    >
                      {status.kind === "photo" && status.image_url ? (
                        <img src={mediaUrl(status.image_url) ?? undefined} alt="" />
                      ) : (
                        <span>{(status.text ?? "").slice(0, 42)}</span>
                      )}
                    </button>
                    <div className="status-mine-meta">
                      <strong>{status.kind === "photo" ? status.caption || "Photo status" : status.text}</strong>
                      <small>{timeAgo(status.created_at)}</small>
                      <button type="button" className="status-viewers-link" onClick={() => void openViewers(status)}><Eye className="h-3.5 w-3.5" /> {status.view_count} {status.view_count === 1 ? "view" : "views"}</button>
                    </div>
                    <button
                      type="button"
                      className="status-mine-delete"
                      onClick={() => void removeStatus(status.id)}
                      disabled={busy}
                      aria-label="Delete status"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </section>
          </div>

          <section className="status-feed">
            <h2>From your people</h2>
            {loading ? (
              <p className="status-muted">Loading status...</p>
            ) : feed.length === 0 ? (
              <div className="status-feed-empty">
                <p>No statuses yet.</p>
                <span>When someone you talk to posts a status, it shows up here for 24 hours.</span>
              </div>
            ) : (
              <div className="status-feed-grid">
                {feed.map((group, groupIndex) => {
                  const latest = group.statuses[group.statuses.length - 1];
                  return (
                    <button
                      key={group.user_id}
                      type="button"
                      className="status-feed-card"
                      onClick={() => setViewer({ groups: feed, start: groupIndex })}
                    >
                      <span
                        className="status-feed-preview"
                        style={latest.kind === "text" ? { background: latest.bg_color } : undefined}
                      >
                        {latest.kind === "photo" && latest.image_url ? (
                          <img src={mediaUrl(latest.image_url) ?? undefined} alt="" />
                        ) : (
                          <span className="status-feed-text">{latest.text}</span>
                        )}
                      </span>
                      <span className="status-feed-head">
                        <span className={`status-ring ${group.viewed_all ? "is-viewed" : ""}`}>
                          <Avatar name={group.display_name} src={group.avatar_url} />
                        </span>
                        <span className="status-feed-who">
                          <strong>{group.display_name}</strong>
                          <small>{timeAgo(latest.created_at)}</small>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="status-dialog">
          <DialogHeader><DialogTitle>Status privacy</DialogTitle><DialogDescription>Choose who can see your statuses. This applies to active and future statuses.</DialogDescription></DialogHeader>
          {settingsError && <p role="alert" className="status-dialog-error">{settingsError}</p>}
          {audience && <fieldset className="status-privacy-options" disabled={settingsBusy}>
            <legend className="sr-only">Who can see your statuses</legend>
            <label><input type="radio" name="status-audience" checked={audience === "conversations"} onChange={() => void changeAudience("conversations")} /><span><strong>People I chat with</strong><small>People in your conversations, except blocked users.</small></span></label>
            <label><input type="radio" name="status-audience" checked={audience === "only_me"} onChange={() => void changeAudience("only_me")} /><span><strong>Only me</strong><small>Your statuses are hidden from everyone else.</small></span></label>
          </fieldset>}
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
