import { useLayoutEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  }, [pathname]);

  return <>{children}</>;
}
