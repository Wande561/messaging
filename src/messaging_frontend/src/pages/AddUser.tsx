import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AppNav } from "@/components/AppNav";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AppContext";
import { createConversation, mediaUrl } from "@/lib/api";
import type { UserSearchPage, UserSuggestion } from "@/lib/api";

interface AddUserPageProps {
  onBack?: () => void;
  onStartConversation?: (userId: string) => void;
}

const PAGE_SIZE = 8;

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function PersonAvatar({ name, src, className }: { name: string; src: string | null; className?: string }) {
  return (
    <Avatar className={className ?? "h-12 w-12"}>
      <AvatarImage src={mediaUrl(src)} alt={name} />
      <AvatarFallback className="bg-blue-200 text-blue-900">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

export function AddUserPage({ onBack }: AddUserPageProps) {
  const { searchUsers, searchSuggestions, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<UserSearchPage | null>(null);
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState("");
  const [startingId, setStartingId] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated === false) navigate("/", { replace: true });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      setIsSuggesting(true);
      try {
        const items = await searchSuggestions(term);
        if (!cancelled) setSuggestions(items);
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsSuggesting(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, searchSuggestions]);

  const runSearch = async (nextPage = 1) => {
    const term = query.trim();
    if (!term) return;
    setIsSearching(true);
    setHasSearched(true);
    setError("");
    try {
      const response = await searchUsers(term, nextPage, PAGE_SIZE);
      setResults(response);
      setPage(response.page);
    } catch (err) {
      setResults(null);
      setError(err instanceof Error ? err.message : "Search failed. Please try again.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await runSearch(1);
  };

  const handleSuggestion = async (suggestion: UserSuggestion) => {
    setQuery(suggestion.username);
    setIsSearching(true);
    setHasSearched(true);
    setError("");
    try {
      const response = await searchUsers(suggestion.username, 1, PAGE_SIZE);
      setResults(response);
      setPage(response.page);
    } catch (err) {
      setResults(null);
      setError(err instanceof Error ? err.message : "Search failed. Please try again.");
    } finally {
      setIsSearching(false);
    }
  };

  const goBack = () => (onBack ? onBack() : navigate(-1));

  const startConversation = async (personId: string) => {
    setStartingId(personId);
    setError("");
    try {
      const conversation = await createConversation(personId);
      navigate(`/chat?c=${encodeURIComponent(conversation.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start the conversation.");
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="people-page min-h-screen bg-blue-50">
      <AppNav />
      <main className="people-content mx-auto p-4 pb-8">
        <header className="people-page-heading">
          <button type="button" className="people-back" onClick={goBack} aria-label="Go back"><ArrowLeft className="h-5 w-5" /></button>
          <div><h1>Find people</h1><p>Search by username or display name to start a conversation.</p></div>
        </header>
        <Card className="people-search-card mb-6 border-blue-200 bg-white shadow-sm">
          <CardHeader className="border-b border-blue-100">
            <CardTitle className="flex items-center gap-2 text-blue-900">
              <Search className="h-5 w-5" />
              Find someone
            </CardTitle>
            <CardDescription className="text-blue-600">
              Search the Engage community by username or display name.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="search" className="font-medium text-blue-900">
                  Search
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Enter a username or display name..."
                    className="flex-1 border-blue-200 text-blue-900 focus:border-blue-500"
                    autoComplete="off"
                  />
                  <Button
                    type="submit"
                    disabled={isSearching || !query.trim()}
                    className="bg-blue-500 px-6 text-white hover:bg-blue-600"
                  >
                    {isSearching ? "Searching..." : "Search"}
                  </Button>
                </div>
              </div>
              {(isSuggesting || suggestions.length > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-blue-500">
                    Suggestions
                  </span>
                  {isSuggesting && suggestions.length === 0 ? (
                    <span className="text-xs text-blue-500">Loading…</span>
                  ) : (
                    suggestions.map((suggestion) => (
                      <button
                        key={suggestion.username}
                        type="button"
                        onClick={() => void handleSuggestion(suggestion)}
                        className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-sm text-blue-800 transition-colors hover:bg-blue-100"
                      >
                        {suggestion.display_name}
                        <span className="ml-1 text-blue-500">@{suggestion.username}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </form>
          </CardContent>
        </Card>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {hasSearched && (
          <Card className="people-results-card border-blue-200 bg-white shadow-sm">
            <CardHeader className="border-b border-blue-100">
              <CardTitle className="flex items-center gap-2 text-blue-900">
                <Users className="h-5 w-5" />
                Results
              </CardTitle>
              <CardDescription className="text-blue-600">
                {isSearching
                  ? "Searching…"
                  : results
                    ? `${results.total} ${results.total === 1 ? "person" : "people"} found`
                    : "No results"}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6">
              {isSearching ? (
                <div className="space-y-3" aria-label="Loading results">
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="flex animate-pulse items-center gap-3 rounded-lg bg-blue-50 p-4">
                      <div className="h-12 w-12 rounded-full bg-blue-200" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 w-32 rounded bg-blue-200" />
                        <div className="h-3 w-20 rounded bg-blue-100" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : results && results.items.length > 0 ? (
                <>
                  <div className="space-y-3">
                    {results.items.map((person) => (
                      <div
                        key={person.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 transition-colors hover:bg-blue-100"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <PersonAvatar name={person.display_name} src={person.avatar_url} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-blue-900">{person.display_name}</p>
                            <p className="truncate text-sm text-blue-600">@{person.username}</p>
                            {(person.status || person.bio) && (
                              <p className="mt-1 truncate text-xs text-blue-500">
                                {person.status || person.bio}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-shrink-0 gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/u/${encodeURIComponent(person.username)}`)}
                            className="border-blue-300 text-blue-700 hover:bg-blue-50"
                          >
                            View
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void startConversation(person.id)}
                            disabled={startingId === person.id}
                            className="bg-blue-500 text-white hover:bg-blue-600"
                          >
                            <MessageCircle className="mr-1.5 h-4 w-4" />
                            {startingId === person.id ? "Opening…" : "Message"}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-6 flex items-center justify-between">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => void runSearch(page - 1)}
                      className="border-blue-300 text-blue-700"
                    >
                      <ChevronLeft className="mr-1 h-4 w-4" />
                      Previous
                    </Button>
                    <span className="text-sm text-blue-600">Page {page}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!results.has_more}
                      onClick={() => void runSearch(page + 1)}
                      className="border-blue-300 text-blue-700"
                    >
                      Next
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-8 text-center">
                  <UserPlus className="mx-auto mb-4 h-12 w-12 text-blue-300" />
                  <p className="mb-2 text-blue-600">No people found for that search</p>
                  <p className="text-sm text-blue-500">Try a different username or display name.</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

      </main>
    </div>
  );
}
