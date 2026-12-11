import { Link, NavLink, useLocation } from "react-router-dom";
import {
  CirclePlus,
  MessageCircle,
  Users,
  WalletCards,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/context/AppContext";
import { mediaUrl } from "@/lib/api";

const NAV_ITEMS = [
  { to: "/crews", label: "Crews", icon: Users },
  { to: "/status", label: "Status", icon: CirclePlus },
  { to: "/chat", label: "Messages", icon: MessageCircle },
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
  const { currentUser } = useAuth();
  const location = useLocation();

  return (
    <header className="engage-nav">
      <div className="engage-nav-inner">
        <nav className="engage-nav-links" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `engage-nav-link ${isActive ? "is-active" : ""}`}
              onClick={() => {
                if (item.to === "/chat" && location.pathname === "/chat") {
                  window.dispatchEvent(new Event("engage:show-conversation-list"));
                }
              }}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <Link to="/settings" className="engage-nav-user" aria-label="Open settings">
          <Avatar className="engage-avatar h-9 w-9">
            <AvatarImage src={mediaUrl(currentUser?.avatar_url)} alt={currentUser?.display_name ?? "You"} />
            <AvatarFallback>{initials(currentUser?.display_name ?? currentUser?.username ?? "E")}</AvatarFallback>
          </Avatar>
        </Link>
      </div>
    </header>
  );
}
