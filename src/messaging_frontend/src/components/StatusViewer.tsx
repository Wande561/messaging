import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Send, Trash2, X } from "lucide-react";
import { createConversation, mediaUrl, sendConversationMessage, viewStatus } from "@/lib/api";
import type { StatusGroup } from "@/lib/api";
import { timeAgo } from "@/lib/engage";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function StatusViewer({
  groups,
  startGroup,
  currentUserId,
  onClose,
  onViewed,
  onViewers,
  onDelete,
}: {
  groups: StatusGroup[];
  startGroup: number;
  currentUserId: string;
  onClose: () => void;
  onViewed?: (statusId: string) => void;
  onViewers?: (statusId: string) => void;
  onDelete?: (statusId: string) => void;
}) {
  const [groupIndex, setGroupIndex] = useState(startGroup);
  const firstUnviewed = groups[startGroup]?.statuses.findIndex((entry) => !entry.viewed_by_me) ?? -1;
  const [statusIndex, setStatusIndex] = useState(firstUnviewed >= 0 ? firstUnviewed : 0);
  const [reply, setReply] = useState("");
  const [replyState, setReplyState] = useState<"idle" | "sending" | "sent">("idle");
  const viewedRef = useRef<Set<string>>(new Set());

  const group = groups[groupIndex];
  const status = group?.statuses[statusIndex];

  const advance = useCallback(() => {
    if (!group) return;
    if (statusIndex < group.statuses.length - 1) {
      setStatusIndex(statusIndex + 1);
    } else if (groupIndex < groups.length - 1) {
      setGroupIndex(groupIndex + 1);
      setStatusIndex(0);
    } else {
      onClose();
    }
  }, [group, statusIndex, groupIndex, groups.length, onClose]);

  const goBack = useCallback(() => {
    if (statusIndex > 0) {
      setStatusIndex(statusIndex - 1);
    } else if (groupIndex > 0) {
      setGroupIndex(groupIndex - 1);
      setStatusIndex(groups[groupIndex - 1].statuses.length - 1);
    }
  }, [statusIndex, groupIndex, groups]);

  useEffect(() => {
    setReply("");
    setReplyState("idle");
    if (!status) return;
    if (status.user_id !== currentUserId && !viewedRef.current.has(status.id)) {
      viewedRef.current.add(status.id);
      void viewStatus(status.id).then(() => onViewed?.(status.id)).catch(() => undefined);
    }
    if (status.user_id === currentUserId) return;
    const timer = window.setTimeout(advance, 5000);
    return () => window.clearTimeout(timer);
  }, [status?.id, currentUserId, advance, onViewed]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") advance();
      if (event.key === "ArrowLeft") goBack();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [advance, goBack, onClose]);

  if (!group || !status) return null;

  const isOwn = status.user_id === currentUserId;

  const sendReply = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = reply.trim();
    if (!text || replyState === "sending") return;
    setReplyState("sending");
    try {
      const conversation = await createConversation(status.user_id);
      await sendConversationMessage(conversation.id, text);
      setReply("");
      setReplyState("sent");
    } catch {
      setReplyState("idle");
    }
  };

  return (
    <div className="status-viewer" role="dialog" aria-modal="true" aria-label={`Status by ${group.display_name}`}>
      <div className="status-viewer-card">
        <div className="status-viewer-media">
          {status.kind === "photo" && status.image_url ? (
            <img src={mediaUrl(status.image_url) ?? undefined} alt="" />
          ) : (
            <div className="status-viewer-text" style={{ background: status.bg_color }}>
              <p>{status.text}</p>
            </div>
          )}

          <div className="status-viewer-bars">
            {group.statuses.map((entry, index) => (
              <span key={entry.id} className="status-viewer-bar">
                {index < statusIndex && <i className="is-done" />}
                {index === statusIndex && <i key={status.id} className={isOwn ? "is-done" : "is-playing"} />}
              </span>
            ))}
          </div>

          <div className="status-viewer-head">
            <span className="status-viewer-avatar">
              {group.avatar_url ? (
                <img src={mediaUrl(group.avatar_url) ?? undefined} alt="" />
              ) : (
                initials(group.display_name)
              )}
            </span>
            <span className="status-viewer-who">
              <strong>{group.display_name}</strong>
              <small>{timeAgo(status.created_at)}</small>
            </span>
            {isOwn && onViewers ? (
              <button
                type="button"
                className="status-viewer-views"
                onClick={() => onViewers(status.id)}
                aria-label={`View ${status.view_count} status viewers`}
              >
                <Eye className="h-3.5 w-3.5" /> {status.view_count}
              </button>
            ) : isOwn ? (
              <span className="status-viewer-views"><Eye className="h-3.5 w-3.5" /> {status.view_count}</span>
            ) : null}
            {isOwn && onDelete && (
              <button
                type="button"
                className="status-viewer-delete"
                onClick={() => onDelete(status.id)}
                aria-label="Delete status"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button type="button" className="status-viewer-close" onClick={onClose} aria-label="Close status">
              <X className="h-5 w-5" />
            </button>
          </div>

          <button type="button" className="status-viewer-zone is-prev" onClick={goBack} aria-label="Previous status">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button type="button" className="status-viewer-zone is-next" onClick={advance} aria-label="Next status">
            <ChevronRight className="h-6 w-6" />
          </button>

          {status.kind === "photo" && status.caption && (
            <p className="status-viewer-caption">{status.caption}</p>
          )}
        </div>

        {!isOwn && (
          <form className="status-viewer-reply" onSubmit={sendReply}>
            <input
              value={reply}
              onChange={(event) => {
                setReply(event.target.value);
                setReplyState("idle");
              }}
              placeholder={`Reply to ${group.display_name.split(/\s+/)[0]}...`}
              maxLength={2000}
              aria-label="Reply to status"
            />
            <button type="submit" disabled={!reply.trim() || replyState === "sending"} aria-label="Send reply">
              <Send className="h-4 w-4" />
            </button>
            {replyState === "sent" && <span className="status-viewer-sent">Sent</span>}
          </form>
        )}
      </div>
    </div>
  );
}
