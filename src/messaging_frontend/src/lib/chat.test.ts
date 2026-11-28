import { describe, expect, it } from "vitest";
import type { ChatMessage, Conversation, ConversationParticipant } from "./api";
import {
  applyIncomingMessage,
  applyStatusSnapshot,
  conversationHandle,
  conversationName,
  conversationPreview,
  formatLastSeen,
  initials,
  matchesConversation,
  mergeMessage,
  presenceLabel,
  sortByActivity,
} from "./chat";

function person(overrides: Partial<ConversationParticipant> = {}): ConversationParticipant {
  return {
    id: "u1",
    username: "alice",
    display_name: "Alice",
    avatar_url: null,
    status: "Available",
    is_online: false,
    is_deleted: false,
    last_seen_at: null,
    role: "member",
    ...overrides,
  };
}

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  const other = person({ id: "u2", username: "bob", display_name: "Bob" });
  return {
    id: "c1",
    kind: "direct",
    title: null,
    created_at: "2026-01-01T10:00:00Z",
    last_active_at: "2026-01-01T10:00:00Z",
    participants: [person(), other],
    other_participant: other,
    last_message: null,
    unread_count: 0,
    can_send: true,
    blocked_by_me: false,
    blocked_me: false,
    is_muted: false,
    is_archived: false,
    is_pinned: false,
    role: "member",
    can_manage: false,
    ...overrides,
  };
}

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    conversation_id: "c1",
    sender: person({ id: "u2", username: "bob", display_name: "Bob" }),
    content: "hello",
    client_message_id: null,
    created_at: "2026-01-01T10:00:00Z",
    is_mine: false,
    is_delivered: true,
    is_read: false,
    status: "delivered",
    attachments: [],
    reactions: [],
    reply_to: null,
    is_deleted: false,
    is_forwarded: false,
    ...overrides,
  };
}

describe("mergeMessage", () => {
  it("deduplicates by id and keeps chronological order", () => {
    const older = message({ id: "a", created_at: "2026-01-01T10:00:00Z" });
    const newer = message({ id: "b", created_at: "2026-01-01T10:01:00Z" });
    const merged = mergeMessage(mergeMessage([newer], older), newer);
    expect(merged.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("breaks equal timestamps deterministically by id", () => {
    const one = message({ id: "aaa", created_at: "2026-01-01T10:00:00Z" });
    const two = message({ id: "bbb", created_at: "2026-01-01T10:00:00Z" });
    expect(mergeMessage([two], one).map((item) => item.id)).toEqual(["aaa", "bbb"]);
  });
});

describe("conversation search", () => {
  it("matches names, usernames, titles and previews case-insensitively", () => {
    const direct = conversation();
    expect(matchesConversation(direct, "BOB")).toBe(true);
    expect(matchesConversation(direct, "@alice")).toBe(true);

    const group = conversation({
      kind: "group",
      title: "Project Team",
      other_participant: null,
      last_message: message({ content: "Ship the release" }),
    });
    expect(matchesConversation(group, "project")).toBe(true);
    expect(matchesConversation(group, "release")).toBe(true);
    expect(matchesConversation(group, "missing")).toBe(false);
    expect(matchesConversation(group, "   ")).toBe(true);
  });
});

describe("conversation updates", () => {
  it("updates the preview and only increments unread for inactive conversations", () => {
    const incoming = message({ id: "m2", content: "newest" });
    const updated = applyIncomingMessage([conversation()], incoming, null)[0];
    expect(updated.last_message?.id).toBe("m2");
    expect(updated.unread_count).toBe(1);

    const active = applyIncomingMessage([conversation()], incoming, "c1")[0];
    expect(active.unread_count).toBe(0);
  });

  it("does not increment unread for the user's own message", () => {
    const own = message({ id: "m3", is_mine: true });
    expect(applyIncomingMessage([conversation()], own, null)[0].unread_count).toBe(0);
  });

  it("sorts conversations by latest activity", () => {
    const older = conversation({ id: "old", last_active_at: "2026-01-01T10:00:00Z" });
    const newer = conversation({ id: "new", last_active_at: "2026-01-01T11:00:00Z" });
    expect(sortByActivity([older, newer]).map((item) => item.id)).toEqual(["new", "old"]);
  });
});

describe("status refresh", () => {
  it("adopts authoritative statuses without dropping older messages", () => {
    const current = [
      message({ id: "m1", status: "sent", is_delivered: false }),
      message({ id: "m2", status: "sent", is_delivered: false }),
    ];
    const authoritative = [
      message({ id: "m2", status: "read", is_delivered: true, is_read: true }),
    ];
    const refreshed = applyStatusSnapshot(current, authoritative);
    expect(refreshed.map((item) => item.status)).toEqual(["sent", "read"]);
  });
});

describe("presentation helpers", () => {
  it("names direct and group conversations and previews group senders", () => {
    const direct = conversation();
    expect(conversationName(direct)).toBe("Bob");
    expect(conversationHandle(direct)).toBe("@bob");
    expect(conversationPreview(direct)).toBe("No messages yet");

    const group = conversation({
      kind: "group",
      title: null,
      other_participant: null,
      participants: [person(), person({ id: "u2" }), person({ id: "u3", display_name: "Carol" })],
      last_message: message({ content: "hi all" }),
    });
    expect(conversationName(group)).toBe("Group conversation");
    expect(conversationHandle(group)).toBe("3 members");
    expect(conversationPreview(group)).toBe("Bob: hi all");
  });

  it("derives initials safely", () => {
    expect(initials("Alice Bob")).toBe("AB");
    expect(initials("engage")).toBe("E");
  });

  it("formats last-seen labels", () => {
    const now = new Date("2026-06-10T12:00:00Z");
    expect(formatLastSeen(null, now)).toBe("Offline");
    expect(formatLastSeen("2026-06-10T11:59:40Z", now)).toBe("Last seen just now");
    expect(formatLastSeen("2026-06-10T11:45:00Z", now)).toBe("Last seen 15m ago");
    expect(formatLastSeen("2026-06-10T09:00:00Z", now)).toBe("Last seen 3h ago");
    expect(formatLastSeen("2026-06-09T12:00:00Z", now)).toBe("Last seen yesterday");
    expect(formatLastSeen("2026-06-01T12:00:00Z", now)).toMatch(/^Last seen /);
    expect(presenceLabel(true, null, now)).toBe("Online");
    expect(presenceLabel(false, "2026-06-10T11:45:00Z", now)).toBe("Last seen 15m ago");
  });
});
