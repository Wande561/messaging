import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  Compass,
  LayoutDashboard,
  MessageSquare,
  Plus,
  LogOut,
  Paperclip,
  Search,
  Send,
  Settings,
  Users,
  WalletCards,
  WifiOff,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MessageItem } from "@/components/chat/MessageItem";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ConversationMenu } from "@/components/chat/ConversationMenu";
import { GroupDialog } from "@/components/chat/GroupDialog";
import { ForwardDialog } from "@/components/chat/ForwardDialog";
import { useAuth } from "@/context/AppContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRealtime } from "@/hooks/useRealtime";
import {
  createGroupConversation,
  deleteAttachment,
  deleteMessage,
  getConversation,
  getConversationMessages,
  getConversations,
  markConversationRead,
  mediaUrl,
  reactToMessage,
  recoverConversationMessages,
  searchUsers,
  sendConversationMessage,
  unreactToMessage,
  uploadAttachment,
} from "@/lib/api";
import type {
  Attachment,
  ChatMessage,
  Conversation,
  ConversationParticipant,
  MessagePage,
  RealtimeEvent,
  UserSearchResult,
} from "@/lib/api";
import {
  applyIncomingMessage,
  applyStatusSnapshot,
  conversationHandle,
  conversationName,
  conversationPreview,
  formatTimestamp,
  initials,
  matchesConversation,
  mergeMessage,
  presenceLabel,
  sortByActivity,
  updateLastSeen,
  updatePresence,
} from "@/lib/chat";

interface PendingSend {
  clientId: string;
  conversationId: string;
  content: string;
  attachmentIds: string[];
  replyToId: string | null;
  timer?: number;
}

function PersonAvatar({
  person,
  name,
  className,
}: {
  person?: ConversationParticipant | null;
  name: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <Avatar className={className ?? "h-11 w-11"}>
        <AvatarImage src={mediaUrl(person?.avatar_url)} alt={name} />
        <AvatarFallback className="bg-blue-200 text-blue-900">{initials(name)}</AvatarFallback>
      </Avatar>
      {person?.is_online ? (
        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-green-500" />
      ) : person?.last_seen_at ? (
        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-gray-300" />
      ) : null}
    </div>
  );
}

function uploadPendingLimit(count: number) {
  return count >= 5;
}

function NewGroupDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (conversation: Conversation) => void;
}) {
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selected, setSelected] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) {
      setTitle("");
      setQuery("");
      setResults([]);
      setSelected([]);
      setError("");
    }
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setSearching(true);
      try {
        const page = await searchUsers(term, 1, 6);
        if (!cancelled) setResults(page.items);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query]);

  const toggle = (person: UserSearchResult) => {
    setSelected((current) =>
      current.some((item) => item.id === person.id)
        ? current.filter((item) => item.id !== person.id)
        : [...current, person],
    );
  };

  const submit = async () => {
    if (title.trim().length === 0 || selected.length < 2) return;
    setCreating(true);
    setError("");
    try {
      const conversation = await createGroupConversation(
        title.trim(),
        selected.map((person) => person.id),
      );
      onCreated(conversation);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create the group.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New group conversation</DialogTitle>
          <DialogDescription>
            Choose a title and at least two people. You are added automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Group title"
            maxLength={120}
          />

          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search people by name or username"
              className="pl-9"
            />
          </div>

          {selected.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selected.map((person) => (
                <span
                  key={person.id}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-800"
                >
                  {person.display_name}
                  <button type="button" onClick={() => toggle(person)} aria-label="Remove">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="max-h-56 space-y-1 overflow-y-auto">
            {searching && <p className="p-2 text-sm text-blue-500">Searching…</p>}
            {!searching && query.trim() && results.length === 0 && (
              <p className="p-2 text-sm text-blue-500">No people found.</p>
            )}
            {results.map((person) => {
              const isSelected = selected.some((item) => item.id === person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => toggle(person)}
                  className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                    isSelected ? "bg-blue-100" : "hover:bg-blue-50"
                  }`}
                >
                  <PersonAvatar
                    person={person as unknown as ConversationParticipant}
                    name={person.display_name}
                    className="h-8 w-8"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-blue-900">
                      {person.display_name}
                    </span>
                    <span className="block truncate text-xs text-blue-500">@{person.username}</span>
                  </span>
                  {isSelected && <Check className="h-4 w-4 text-blue-600" />}
                </button>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <Button
            onClick={() => void submit()}
            disabled={creating || !title.trim() || selected.length < 2}
            className="w-full bg-blue-500 text-white hover:bg-blue-600"
          >
            {creating ? "Creating…" : `Create group${selected.length ? ` (${selected.length + 1})` : ""}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Messages() {
  const { currentUser, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobile = useIsMobile();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pageInfo, setPageInfo] = useState<MessagePage | null>(null);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingContent, setPendingContent] = useState<string | null>(null);
  const [pendingConversationId, setPendingConversationId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [showSidebar, setShowSidebar] = useState(true);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [forwardTarget, setForwardTarget] = useState<ChatMessage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatMessage | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  const requestRef = useRef(0);
  const typingTimersRef = useRef<Record<string, number>>({});
  const typingStopTimerRef = useRef<number | undefined>(undefined);
  const typingActiveRef = useRef(false);
  const typingConversationRef = useRef<string | null>(null);
  const lastTypingRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastMessageIdRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingSend | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const unreadTotal = conversations.reduce((total, item) => total + item.unread_count, 0);
  const filteredConversations = conversations.filter((conversation) =>
    matchesConversation(conversation, searchTerm),
  );
  const activeOther =
    activeConversation?.kind === "direct" ? activeConversation.other_participant : null;
  const sendingAnywhere = pendingContent !== null;
  const sending = sendingAnywhere && pendingConversationId === activeId;

  const clearPending = () => {
    if (pendingRef.current?.timer) window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    setPendingContent(null);
    setPendingConversationId(null);
  };

  const clearComposerAfterSend = () => {
    setPendingAttachments([]);
    setReplyTo(null);
    setAttachmentError("");
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    if (pendingAttachments.length + files.length > 5) {
      setAttachmentError("You can attach up to 5 files per message.");
      return;
    }
    setUploadingAttachment(true);
    setAttachmentError("");
    const uploaded: Attachment[] = [];
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          throw new Error(`${file.name} is larger than 25 MB.`);
        }
        uploaded.push(await uploadAttachment(file));
      }
      setPendingAttachments((current) => [...current, ...uploaded]);
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : "Upload failed.");
      for (const attachment of uploaded) {
        void deleteAttachment(attachment.id).catch(() => undefined);
      }
    } finally {
      setUploadingAttachment(false);
    }
  };

  const removePendingAttachment = async (attachment: Attachment) => {
    setPendingAttachments((current) => current.filter((item) => item.id !== attachment.id));
    await deleteAttachment(attachment.id).catch(() => undefined);
  };

  const refreshConversations = useCallback(async () => {
    try {
      const items = await getConversations(showArchived);
      setConversations(items);
      return items;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load conversations.");
      return [];
    }
  }, [showArchived]);

  const selectConversation = useCallback(async (conversationId: string) => {
    const requestId = ++requestRef.current;
    setActiveId(conversationId);
    setShowSidebar(false);
    setLoadingMessages(true);
    setError("");
    setTypingUsers({});
    try {
      const [detail, page] = await Promise.all([
        getConversation(conversationId),
        getConversationMessages(conversationId, { limit: 30 }),
      ]);
      if (requestId !== requestRef.current) return;
      setActiveConversation(detail);
      setMessages(page.items);
      setPageInfo(page);
      setConversations((current) =>
        current.map((item) =>
          item.id === conversationId ? { ...item, unread_count: 0 } : item,
        ),
      );
      await markConversationRead(conversationId).catch(() => undefined);
      void refreshConversations();
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setActiveConversation(null);
      setMessages([]);
      setPageInfo(null);
      setError(err instanceof Error ? err.message : "Unable to load this conversation.");
    } finally {
      if (requestId === requestRef.current) setLoadingMessages(false);
    }
  }, [refreshConversations]);

  useEffect(() => {
    if (isAuthenticated === false) navigate("/", { replace: true });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const items = await refreshConversations();
      if (cancelled) return;
      setLoadingConversations(false);
      const requested = searchParams.get("c");
      if (requested) {
        await selectConversation(requested);
      } else if (items.length > 0 && !isMobile) {
        await selectConversation(items[0].id);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = unreadTotal > 0 ? `(${unreadTotal}) Engage` : "Engage";

    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#2563eb";
      context.beginPath();
      context.roundRect(2, 2, 60, 60, 14);
      context.fill();
      context.fillStyle = "#ffffff";
      context.font = "bold 34px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(unreadTotal > 99 ? "99+" : unreadTotal > 0 ? String(unreadTotal) : "E", 32, 34);
      let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      if (link.dataset.original) link.href = link.dataset.original;
      else link.dataset.original = link.href || "/favicon.ico";
      link.href = canvas.toDataURL("image/png");
    }

    return () => {
      document.title = previousTitle;
    };
  }, [unreadTotal]);

  useEffect(() => {
    const last = messages.length > 0 ? messages[messages.length - 1].id : null;
    if (last && last !== lastMessageIdRef.current) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    }
    lastMessageIdRef.current = last;
  }, [messages]);

  const mergeIncoming = (message: ChatMessage) => {
    if (message.conversation_id === activeIdRef.current) {
      setMessages((current) => mergeMessage(current, message));
    }
    setConversations((current) =>
      sortByActivity(applyIncomingMessage(current, message, activeIdRef.current)),
    );
  };

  const recoverActiveConversation = async (conversationId: string) => {
    const last = messagesRef.current[messagesRef.current.length - 1];
    if (!last) return;
    try {
      const page = await recoverConversationMessages(conversationId, last.id);
      if (page.items.length > 0) {
        setMessages((current) => page.items.reduce(mergeMessage, current));
        await markConversationRead(conversationId).catch(() => undefined);
      }
    } catch {
      // A deleted/missing cursor falls back to the normal refresh path.
    }
  };

  const handleRealtime = (event: RealtimeEvent) => {
    if (event.type === "message.new") {
      mergeIncoming(event.message);
      if (event.conversation_id === activeIdRef.current && !event.message.is_mine) {
        void markConversationRead(event.conversation_id).catch(() => undefined);
      }
      return;
    }

    if (event.type === "message.acknowledged") {
      mergeIncoming(event.message);
      if (pendingRef.current?.clientId === event.client_message_id) {
        clearPending();
        clearComposerAfterSend();
      }
      return;
    }

    if (event.type === "message.delivery_failed") {
      const pending = pendingRef.current;
      if (pending && pending.clientId === event.client_message_id) {
        const content = pending.content;
        setError(event.detail);
        if (pending.conversationId === activeIdRef.current) {
          setDraft((current) => current || content);
        }
        clearPending();
      } else {
        setError(event.detail);
      }
      return;
    }

    if (event.type === "connection.error") {
      const pending = pendingRef.current;
      if (pending && pending.clientId === event.client_message_id) {
        const content = pending.content;
        setError(event.detail);
        if (pending.conversationId === activeIdRef.current) {
          setDraft((current) => current || content);
        }
        clearPending();
      }
      return;
    }

    if (event.type === "message.deleted") {
      if (event.conversation_id === activeIdRef.current) {
        setMessages((current) =>
          current.map((message) =>
            message.id === event.message_id
              ? {
                  ...message,
                  is_deleted: true,
                  content: "",
                  attachments: [],
                  reactions: [],
                  reply_to: null,
                }
              : message,
          ),
        );
      }
      void refreshConversations();
      return;
    }

    if (event.type === "message.reaction") {
      if (event.conversation_id === activeIdRef.current) {
        setMessages((current) =>
          current.map((message) =>
            message.id === event.message.id ? event.message : message,
          ),
        );
      }
      setConversations((current) =>
        current.map((item) =>
          item.id === event.conversation_id && item.last_message?.id === event.message.id
            ? { ...item, last_message: event.message }
            : item,
        ),
      );
      return;
    }

    if (event.type === "conversation.updated") {
      void refreshConversations();
      if (event.conversation_id === activeIdRef.current) {
        getConversation(event.conversation_id)
          .then(setActiveConversation)
          .catch(() => undefined);
      }
      return;
    }

    if (event.type === "message.delivered" || event.type === "message.read") {
      if (event.conversation_id === activeIdRef.current) {
        getConversationMessages(event.conversation_id, { limit: 30 })
          .then((page) =>
            setMessages((current) => applyStatusSnapshot(current, page.items)),
          )
          .catch(() => undefined);
      }
      void refreshConversations();
      return;
    }

    if (event.type === "typing.started") {
      if (event.conversation_id !== activeIdRef.current) return;
      setTypingUsers((current) => ({ ...current, [event.user_id]: event.display_name }));
      if (typingTimersRef.current[event.user_id]) {
        window.clearTimeout(typingTimersRef.current[event.user_id]);
      }
      typingTimersRef.current[event.user_id] = window.setTimeout(() => {
        setTypingUsers((current) => {
          const next = { ...current };
          delete next[event.user_id];
          return next;
        });
      }, 6000);
      return;
    }

    if (event.type === "typing.stopped") {
      if (event.conversation_id !== activeIdRef.current) return;
      if (typingTimersRef.current[event.user_id]) {
        window.clearTimeout(typingTimersRef.current[event.user_id]);
        delete typingTimersRef.current[event.user_id];
      }
      setTypingUsers((current) => {
        const next = { ...current };
        delete next[event.user_id];
        return next;
      });
      return;
    }

    if (event.type === "presence.online" || event.type === "presence.offline") {
      setConversations((current) =>
        current.map((item) =>
          updatePresence(item, event.user_id, event.type === "presence.online"),
        ),
      );
      setActiveConversation((current) =>
        current
          ? updatePresence(current, event.user_id, event.type === "presence.online")
          : current,
      );
      return;
    }

    if (event.type === "presence.last_seen") {
      setConversations((current) =>
        current.map((item) => updateLastSeen(item, event.user_id, event.last_seen_at)),
      );
      setActiveConversation((current) =>
        current ? updateLastSeen(current, event.user_id, event.last_seen_at) : current,
      );
      return;
    }

    if (event.type === "conversation.created") {
      void refreshConversations();
      return;
    }

    if (event.type === "connection.established") {
      void refreshConversations();
      if (activeIdRef.current) {
        void recoverActiveConversation(activeIdRef.current);
      }
    }
  };

  const { connected, connecting, send: sendSocket } = useRealtime({
    enabled: Boolean(isAuthenticated),
    onEvent: handleRealtime,
  });

  useEffect(() => {
    if (connected && activeId) {
      sendSocket({ type: "conversation.join", conversation_id: activeId });
    }
  }, [connected, activeId]);

  useEffect(() => {
    const previous = typingConversationRef.current;
    if (typingActiveRef.current && previous) {
      sendSocket({ type: "typing.stopped", conversation_id: previous });
    }
    typingActiveRef.current = false;
    typingConversationRef.current = activeId;
    setTypingUsers({});
    return () => {
      if (typingActiveRef.current && typingConversationRef.current) {
        sendSocket({ type: "typing.stopped", conversation_id: typingConversationRef.current });
      }
      typingActiveRef.current = false;
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      Object.values(typingTimersRef.current).forEach((timer) => window.clearTimeout(timer));
      typingTimersRef.current = {};
    };
  }, [activeId]);

  const stopTyping = (conversationId: string | null) => {
    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = undefined;
    }
    if (typingActiveRef.current && conversationId) {
      sendSocket({ type: "typing.stopped", conversation_id: conversationId });
    }
    typingActiveRef.current = false;
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!activeId || !activeConversation?.can_send) return;
    if (!value.trim()) {
      stopTyping(activeId);
      return;
    }
    const now = Date.now();
    if (!typingActiveRef.current || now - lastTypingRef.current > 2000) {
      lastTypingRef.current = now;
      typingActiveRef.current = true;
      typingConversationRef.current = activeId;
      sendSocket({ type: "typing.started", conversation_id: activeId });
    }
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(() => stopTyping(activeId), 3000);
  };

  const applySentMessage = (message: ChatMessage) => {
    mergeIncoming(message);
  };

  const sendOverRest = async (
    conversationId: string,
    content: string,
    clientId: string,
    attachmentIds: string[],
    replyToId: string | null,
  ) => {
    try {
      const message = await sendConversationMessage(conversationId, content, clientId, {
        attachmentIds,
        replyToMessageId: replyToId,
      });
      applySentMessage(message);
      if (pendingRef.current?.clientId === clientId) {
        clearPending();
        clearComposerAfterSend();
      }
    } catch (err) {
      if (pendingRef.current?.clientId === clientId) {
        setError(err instanceof Error ? err.message : "Message could not be sent.");
        if (conversationId === activeIdRef.current) {
          setDraft((current) => current || content);
        }
        clearPending();
      }
    }
  };

  const handleSend = async () => {
    const content = draft.trim();
    const conversationId = activeId;
    const attachmentIds = pendingAttachments.map((item) => item.id);
    if (
      !conversationId ||
      (!content && attachmentIds.length === 0) ||
      pendingRef.current ||
      uploadingAttachment
    ) {
      return;
    }
    if (!activeConversation?.can_send) return;

    const clientId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    setError("");
    setDraft("");
    stopTyping(conversationId);
    setPendingContent(content || "Attachment");
    setPendingConversationId(conversationId);
    const pending: PendingSend = {
      clientId,
      conversationId,
      content,
      attachmentIds,
      replyToId: replyTo?.id ?? null,
    };
    pendingRef.current = pending;

    const sent = sendSocket({
      type: "message.send",
      conversation_id: conversationId,
      content,
      client_message_id: clientId,
      attachment_ids: attachmentIds,
      reply_to_message_id: replyTo?.id ?? null,
    });

    if (!sent) {
      await sendOverRest(conversationId, content, clientId, attachmentIds, replyTo?.id ?? null);
      return;
    }

    pending.timer = window.setTimeout(() => {
      if (pendingRef.current?.clientId === clientId) {
        void sendOverRest(conversationId, content, clientId, attachmentIds, replyTo?.id ?? null);
      }
    }, 8000);
  };

  const loadOlder = async () => {
    if (!activeId || !pageInfo?.has_more || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await getConversationMessages(activeId, {
        limit: 30,
        before: pageInfo.next_before,
        beforeId: pageInfo.next_before_id,
      });
      setMessages((current) => [...older.items, ...current]);
      setPageInfo(older);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleReact = async (message: ChatMessage, emoji: string, remove: boolean) => {
    if (!activeId) return;
    try {
      const updated = remove
        ? await unreactToMessage(activeId, message.id, emoji)
        : await reactToMessage(activeId, message.id, emoji);
      setMessages((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update reaction.");
    }
  };

  const handleDeleteMessage = async () => {
    if (!activeId || !deleteTarget) return;
    setActionBusy(true);
    try {
      const updated = await deleteMessage(activeId, deleteTarget.id);
      setMessages((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setDeleteTarget(null);
      void refreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete message.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleConversationUpdated = (updated: Conversation) => {
    setActiveConversation((current) =>
      current && current.id === updated.id ? updated : current,
    );
    void refreshConversations();
  };

  const handleMarkedUnread = (conversationId: string, unread: number) => {
    setConversations((current) =>
      current.map((item) =>
        item.id === conversationId ? { ...item, unread_count: unread } : item,
      ),
    );
  };

  const handleCleared = (updated: Conversation) => {
    setActiveConversation(updated);
    setMessages([]);
    setPageInfo(null);
    void refreshConversations();
  };

  const toggleArchived = async () => {
    const next = !showArchived;
    setShowArchived(next);
    setShowSidebar(true);
    setLoadingConversations(true);
    setActiveId(null);
    setActiveConversation(null);
    setMessages([]);
    try {
      setConversations(await getConversations(next));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load conversations.");
    } finally {
      setLoadingConversations(false);
    }
  };

  const handleSelect = (conversationId: string) => {
    if (conversationId === activeId) {
      setShowSidebar(false);
      return;
    }
    void selectConversation(conversationId);
  };

  if (isAuthenticated === null || !currentUser) {
    return (
      <div className="flex h-screen items-center justify-center bg-blue-50 text-blue-900">
        Loading messages…
      </div>
    );
  }

  const sidebar = (
    <aside className="chat-sidebar flex h-full w-full flex-col border-r border-blue-200 bg-white md:w-[360px] xl:w-[392px] 2xl:w-[416px]">
      <div className="border-b border-blue-100 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-blue-500" />
            <h1 className="text-xl font-bold text-blue-900">Engage</h1>
            {unreadTotal > 0 && (
              <span className="rounded-full bg-blue-500 px-2 py-0.5 text-xs font-semibold text-white">
                {unreadTotal}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-green-500" : connecting ? "bg-amber-400" : "bg-gray-300"}`}
              title={connected ? "Realtime connected" : connecting ? "Connecting" : "Reconnecting"}
            />
            <ThemeToggle />
          </div>
        </div>
        <nav className="chat-sidebar-appnav">
          <Link to="/dashboard"><LayoutDashboard className="h-3.5 w-3.5" /> Home</Link>
          <Link to="/discover"><Compass className="h-3.5 w-3.5" /> Discover</Link>
          <Link to="/wallet"><WalletCards className="h-3.5 w-3.5" /> Wallet</Link>
        </nav>
        <div className="chat-actions mt-3 flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 border-blue-300 text-blue-700"
            onClick={() => navigate("/people")}
          >
            <Users className="mr-2 h-4 w-4" />
            People
          </Button>
          <Button
            size="sm"
            className="flex-1 bg-blue-500 text-white hover:bg-blue-600"
            onClick={() => setGroupOpen(true)}
          >
            <Plus className="mr-2 h-4 w-4" />
            Group
          </Button>
        </div>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-400" />
          <Input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search conversations"
            className="border-blue-200 bg-blue-50 pl-9 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => void toggleArchived()}
          className="mt-2 w-full text-left text-xs font-medium text-blue-600 hover:text-blue-800"
        >
          {showArchived ? "← Back to inbox" : "View archived conversations"}
        </button>
        {showArchived && (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-700">
            Archived conversations
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {loadingConversations ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex animate-pulse items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-blue-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-28 rounded bg-blue-100" />
                  <div className="h-3 w-40 rounded bg-blue-50" />
                </div>
              </div>
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-6 text-center">
            <MessageSquare className="mx-auto mb-3 h-10 w-10 text-blue-200" />
            <p className="text-sm font-medium text-blue-900">No conversations yet</p>
            <p className="mt-1 text-xs text-blue-500">
              Find someone in People and start a conversation.
            </p>
            <Button
              className="mt-4 bg-blue-500 text-white hover:bg-blue-600"
              onClick={() => navigate("/people")}
            >
              Find people
            </Button>
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-6 text-center">
            <Search className="mx-auto mb-3 h-8 w-8 text-blue-200" />
            <p className="text-sm font-medium text-blue-900">No conversations match</p>
            <p className="mt-1 text-xs text-blue-500">Try a different name or message.</p>
          </div>
        ) : (
          filteredConversations.map((conversation) => {
            const name = conversationName(conversation);
            return (
              <button
                key={conversation.id}
                type="button"
                onClick={() => handleSelect(conversation.id)}
                className={`chat-conv flex w-full items-center gap-3 border-b border-blue-50 p-4 text-left transition-colors hover:bg-blue-50 ${
                  conversation.id === activeId ? "chat-conv-active bg-blue-50" : ""
                }`}
              >
                {conversation.kind === "group" ? (
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-blue-500 text-sm font-semibold text-white">
                    {initials(name)}
                  </div>
                ) : (
                  <PersonAvatar
                    person={conversation.other_participant}
                    name={name}
                    className="h-11 w-11 flex-shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1 truncate font-semibold text-blue-900">
                      {name}
                      {!conversation.can_send && (
                        <Ban className="h-3.5 w-3.5 flex-shrink-0 text-red-400" aria-label="Blocked" />
                      )}
                    </p>
                    <span className="flex-shrink-0 text-xs text-blue-400">
                      {formatTimestamp(conversation.last_active_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm text-blue-500">
                      {conversationPreview(conversation)}
                    </p>
                    {conversation.unread_count > 0 && (
                      <span className="flex-shrink-0 rounded-full bg-blue-500 px-2 py-0.5 text-xs font-semibold text-white">
                        {conversation.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-blue-100 p-3">
        <div className="flex items-center gap-3 rounded-lg p-2">
          <Avatar className="h-9 w-9">
            <AvatarImage src={mediaUrl(currentUser.avatar_url)} />
            <AvatarFallback className="bg-blue-100 text-blue-900">
              {initials(currentUser.display_name || currentUser.username)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-blue-900">{currentUser.display_name}</p>
            <p className="truncate text-xs text-blue-500">@{currentUser.username}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => navigate("/settings")} aria-label="Settings">
            <Settings className="h-4 w-4 text-blue-700" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void logout().finally(() => navigate("/"))}
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4 text-blue-700" />
          </Button>
        </div>
      </div>
    </aside>
  );

  const activeMessages = (
    <main className={`chat-main flex h-full min-w-0 flex-1 flex-col bg-blue-50 ${isMobile && showSidebar ? "hidden" : "flex"}`}>
      {activeConversation ? (
        <>
          <header className="chat-header flex items-center gap-3 border-b border-blue-200 bg-white p-4">
            {isMobile && (
              <Button variant="ghost" size="icon" onClick={() => setShowSidebar(true)} aria-label="Back">
                <ArrowLeft className="h-5 w-5 text-blue-900" />
              </Button>
            )}
            {activeConversation.kind === "group" ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500 text-sm font-semibold text-white">
                {initials(conversationName(activeConversation))}
              </div>
            ) : (
              <PersonAvatar
                person={activeOther}
                name={conversationName(activeConversation)}
                className="h-10 w-10"
              />
            )}
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-semibold text-blue-900">
                {conversationName(activeConversation)}
              </h2>
              <p className="truncate text-xs text-blue-500">
                {Object.keys(typingUsers).length > 0
                  ? `${Object.values(typingUsers).join(", ")} ${Object.keys(typingUsers).length > 1 ? "are" : "is"} typing…`
                  : activeConversation.kind === "group"
                    ? conversationHandle(activeConversation)
                    : activeOther
                      ? presenceLabel(activeOther.is_online, activeOther.last_seen_at)
                      : conversationHandle(activeConversation)}
              </p>
            </div>
            <ConversationMenu
              conversation={activeConversation}
              onUpdated={handleConversationUpdated}
              onOpenGroup={() => setGroupDialogOpen(true)}
              onMarkedUnread={handleMarkedUnread}
              onCleared={handleCleared}
            />
            {activeConversation.kind === "direct" && activeOther && (
              <Button
                variant="outline"
                size="sm"
                className="hidden border-blue-300 text-blue-700 sm:inline-flex"
                onClick={() => navigate(`/u/${encodeURIComponent(activeOther.username)}`)}
              >
                Profile
              </Button>
            )}
          </header>

          {!connected && (
            <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
              <WifiOff className="h-3.5 w-3.5" />
              {connecting ? "Connecting to realtime…" : "Connection lost — reconnecting…"}
            </div>
          )}

          {!activeConversation.can_send && (
            <div className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
              <Ban className="h-3.5 w-3.5" />
              {activeConversation.blocked_by_me
                ? "You blocked this user. Unblock them in settings to message again."
                : activeConversation.blocked_me
                  ? "You can no longer send messages in this conversation."
                  : activeOther?.is_deleted
                    ? "This user is no longer available."
                    : "Messaging is unavailable in this conversation."}
            </div>
          )}

          {error && (
            <div role="alert" className="mx-4 mt-3 flex items-center gap-2 rounded-md bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="chat-thread flex-1 overflow-y-auto p-4">
            {loadingMessages ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className="h-10 w-2/3 animate-pulse rounded-2xl bg-blue-100" />
                ))}
              </div>
            ) : (
              <>
                {pageInfo?.has_more && (
                  <div className="mb-4 text-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void loadOlder()}
                      disabled={loadingOlder}
                      className="border-blue-300 text-blue-700"
                    >
                      {loadingOlder ? "Loading…" : "Load older messages"}
                    </Button>
                  </div>
                )}
                {messages.length === 0 && !sendingAnywhere ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <MessageSquare className="mb-3 h-12 w-12 text-blue-200" />
                    <p className="font-medium text-blue-900">No messages yet</p>
                    <p className="mt-1 text-sm text-blue-500">Say hello to start the conversation.</p>
                  </div>
                ) : (
                  messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showDay =
                      !previous ||
                      new Date(previous.created_at).toDateString() !==
                        new Date(message.created_at).toDateString();
                    const showSender =
                      activeConversation.kind === "group" &&
                      !message.is_mine &&
                      (!previous || previous.sender.id !== message.sender.id);
                    return (
                      <MessageItem
                        key={message.id}
                        message={message}
                        showDay={showDay}
                        showSender={showSender}
                        onReply={(target) => {
                          setReplyTo(target);
                          composerRef.current?.focus();
                        }}
                        onDelete={setDeleteTarget}
                        onReact={(target, emoji, remove) => void handleReact(target, emoji, remove)}
                        onForward={setForwardTarget}
                      />
                    );
                  })
                )}

                {pendingContent && pendingConversationId === activeId && (
                  <div className="mb-2 flex justify-end">
                    <div className="max-w-[80%]">
                      <div className="rounded-2xl rounded-br-md bg-blue-400 px-4 py-2 text-sm text-white opacity-80 shadow-sm">
                        <p className="whitespace-pre-wrap break-words">{pendingContent}</p>
                      </div>
                      <p className="mt-1 text-right text-[11px] text-blue-400">Sending…</p>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </>
            )}
          </div>

          <div className="chat-composer border-t border-blue-200 bg-white p-3">
            {replyTo && (
              <div className="mb-2 flex items-start gap-2 rounded-lg border-l-2 border-blue-400 bg-blue-50 p-2 text-xs text-blue-700">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Replying to {replyTo.sender.display_name}</p>
                  <p className="line-clamp-2">{replyTo.content || "Attachment"}</p>
                </div>
                <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {pendingAttachments.map((attachment) => (
                  <div
                    key={attachment.id}
                    className="relative flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 p-2 pr-7 text-xs text-blue-800"
                  >
                    {attachment.kind === "image" ? (
                      <img
                        src={mediaUrl(attachment.url)}
                        alt={attachment.filename || "Attachment"}
                        className="h-10 w-10 rounded object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded bg-blue-100 text-blue-600">
                        <Paperclip className="h-4 w-4" />
                      </span>
                    )}
                    <span className="max-w-36 truncate">{attachment.filename || "Attachment"}</span>
                    <button
                      type="button"
                      onClick={() => void removePendingAttachment(attachment)}
                      className="absolute right-1 top-1 rounded p-0.5 text-blue-500 hover:bg-blue-100"
                      aria-label="Remove attachment"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {uploadingAttachment && <span className="self-center text-xs text-blue-500">Uploading…</span>}
              </div>
            )}

            {attachmentError && (
              <p role="alert" className="mb-2 rounded-md bg-red-50 p-2 text-xs text-red-700">
                {attachmentError}
              </p>
            )}

            <div className="flex items-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-10 w-10 text-blue-600"
                onClick={() => fileInputRef.current?.click()}
                disabled={!activeConversation.can_send || uploadPendingLimit(pendingAttachments.length)}
                aria-label="Attach file"
              >
                <Paperclip className="h-5 w-5" />
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => void handleFileSelected(event)}
              />
              <Textarea
                ref={composerRef}
                value={draft}
                onChange={(event) => handleDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={activeConversation.can_send ? "Write a message…" : "Messaging unavailable"}
                rows={1}
                maxLength={4000}
                disabled={!activeConversation.can_send}
                className="max-h-32 min-h-10 flex-1 resize-none border-blue-200 bg-blue-50"
              />
              <Button
                onClick={() => void handleSend()}
                disabled={
                  sendingAnywhere ||
                  uploadingAttachment ||
                  (!draft.trim() && pendingAttachments.length === 0) ||
                  !activeConversation.can_send
                }
                className="h-10 bg-blue-500 text-white hover:bg-blue-600"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-blue-400">
              <span>{sendingAnywhere ? "Sending message…" : "Enter to send, Shift+Enter for a new line"}</span>
              <span>{draft.length}/4000</span>
            </div>
          </div>
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center p-8 text-center">
          <MessageSquare className="mb-4 h-14 w-14 text-blue-200" />
          <h2 className="text-xl font-semibold text-blue-900">Your messages</h2>
          <p className="mt-2 max-w-sm text-sm text-blue-500">
            Select a conversation, or discover someone new to start chatting.
          </p>
          <div className="mt-5 flex gap-2">
            <Button className="bg-blue-500 text-white hover:bg-blue-600" onClick={() => navigate("/people")}>
              <Compass className="mr-2 h-4 w-4" />
              Find people
            </Button>
            <Button variant="outline" className="border-blue-300 text-blue-700" onClick={() => setGroupOpen(true)}>
              <Users className="mr-2 h-4 w-4" />
              New group
            </Button>
          </div>
        </div>
      )}
    </main>
  );

  return (
    <div className="chat-shell flex h-screen overflow-hidden bg-blue-50">
      <div className={`chat-sidebar-wrap ${isMobile ? (showSidebar ? "flex w-full" : "hidden") : "flex"} h-full md:w-[360px] xl:w-[392px] 2xl:w-[416px]`}>
        {sidebar}
      </div>
      {activeMessages}
      <NewGroupDialog
        open={groupOpen}
        onOpenChange={setGroupOpen}
        onCreated={(conversation) => {
          void refreshConversations().then(() => selectConversation(conversation.id));
        }}
      />

      <GroupDialog
        conversation={activeConversation}
        open={groupDialogOpen}
        onOpenChange={setGroupDialogOpen}
        onUpdated={handleConversationUpdated}
        onLeft={() => {
          setActiveId(null);
          setActiveConversation(null);
          setMessages([]);
          setPageInfo(null);
          void refreshConversations();
        }}
        currentUserId={currentUser.id}
      />

      <ForwardDialog
        message={forwardTarget}
        conversations={conversations}
        open={Boolean(forwardTarget)}
        onOpenChange={(open) => {
          if (!open) setForwardTarget(null);
        }}
        onForwarded={() => {
          setForwardTarget(null);
          void refreshConversations();
        }}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>
              The message will be shown as deleted to everyone in this conversation. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={actionBusy}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleDeleteMessage()}
              disabled={actionBusy}
            >
              {actionBusy ? "Deleting…" : "Delete message"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default Messages;
