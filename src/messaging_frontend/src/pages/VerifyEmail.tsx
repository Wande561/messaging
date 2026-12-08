import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Mail, X } from "lucide-react";
import { AuthShell } from "../components/AuthShell";
import { useAuth } from "../context/AppContext";

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const { verifyEmail } = useAuth();
  const [message, setMessage] = useState("Verifying your email…");
  const [failed, setFailed] = useState(false);
  const requested = useRef(false);

  useEffect(() => {
    const token = params.get("token");
    if (!token || requested.current) {
      if (!token) {
        setMessage("This verification link is invalid.");
        setFailed(true);
      }
      return;
    }
    requested.current = true;
    verifyEmail(token)
      .then(setMessage)
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "Unable to verify this link.");
        setFailed(true);
      });
  }, [params, verifyEmail]);

  return (
    <AuthShell>
      <div className={`authx-status-icon ${failed ? "!border-red-400/30 !bg-red-500/10 !text-red-300" : ""}`}>
        {failed ? <X className="h-5 w-5" /> : message.startsWith("Verifying") ? <Mail className="h-5 w-5" /> : <Check className="h-5 w-5" />}
      </div>
      <p className="authx-eyebrow">Email verification</p>
      <h1 className="authx-title">{failed ? "That link didn't work." : message.startsWith("Verifying") ? "One moment…" : "You're verified."}</h1>
      <p role={failed ? "alert" : "status"} className={`authx-subtitle ${failed ? "!text-red-300" : ""}`}>
        {message}
      </p>
      <Link className="authx-link" to="/login">← Return to log in</Link>
    </AuthShell>
  );
}
