import type { ChatMessage, Conversation, ConversationParticipant } from "./api";

export function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function conversationName(conversation: Conversation) {
  if (conversation.kind === "group") return conversation.title || "Group conversation";
  return conversation.other_participant?.display_name || "Conversation";
}

export function conversationHandle(conversation: Conversation) {
  if (conversation.kind === "group") {
    return `${conversation.participants.length} members`;
  }
  return conversation.other_participant ? `@${conversation.other_participant.username}` : "";
}

export function conversationAvatar(conversation: Conversation) {
  return conversation.kind === "group" ? null : conversation.other_participant?.avatar_url ?? null;
}

export function formatTimestamp(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatMessageTime(value: string) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function formatDay(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

export function mergeMessage(messages: ChatMessage[], message: ChatMessage) {
  if (messages.some((item) => item.id === message.id)) return messages;
  return [...messages, message].sort((a, b) => {
    const byTime = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
  });
}

export function updatePresence(
  conversation: Conversation,
  userId: string,
  online: boolean,
): Conversation {
  return {
    ...conversation,
    participants: conversation.participants.map((person) =>
      person.id === userId ? { ...person, is_online: online } : person,
    ),
    other_participant:
      conversation.other_participant?.id === userId
        ? { ...conversation.other_participant, is_online: online }
        : conversation.other_participant,
  };
}

export function conversationPreview(conversation: Conversation) {
  const last = conversation.last_message;
  if (!last) return "No messages yet";
  const prefix = last.is_mine
    ? "You: "
    : conversation.kind === "group"
      ? `${last.sender.display_name}: `
      : "";
  return `${prefix}${last.content}`;
}

export function matchesConversation(conversation: Conversation, term: string) {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    conversation.title,
    conversation.other_participant?.display_name,
    conversation.other_participant?.username,
    conversationPreview(conversation),
    ...conversation.participants.flatMap((person) => [
      person.display_name,
      person.username,
      `@${person.username}`,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function sortByActivity(conversations: Conversation[]) {
  return [...conversations].sort(
    (a, b) => new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime(),
  );
}

export function applyIncomingMessage(
  conversations: Conversation[],
  message: ChatMessage,
  activeConversationId: string | null,
): Conversation[] {
  return conversations.map((conversation) => {
    if (conversation.id !== message.conversation_id) return conversation;
    return {
      ...conversation,
      last_message: message,
      last_active_at: message.created_at,
      unread_count:
        message.conversation_id === activeConversationId
          ? 0
          : conversation.unread_count + (message.is_mine ? 0 : 1),
    };
  });
}

export function applyStatusSnapshot(
  messages: ChatMessage[],
  authoritative: ChatMessage[],
): ChatMessage[] {
  const byId = new Map(authoritative.map((message) => [message.id, message]));
  return messages.map((message) => byId.get(message.id) ?? message);
}

export type { ConversationParticipant };

export function formatLastSeen(value: string | null | undefined, now = new Date()) {
  if (!value) return "Offline";
  const seen = new Date(value);
  if (Number.isNaN(seen.getTime())) return "Offline";
  const seconds = Math.max(0, Math.floor((now.getTime() - seen.getTime()) / 1000));
  if (seconds < 60) return "Last seen just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Last seen ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last seen ${hours}h ago`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (seen.toDateString() === yesterday.toDateString()) return "Last seen yesterday";
  return `Last seen ${seen.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

export function presenceLabel(
  isOnline: boolean,
  lastSeenAt: string | null | undefined,
  now = new Date(),
) {
  if (isOnline) return "Online";
  return formatLastSeen(lastSeenAt, now);
}

export function updateLastSeen(
  conversation: Conversation,
  userId: string,
  lastSeenAt: string | null,
): Conversation {
  return {
    ...conversation,
    participants: conversation.participants.map((person) =>
      person.id === userId ? { ...person, last_seen_at: lastSeenAt } : person,
    ),
    other_participant:
      conversation.other_participant?.id === userId
        ? { ...conversation.other_participant, last_seen_at: lastSeenAt }
        : conversation.other_participant,
  };
}
