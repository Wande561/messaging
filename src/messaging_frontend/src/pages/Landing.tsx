import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  AtSign,
  ChevronDown,
  Compass,
  Facebook,
  Instagram,
  MapPin,
  MessageCircle,
  Users,
  WalletCards,
  Youtube,
} from "lucide-react";
import { AuthPanel } from "../components/AuthPanel";
import { EngageMark } from "../components/EngageMark";
import { useAuth } from "../context/AppContext";

type AuthMode = "login" | "register";

const FEATURES = [
  {
    icon: MessageCircle,
    label: "Messaging",
    title: "Conversations with room to breathe",
    copy: "Direct messages, groups, replies and reactions — without the noise of a feed.",
    tint: "sage",
    art: "chat",
  },
  {
    icon: Compass,
    label: "Discover",
    title: "South Africa, worth discovering",
    copy: "Places, events, food, weekend ideas and hidden gems. Curated, not endless.",
    tint: "clay",
    art: "discover",
  },
  {
    icon: WalletCards,
    label: "Wallet",
    title: "Money, without the spreadsheet",
    copy: "Budgets, expenses, savings goals, subscriptions and the bills that sneak up.",
    tint: "sand",
    art: "wallet",
  },
  {
    icon: Users,
    label: "Community",
    title: "Your circle, kept close",
    copy: "Small groups and familiar faces, without the pressure of a public feed.",
    tint: "rose",
    art: "people",
  },
] as const;

type FeatureArtKind = (typeof FEATURES)[number]["art"];

function FeatureArt({ kind }: { kind: FeatureArtKind }) {
  if (kind === "chat") {
    return (
      <div className="feature-art is-chat">
        <div className="feature-art-chat-head">
          <span className="feature-art-chat-dot" />
          <strong>Sky</strong>
          <span>online</span>
        </div>
        <div className="feature-art-thread">
          <span className="feature-art-bubble">Unjani. Still on for Saturday?</span>
          <span className="feature-art-bubble is-reply">Yeah. What’s the plan?</span>
          <span className="feature-art-bubble">Gateway or Galleria?</span>
          <span className="feature-art-bubble is-reply">Galleria. Let’s go skating.</span>
          <span className="feature-art-bubble">Then Panarottis after?</span>
          <span className="feature-art-bubble is-reply">Perfect. See you at six.</span>
          <span className="feature-art-typing"><i /><i /><i /><em>Sky is typing</em></span>
        </div>
        <div className="feature-art-chat-input">
          <span>Message Sky…</span>
          <i aria-hidden="true">↑</i>
        </div>
      </div>
    );
  }
  if (kind === "discover") {
    return (
      <div className="feature-art is-discover">
        <div className="feature-art-photos">
          <figure className="feature-art-photo feature-art-photo-main">
            <img src="/discover-umhlanga.jpg" alt="Umhlanga pier at sunset" />
          </figure>
          <figure className="feature-art-photo feature-art-photo-side">
            <img src="/discover-cape-town.jpg" alt="Cape Town at golden hour" />
          </figure>
          <figure className="feature-art-photo feature-art-photo-side">
            <img src="/discover-safari.jpg" alt="Safari at sunset" />
          </figure>
        </div>
      </div>
    );
  }
  if (kind === "wallet") {
    return (
      <div className="feature-art is-wallet">
        <img className="feature-art-wallet-photo" src="/feature-wallet.jpg" alt="" />
        <span className="feature-art-wallet-shade" aria-hidden="true" />
        <div className="feature-art-wallet-overlay">
          <span className="feature-art-kicker">Left of budget</span>
          <strong>R 2 251</strong>
          <span className="feature-art-bar"><i /></span>
          <span className="feature-art-goal">Weekend in the Karoo</span>
        </div>
      </div>
    );
  }
  return (
    <div className="feature-art is-group">
      <div className="feature-art-group-head">
        <div className="feature-art-group-avatars">
          <span>Z</span><span>W</span><span>A</span><span>B</span>
        </div>
        <div className="feature-art-group-head-text">
          <strong>Zuzu, Wande, Andy &amp; Bongo</strong>
          <small>4 people</small>
        </div>
      </div>
      <div className="feature-art-thread">
        <span className="feature-art-group-message"><span>Zuzu</span>Who’s bringing the speaker?</span>
        <span className="feature-art-group-message"><span>Wande</span>I’ve got it. And the cooler box.</span>
        <span className="feature-art-group-message"><span>Andy</span>I’ll bring the snacks.</span>
        <span className="feature-art-group-message"><span>Bongo</span>Perfect. See you at six.</span>
        <span className="feature-art-typing"><i /><i /><i /><em>Andy is typing</em></span>
      </div>
    </div>
  );
}

const DISCOVER_CARDS = [
  {
    number: "1",
    category: "Hidden gem",
    title: "The Owl House",
    place: "Nieu-Bethesda",
    tone: "forest",
    icon: "spiral",
  },
  {
    number: "2",
    category: "This week",
    title: "First Thursdays",
    place: "Cape Town",
    tone: "clay",
    icon: "sun",
  },
  {
    number: "3",
    category: "Weekend",
    title: "Tsitsikamma Forest",
    place: "Garden Route",
    tone: "cream",
    icon: "arch",
  },
] as const;

function DiscoverIcon({ kind }: { kind: (typeof DISCOVER_CARDS)[number]["icon"] }) {
  if (kind === "spiral") {
    return (
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M32 12c-11 0-20 9-20 20s9 20 20 20 20-9 20-20-7-15-14-15-13 5.5-13 13 4.5 9 8 9 6-2.5 6-6-2-4.5-4-4.5" />
      </svg>
    );
  }
  if (kind === "sun") {
    return (
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <circle cx="32" cy="32" r="8" />
        <path d="M32 10v8M32 46v8M10 32h8M46 32h8M16.5 16.5l5.7 5.7M41.8 41.8l5.7 5.7M47.5 16.5l-5.7 5.7M22.2 41.8l-5.7 5.7" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M18 50V32a14 14 0 0 1 28 0v18M18 50h28M24 50V34M40 50V34M12 56h40" />
    </svg>
  );
}


const HERO_CHATS = [
  { incoming: "Still on for Saturday?", reply: "Yes — count me in." },
  { incoming: "Karoo or the coast?", reply: "Karoo. Found a spot." },
  { incoming: "I’ll send the address.", reply: "Got it. See you at six." },
];

const SHOWCASE = [
  { number: "1", label: "Private", copy: "Group chats, inside jokes and plans that actually happen.", tone: "messages", image: "/showcase-private.jpg" },
  { number: "2", label: "Nearby", copy: "A short list of places and things worth leaving the house for.", tone: "discover", image: "/showcase-nearby.jpg" },
  { number: "3", label: "Clear", copy: "What came in, what went out, and what is left for the month.", tone: "wallet", image: "/showcase-clear.jpg" },
  { number: "4", label: "Rooted", copy: "Built around South African days, not a feed from somewhere else.", tone: "people", image: "/showcase-rooted.jpg" },
] as const;


function ShowcaseVisual({ image }: { image: string }) {
  return (
    <div className="showcase-visual">
      <div className="showcase-blob">
        <img src={image} alt="" />
      </div>
    </div>
  );
}

function Landing({ initialAuth }: { initialAuth?: AuthMode }) {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [auth, setAuth] = useState<AuthMode | null>(initialAuth ?? null);
  const [chatIndex, setChatIndex] = useState(0);
  const [activeFeature, setActiveFeature] = useState<number | null>(null);
  const [activeShowcase, setActiveShowcase] = useState(0);
  const discoverRef = useRef<HTMLDivElement | null>(null);
  const craftRef = useRef<HTMLElement | null>(null);

  const chat = HERO_CHATS[chatIndex];

  useEffect(() => {
    if (initialAuth) setAuth(initialAuth);
  }, [initialAuth]);

  useEffect(() => {
    document.body.style.overflow = auth ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [auth]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setChatIndex((index) => (index + 1) % HERO_CHATS.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, []);


  useEffect(() => {
    const node = discoverRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.style.setProperty("--discover-align", "1");
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = node.getBoundingClientRect();
      const start = window.innerHeight * 1.05;
      const end = window.innerHeight * 0.45;
      const progress = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
      node.style.setProperty("--discover-align", progress.toFixed(3));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    const node = craftRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.style.setProperty("--craft", "0.65");
      return;
    }

    let target = 0;
    let current = 0;
    let frame = 0;
    const tick = () => {
      current += (target - current) * 0.06;
      if (Math.abs(target - current) < 0.0015) current = target;
      node.style.setProperty("--craft", current.toFixed(3));
      frame = Math.abs(target - current) > 0.0015 ? window.requestAnimationFrame(tick) : 0;
    };
    const read = () => {
      const rect = node.getBoundingClientRect();
      const start = window.innerHeight * 0.95;
      const end = -node.offsetHeight * 0.2;
      target = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
      if (!frame) frame = window.requestAnimationFrame(tick);
    };

    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);

  const openAuth = (mode: AuthMode) => {
    if (currentUser) {
      navigate("/dashboard");
      return;
    }
    setAuth(mode);
  };

  const closeAuth = () => {
    setAuth(null);
    if (initialAuth) navigate("/", { replace: true });
  };

  return (
    <div className="landing-page" id="top">
      <div className="landing-glow landing-glow-a" aria-hidden="true" />
      <div className="landing-glow landing-glow-b" aria-hidden="true" />
      <div className="landing-glow landing-glow-c" aria-hidden="true" />

      <header className="landing-nav">
        <div className="landing-nav-inner">
          <Link to="/" className="landing-brand" aria-label="Engage home">
            <span className="landing-brand-mark"><EngageMark /></span>
          </Link>
          <div className="landing-nav-actions">
            {currentUser ? (
              <Link to="/dashboard" className="landing-btn landing-btn-small">Open Engage</Link>
            ) : (
              <button type="button" className="landing-btn landing-btn-small" onClick={() => openAuth("login")}>
                Log in
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="landing-hero-band">
          <div className="landing-hero">
            <div className="landing-hero-copy">
              <h1 className="landing-hero-title">
                Talk. Discover.<br />
                Live closer.<br />
                Made for here.
              </h1>
              <p className="landing-lede">
                A private place to talk, discover what is around you, and keep your money
                in view. Built for the way South Africans actually live.
              </p>
              <div className="landing-actions landing-hero-ctas">
                {currentUser ? (
                  <Link to="/dashboard" className="landing-btn landing-btn-cream">
                    Open your dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <button type="button" className="landing-btn landing-btn-cream" onClick={() => openAuth("register")}>
                    Create an account
                  </button>
                )}
                {!currentUser && (
                  <button type="button" className="landing-btn landing-btn-sage" onClick={() => openAuth("login")}>
                    Log in
                  </button>
                )}
              </div>
            </div>

            <div className="landing-hero-stage">
              <figure className="landing-hero-figure">
                <div className="landing-hero-media">
                  <img
                    src="/engage-hero.jpg"
                    alt="A person holding a phone while using Engage"
                  />
                  <div className="landing-live-layer" aria-hidden="true">
                    <div className="landing-live-bubble landing-live-incoming">
                      <div key={chatIndex} className="landing-live-cycle">
                        <div className="landing-live-person">
                          <span className="landing-live-avatar">M</span>
                          <span className="landing-live-name">Maya</span>
                          <span className="landing-live-now">now</span>
                        </div>
                        <div className="landing-live-body">
                          <span className="landing-live-typing"><i /><i /><i /></span>
                          <p className="landing-live-message">{chat.incoming}</p>
                        </div>
                      </div>
                    </div>
                    <div className="landing-live-bubble landing-live-reply">
                      <div key={chatIndex} className="landing-live-cycle landing-live-cycle-reply">
                        <p className="landing-live-message">{chat.reply}</p>
                        <span className="landing-live-meta">
                          Delivered <span className="landing-live-check">✓✓</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </figure>
            </div>
          </div>
        </section>

        <section className="landing-features" id="features">
          <div className="landing-features-head">
            <h2>Everything you need to <em>feel closer.</em></h2>
            <p>Messaging, discovery, money and momentum brought together without the noise.</p>
          </div>
          <div className="landing-features-rail">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className={`landing-feature-card ${activeFeature === index ? "is-active" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-expanded={activeFeature === index}
                  onMouseEnter={() => setActiveFeature(index)}
                  onMouseLeave={() => setActiveFeature(null)}
                  onFocus={() => setActiveFeature(index)}
                  onBlur={() => setActiveFeature(null)}
                  onClick={() => setActiveFeature(index)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setActiveFeature(index);
                    }
                  }}
                >
                  <div className="landing-feature-label">
                    <span className={`landing-feature-icon is-${feature.tint}`}><Icon className="h-3.5 w-3.5" /></span>
                    <span>{feature.label}</span>
                  </div>
                  <FeatureArt kind={feature.art} />
                  <div className="landing-feature-copy">
                    <h3>{feature.title}</h3>
                    <p>{feature.copy}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="landing-discover" id="discover">
          <div className="landing-discover-head">
            <h2>Find something <em>worth your time.</em></h2>
            <p>Curated places, events and hidden gems across South Africa.</p>
          </div>
          <div className="landing-discover-grid" ref={discoverRef}>
            {DISCOVER_CARDS.map((card) => (
              <article className={`landing-discover-card is-${card.tone}`} key={card.title}>
                <div className="landing-discover-card-top">
                  <span className="landing-discover-icon"><DiscoverIcon kind={card.icon} /></span>
                  <span className="landing-discover-number">{card.number}</span>
                </div>
                <div className="landing-discover-card-body">
                  <h3>{card.title}</h3>
                  <p>{card.category}</p>
                  <span className="landing-discover-place"><MapPin className="h-3 w-3" /> {card.place}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-statement" id="why">
          <svg
            className="landing-statement-art"
            viewBox="0 0 1440 720"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <ellipse cx="720" cy="380" rx="390" ry="390" />
            <path d="M-120 640 C 180 420 430 330 720 390 S 1200 570 1560 330" />
            <path d="M-100 230 C 220 460 450 520 720 450 S 1210 220 1540 400" />
            <path d="M1050 620 C 1230 470 1370 500 1320 590 C 1280 660 1170 650 1180 560" />
            <line x1="720" y1="0" x2="720" y2="720" />
          </svg>
          <div className="landing-statement-inner">
            <h2 className="landing-statement-title">
              <span className="is-green">Less noise.</span>
              <span>More noticing.</span>
              <span className="is-ghost">More each other.</span>
            </h2>
            <p className="landing-statement-copy">
              A small, private corner of the internet for the conversations, places
              and plans that make up an ordinary South African week.
            </p>
          </div>
        </section>

        <section className="landing-craft" id="craft" ref={craftRef}>
          <div className="landing-craft-grid">
            <div className="landing-craft-left">
              <h2>Built for<br />real life.</h2>
            </div>
            <div className="landing-craft-stage" aria-hidden="true">
              <div className="craft-object">
                <div className="craft-panel craft-panel-a">
                  <svg viewBox="0 0 190 560" preserveAspectRatio="none">
                    <defs>
                      <pattern id="craft-lattice" width="34" height="34" patternUnits="userSpaceOnUse">
                        <path d="M0 0 34 34M34 0 0 34" fill="none" stroke="#8c8f8a" strokeWidth="0.7" />
                      </pattern>
                    </defs>
                    <rect width="190" height="560" fill="url(#craft-lattice)" />
                    <path d="M0 140h190M0 280h190M0 420h190" stroke="#8c8f8a" strokeWidth="0.6" />
                  </svg>
                </div>
                <div className="craft-panel craft-panel-b">
                  <svg viewBox="0 0 190 560" preserveAspectRatio="none">
                    <defs>
                      <pattern id="craft-zig" width="38" height="38" patternUnits="userSpaceOnUse">
                        <path d="M0 38 19 0 38 38" fill="none" stroke="#3a3f3a" strokeWidth="0.9" />
                      </pattern>
                    </defs>
                    <rect width="190" height="560" fill="url(#craft-zig)" />
                  </svg>
                </div>
                <div className="craft-panel craft-panel-c">
                  <svg viewBox="0 0 190 560" preserveAspectRatio="none">
                    <defs>
                      <pattern id="craft-bold" width="48" height="96" patternUnits="userSpaceOnUse">
                        <path d="M24 0 48 48 24 96 0 48Z" fill="#1b1c18" opacity="0.9" />
                        <path d="M24 18 36 48 24 78 12 48Z" fill="#f4efe4" />
                      </pattern>
                    </defs>
                    <rect width="190" height="560" fill="url(#craft-bold)" />
                  </svg>
                </div>
                <span className="craft-dot" />
              </div>
            </div>
            <div className="landing-craft-right">
              <h3>Calm by<br />default.</h3>
              <p>Clear type, honest colour and motion that never gets in the way. Everything you need is where you expect it to be.</p>
            </div>
          </div>
        </section>

        <section className="landing-money" id="wallet">
          <div className="landing-money-top">
            <div className="landing-money-intro">
              <p className="landing-money-kicker"><span /> Wallet</p>
              <div className="landing-money-rule" />
              <h2>Money, with a little <em>more calm.</em></h2>
              <p className="landing-money-lede">
                Set a budget, log an expense, put something away, and see the small things
                that add up. A personal tracker — not a bank.
              </p>
              <button type="button" className="landing-text-link" onClick={() => openAuth("login")}>
                Open your wallet <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
            <div className="landing-money-note">
              <p className="landing-money-kicker"><span /> The idea</p>
              <div className="landing-money-rule is-loading"><span /></div>
              <p className="landing-money-note-title">A clearer month, without the spreadsheet.</p>
              <p className="landing-money-note-copy">
                See what came in, what went out, and what is left. No bank connections,
                no accounts to sync — just a simple record that helps you make the next choice.
              </p>
            </div>
          </div>
          <div className="landing-money-steps">
            <article>
              <span className="landing-money-number">01.</span>
              <h3>Set the month</h3>
            </article>
            <article>
              <span className="landing-money-number">02.</span>
              <h3>Log the everyday</h3>
            </article>
            <article>
              <span className="landing-money-number">03.</span>
              <h3>Watch it add up</h3>
            </article>
          </div>
        </section>

        <section className="landing-showcase" id="join">
          <div className="landing-showcase-head">
            <h2>The good part of the internet.</h2>
            <p>Four quiet ways to keep what matters close, and the noise out.</p>
          </div>
          <div className="landing-showcase-cards">
            {SHOWCASE.map((item, index) => (
              <article
                key={item.label}
                className={`landing-showcase-card is-${item.tone} ${activeShowcase === index ? "is-active" : ""}`}
                tabIndex={0}
                role="button"
                aria-expanded={activeShowcase === index}
                onMouseEnter={() => setActiveShowcase(index)}
                onFocus={() => setActiveShowcase(index)}
                onClick={() => setActiveShowcase(index)}
              >
                <span className="landing-showcase-number">{item.number}</span>
                <div className="landing-showcase-visual">
                  <ShowcaseVisual image={item.image} />
                </div>
                <div className="landing-showcase-copy">
                  <h3>{item.label}</h3>
                  <p>{item.copy}</p>
                </div>
                <span className="landing-showcase-side">{item.label}</span>
              </article>
            ))}
          </div>
        </section>

      </main>

      <footer className="landing-footer" id="footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-top">
            <div className="landing-footer-brand">
              <Link to="/" className="landing-footer-logo" aria-label="Engage home">
                <span className="landing-footer-mark"><EngageMark /></span>
                <span>Engage</span>
              </Link>
              {currentUser ? (
                <Link to="/dashboard" className="landing-footer-cta">
                  Open your dashboard <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button type="button" className="landing-footer-cta" onClick={() => openAuth("register")}>
                  Create an account <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>

            <nav className="landing-footer-col" aria-label="What we do">
              <p>What we do</p>
              <a href="#features">Features</a>
              <a href="#discover">Discover</a>
              <a href="#wallet">Wallet</a>
              <a href="mailto:hello@engage.app?subject=Engage%20for%20business">For business</a>
            </nav>

            <nav className="landing-footer-col" aria-label="Who we are">
              <p>Who we are</p>
              <a href="mailto:hello@engage.app?subject=About%20Engage">About us</a>
              <a href="mailto:careers@engage.app">Careers</a>
              <a href="mailto:hello@engage.app?subject=Brand%20center">Brand center</a>
              <a href="mailto:privacy@engage.app">Privacy</a>
            </nav>

            <nav className="landing-footer-col" aria-label="Use Engage">
              <p>Use Engage</p>
              <button type="button" onClick={() => openAuth("login")}>Log in</button>
              <button type="button" onClick={() => openAuth("register")}>Create an account</button>
              <Link to={currentUser ? "/dashboard" : "/login"}>Dashboard</Link>
              <Link to={currentUser ? "/settings" : "/login"}>Settings</Link>
            </nav>

            <nav className="landing-footer-col" aria-label="Need help">
              <p>Need help?</p>
              <a href="mailto:hello@engage.app">Contact us</a>
              <a href="mailto:support@engage.app?subject=Help%20center">Help center</a>
              <a href="mailto:support@engage.app?subject=Engage%20apps">Apps</a>
              <a href="mailto:security@engage.app">Security advisories</a>
            </nav>
          </div>

          <div className="landing-footer-bottom">
            <div className="landing-footer-legal">
              <span>2026 © Engage</span>
              <a href="mailto:privacy@engage.app?subject=Terms%20%26%20Privacy%20Policy">Terms &amp; Privacy Policy</a>
              <a href="#top">Sitemap</a>
            </div>

            <div className="landing-footer-social" aria-label="Engage on social media">
              <a href="https://x.com" target="_blank" rel="noreferrer" aria-label="X">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L1.6 2H8l4.4 5.8L18.9 2Zm-1.1 18h1.7L7.1 3.8H5.3L17.8 20Z" />
                </svg>
              </a>
              <a href="https://youtube.com" target="_blank" rel="noreferrer" aria-label="YouTube">
                <Youtube className="h-4 w-4" />
              </a>
              <a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram">
                <Instagram className="h-4 w-4" />
              </a>
              <a href="https://facebook.com" target="_blank" rel="noreferrer" aria-label="Facebook">
                <Facebook className="h-4 w-4" />
              </a>
              <a href="https://threads.net" target="_blank" rel="noreferrer" aria-label="Threads">
                <AtSign className="h-4 w-4" />
              </a>
            </div>

            <span className="landing-footer-lang">English <ChevronDown className="h-3.5 w-3.5" /></span>
          </div>
        </div>
      </footer>

      {auth && (
        <div
          className="landing-auth-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAuth();
          }}
        >
          <AuthPanel initialMode={auth} onClose={closeAuth} />
        </div>
      )}
    </div>
  );
}

export default Landing;
