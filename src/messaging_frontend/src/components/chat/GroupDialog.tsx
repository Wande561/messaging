import { useEffect, useState } from "react";
import { Crown, Search, UserMinus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  addGroupParticipants,
  mediaUrl,
  leaveGroup,
  removeGroupParticipant,
  renameGroup,
  searchUsers,
  type Conversation,
  type UserSearchResult,
} from "@/lib/api";
import { contactName, initials } from "@/lib/chat";

export function GroupDialog({
  conversation,
  open,
  onOpenChange,
  onUpdated,
  onLeft,
  currentUserId,
}: {
  conversation: Conversation | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (conversation: Conversation) => void;
  onLeft: () => void;
  currentUserId: string;
}) {
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [selected, setSelected] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (conversation) {
      setTitle(conversation.title || "");
      setQuery("");
      setResults([]);
      setSelected([]);
      setError("");
    }
  }, [conversation, open]);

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

  if (!conversation) return null;
  const canManage = conversation.can_manage;

  const saveTitle = async () => {
    if (!title.trim() || title.trim() === conversation.title) return;
    setBusy(true);
    setError("");
    try {
      onUpdated(await renameGroup(conversation.id, title.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to rename the group.");
    } finally {
      setBusy(false);
    }
  };

  const addMembers = async () => {
    if (selected.length === 0) return;
    setBusy(true);
    setError("");
    try {
      onUpdated(await addGroupParticipants(conversation.id, selected.map((item) => item.id)));
      setSelected([]);
      setQuery("");
      setResults([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add members.");
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (userId: string) => {
    setBusy(true);
    setError("");
    try {
      const updated = await removeGroupParticipant(conversation.id, userId);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove the member.");
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    setError("");
    try {
      await leaveGroup(conversation.id);
      onLeft();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to leave the group.");
    } finally {
      setBusy(false);
    }
  };

  const existingIds = new Set(conversation.participants.map((person) => person.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Group settings</DialogTitle>
          <DialogDescription>{conversation.participants.length} members</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div>
            <label className="mb-1 block text-sm font-medium text-blue-900" htmlFor="groupTitle">
              Group name
            </label>
            <div className="flex gap-2">
              <Input
                id="groupTitle"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={!canManage}
                maxLength={120}
              />
              {canManage && (
                <Button onClick={() => void saveTitle()} disabled={busy || !title.trim()} className="bg-blue-500 text-white">
                  Save
                </Button>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-blue-900">Members</p>
            <div className="space-y-2">
              {conversation.participants.map((person) => (
                <div key={person.id} className="flex items-center gap-3 rounded-lg border border-blue-100 p-2">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={mediaUrl(person.avatar_url)} />
                    <AvatarFallback className="bg-blue-100 text-blue-900">
                      {initials(contactName(person))}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate text-sm font-medium text-blue-900">
                      {contactName(person)}
                      {person.id === currentUserId && (
                        <span className="text-xs text-blue-400">(you)</span>
                      )}
                      {person.role === "admin" && (
                        <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Admin" />
                      )}
                    </p>
                    <p className="truncate text-xs text-blue-500">@{person.username}</p>
                  </div>
                  {canManage && person.id !== currentUserId && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-red-500"
                      disabled={busy}
                      onClick={() => void removeMember(person.id)}
                      aria-label={`Remove ${contactName(person)}`}
                    >
                      <UserMinus className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canManage && (
            <div>
              <p className="mb-2 text-sm font-medium text-blue-900">Add members</p>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-400" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search people"
                  className="pl-9"
                />
              </div>
              {selected.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {selected.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => setSelected((current) => current.filter((item) => item.id !== person.id))}
                      className="rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-800"
                    >
                      {person.display_name} ×
                    </button>
                  ))}
                  <Button size="sm" onClick={() => void addMembers()} disabled={busy} className="h-7 bg-blue-500 text-white">
                    Add
                  </Button>
                </div>
              )}
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {searching && <p className="text-xs text-blue-400">Searching…</p>}
                {results
                  .filter((person) => !existingIds.has(person.id))
                  .map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() =>
                        setSelected((current) =>
                          current.some((item) => item.id === person.id) ? current : [...current, person],
                        )
                      }
                      className="flex w-full items-center justify-between rounded-lg p-2 text-left text-sm text-blue-800 hover:bg-blue-50"
                    >
                      <span>{person.display_name} <span className="text-blue-400">@{person.username}</span></span>
                      <span className="text-xs text-blue-500">Select</span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <Button
            variant="outline"
            className="w-full border-red-200 text-red-700 hover:bg-red-50"
            disabled={busy}
            onClick={() => void leave()}
          >
            Leave group
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
