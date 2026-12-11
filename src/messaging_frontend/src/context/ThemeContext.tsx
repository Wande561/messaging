import { useLayoutEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const root = document.documentElement;
    const dashboard = pathname === "/dashboard";
    root.classList.toggle("dark", dashboard);
    root.style.colorScheme = dashboard ? "dark" : "light";
  }, [pathname]);

  return <>{children}</>;
}
