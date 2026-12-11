import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus } from "lucide-react";
import { StatusViewer } from "@/components/StatusViewer";
import { useAuth } from "@/context/AppContext";
import { getStatusFeed, getMyStatuses, mediaUrl } from "@/lib/api";
import type { StatusGroup } from "@/lib/api";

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

export function StatusStrip() {
  const { currentUser } = useAuth();
  const [hasMine, setHasMine] = useState(false);
  const [feed, setFeed] = useState<StatusGroup[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [feedResult, mineResult] = await Promise.all([getStatusFeed(), getMyStatuses()]);
      setFeed(feedResult);
      setHasMine(mineResult.length > 0);
    } catch {
      setFeed([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const myName = currentUser?.display_name ?? "You";
  return (
    <section className="status-strip" aria-label="Status">
      <div className="status-strip-row">
        <Link className="status-tile" to="/status">
          <span className={`status-ring is-mine ${hasMine ? "has-status" : ""}`}>
            <Avatar name={myName} src={currentUser?.avatar_url ?? null} />
            <span className="status-mine-plus"><Plus className="h-3 w-3" /></span>
          </span>
          <span className="status-tile-name">Your status</span>
        </Link>

        {feed.map((group, index) => (
          <button
            key={group.user_id}
            type="button"
            className="status-tile"
            onClick={() => setViewerIndex(index)}
          >
            <span className={`status-ring ${group.viewed_all ? "is-viewed" : ""}`}>
              <Avatar name={group.display_name} src={group.avatar_url} />
            </span>
            <span className="status-tile-name">{group.display_name.split(/\s+/)[0]}</span>
          </button>
        ))}

        <Link className="status-strip-all" to="/status">
          View all <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {viewerIndex !== null && currentUser && (
        <StatusViewer
          groups={feed}
          startGroup={viewerIndex}
          currentUserId={currentUser.id}
          onClose={() => {
            setViewerIndex(null);
            void load();
          }}
        />
      )}
    </section>
  );
}
