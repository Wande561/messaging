import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Plus, Search, Users, X } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { useAuth } from "@/context/AppContext";
import { createCrew, getCrews, mediaUrl, searchUsers } from "@/lib/api";
import type { CrewSummary, UserSearchResult } from "@/lib/api";
import { CREW_COLORS, CREW_EMOJIS } from "@/lib/engage";

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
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
  const [emoji, setEmoji] = useState<string>(CREW_EMOJIS[0]);
  const [color, setColor] = useState<string>(CREW_COLORS[0]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selected, setSelected] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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
    try {
      const crew = await createCrew({
        name: name.trim(),
        description: description.trim() || null,
        emoji,
        color,
        member_ids: selected.map((person) => person.id),
      });
      onCreated(crew);
    } catch (err) {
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
            <h2>Bring your people together.</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <p className="engage-modal-lede">A crew is a private home for plans, money, photos, chat and the aux.</p>

        <label className="crew-field">
          <span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Sunday People" autoFocus />
        </label>
        <label className="crew-field">
          <span>What is this crew for?</span>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} placeholder="The ones who always show up." />
        </label>

        <div className="crew-field">
          <span>Badge</span>
          <div className="crew-emoji-picker">
            {CREW_EMOJIS.map((value) => (
              <button type="button" key={value} className={emoji === value ? "is-active" : ""} onClick={() => setEmoji(value)}>{value}</button>
            ))}
          </div>
        </div>

        <div className="crew-field">
          <span>Mood</span>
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    getCrews()
      .then(setCrews)
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load your crews."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="crews-page">
      <AppNav />
      <main className="crews-shell">
        <header className="hub-page-heading">
          <h1>Crews</h1>
          <button type="button" className="dash-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Start a crew</button>
        </header>

        {loading ? (
          <div className="crews-grid">
            {[0, 1, 2].map((index) => <div key={index} className="crews-skeleton" />)}
          </div>
        ) : error ? (
          <div className="crews-empty"><Users className="h-7 w-7" /><h3>We could not load your crews.</h3><p>{error}</p></div>
        ) : crews.length === 0 ? (
          <div className="crews-empty">
            <Users className="h-7 w-7" />
            <h3>No crews yet.</h3>
            <p>Start one for the people you make plans with. It stays private to the crew.</p>
            <button type="button" className="dash-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Start your first crew</button>
          </div>
        ) : (
          <>
            <div className="crews-grid">
              {crews.map((crew) => (
                <Link key={crew.id} to={`/crews/${crew.id}`} className={`crew-card dash-tint-${crew.color}`}>
                  <div className="crew-card-top">
                    <span className="crew-card-emoji">{crew.emoji}</span>
                    <span className="crew-card-role">{crew.role === "owner" ? "You started this" : "Crew member"}</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                  <h2>{crew.name}</h2>
                  <p>{crew.description ?? "A private space for your people."}</p>
                  <div className="crew-card-foot">
                    <span className="crew-card-people">
                      <Users className="h-3.5 w-3.5" />
                      {crew.member_count} {crew.member_count === 1 ? "person" : "people"}
                    </span>
                    <span>Open crew</span>
                  </div>
                </Link>
              ))}
            </div>
            <section className="crews-note">
              <div>
                <p className="dash-eyebrow">Inside every crew</p>
                <h2>One home, five spaces.</h2>
              </div>
              <div className="crews-note-grid">
                <div><strong>Plans</strong><span>Ideas become actual dates.</span></div>
                <div><strong>Pot</strong><span>Shared money, clearly kept.</span></div>
                <div><strong>Reel</strong><span>Photos and notes worth keeping.</span></div>
                <div><strong>Chat</strong><span>Talk, without leaving the crew.</span></div>
                <div><strong>Aux</strong><span>One song, one turn, every day.</span></div>
              </div>
            </section>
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
