import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { forwardMessage, mediaUrl, type ChatMessage, type Conversation } from "@/lib/api";
import { conversationName, initials } from "@/lib/chat";

export function ForwardDialog({
  message,
  conversations,
  open,
  onOpenChange,
  onForwarded,
}: {
  message: ChatMessage | null;
  conversations: Conversation[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onForwarded: (conversationId: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const forward = async (conversation: Conversation) => {
    if (!message) return;
    setBusy(conversation.id);
    setError("");
    try {
      await forwardMessage(message.conversation_id, message.id, conversation.id);
      onForwarded(conversation.id);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to forward the message.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Forward message</DialogTitle>
          <DialogDescription>Choose a conversation.</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="space-y-1">
          {conversations
            .filter((conversation) => conversation.id !== message?.conversation_id)
            .map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                disabled={busy !== null}
                onClick={() => void forward(conversation)}
                className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-blue-50"
              >
                <Avatar className="h-9 w-9">
                  <AvatarImage
                    src={mediaUrl(conversation.other_participant?.avatar_url ?? null)}
                  />
                  <AvatarFallback className="bg-blue-100 text-blue-900">
                    {initials(conversationName(conversation))}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-blue-900">
                    {conversationName(conversation)}
                  </span>
                  <span className="block truncate text-xs text-blue-500">
                    {conversation.kind === "group"
                      ? `${conversation.participants.length} members`
                      : `@${conversation.other_participant?.username || ""}`}
                  </span>
                </span>
                <span className="text-xs text-blue-500">
                  {busy === conversation.id ? "Forwarding…" : "Forward"}
                </span>
              </button>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
