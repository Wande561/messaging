import { useEffect, useRef } from "react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (element: HTMLElement, options: Record<string, string | number>) => void;
        };
      };
    };
  }
}

interface GoogleIdentityButtonProps {
  onCredential: (credential: string) => void;
  text?: "signin_with" | "signup_with" | "continue_with";
  appearance?: "standard" | "icon";
}

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const scriptId = "google-identity-services";

export function GoogleIdentityButton({
  onCredential,
  text = "signin_with",
  appearance = "standard",
}: GoogleIdentityButtonProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  useEffect(() => {
    if (!clientId || !elementRef.current) return;
    let mounted = true;

    const render = () => {
      const element = elementRef.current;
      if (!mounted || !element || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: ({ credential }) => onCredentialRef.current(credential),
        auto_select: false,
      });
      window.google.accounts.id.renderButton(elementRef.current, {
        type: appearance === "icon" ? "icon" : "standard",
        theme: "outline",
        size: "large",
        width: appearance === "icon" ? 40 : element.clientWidth,
        ...(appearance === "icon" ? {} : { text }),
        shape: appearance === "icon" ? "circle" : "rectangular",
      });
    };

    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (window.google) {
      render();
    } else if (existing) {
      existing.addEventListener("load", render, { once: true });
    } else {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
    }

    return () => { mounted = false; };
  }, [text, appearance]);

  if (!clientId) {
    return (
      <span
        className="grid h-10 w-10 place-items-center rounded-full bg-white text-lg font-bold text-[#4285F4] shadow-sm"
        title="Google sign-in is not configured"
        aria-label="Google sign-in is not configured"
      >
        G
      </span>
    );
  }

  return <div ref={elementRef} className="flex min-h-10 justify-center" />;
}

