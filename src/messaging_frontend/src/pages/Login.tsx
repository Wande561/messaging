import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Heart,
  Lock,
  Mail,
  ShieldCheck,
  User,
  Zap,
} from "lucide-react";
import { GoogleIdentityButton } from "../components/GoogleIdentityButton";
import { useAuth } from "../context/AppContext";
import { EngageMark } from "../components/EngageMark";
import { useTheme } from "../context/ThemeContext";
import { ThemeToggle } from "../components/ThemeToggle";

const googleConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

function GoogleGlyph() {
  return (
    <svg className="authx-google-glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.5 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1C3.4 21.3 7.4 24 12 24Z" />
      <path fill="#FBBC05" d="M5.4 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.6.4-2.4V6.5H1.4C.5 8.2 0 10 0 12s.5 3.8 1.4 5.5l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.4 0 3.4 2.7 1.4 6.5l4 3.1c.9-2.8 3.5-4.8 6.6-4.8Z" />
    </svg>
  );
}

function ChatPreview() {
  return (
    <div className="authx-preview" aria-hidden="true">
      <div className="authx-preview-head">
        <div className="authx-avatar-stack">
          <span>M</span>
          <span>A</span>
        </div>
        <div className="authx-preview-title">
          The studio
          <small>3 people</small>
        </div>
        <span className="authx-live">Live</span>
      </div>
      <div className="authx-msg">The new landing page is live ✨</div>
      <div className="authx-msg authx-msg-me">Sending the final copy now.</div>
      <div className="authx-typing">
        <i /><i /><i />
        <span>Maya is typing</span>
      </div>
    </div>
  );
}

function AuthInput({
  id,
  label,
  type,
  icon,
  value,
  onChange,
  placeholder,
  autoComplete,
  minLength,
  maxLength,
  right,
}: {
  id: string;
  label: string;
  type: string;
  icon: ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  minLength?: number;
  maxLength?: number;
  right?: ReactNode;
}) {
  return (
    <div className="authx-field">
      <label htmlFor={id} className="authx-label">
        {label}
      </label>
      <div className="authx-control">
        <span className="authx-control-icon">{icon}</span>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          required
        />
        {right}
      </div>
    </div>
  );
}

function Login() {
  const {
    isAuthenticated,
    currentUser,
    authError,
    loginWithPassword,
    googleLogin,
    register,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const { dark } = useTheme();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAuthenticated && currentUser) navigate("/dashboard", { replace: true });
  }, [isAuthenticated, currentUser, navigate]);

  useEffect(() => {
    const saved = window.localStorage.getItem("engage_remember_email");
    if (saved) {
      setEmail(saved);
      setRemember(true);
    }
  }, []);

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError("");
    setMessage("");
    setPassword("");
    if (next === "login") setUsername("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "register") {
        setMessage(await register(email, password, username));
      } else {
        await loginWithPassword(email, password);
        if (remember) window.localStorage.setItem("engage_remember_email", email);
        else window.localStorage.removeItem("engage_remember_email");
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async (credential: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await googleLogin(credential);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  if (isAuthenticated && currentUser) {
    return (
      <main className={`authx ${dark ? "" : "authx-light"}`}>
        <div className="authx-bg" aria-hidden="true">
          <span className="authx-orb authx-orb-a" />
          <span className="authx-orb authx-orb-b" />
          <span className="authx-ring" />
        </div>
        <header className="authx-top">
          <span className="authx-brand"><span className="authx-brand-mark"><EngageMark /></span> Engage</span>
          <ThemeToggle />
        </header>
        <div className="authx-layout">
          <section className="authx-hero">
            <span className="authx-badge"><span className="authx-badge-dot" /> Signed in</span>
            <h1 className="authx-headline">Good to<br />see you,<br /><em>{currentUser.display_name}.</em></h1>
            <p className="authx-lede">Your conversations are waiting. Pick up where you left off.</p>
          </section>
          <section className="authx-card">
            <p className="authx-eyebrow">Welcome back</p>
            <h2 className="authx-title">You&apos;re in.</h2>
            <p className="authx-subtitle">Secure session · {currentUser.username}</p>
            <button type="button" className="authx-submit" onClick={() => navigate("/dashboard")}>
              <span>Open your dashboard</span>
              <span className="authx-submit-arrow"><ArrowRight className="h-4 w-4" /></span>
            </button>
            <p className="authx-switch"><button type="button" onClick={() => void logout()}>Sign out</button></p>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className={`authx ${dark ? "" : "authx-light"}`}>
      <div className="authx-bg" aria-hidden="true">
        <span className="authx-orb authx-orb-a" />
        <span className="authx-orb authx-orb-b" />
        <span className="authx-orb authx-orb-c" />
        <span className="authx-ring" />
      </div>

      <header className="authx-top">
        <span className="authx-brand">
          <span className="authx-brand-mark"><EngageMark /></span>
          Engage
        </span>
        <ThemeToggle />
      </header>

      <div className="authx-layout">
        <section className="authx-hero">
          <span className="authx-badge"><span className="authx-badge-dot" /> Messaging, refined</span>
          <h1 className="authx-headline">
            Say more.<br />
            <em>Feel closer.</em>
          </h1>
          <p className="authx-lede">
            A private, beautifully simple place for real conversations — no noise,
            no algorithms, just the people you choose.
          </p>
          <ul className="authx-points">
            <li><ShieldCheck className="h-3.5 w-3.5" /> Private by default</li>
            <li><Zap className="h-3.5 w-3.5" /> Real-time</li>
            <li><Heart className="h-3.5 w-3.5" /> Made for humans</li>
          </ul>
          <ChatPreview />
        </section>

        <section className="authx-card">
          <p className="authx-eyebrow">{mode === "login" ? "Welcome back" : "Get started"}</p>
          <h2 className="authx-title">
            {mode === "login" ? "Sign in to Engage" : "Create your account"}
          </h2>
          <p className="authx-subtitle">
            {mode === "login"
              ? "Enter your details, or continue with Google."
              : "Choose a username and you're ready to start talking."}
          </p>

          <form onSubmit={handleSubmit} className="authx-form">
            {mode === "register" && (
              <AuthInput
                id="username"
                label="Username"
                type="text"
                icon={<User className="h-4 w-4" />}
                value={username}
                onChange={setUsername}
                placeholder="yourname"
                autoComplete="username"
                minLength={2}
                maxLength={64}
              />
            )}

            <AuthInput
              id="email"
              label="Email address"
              type="email"
              icon={<Mail className="h-4 w-4" />}
              value={email}
              onChange={setEmail}
              placeholder="you@example.com"
              autoComplete="email"
            />

            <AuthInput
              id="password"
              label="Password"
              type={showPassword ? "text" : "password"}
              icon={<Lock className="h-4 w-4" />}
              value={password}
              onChange={setPassword}
              placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              minLength={mode === "register" ? 8 : 1}
              maxLength={128}
              right={
                <button
                  type="button"
                  className="authx-reveal"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
            {mode === "register" && (
              <p className="authx-hint">Use at least 8 characters.</p>
            )}

            {mode === "login" && (
              <div className="authx-row">
                <label className="authx-remember" htmlFor="remember">
                  <input
                    id="remember"
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  <span className="authx-box"><Check className="h-3 w-3" strokeWidth={3} /></span>
                  Remember me
                </label>
                <Link to="/reset-password" className="authx-forgot">Forgot password?</Link>
              </div>
            )}

            {authError && !error && (
              <p role="status" className="authx-alert authx-alert-info">{authError}</p>
            )}
            {error && <p role="alert" className="authx-alert authx-alert-error">{error}</p>}
            {message && <p role="status" className="authx-alert authx-alert-success">{message}</p>}

            <button type="submit" disabled={busy} className="authx-submit">
              <span>
                {busy
                  ? mode === "register" ? "Creating account…" : "Signing in…"
                  : mode === "register" ? "Create account" : "Sign in"}
              </span>
              <span className="authx-submit-arrow">
                {busy ? <span className="authx-spinner" /> : <ArrowRight className="h-4 w-4" />}
              </span>
            </button>
          </form>

          <div className="authx-divider">or</div>

          {googleConfigured ? (
            <div className="authx-google">
              <GoogleIdentityButton
                onCredential={handleGoogle}
                text={mode === "register" ? "signup_with" : "signin_with"}
              />
              <GoogleGlyph />
              <span className="authx-google-label">Continue with Google</span>
            </div>
          ) : (
            <div className="authx-google opacity-50" aria-disabled="true">
              <GoogleGlyph />
              <span>Google sign-in unavailable</span>
            </div>
          )}

          <p className="authx-switch">
            {mode === "login" ? "New to Engage? " : "Already have an account? "}
            <button type="button" onClick={() => switchMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>

          <p className="authx-legal">Private by design · Your conversations stay yours.</p>
        </section>
      </div>

      <footer className="authx-footer">
        <span>Secure by default</span>
        <span>Engage / 2026</span>
      </footer>
    </main>
  );
}

export default Login;
