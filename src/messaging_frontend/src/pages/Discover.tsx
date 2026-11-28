import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  BriefcaseBusiness,
  Clock3,
  Compass,
  GraduationCap,
  MapPin,
  Search,
  Target,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import {
  getDiscovery,
  getOpportunities,
  saveItem,
  unsaveItem,
} from "@/lib/api";
import type {
  DiscoveryCategory,
  DiscoveryItem,
  Opportunity,
} from "@/lib/api";
import {
  DISCOVERY_META,
  OPPORTUNITY_LABELS,
  formatDate,
  formatShortDate,
} from "@/lib/engage";

type Tab = "explore" | "opportunities";

const OPPORTUNITY_TYPES = [
  { id: "all", label: "Everything" },
  { id: "job", label: "Jobs" },
  { id: "internship", label: "Internships" },
  { id: "bursary", label: "Bursaries" },
  { id: "learnership", label: "Learnerships" },
];

function matches(query: string, ...values: Array<string | null | undefined>) {
  if (!query.trim()) return true;
  const term = query.trim().toLowerCase();
  return values.some((value) => (value ?? "").toLowerCase().includes(term));
}

function SaveButton({
  saved,
  onClick,
  label,
}: {
  saved: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`discover-save ${saved ? "is-saved" : ""}`}
      onClick={onClick}
      aria-label={saved ? `Remove ${label} from saved` : `Save ${label}`}
      title={saved ? "Saved" : "Save for later"}
    >
      {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
    </button>
  );
}

function DiscoveryCard({
  item,
  saved,
  onToggle,
}: {
  item: DiscoveryItem;
  saved: boolean;
  onToggle: () => void;
}) {
  const meta = DISCOVERY_META[item.category] ?? DISCOVERY_META.places;
  return (
    <article className="discover-card">
      <div className={`discover-card-art dash-tint-${meta.tint}`}>
        <span className="discover-card-emoji">{item.emoji}</span>
        <span className="discover-card-cat">{meta.label}</span>
        <SaveButton saved={saved} onClick={onToggle} label={item.title} />
      </div>
      <div className="discover-card-body">
        <h3>{item.title}</h3>
        <p className="discover-card-loc"><MapPin className="h-3.5 w-3.5" /> {item.city}, {item.province}</p>
        <p className="discover-card-summary">{item.summary}</p>
        <div className="discover-card-tags">
          {item.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}
        </div>
        <div className="discover-card-foot">
          <span>{item.date ? formatDate(item.date) : item.price ?? "Free to explore"}</span>
          {item.url && (
            <a href={item.url} target="_blank" rel="noreferrer">
              Visit <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

function OpportunityCard({
  item,
  saved,
  onToggle,
}: {
  item: Opportunity;
  saved: boolean;
  onToggle: () => void;
}) {
  const Icon =
    item.type === "bursary"
      ? GraduationCap
      : item.type === "job"
        ? BriefcaseBusiness
        : Target;
  return (
    <article className="opportunity-card">
      <div className="opportunity-card-top">
        <span className={`opportunity-icon opportunity-${item.type}`}><Icon className="h-4 w-4" /></span>
        <span className={`opportunity-type opportunity-type-${item.type}`}>
          {OPPORTUNITY_LABELS[item.type] ?? item.type}
        </span>
        {item.closes_on && (
          <span className="opportunity-close"><Clock3 className="h-3.5 w-3.5" /> Closes {formatShortDate(item.closes_on)}</span>
        )}
        <SaveButton saved={saved} onClick={onToggle} label={item.title} />
      </div>
      <h3>{item.title}</h3>
      <p className="opportunity-org">{item.organisation} · {item.location}</p>
      <p className="opportunity-summary">{item.summary}</p>
      <div className="discover-card-tags">
        {item.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}
      </div>
      <div className="opportunity-foot">
        <span>{item.closes_on ? `Apply by ${formatDate(item.closes_on)}` : "Open until filled"}</span>
        {item.url && (
          <a href={item.url} target="_blank" rel="noreferrer">
            View opportunity <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </article>
  );
}

function Discover() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("tab") === "opportunities" ? "opportunities" : "explore");
  const [items, setItems] = useState<DiscoveryItem[]>([]);
  const [categories, setCategories] = useState<DiscoveryCategory[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [category, setCategory] = useState("all");
  const [city, setCity] = useState("");
  const [opportunityType, setOpportunityType] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([getDiscovery(), getOpportunities()])
      .then(([discovery, opportunityResult]) => {
        if (cancelled) return;
        setItems(discovery.items);
        setCategories(discovery.categories);
        setCities(discovery.cities);
        setOpportunities(opportunityResult.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load Discover.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () =>
      items.filter(
        (item) =>
          (category === "all" || item.category === category) &&
          (!city || item.city === city) &&
          matches(query, item.title, item.summary, item.city, item.province, item.tags.join(" ")),
      ),
    [items, category, city, query],
  );

  const filteredOpportunities = useMemo(
    () =>
      opportunities.filter(
        (item) =>
          (opportunityType === "all" || item.type === opportunityType) &&
          matches(query, item.title, item.organisation, item.location, item.summary, item.tags.join(" ")),
      ),
    [opportunities, opportunityType, query],
  );

  const FEATURED_IDS = ["table-mountain", "first-thursdays-cape-town", "wolfgat"];
  const featured = useMemo(
    () =>
      FEATURED_IDS.map((id) => items.find((item) => item.id === id)).filter(
        (item): item is DiscoveryItem => Boolean(item),
      ),
    [items],
  );
  const showFeature = tab === "explore" && category === "all" && !city && !query.trim();
  const gridItems = showFeature
    ? filtered.filter((item) => !featured.some((entry) => entry.id === item.id))
    : filtered;

  const savedCount = items.filter((item) => item.saved).length + opportunities.filter((item) => item.saved).length;

  const toggleDiscovery = async (item: DiscoveryItem) => {
    const nextSaved = !item.saved;
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, saved: nextSaved } : entry));
    try {
      if (nextSaved) await saveItem(item.id, "discovery");
      else await unsaveItem(item.id, "discovery");
    } catch (err) {
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, saved: !nextSaved } : entry));
      setError(err instanceof Error ? err.message : "Unable to update saved items.");
    }
  };

  const toggleOpportunity = async (item: Opportunity) => {
    const nextSaved = !item.saved;
    setOpportunities((current) => current.map((entry) => entry.id === item.id ? { ...entry, saved: nextSaved } : entry));
    try {
      if (nextSaved) await saveItem(item.id, "opportunity");
      else await unsaveItem(item.id, "opportunity");
    } catch (err) {
      setOpportunities((current) => current.map((entry) => entry.id === item.id ? { ...entry, saved: !nextSaved } : entry));
      setError(err instanceof Error ? err.message : "Unable to update saved items.");
    }
  };

  return (
    <div className="discover-page">
      <AppNav />
      <main className="discover-shell">
        <header className="discover-hero">
          <div>
            <p className="dash-eyebrow">Discover / South Africa</p>
            <h1>Find something <em>worth your time.</em></h1>
            <p className="discover-lede">
              Places with a story, small businesses with a point of view, and opportunities
              that might change the next chapter. Curated for South Africa.
            </p>
          </div>
          <div className="discover-hero-stats">
            <div><strong>{items.length}</strong><span>curated finds</span></div>
            <div><strong>{opportunities.length}</strong><span>opportunities</span></div>
            <div><strong>{savedCount}</strong><span>saved for later</span></div>
          </div>
        </header>

        <div className="discover-toolbar">
          <div className="discover-tabs">
            <button type="button" className={tab === "explore" ? "is-active" : ""} onClick={() => setTab("explore")}>
              <Compass className="h-4 w-4" /> Explore
            </button>
            <button type="button" className={tab === "opportunities" ? "is-active" : ""} onClick={() => setTab("opportunities")}>
              <BriefcaseBusiness className="h-4 w-4" /> Opportunities
            </button>
          </div>
          <label className="discover-search">
            <Search className="h-4 w-4" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tab === "explore" ? "Search places, events, ideas…" : "Search opportunities…"}
              aria-label="Search Discover"
            />
          </label>
        </div>

        {tab === "explore" ? (
          <>
            <div className="discover-filters">
              <button type="button" className={`discover-pill ${category === "all" ? "is-active" : ""}`} onClick={() => setCategory("all")}>
                Everything
              </button>
              {categories.map((entry) => (
                <button
                  type="button"
                  key={entry.id}
                  className={`discover-pill ${category === entry.id ? "is-active" : ""}`}
                  onClick={() => setCategory(entry.id)}
                >
                  {DISCOVERY_META[entry.id]?.emoji} {entry.label}
                </button>
              ))}
              <select value={city} onChange={(event) => setCity(event.target.value)} className="discover-city" aria-label="Filter by city">
                <option value="">All of South Africa</option>
                {cities.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>

            {loading ? (
              <div className="discover-grid">
                {[0, 1, 2, 3, 4, 5].map((index) => <div key={index} className="discover-skeleton" />)}
              </div>
            ) : error ? (
              <div className="discover-empty"><p>{error}</p></div>
            ) : (
              <>
                {showFeature && featured.length > 0 && (
                  <section className="discover-feature">
                    <div className="discover-section-head">
                      <div>
                        <p className="dash-eyebrow">Featured this week</p>
                        <h2>Three good places to start.</h2>
                      </div>
                      <span className="discover-section-note">Hand-picked by Engage</span>
                    </div>
                    <div className="discover-feature-grid">
                      {featured.map((item) => (
                        <article key={item.id} className={`discover-feature-card dash-tint-${DISCOVERY_META[item.category]?.tint ?? "sage"}`}>
                          <div className="discover-feature-top">
                            <span>{item.emoji}</span>
                            <SaveButton saved={item.saved} onClick={() => void toggleDiscovery(item)} label={item.title} />
                          </div>
                          <p>{DISCOVERY_META[item.category]?.label ?? item.category} · {item.city}</p>
                          <h3>{item.title}</h3>
                          <span>{item.summary}</span>
                          {item.url && (
                            <a href={item.url} target="_blank" rel="noreferrer">
                              Take a look <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                <section className="discover-results">
                  <div className="discover-section-head">
                    <div>
                      <p className="dash-eyebrow">{gridItems.length} finds</p>
                      <h2>{category === "all" ? "Everything worth knowing." : DISCOVERY_META[category]?.label ?? "Discover"}</h2>
                    </div>
                    {(category !== "all" || city || query) && (
                      <button type="button" className="discover-clear" onClick={() => { setCategory("all"); setCity(""); setQuery(""); }}>
                        Clear filters
                      </button>
                    )}
                  </div>
                  {gridItems.length === 0 ? (
                    <div className="discover-empty">
                      <Compass className="h-7 w-7" />
                      <h3>Nothing matches that yet.</h3>
                      <p>Try a different city, category or search.</p>
                    </div>
                  ) : (
                    <div className="discover-grid">
                      {gridItems.map((item) => (
                        <DiscoveryCard
                          key={item.id}
                          item={item}
                          saved={item.saved}
                          onToggle={() => void toggleDiscovery(item)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        ) : (
          <>
            <div className="discover-filters">
              {OPPORTUNITY_TYPES.map((type) => (
                <button
                  type="button"
                  key={type.id}
                  className={`discover-pill ${opportunityType === type.id ? "is-active" : ""}`}
                  onClick={() => setOpportunityType(type.id)}
                >
                  {type.label}
                </button>
              ))}
            </div>
            {loading ? (
              <div className="discover-feature-grid">
                {[0, 1, 2].map((index) => <div key={index} className="discover-skeleton" />)}
              </div>
            ) : filteredOpportunities.length === 0 ? (
              <div className="discover-empty">
                <BriefcaseBusiness className="h-7 w-7" />
                <h3>No opportunities match that.</h3>
                <p>Try another type or search term.</p>
              </div>
            ) : (
              <div className="opportunity-grid">
                {filteredOpportunities.map((item) => (
                  <OpportunityCard
                    key={item.id}
                    item={item}
                    saved={item.saved}
                    onToggle={() => void toggleOpportunity(item)}
                  />
                ))}
              </div>
            )}
            <div className="discover-tip">
              <Target className="h-5 w-5" />
              <p><strong>A note on opportunities.</strong> Always confirm details on the organisation&apos;s official page before applying.</p>
              <Link to="/dashboard">Back to dashboard</Link>
            </div>
          </>
        )}

        <footer className="dash-footer">
          <span>Engage / Discover South Africa</span>
          <span>Curated, not endless</span>
        </footer>
      </main>
    </div>
  );
}

export default Discover;
