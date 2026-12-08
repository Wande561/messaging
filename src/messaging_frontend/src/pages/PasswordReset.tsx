import { FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { AuthShell } from "../components/AuthShell";
import { useAuth } from "../context/AppContext";

export default function PasswordReset() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const { requestPasswordReset, confirmPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = token
        ? await confirmPasswordReset(token, password)
        : await requestPasswordReset(email);
      setMessage(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to complete this request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <p className="authx-eyebrow">Account recovery</p>
      <h1 className="authx-title">{token ? "Set a new password" : "Reset your password"}</h1>
      <p className="authx-subtitle">
        {token
          ? "Choose a password with at least 8 characters."
          : "Enter your email and we'll send reset instructions if an account matches."}
      </p>
      <form onSubmit={submit} className="authx-form">
        {!token && (
          <div className="authx-field">
            <label htmlFor="reset-email" className="authx-label">Email address</label>
            <div className="authx-control">
              <Mail className="h-4 w-4 authx-control-icon" />
              <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required />
            </div>
          </div>
        )}
        {token && (
          <div className="authx-field">
            <label htmlFor="new-password" className="authx-label">New password</label>
            <div className="authx-control">
              <Lock className="h-4 w-4 authx-control-icon" />
              <input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required />
            </div>
          </div>
        )}
        {error && <p role="alert" className="authx-alert authx-alert-error">{error}</p>}
        {message && <p role="status" className="authx-alert authx-alert-success">{message}</p>}
        <button type="submit" disabled={busy} className="authx-submit">
          <span>{busy ? "Please wait…" : token ? "Update password" : "Send reset instructions"}</span>
          <span className="authx-submit-arrow">{busy ? <span className="authx-spinner" /> : <ArrowRight className="h-4 w-4" />}</span>
        </button>
      </form>
      <Link className="authx-link" to="/login">← Return to log in</Link>
    </AuthShell>
  );
}
