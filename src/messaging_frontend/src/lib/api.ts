export const apiBase = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function detailMessage(body: unknown): string {
  if (typeof body === "object" && body !== null && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            return String((item as { msg: unknown }).msg);
          }
          return typeof item === "string" ? item : null;
        })
        .filter((item): item is string => Boolean(item));
      if (messages.length > 0) return messages.join("; ");
    }
  }
  return "Request failed";
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    credentials: "include",
    headers: isFormData ? init.headers : { "Content-Type": "application/json", ...init.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const isCredentialFailure =
      path.startsWith("/api/auth/login") ||
      path.startsWith("/api/auth/google") ||
      path.startsWith("/api/auth/me") ||
      path.startsWith("/api/auth/logout");
    if (response.status === 401 && !isCredentialFailure && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("engage:auth-expired"));
    }
    throw new ApiError(detailMessage(body), response.status);
  }
  return body as T;
}

/** Resolve API-relative media paths against the configured API origin. */
export function mediaUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  return `${apiBase}${path}`;
}

export interface AuthUser {
  id: string;
  email: string | null;
  username: string;
  display_name: string;
  bio: string | null;
  profile_picture?: string | null;
  avatar_url: string | null;
  status: string;
  email_verified: boolean;
  created_at: string;
}

export interface PublicProfile {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  status: string;
  avatar_url: string | null;
  created_at: string;
  is_blocked: boolean;
  can_message: boolean;
  is_online: boolean;
  last_seen_at: string | null;
}

export interface UserSearchResult {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  status: string;
  avatar_url: string | null;
}

export interface UserSearchPage {
  items: UserSearchResult[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

export interface UserSuggestion {
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface ProfileUpdateInput {
  username?: string;
  display_name?: string;
  bio?: string;
  status?: string;
}

export const getMyProfile = () => apiRequest<AuthUser>("/api/users/me");

export const updateMyProfile = (payload: ProfileUpdateInput) =>
  apiRequest<AuthUser>("/api/users/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const uploadMyAvatar = (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<AuthUser>("/api/users/me/avatar", { method: "PUT", body });
};

export const getPublicProfile = (username: string) =>
  apiRequest<PublicProfile>(`/api/users/${encodeURIComponent(username)}`);

export const searchUsers = (query: string, page = 1, pageSize = 10) =>
  apiRequest<UserSearchPage>(
    `/api/users/search?q=${encodeURIComponent(query)}&page=${page}&page_size=${pageSize}`,
  );

export const getSearchSuggestions = (query: string) =>
  apiRequest<{ items: UserSuggestion[] }>(
    `/api/users/suggestions?q=${encodeURIComponent(query)}`,
  );

export async function logoutRequest(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/api/auth/logout", { method: "POST" });
}

export interface ConversationParticipant {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  status: string;
  is_online: boolean;
  is_deleted: boolean;
  last_seen_at: string | null;
  role: string;
}

export interface Attachment {
  id: string;
  kind: "image" | "file";
  url: string;
  filename: string | null;
  content_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
}

export interface Reaction {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
}

export interface ReplyPreview {
  id: string;
  sender_name: string;
  content: string | null;
  is_deleted: boolean;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender: ConversationParticipant;
  content: string;
  client_message_id: string | null;
  created_at: string;
  is_mine: boolean;
  is_delivered: boolean;
  is_read: boolean;
  status: "sent" | "delivered" | "read";
  attachments: Attachment[];
  reactions: Reaction[];
  reply_to: ReplyPreview | null;
  is_deleted: boolean;
  is_forwarded: boolean;
}

export interface Conversation {
  id: string;
  kind: "direct" | "group" | string;
  title: string | null;
  created_at: string;
  last_active_at: string;
  participants: ConversationParticipant[];
  other_participant: ConversationParticipant | null;
  last_message: ChatMessage | null;
  unread_count: number;
  can_send: boolean;
  blocked_by_me: boolean;
  blocked_me: boolean;
  is_muted: boolean;
  is_archived: boolean;
  is_pinned: boolean;
  role: string;
  can_manage: boolean;
}

export interface MessagePage {
  items: ChatMessage[];
  has_more: boolean;
  next_before: string | null;
  next_before_id: string | null;
}

export interface UnreadCounts {
  total_unread: number;
  conversations: Array<{ conversation_id: string; unread_count: number }>;
}

export const getConversations = (archived = false) =>
  apiRequest<Conversation[]>(`/api/conversations?archived=${archived ? "true" : "false"}`);

export const getConversation = (id: string) =>
  apiRequest<Conversation>(`/api/conversations/${encodeURIComponent(id)}`);

export const createConversation = (participantId: string) =>
  apiRequest<Conversation>("/api/conversations", {
    method: "POST",
    body: JSON.stringify({ participant_id: participantId }),
  });

export const createGroupConversation = (title: string, participantIds: string[]) =>
  apiRequest<Conversation>("/api/conversations/group", {
    method: "POST",
    body: JSON.stringify({ title, participant_ids: participantIds }),
  });

export const getConversationMessages = (
  id: string,
  options: { limit?: number; before?: string | null; beforeId?: string | null } = {},
) => {
  const params = new URLSearchParams();
  params.set("limit", String(options.limit ?? 30));
  if (options.before) params.set("before", options.before);
  if (options.beforeId) params.set("before_id", options.beforeId);
  return apiRequest<MessagePage>(
    `/api/conversations/${encodeURIComponent(id)}/messages?${params.toString()}`,
  );
};

export const sendConversationMessage = (
  id: string,
  content: string,
  clientMessageId?: string,
  options: { attachmentIds?: string[]; replyToMessageId?: string | null } = {},
) =>
  apiRequest<ChatMessage>(`/api/conversations/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify({
      content,
      ...(clientMessageId ? { client_message_id: clientMessageId } : {}),
      ...(options.attachmentIds?.length ? { attachment_ids: options.attachmentIds } : {}),
      ...(options.replyToMessageId ? { reply_to_message_id: options.replyToMessageId } : {}),
    }),
  });

export const uploadAttachment = (file: File) => {
  const body = new FormData();
  body.append("file", file);
  return apiRequest<Attachment>("/api/attachments", { method: "POST", body });
};

export const deleteAttachment = (attachmentId: string) =>
  apiRequest<void>(`/api/attachments/${encodeURIComponent(attachmentId)}`, { method: "DELETE" });

export const deleteMessage = (conversationId: string, messageId: string) =>
  apiRequest<ChatMessage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" },
  );

export const reactToMessage = (conversationId: string, messageId: string, emoji: string) =>
  apiRequest<ChatMessage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
    { method: "POST", body: JSON.stringify({ emoji }) },
  );

export const unreactToMessage = (conversationId: string, messageId: string, emoji: string) =>
  apiRequest<ChatMessage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions/${encodeURIComponent(emoji)}`,
    { method: "DELETE" },
  );

export const forwardMessage = (
  conversationId: string,
  messageId: string,
  targetConversationId: string,
) =>
  apiRequest<ChatMessage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/forward`,
    { method: "POST", body: JSON.stringify({ conversation_id: targetConversationId }) },
  );

export const markConversationUnread = (conversationId: string) =>
  apiRequest<{ unread_count: number }>(
    `/api/conversations/${encodeURIComponent(conversationId)}/unread`,
    { method: "POST" },
  );

export const setConversationFlag = (
  conversationId: string,
  flag: "mute" | "archive" | "pin",
  value: boolean,
) =>
  apiRequest<Conversation>(
    `/api/conversations/${encodeURIComponent(conversationId)}/${flag}`,
    { method: "PATCH", body: JSON.stringify({ value }) },
  );

export const clearConversationHistory = (conversationId: string) =>
  apiRequest<Conversation>(`/api/conversations/${encodeURIComponent(conversationId)}/clear`, {
    method: "POST",
  });

export const renameGroup = (conversationId: string, title: string) =>
  apiRequest<Conversation>(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });

export const addGroupParticipants = (conversationId: string, userIds: string[]) =>
  apiRequest<Conversation>(
    `/api/conversations/${encodeURIComponent(conversationId)}/participants`,
    { method: "POST", body: JSON.stringify({ user_ids: userIds }) },
  );

export const removeGroupParticipant = (conversationId: string, userId: string) =>
  apiRequest<Conversation>(
    `/api/conversations/${encodeURIComponent(conversationId)}/participants/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );

export const leaveGroup = (conversationId: string) =>
  apiRequest<void>(`/api/conversations/${encodeURIComponent(conversationId)}/leave`, {
    method: "POST",
  });

export interface MessageRecoveryPage {
  items: ChatMessage[];
  has_more: boolean;
  latest_id: string | null;
}

export const recoverConversationMessages = (id: string, afterId: string, limit = 100) =>
  apiRequest<MessageRecoveryPage>(
    `/api/conversations/${encodeURIComponent(id)}/messages/recovery?after_id=${encodeURIComponent(afterId)}&limit=${limit}`,
  );

export const markConversationRead = (id: string, messageId?: string) =>
  apiRequest<{ conversation_id: string; last_read_at: string; unread_count: number }>(
    `/api/conversations/${encodeURIComponent(id)}/read`,
    {
      method: "POST",
      body: JSON.stringify(messageId ? { message_id: messageId } : {}),
    },
  );

export const getUnreadCounts = () => apiRequest<UnreadCounts>("/api/conversations/unread-count");

export interface PrivacySettings {
  discoverable: boolean;
  profile_visibility: "everyone" | "registered" | "private";
  allow_new_conversations: boolean;
  show_online_status: boolean;
  show_last_seen: boolean;
}

export interface BlockedUser {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  blocked_at: string;
}

export interface SecurityInfo {
  email: string | null;
  email_verified: boolean;
  has_password: boolean;
  google_linked: boolean;
  active_sessions: number;
  created_at: string;
}

export const getPrivacySettings = () => apiRequest<PrivacySettings>("/api/users/me/settings");

export const updatePrivacySettings = (payload: Partial<PrivacySettings>) =>
  apiRequest<PrivacySettings>("/api/users/me/settings", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const getSecurityInfo = () => apiRequest<SecurityInfo>("/api/users/me/security");

export const getBlockedUsers = () => apiRequest<BlockedUser[]>("/api/users/me/blocked");

export const blockUser = (userId: string) =>
  apiRequest<BlockedUser>("/api/users/me/blocked", {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });

export const unblockUser = (userId: string) =>
  apiRequest<{ message: string }>(`/api/users/me/blocked/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });

export const removeMyAvatar = () => apiRequest<AuthUser>("/api/users/me/avatar", { method: "DELETE" });

export const changePassword = (currentPassword: string, newPassword: string) =>
  apiRequest<{ message: string }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });

export const deleteAccount = (payload: {
  confirm_username: string;
  confirmation: "DELETE";
  password?: string;
}) =>
  apiRequest<{ message: string }>("/api/users/me", {
    method: "DELETE",
    body: JSON.stringify(payload),
  });

export function realtimeUrl(): string {
  if (apiBase) {
    const base = new URL(apiBase, window.location.origin);
    base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    return `${base.origin}/api/ws`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/ws`;
}

interface RealtimeEnvelope {
  event_id: string;
  timestamp: string;
}

export type RealtimeEvent =
  | (RealtimeEnvelope & {
      type: "connection.established";
      user_id: string;
      conversation_ids: string[];
      heartbeat_seconds: number;
    })
  | (RealtimeEnvelope & { type: "pong"; client_timestamp?: number | null })
  | (RealtimeEnvelope & { type: "conversation.joined"; conversation_id: string })
  | (RealtimeEnvelope & { type: "conversation.left"; conversation_id: string })
  | (RealtimeEnvelope & {
      type: "conversation.created";
      conversation_id: string;
      kind: string;
      title: string | null;
    })
  | (RealtimeEnvelope & {
      type: "message.new";
      conversation_id: string;
      message_id: string;
      message: ChatMessage;
    })
  | (RealtimeEnvelope & {
      type: "message.accepted";
      conversation_id: string;
      client_message_id: string | null;
    })
  | (RealtimeEnvelope & {
      type: "message.acknowledged";
      conversation_id: string;
      message_id: string;
      client_message_id: string | null;
      duplicate: boolean;
      message: ChatMessage;
    })
  | (RealtimeEnvelope & {
      type: "message.delivered";
      conversation_id: string;
      message_id?: string;
      user_id: string;
      delivered_at: string;
    })
  | (RealtimeEnvelope & {
      type: "message.delivery_failed";
      conversation_id: string;
      client_message_id: string | null;
      code: string;
      detail: string;
    })
  | (RealtimeEnvelope & {
      type: "message.read";
      conversation_id: string;
      user_id: string;
      last_read_at: string;
    })
  | (RealtimeEnvelope & {
      type: "typing.started";
      conversation_id: string;
      user_id: string;
      display_name: string;
    })
  | (RealtimeEnvelope & {
      type: "typing.stopped";
      conversation_id: string;
      user_id: string;
    })
  | (RealtimeEnvelope & { type: "presence.online"; user_id: string })
  | (RealtimeEnvelope & { type: "presence.offline"; user_id: string })
  | (RealtimeEnvelope & {
      type: "message.deleted";
      conversation_id: string;
      message_id: string;
    })
  | (RealtimeEnvelope & {
      type: "message.reaction";
      conversation_id: string;
      message_id: string;
      message: ChatMessage;
    })
  | (RealtimeEnvelope & { type: "conversation.updated"; conversation_id: string })
  | (RealtimeEnvelope & {
      type: "presence.last_seen";
      user_id: string;
      last_seen_at: string | null;
    })
  | (RealtimeEnvelope & {
      type: "connection.error";
      code: string;
      detail: string;
      client_message_id?: string | null;
    });

/* ---------------------------------------------------------------------------
   Engage Discover, dashboard and wallet
   ------------------------------------------------------------------------- */

export interface DiscoveryItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  city: string;
  province: string;
  summary: string;
  description: string;
  emoji: string;
  tags: string[];
  url: string | null;
  price: string | null;
  date: string | null;
  featured: boolean;
  saved: boolean;
}

export interface DiscoveryCategory {
  id: string;
  label: string;
  blurb: string;
}

export interface WalletTransaction {
  id: string;
  kind: "expense" | "income";
  amount_cents: number;
  category: string;
  description: string;
  occurred_on: string;
  created_at: string;
}

export interface WalletBudget {
  id: string;
  category: string;
  limit_cents: number;
}

export interface WalletGoal {
  id: string;
  name: string;
  target_cents: number;
  saved_cents: number;
  target_date: string | null;
  created_at: string;
}

export interface WalletSubscription {
  id: string;
  name: string;
  amount_cents: number;
  cycle: "monthly" | "yearly";
  next_charge_on: string | null;
  active: boolean;
}

export interface WalletBill {
  id: string;
  name: string;
  amount_cents: number;
  due_on: string;
  repeat_rule: "once" | "monthly" | "yearly";
  paid: boolean;
}

export interface CategorySpend {
  category: string;
  spent_cents: number;
  budget_cents: number;
}

export interface WalletSummary {
  month: string;
  month_label: string;
  income_cents: number;
  expense_cents: number;
  budget_total_cents: number;
  budget_left_cents: number;
  saved_cents: number;
  goals_target_cents: number;
  subscription_monthly_cents: number;
  categories: CategorySpend[];
  recent_transactions: WalletTransaction[];
  budgets: WalletBudget[];
  goals: WalletGoal[];
  subscriptions: WalletSubscription[];
  bills: WalletBill[];
  upcoming_bills: WalletBill[];
}

export interface CrewMember {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: "owner" | "member" | string;
  joined_at: string;
}

export interface CrewSummary {
  id: string;
  name: string;
  description: string | null;
  emoji: string;
  color: string;
  member_count: number;
  role: "owner" | "member" | string;
  conversation_id: string | null;
  created_at: string;
}

export interface CrewDetail extends CrewSummary {
  created_by: string;
  members: CrewMember[];
}

export interface CrewPlanAttendee {
  id: string;
  display_name: string;
  avatar_url: string | null;
  status: "going" | "maybe" | "out" | string;
}

export interface CrewPlan {
  id: string;
  title: string;
  description: string | null;
  starts_at: string | null;
  location: string | null;
  status: "idea" | "confirmed" | "done" | string;
  created_by: string;
  created_at: string;
  attendees: CrewPlanAttendee[];
  my_status: string | null;
  going_count: number;
  maybe_count: number;
  out_count: number;
}

export interface CrewPotEntry {
  id: string;
  user_id: string;
  display_name: string;
  kind: "contribution" | "expense" | string;
  amount_cents: number;
  note: string;
  occurred_on: string;
  created_at: string;
}

export interface CrewPotSummary {
  contributions_total_cents: number;
  expenses_total_cents: number;
  balance_cents: number;
  entries: CrewPotEntry[];
}

export interface CrewReelItem {
  id: string;
  user_id: string;
  display_name: string;
  kind: "note" | "photo" | "file" | string;
  text: string | null;
  attachment_url: string | null;
  created_at: string;
}

export interface CrewBucketItem {
  id: string;
  title: string;
  done: boolean;
  created_by: string;
  created_at: string;
}

export interface CrewPoll {
  id: string;
  question: string;
  options: string[];
  counts: number[];
  total_votes: number;
  my_vote: number | null;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

export interface CrewMilestone {
  id: string;
  title: string;
  note: string | null;
  achieved_on: string;
  created_at: string;
}

export interface CrewTradition {
  id: string;
  title: string;
  cadence: string;
  next_on: string | null;
  created_at: string;
}

export interface AuxReaction {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
}

export interface AuxEntry {
  id: string;
  user_id: string;
  user_name: string;
  song_title: string;
  artist: string;
  url: string;
  cover_url: string | null;
  for_date: string;
  created_at: string;
  reactions: AuxReaction[];
}

export interface AuxToday {
  entry: AuxEntry | null;
  turn_user_id: string | null;
  turn_user_name: string | null;
  is_my_turn: boolean;
  playlist: AuxEntry[];
  month_playlist: AuxEntry[];
  month_song_count: number;
  month_artists: string[];
}

export interface CrewRecap {
  month: string;
  plans: number;
  completed_plans: number;
  pot_contributions_cents: number;
  pot_expenses_cents: number;
  reel_items: number;
  aux_songs: number;
  milestones: number;
  traditions: number;
  member_count: number;
  top_artists: string[];
}

export interface DashboardData {
  greeting: string;
  first_name: string;
  date: string;
  date_label: string;
  sections: string[];
  available_sections: Array<{ id: string; label: string; description: string }>;
  wallet: WalletSummary;
  discover: DiscoveryItem[];
  crews: CrewSummary[];
  aux: AuxToday | null;
  progress: {
    budget_total_cents: number;
    budget_spent_cents: number;
    saved_cents: number;
    goals_target_cents: number;
    saved_count: number;
    active_goal: WalletGoal | null;
  };
  explore: DiscoveryItem[];
  saved_ids: string[];
}

export const getDiscovery = (params: { category?: string; q?: string; city?: string } = {}) => {
  const search = new URLSearchParams();
  if (params.category && params.category !== "all") search.set("category", params.category);
  if (params.q) search.set("q", params.q);
  if (params.city) search.set("city", params.city);
  const query = search.toString();
  return apiRequest<{
    items: DiscoveryItem[];
    categories: DiscoveryCategory[];
    cities: string[];
    saved_ids: string[];
  }>(`/api/discover${query ? `?${query}` : ""}`);
};

export const saveItem = (itemId: string, kind: "discovery" = "discovery") =>
  apiRequest<{ item_id: string; kind: string; saved: boolean }>("/api/saved-items", {
    method: "POST",
    body: JSON.stringify({ item_id: itemId, kind }),
  });

export const unsaveItem = (itemId: string, kind: "discovery" = "discovery") =>
  apiRequest<{ item_id: string; kind: string; saved: boolean }>(
    `/api/saved-items/${kind}/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
  );

export const getDashboard = () => apiRequest<DashboardData>("/api/dashboard");

export const updateDashboardSections = (sections: string[]) =>
  apiRequest<{ sections: string[] }>("/api/dashboard/preferences", {
    method: "PATCH",
    body: JSON.stringify({ sections }),
  });

export const getWalletSummary = () => apiRequest<WalletSummary>("/api/wallet/summary");

export const createWalletTransaction = (payload: {
  kind: "expense" | "income";
  amount_cents: number;
  category: string;
  description: string;
  occurred_on: string;
}) =>
  apiRequest<WalletTransaction>("/api/wallet/transactions", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const deleteWalletTransaction = (id: string) =>
  apiRequest<void>(`/api/wallet/transactions/${encodeURIComponent(id)}`, { method: "DELETE" });

export const saveWalletBudget = (payload: { category: string; limit_cents: number }) =>
  apiRequest<WalletBudget>("/api/wallet/budgets", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const deleteWalletBudget = (id: string) =>
  apiRequest<void>(`/api/wallet/budgets/${encodeURIComponent(id)}`, { method: "DELETE" });

export const createWalletGoal = (payload: {
  name: string;
  target_cents: number;
  target_date: string | null;
}) =>
  apiRequest<WalletGoal>("/api/wallet/goals", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const contributeToGoal = (id: string, amount_cents: number) =>
  apiRequest<WalletGoal>(`/api/wallet/goals/${encodeURIComponent(id)}/contribute`, {
    method: "POST",
    body: JSON.stringify({ amount_cents }),
  });

export const deleteWalletGoal = (id: string) =>
  apiRequest<void>(`/api/wallet/goals/${encodeURIComponent(id)}`, { method: "DELETE" });

export const createWalletSubscription = (payload: {
  name: string;
  amount_cents: number;
  cycle: "monthly" | "yearly";
  next_charge_on: string | null;
}) =>
  apiRequest<WalletSubscription>("/api/wallet/subscriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateWalletSubscription = (id: string, active: boolean) =>
  apiRequest<WalletSubscription>(`/api/wallet/subscriptions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ active }),
  });

export const deleteWalletSubscription = (id: string) =>
  apiRequest<void>(`/api/wallet/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });

export const createWalletBill = (payload: {
  name: string;
  amount_cents: number;
  due_on: string;
  repeat_rule: "once" | "monthly" | "yearly";
}) =>
  apiRequest<WalletBill>("/api/wallet/bills", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateWalletBill = (id: string, paid: boolean) =>
  apiRequest<WalletBill>(`/api/wallet/bills/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ paid }),
  });

export const deleteWalletBill = (id: string) =>
  apiRequest<void>(`/api/wallet/bills/${encodeURIComponent(id)}`, { method: "DELETE" });

export const getWalletTransactions = () =>
  apiRequest<WalletTransaction[]>("/api/wallet/transactions");

/* ---------------------------------------------------------------------------
   Crews and Pass the Aux
   ------------------------------------------------------------------------- */

export const getCrews = () => apiRequest<CrewSummary[]>("/api/crews");

export const getCrew = (crewId: string) =>
  apiRequest<CrewDetail>(`/api/crews/${encodeURIComponent(crewId)}`);

export const createCrew = (payload: {
  name: string;
  description?: string | null;
  emoji?: string;
  color?: string;
  member_ids?: string[];
}) =>
  apiRequest<CrewDetail>("/api/crews", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateCrew = (
  crewId: string,
  payload: { name?: string; description?: string | null; emoji?: string; color?: string },
) =>
  apiRequest<CrewDetail>(`/api/crews/${encodeURIComponent(crewId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const deleteCrew = (crewId: string) =>
  apiRequest<void>(`/api/crews/${encodeURIComponent(crewId)}`, { method: "DELETE" });

export const addCrewMember = (crewId: string, userId: string) =>
  apiRequest<CrewDetail>(`/api/crews/${encodeURIComponent(crewId)}/members`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });

export const removeCrewMember = (crewId: string, memberId: string) =>
  apiRequest<void>(
    `/api/crews/${encodeURIComponent(crewId)}/members/${encodeURIComponent(memberId)}`,
    { method: "DELETE" },
  );

export const getCrewPlans = (crewId: string) =>
  apiRequest<CrewPlan[]>(`/api/crews/${encodeURIComponent(crewId)}/plans`);

export const createCrewPlan = (
  crewId: string,
  payload: {
    title: string;
    description?: string | null;
    starts_at?: string | null;
    location?: string | null;
    status?: "idea" | "confirmed" | "done";
  },
) =>
  apiRequest<CrewPlan>(`/api/crews/${encodeURIComponent(crewId)}/plans`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateCrewPlan = (
  crewId: string,
  planId: string,
  payload: {
    title?: string;
    description?: string | null;
    starts_at?: string | null;
    location?: string | null;
    status?: "idea" | "confirmed" | "done";
  },
) =>
  apiRequest<CrewPlan>(
    `/api/crews/${encodeURIComponent(crewId)}/plans/${encodeURIComponent(planId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );

export const deleteCrewPlan = (crewId: string, planId: string) =>
  apiRequest<void>(
    `/api/crews/${encodeURIComponent(crewId)}/plans/${encodeURIComponent(planId)}`,
    { method: "DELETE" },
  );

export const rsvpCrewPlan = (
  crewId: string,
  planId: string,
  status: "going" | "maybe" | "out",
) =>
  apiRequest<CrewPlan>(
    `/api/crews/${encodeURIComponent(crewId)}/plans/${encodeURIComponent(planId)}/rsvp`,
    { method: "POST", body: JSON.stringify({ status }) },
  );

export const getCrewPot = (crewId: string) =>
  apiRequest<CrewPotSummary>(`/api/crews/${encodeURIComponent(crewId)}/pot`);

export const addCrewPotEntry = (
  crewId: string,
  payload: {
    kind: "contribution" | "expense";
    amount_cents: number;
    note?: string;
    occurred_on?: string | null;
  },
) =>
  apiRequest<CrewPotSummary>(`/api/crews/${encodeURIComponent(crewId)}/pot`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCrewReel = (crewId: string) =>
  apiRequest<CrewReelItem[]>(`/api/crews/${encodeURIComponent(crewId)}/reel`);

export const addCrewReelItem = (
  crewId: string,
  payload: { text?: string | null; attachment_id?: string | null },
) =>
  apiRequest<CrewReelItem>(`/api/crews/${encodeURIComponent(crewId)}/reel`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCrewBucket = (crewId: string) =>
  apiRequest<CrewBucketItem[]>(`/api/crews/${encodeURIComponent(crewId)}/bucket`);

export const addCrewBucketItem = (crewId: string, title: string) =>
  apiRequest<CrewBucketItem>(`/api/crews/${encodeURIComponent(crewId)}/bucket`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });

export const toggleCrewBucketItem = (crewId: string, itemId: string) =>
  apiRequest<CrewBucketItem>(
    `/api/crews/${encodeURIComponent(crewId)}/bucket/${encodeURIComponent(itemId)}`,
    { method: "PATCH" },
  );

export const deleteCrewBucketItem = (crewId: string, itemId: string) =>
  apiRequest<void>(
    `/api/crews/${encodeURIComponent(crewId)}/bucket/${encodeURIComponent(itemId)}`,
    { method: "DELETE" },
  );

export const getCrewPolls = (crewId: string) =>
  apiRequest<CrewPoll[]>(`/api/crews/${encodeURIComponent(crewId)}/polls`);

export const createCrewPoll = (crewId: string, question: string, options: string[]) =>
  apiRequest<CrewPoll>(`/api/crews/${encodeURIComponent(crewId)}/polls`, {
    method: "POST",
    body: JSON.stringify({ question, options }),
  });

export const voteCrewPoll = (crewId: string, pollId: string, optionIndex: number) =>
  apiRequest<CrewPoll>(
    `/api/crews/${encodeURIComponent(crewId)}/polls/${encodeURIComponent(pollId)}/vote`,
    { method: "POST", body: JSON.stringify({ option_index: optionIndex }) },
  );

export const getCrewMilestones = (crewId: string) =>
  apiRequest<CrewMilestone[]>(`/api/crews/${encodeURIComponent(crewId)}/milestones`);

export const addCrewMilestone = (
  crewId: string,
  payload: { title: string; note?: string | null; achieved_on?: string | null },
) =>
  apiRequest<CrewMilestone>(`/api/crews/${encodeURIComponent(crewId)}/milestones`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCrewTraditions = (crewId: string) =>
  apiRequest<CrewTradition[]>(`/api/crews/${encodeURIComponent(crewId)}/traditions`);

export const addCrewTradition = (
  crewId: string,
  payload: { title: string; cadence?: string; next_on?: string | null },
) =>
  apiRequest<CrewTradition>(`/api/crews/${encodeURIComponent(crewId)}/traditions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getCrewAux = (crewId: string) =>
  apiRequest<AuxToday>(`/api/crews/${encodeURIComponent(crewId)}/aux`);

export const shareCrewAux = (
  crewId: string,
  payload: { song_title: string; artist?: string; url: string; cover_url?: string | null },
) =>
  apiRequest<AuxToday>(`/api/crews/${encodeURIComponent(crewId)}/aux`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const reactCrewAux = (crewId: string, entryId: string, emoji: string) =>
  apiRequest<AuxToday>(
    `/api/crews/${encodeURIComponent(crewId)}/aux/${encodeURIComponent(entryId)}/react`,
    { method: "POST", body: JSON.stringify({ emoji }) },
  );

export const getCrewRecap = (crewId: string, month?: string) => {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<CrewRecap>(`/api/crews/${encodeURIComponent(crewId)}/recap${query}`);
};


export const STATUS_BG_COLORS = [
  "#153b2b",
  "#b15f3f",
  "#1f4d4a",
  "#121513",
  "#d6a53c",
  "#2456e6",
] as const;

export interface StatusItem {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  kind: "photo" | "text" | string;
  image_url: string | null;
  caption: string | null;
  text: string | null;
  bg_color: string;
  created_at: string;
  expires_at: string;
  viewed_by_me: boolean;
  view_count: number;
}

export interface StatusGroup {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  viewed_all: boolean;
  statuses: StatusItem[];
}

export const getStatusFeed = () => apiRequest<StatusGroup[]>("/api/statuses");

export const getMyStatuses = () => apiRequest<StatusItem[]>("/api/statuses/mine");

export const createStatus = (payload: {
  kind: "photo" | "text";
  attachment_id?: string | null;
  caption?: string | null;
  text?: string | null;
  bg_color?: string;
}) =>
  apiRequest<StatusItem>("/api/statuses", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const viewStatus = (statusId: string) =>
  apiRequest<StatusItem>(`/api/statuses/${encodeURIComponent(statusId)}/view`, {
    method: "POST",
  });

export type StatusAudience = "conversations" | "only_me";
export const getStatusSettings = () => apiRequest<{ audience: StatusAudience }>("/api/statuses/settings");
export const updateStatusSettings = (audience: StatusAudience) =>
  apiRequest<{ audience: StatusAudience }>("/api/statuses/settings", { method: "PUT", body: JSON.stringify({ audience }) });

export interface StatusViewerInfo {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  viewed_at: string;
}

export const getStatusViewers = (statusId: string) =>
  apiRequest<StatusViewerInfo[]>(`/api/statuses/${encodeURIComponent(statusId)}/viewers`);

export const deleteStatus = (statusId: string) =>
  apiRequest<void>(`/api/statuses/${encodeURIComponent(statusId)}`, { method: "DELETE" });
