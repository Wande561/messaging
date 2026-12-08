import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Compass,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Settings2,
  WalletCards,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EngageMark } from "@/components/EngageMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/context/AppContext";
import { mediaUrl } from "@/lib/api";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/chat", label: "Messages", icon: MessageCircle },
  { to: "/discover", label: "Discover", icon: Compass },
  { to: "/wallet", label: "Wallet", icon: WalletCards },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppNav() {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="engage-nav">
      <div className="engage-nav-inner">
        <Link to="/dashboard" className="engage-nav-brand" aria-label="Engage dashboard">
          <span className="engage-nav-mark"><EngageMark /></span>
          <span>Engage</span>
        </Link>

        <nav className="engage-nav-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `engage-nav-link ${isActive ? "is-active" : ""}`}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="engage-nav-actions">
          <ThemeToggle />
          <Link to="/settings" className="engage-nav-user" aria-label="Open settings">
            <Avatar className="engage-avatar h-9 w-9">
              <AvatarImage src={mediaUrl(currentUser?.avatar_url)} alt={currentUser?.display_name ?? "You"} />
              <AvatarFallback>{initials(currentUser?.display_name ?? currentUser?.username ?? "E")}</AvatarFallback>
            </Avatar>
            <Settings2 className="hidden h-3.5 w-3.5 sm:block" />
          </Link>
          <button
            type="button"
            className="engage-nav-logout"
            onClick={() => void logout().finally(() => navigate("/", { replace: true }))}
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
