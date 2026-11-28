import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { AuthShell } from "../components/AuthShell";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <AuthShell>
      <div className="authx-status-icon"><Compass className="h-5 w-5" /></div>
      <p className="authx-eyebrow">404</p>
      <h1 className="authx-title">This page went quiet.</h1>
      <p className="authx-subtitle">The link may be old, or the page may have moved. Let's get you back to your conversations.</p>
      <Link className="authx-link" to="/">← Return to Engage</Link>
    </AuthShell>
  );
};

export default NotFound;
