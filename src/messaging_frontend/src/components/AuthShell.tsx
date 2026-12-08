import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { LogIn } from "lucide-react";
import { EngageMark } from "./EngageMark";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="authx">
      <div className="authx-bg" aria-hidden="true">
        <span className="authx-orb authx-orb-a" />
        <span className="authx-orb authx-orb-b" />
        <span className="authx-orb authx-orb-c" />
        <span className="authx-ring" />
      </div>
      <header className="authx-top">
        <Link to="/" className="authx-brand">
          <span className="authx-brand-mark"><EngageMark /></span>
          Engage
        </Link>
        <div className="authx-top-actions">
          <Link to="/login" className="authx-login"><LogIn className="h-3.5 w-3.5" /> Log in</Link>
        </div>
      </header>
      <div className="authx-simple">
        <section className="authx-card authx-simple-card">{children}</section>
      </div>
    </main>
  );
}
