import {
  CheckCheck,
  Check,
  Download,
  FileText,
  Forward,
  MoreHorizontal,
  Reply,
  Smile,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { contactName, formatDay, formatMessageTime } from "@/lib/chat";
import { mediaUrl } from "@/lib/api";
import type { ChatMessage } from "@/lib/api";

const EMOJIS = ["❤️", "👍", "😂", "😮", "😢"];

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function StatusTicks({ message }: { message: ChatMessage }) {
  if (!message.is_mine) return null;
  if (message.status === "read") {
    return <CheckCheck className="h-3.5 w-3.5 text-blue-700" aria-label="Read" />;
  }
  if (message.status === "delivered") {
    return <CheckCheck className="h-3.5 w-3.5 text-blue-400" aria-label="Delivered" />;
  }
  return <Check className="h-3.5 w-3.5 text-blue-400" aria-label="Sent" />;
}

export function MessageItem({
  message,
  showDay,
  showSender,
  onReply,
  onDelete,
  onReact,
  onForward,
}: {
  message: ChatMessage;
  showDay: boolean;
  showSender: boolean;
  onReply: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string, remove: boolean) => void;
  onForward: (message: ChatMessage) => void;
}) {
  if (message.is_deleted) {
    return (
      <div>
        {showDay && <DaySeparator value={message.created_at} />}
        <div className={`mb-2 flex ${message.is_mine ? "justify-end" : "justify-start"}`}>
          <p className="rounded-full bg-white/60 px-3 py-1 text-xs italic text-blue-400">
            Message deleted
          </p>
        </div>
      </div>
    );
  }

  const images = message.attachments.filter((item) => item.kind === "image");
  const files = message.attachments.filter((item) => item.kind !== "image");

  return (
    <div>
      {showDay && <DaySeparator value={message.created_at} />}
      <div className={`group mb-2 flex ${message.is_mine ? "justify-end" : "justify-start"}`}>
        <div className="max-w-[85%] sm:max-w-[75%]">
          {showSender && (
            <p className="mb-1 ml-2 text-xs font-medium text-blue-600">
              {contactName(message.sender)}
            </p>
          )}
          <div className={`flex items-end gap-1 ${message.is_mine ? "flex-row-reverse" : ""}`}>
            <div
              className={`rounded-2xl px-3 py-2 text-sm shadow-sm ${
                message.is_mine
                  ? "chat-bubble-out rounded-br-md bg-blue-500 text-white"
                  : "chat-bubble-in rounded-bl-md bg-white text-blue-900"
              }`}
            >
              {message.is_forwarded && (
                <p className={`mb-1 flex items-center gap-1 text-[11px] ${message.is_mine ? "text-blue-100" : "text-blue-400"}`}>
                  <Forward className="h-3 w-3" /> Forwarded
                </p>
              )}

              {message.reply_to && (
                <div
                  className={`mb-2 rounded-lg border-l-2 px-2 py-1 text-xs ${
                    message.is_mine
                      ? "border-blue-200 bg-blue-400/40 text-blue-50"
                      : "border-blue-300 bg-blue-50 text-blue-600"
                  }`}
                >
                  <p className="font-semibold">{message.reply_to.sender_name}</p>
                  <p className="line-clamp-2">
                    {message.reply_to.is_deleted
                      ? "Message deleted"
                      : message.reply_to.content || "Attachment"}
                  </p>
                </div>
              )}

              {images.length > 0 && (
                <div className={`mb-1 grid gap-1 ${images.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {images.map((image) => (
                    <a
                      key={image.id}
                      href={mediaUrl(image.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="block overflow-hidden rounded-xl"
                    >
                      <img
                        src={mediaUrl(image.url)}
                        alt={image.filename || "Image attachment"}
                        className="max-h-72 w-full object-cover"
                        loading="lazy"
                      />
                    </a>
                  ))}
                </div>
              )}

              {files.length > 0 && (
                <div className="mb-1 space-y-1">
                  {files.map((file) => (
                    <a
                      key={file.id}
                      href={mediaUrl(file.url)}
                      download={file.filename || true}
                      className={`flex items-center gap-2 rounded-lg p-2 text-xs ${
                        message.is_mine ? "bg-blue-400/40 text-white" : "bg-blue-50 text-blue-800"
                      }`}
                    >
                      <FileText className="h-4 w-4 flex-shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{file.filename || "Attachment"}</span>
                      <span className="flex-shrink-0 opacity-70">{formatSize(file.size_bytes)}</span>
                      <Download className="h-3.5 w-3.5 flex-shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {message.content && (
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
              )}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 flex-shrink-0 text-blue-400 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                  aria-label="Message actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={message.is_mine ? "end" : "start"}>
                <div className="flex gap-1 px-2 py-1">
                  {EMOJIS.map((emoji) => {
                    const reaction = message.reactions.find((item) => item.emoji === emoji);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onReact(message, emoji, Boolean(reaction?.reacted_by_me))}
                        className={`rounded-md p-1 text-lg transition-colors hover:bg-blue-50 ${
                          reaction?.reacted_by_me ? "bg-blue-100" : ""
                        }`}
                        aria-label={`React ${emoji}`}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onReply(message)}>
                  <Reply className="mr-2 h-4 w-4" /> Reply
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onForward(message)}>
                  <Forward className="mr-2 h-4 w-4" /> Forward
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onReact(message, "❤️", Boolean(message.reactions.find((item) => item.emoji === "❤️")?.reacted_by_me))}>
                  <Smile className="mr-2 h-4 w-4" /> React
                </DropdownMenuItem>
                {message.is_mine && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-red-600" onClick={() => onDelete(message)}>
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {message.reactions.length > 0 && (
            <div className={`mt-1 flex flex-wrap gap-1 ${message.is_mine ? "justify-end" : "justify-start"}`}>
              {message.reactions.map((reaction) => (
                <button
                  key={reaction.emoji}
                  type="button"
                  onClick={() => onReact(message, reaction.emoji, reaction.reacted_by_me)}
                  className={`rounded-full border px-2 py-0.5 text-xs transition-colors ${
                    reaction.reacted_by_me
                      ? "border-blue-300 bg-blue-100 text-blue-800"
                      : "border-blue-100 bg-white text-blue-600 hover:bg-blue-50"
                  }`}
                >
                  {reaction.emoji} {reaction.count}
                </button>
              ))}
            </div>
          )}

          <div
            className={`mt-1 flex items-center gap-1 text-[11px] text-blue-400 ${
              message.is_mine ? "justify-end" : "justify-start"
            }`}
          >
            <span>{formatMessageTime(message.created_at)}</span>
            <StatusTicks message={message} />
          </div>
        </div>
      </div>
    </div>
  );
}

function DaySeparator({ value }: { value: string }) {
  return (
    <div className="my-4 flex items-center gap-3">
      <div className="h-px flex-1 bg-blue-200" />
      <span className="text-xs font-medium text-blue-400">{formatDay(value)}</span>
      <div className="h-px flex-1 bg-blue-200" />
    </div>
  );
}
