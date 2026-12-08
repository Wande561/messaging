import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AppContext";
import { AuthShell } from "./AuthShell";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (isAuthenticated === null) {
    return (
      <AuthShell>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/15 border-t-[#5b7cff]" />
          <p className="text-sm font-medium text-[var(--x-muted)]">Checking your session…</p>
        </div>
      </AuthShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}
