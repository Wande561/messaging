import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { EngageMark } from "./EngageMark";
import { ThemeToggle } from "./ThemeToggle";
import { useTheme } from "../context/ThemeContext";

export function AuthShell({ children }: { children: ReactNode }) {
  const { dark } = useTheme();
  return (
    <main className={`authx ${dark ? "" : "authx-light"}`}>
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
        <ThemeToggle />
      </header>
      <div className="authx-simple">
        <section className="authx-card authx-simple-card">{children}</section>
      </div>
      <footer className="authx-footer">
        <span>Secure by default</span>
        <span>Engage / 2026</span>
      </footer>
    </main>
  );
}
