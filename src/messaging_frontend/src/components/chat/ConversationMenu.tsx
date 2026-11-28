import { useState } from "react";
import {
  Archive,
  Bell,
  BellOff,
  Eraser,
  MoreVertical,
  Pin,
  PinOff,
  Settings2,
  MailOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  clearConversationHistory,
  markConversationUnread,
  setConversationFlag,
  type Conversation,
} from "@/lib/api";

export function ConversationMenu({
  conversation,
  onUpdated,
  onOpenGroup,
  onMarkedUnread,
  onCleared,
}: {
  conversation: Conversation;
  onUpdated: (conversation: Conversation) => void;
  onOpenGroup: () => void;
  onMarkedUnread: (conversationId: string, unread: number) => void;
  onCleared: (conversation: Conversation) => void;
}) {
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = async (flag: "mute" | "archive" | "pin") => {
    setBusy(true);
    try {
      const updated = await setConversationFlag(conversation.id, flag, !flagValue(conversation, flag));
      onUpdated(updated);
    } finally {
      setBusy(false);
    }
  };

  const markUnread = async () => {
    setBusy(true);
    try {
      const result = await markConversationUnread(conversation.id);
      onMarkedUnread(conversation.id, result.unread_count);
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      onCleared(await clearConversationHistory(conversation.id));
      setClearOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="text-blue-700"
            aria-label="Conversation actions"
            disabled={busy}
          >
            <MoreVertical className="h-5 w-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => void toggle("mute")}>
            {conversation.is_muted ? (
              <>
                <Bell className="mr-2 h-4 w-4" /> Unmute notifications
              </>
            ) : (
              <>
                <BellOff className="mr-2 h-4 w-4" /> Mute notifications
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void toggle("pin")}>
            {conversation.is_pinned ? (
              <>
                <PinOff className="mr-2 h-4 w-4" /> Unpin conversation
              </>
            ) : (
              <>
                <Pin className="mr-2 h-4 w-4" /> Pin conversation
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void toggle("archive")}>
            <Archive className="mr-2 h-4 w-4" />
            {conversation.is_archived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void markUnread()}>
            <MailOpen className="mr-2 h-4 w-4" /> Mark unread
          </DropdownMenuItem>
          {conversation.kind === "group" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenGroup}>
                <Settings2 className="mr-2 h-4 w-4" /> Group settings
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-600" onClick={() => setClearOpen(true)}>
            <Eraser className="mr-2 h-4 w-4" /> Clear history
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              This hides the history for you only. Other participants keep their copy, and the
              messages remain in the database.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setClearOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void clear()} disabled={busy}>
              {busy ? "Clearing…" : "Clear history"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function flagValue(conversation: Conversation, flag: "mute" | "archive" | "pin") {
  if (flag === "mute") return conversation.is_muted;
  if (flag === "archive") return conversation.is_archived;
  return conversation.is_pinned;
}
