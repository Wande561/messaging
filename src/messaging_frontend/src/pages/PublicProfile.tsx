import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CalendarDays,
  Check,
  Copy,
  LogIn,
  MessageCircle,
  Pencil,
  ShieldCheck,
  Sparkles,
  UserX,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AppContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useRealtime } from "@/hooks/useRealtime";
import { blockUser, createConversation, mediaUrl, unblockUser } from "@/lib/api";
import type { PublicProfile as PublicProfileData, RealtimeEvent } from "@/lib/api";
import { presenceLabel } from "@/lib/chat";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function joinedLabel(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function LayoutDashboardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function PublicProfile() {
  const { username = "" } = useParams<{ username: string }>();
  const { fetchPublicProfile, currentUser } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [starting, setStarting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setNotFound(false);
    fetchPublicProfile(username)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setProfile(null);
        if (err instanceof Error && /not found/i.test(err.message)) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : "Unable to load this profile.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [username, fetchPublicProfile]);

  const isSelf = Boolean(
    profile && currentUser && currentUser.username.toLowerCase() === profile.username.toLowerCase(),
  );

  const handlePresence = (event: RealtimeEvent) => {
    if (!profile) return;
    if (
      (event.type === "presence.online" || event.type === "presence.offline") &&
      event.user_id === profile.id
    ) {
      setProfile((current) =>
        current
          ? {
              ...current,
              is_online: event.type === "presence.online",
              last_seen_at:
                event.type === "presence.offline" ? current.last_seen_at : current.last_seen_at,
            }
          : current,
      );
    }
    if (event.type === "presence.last_seen" && event.user_id === profile.id) {
      setProfile((current) =>
        current ? { ...current, last_seen_at: event.last_seen_at, is_online: false } : current,
      );
    }
  };

  useRealtime({ enabled: Boolean(currentUser) && Boolean(profile) && !isSelf, onEvent: handlePresence });

  const startConversation = async () => {
    if (!profile) return;
    if (!currentUser) {
      navigate("/");
      return;
    }
    setStarting(true);
    setActionError("");
    try {
      const conversation = await createConversation(profile.id);
      navigate(`/chat?c=${encodeURIComponent(conversation.id)}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to start the conversation.");
    } finally {
      setStarting(false);
    }
  };

  const toggleBlock = async () => {
    if (!profile) return;
    if (!currentUser) {
      navigate("/");
      return;
    }
    setBlocking(true);
    setActionError("");
    try {
      if (profile.is_blocked) {
        await unblockUser(profile.id);
      } else {
        await blockUser(profile.id);
      }
      setProfile(await fetchPublicProfile(profile.username));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update blocking.");
    } finally {
      setBlocking(false);
    }
  };

  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setActionError("Unable to copy the profile link.");
    }
  };

  const firstName = profile?.display_name.split(/\s+/)[0] ?? "";

  return (
    <main className="pp-page">
      <div className="pp-ambient" aria-hidden="true">
        <span className="pp-orb pp-orb-a" />
        <span className="pp-orb pp-orb-b" />
        <span className="pp-orb pp-orb-c" />
      </div>

      <div className="pp-shell">
        <header className="pp-topbar">
          <button type="button" className="pp-back" onClick={() => navigate(-1)} aria-label="Go back">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="pp-titleblock">
            <p className="pp-kicker">Engage / Community</p>
            <h1 className="pp-page-title">Member profile</h1>
          </div>
          <div className="pp-top-actions">
            {currentUser ? (
              <Link to="/dashboard" className="pp-login"><LayoutDashboardIcon /> Open Engage</Link>
            ) : (
              <Link to="/" className="pp-login"><LogIn className="h-3.5 w-3.5" /> Log in</Link>
            )}
            <ThemeToggle />
          </div>
        </header>

        {loading ? (
          <div className="pp-grid">
            <section className="pp-card pp-loading-card">
              <div className="pp-cover pp-skeleton-cover" />
              <div className="pp-body">
                <div className="pp-identity">
                  <div className="pp-avatar pp-skeleton-avatar" />
                  <div className="pp-skeleton-stack">
                    <span className="pp-skeleton-line w-40" />
                    <span className="pp-skeleton-line w-24" />
                  </div>
                </div>
                <span className="pp-skeleton-line w-64" />
                <span className="pp-skeleton-line w-full" />
                <span className="pp-skeleton-line w-3/4" />
              </div>
            </section>
            <aside className="pp-side">
              <div className="pp-connect pp-skeleton-panel" />
              <div className="pp-side-card pp-skeleton-panel h-24" />
            </aside>
          </div>
        ) : notFound ? (
          <div className="pp-state">
            <span className="pp-state-icon"><UserX className="h-6 w-6" /></span>
            <p className="pp-kicker">No profile found</p>
            <h2>This person isn&apos;t here.</h2>
            <p>The account may have been removed, renamed, or made unavailable.</p>
            <Button className="pp-state-button" onClick={() => navigate("/discover")}>
              Discover people
            </Button>
          </div>
        ) : error ? (
          <div className="pp-state">
            <span className="pp-state-icon is-error"><AlertCircle className="h-6 w-6" /></span>
            <p className="pp-kicker">Something went wrong</p>
            <h2>We couldn&apos;t open this profile.</h2>
            <p role="alert">{error}</p>
            <Button className="pp-state-button" onClick={() => navigate("/discover")}>
              Discover people
            </Button>
          </div>
        ) : profile ? (
          <div className="pp-grid">
            <section className="pp-card">
              <div className="pp-cover">
                <span className="pp-cover-label"><Sparkles className="h-3.5 w-3.5" /> A little corner of Engage</span>
                <span className="pp-cover-since">Member since {new Date(profile.created_at).getFullYear()}</span>
                <span className="pp-cover-letter" aria-hidden="true">
                  {profile.display_name.charAt(0).toUpperCase()}
                </span>
                <span className="pp-cover-orbit" aria-hidden="true" />
                <span className="pp-cover-ring" aria-hidden="true" />
              </div>

              <div className="pp-body">
                <div className="pp-identity">
                  <div className="pp-avatar-wrap">
                    <Avatar className="pp-avatar">
                      <AvatarImage src={mediaUrl(profile.avatar_url)} alt={profile.display_name} />
                      <AvatarFallback>{initials(profile.display_name)}</AvatarFallback>
                    </Avatar>
                  </div>
                  <div className="pp-nameline">
                    <span className="pp-presence">
                      {isSelf ? "This is your profile" : presenceLabel(profile.is_online, profile.last_seen_at)}
                    </span>
                    <h2 className="pp-name">{profile.display_name}</h2>
                    <p className="pp-handle">@{profile.username}</p>
                  </div>
                </div>

                <div className="pp-about">
                  <span className="pp-label">About</span>
                  <p className={`pp-bio ${profile.bio ? "" : "is-empty"}`}>
                    {profile.bio || "No bio yet — just good conversations."}
                  </p>
                </div>

                <div className="pp-facts">
                  <div className="pp-fact">
                    <span className="pp-fact-label">Status</span>
                    <span className="pp-fact-value">{profile.status || "Available"}</span>
                  </div>
                  <div className="pp-fact">
                    <span className="pp-fact-label"><CalendarDays className="h-3.5 w-3.5" /> Member since</span>
                    <span className="pp-fact-value">{joinedLabel(profile.created_at)}</span>
                  </div>
                  <div className="pp-fact">
                    <span className="pp-fact-label"><MessageCircle className="h-3.5 w-3.5" /> Messages</span>
                    <span className="pp-fact-value">
                      {profile.is_blocked ? "Blocked" : profile.can_message ? "Open" : "Closed"}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <aside className="pp-side">
              <div className={`pp-connect ${isSelf ? "is-self" : ""}`}>
                <span className="pp-connect-orbit" aria-hidden="true" />
                <span className="pp-connect-icon"><MessageCircle className="h-5 w-5" /></span>
                <p className="pp-connect-kicker">{isSelf ? "Your profile" : "Say hello"}</p>
                <h3>
                  {isSelf
                    ? "This is how others see you."
                    : `Start a conversation with ${firstName}.`}
                </h3>
                <p className="pp-connect-copy">
                  {isSelf
                    ? "Update your photo, bio and status whenever you like."
                    : "A private, direct line — no feed, no noise, just the two of you."}
                </p>

                {isSelf ? (
                  <Button asChild className="pp-connect-primary">
                    <Link to="/settings">
                      <Pencil className="mr-2 h-4 w-4" />
                      Edit profile
                    </Link>
                  </Button>
                ) : (
                  <>
                    <Button
                      onClick={() => void startConversation()}
                      disabled={starting || !profile.can_message}
                      title={profile.can_message ? undefined : "This user is not accepting new conversations"}
                      className="pp-connect-primary"
                    >
                      <MessageCircle className="mr-2 h-4 w-4" />
                      {starting ? "Opening…" : `Message ${firstName}`}
                    </Button>
                    {currentUser && (
                      <button
                        type="button"
                        onClick={() => void toggleBlock()}
                        disabled={blocking}
                        className={`pp-connect-secondary ${profile.is_blocked ? "is-unblock" : "is-block"}`}
                      >
                        <Ban className="h-4 w-4" />
                        {blocking ? "Updating…" : profile.is_blocked ? "Unblock this person" : "Block this person"}
                      </button>
                    )}
                  </>
                )}

                {!isSelf && !profile.can_message && (
                  <p className="pp-connect-note">
                    {profile.is_blocked
                      ? "You blocked this person. Unblock them to exchange messages again."
                      : "This person is not accepting new conversations right now."}
                  </p>
                )}
                {actionError && <p role="alert" className="pp-connect-error">{actionError}</p>}
              </div>

              <div className="pp-side-card">
                <p className="pp-label">Profile link</p>
                <div className="pp-share-row">
                  <span className="pp-share-handle">@{profile.username}</span>
                  <button
                    type="button"
                    onClick={() => void copyProfileLink()}
                    className={`pp-copy ${copied ? "is-copied" : ""}`}
                    aria-label="Copy profile link"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <p className="pp-share-note" aria-live="polite">
                  {copied ? "Link copied to your clipboard." : "Share this profile with someone."}
                </p>
              </div>

              <div className="pp-privacy">
                <span className="pp-privacy-icon"><ShieldCheck className="h-5 w-5" /></span>
                <div>
                  <strong>Private by design.</strong>
                  <p>Your conversations stay between you and the people you choose.</p>
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        <footer className="pp-foot">
          <span>Engage / Member profile</span>
          <span>Private by design · 2026</span>
        </footer>
      </div>
    </main>
  );
}

export default PublicProfile;
