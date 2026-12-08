import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  X,
} from "lucide-react";
import { GoogleIdentityButton } from "./GoogleIdentityButton";
import { useAuth } from "../context/AppContext";

const googleConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

type Mode = "login" | "register";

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
  autoFocus,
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
  autoFocus?: boolean;
  right?: ReactNode;
}) {
  return (
    <div className="authx-field">
      <label htmlFor={id} className="authx-label">{label}</label>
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
          autoFocus={autoFocus}
          required
        />
        {right}
      </div>
    </div>
  );
}

export function AuthPanel({
  initialMode = "login",
  onClose,
}: {
  initialMode?: Mode;
  onClose: () => void;
}) {
  const {
    isAuthenticated,
    currentUser,
    authError,
    loginWithPassword,
    googleLogin,
    register,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || "/dashboard";

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAuthenticated && currentUser) navigate(from, { replace: true });
  }, [isAuthenticated, currentUser, navigate, from]);

  useEffect(() => {
    const saved = window.localStorage.getItem("engage_remember_email");
    if (saved) {
      setEmail(saved);
      setRemember(true);
    }
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const switchMode = (next: Mode) => {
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
        navigate(from, { replace: true });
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
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="authx authx-modal-host">
      <section className="authx-card authx-panel" role="dialog" aria-modal="true" aria-labelledby="auth-panel-title">
        <button type="button" className="authx-panel-close" onClick={onClose} aria-label="Close login">
          <X className="h-4 w-4" />
        </button>

        <h2 id="auth-panel-title" className="authx-title">
          {mode === "login" ? "Log in to Engage" : "Create your account"}
        </h2>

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
              autoFocus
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
            autoFocus={mode === "login"}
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
                ? mode === "register" ? "Creating account…" : "Logging in…"
                : mode === "register" ? "Create account" : "Log in"}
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
            {mode === "login" ? "Create an account" : "Log in"}
          </button>
        </p>
      </section>
    </div>
  );
}
