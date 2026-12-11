export const DISCOVERY_META: Record<string, { emoji: string; tint: string; label: string }> = {
  places: { emoji: "⛰️", tint: "sage", label: "Places" },
  events: { emoji: "🎟️", tint: "clay", label: "Events" },
  food: { emoji: "🍽️", tint: "amber", label: "Food" },
  weekend: { emoji: "🌤️", tint: "sand", label: "Weekends" },
  gems: { emoji: "💎", tint: "teal", label: "Hidden gems" },
  websites: { emoji: "🌐", tint: "sky", label: "Websites" },
  businesses: { emoji: "🛍️", tint: "rose", label: "Businesses" },
  resources: { emoji: "📚", tint: "olive", label: "Learn" },
};

export const AUX_REACTIONS = ["❤️", "🔥", "🥹", "😂", "🔁"] as const;

export const CREW_COLORS = ["sage", "clay", "amber", "sand", "teal", "rose"] as const;

export const CREW_EMOJIS = ["🫂", "🌿", "🔥", "🎧", "🏡", "✨", "🌊", "🎲"] as const;

export const WALLET_CATEGORIES = [
  "Food",
  "Groceries",
  "Transport",
  "Rent",
  "Utilities",
  "Airtime & data",
  "Health",
  "Shopping",
  "Entertainment",
  "Education",
  "Savings",
  "Other",
];

export function formatZAR(cents: number): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

export function parseZAR(value: string): number {
  const raw = value.replace(/[^\d.,-]/g, "");
  if (!raw) return 0;
  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  let normalized = raw;
  if (lastComma > lastDot) {
    normalized = raw.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = raw.replace(/,/g, "");
  }
  const amount = Number.parseFloat(normalized);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null;
  const target = new Date(`${value}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
}

export function dueLabel(value: string | null | undefined): string {
  const days = daysUntil(value);
  if (days === null) return "";
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

export function percent(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

export function timeAgo(value: string): string {
  const diff = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
