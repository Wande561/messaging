import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Ban,
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  Mail,
  Shield,
  Settings2,
  Trash2,
  Upload,
  User,
  UserRound,
} from "lucide-react";
import { useAuth } from "../context/AppContext";
import { Avatar, AvatarFallback, AvatarImage } from "../components/ui/avatar";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { Switch } from "../components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { AppNav } from "../components/AppNav";
import { GoogleIdentityButton } from "../components/GoogleIdentityButton";
import {
  currentPushSubscription,
  disablePushNotifications,
  enablePushNotifications,
  pushStatus,
  pushSupported,
} from "../lib/push";
import {
  changePassword,
  deleteAccount,
  getBlockedUsers,
  getPrivacySettings,
  getSecurityInfo,
  mediaUrl,
  unblockUser,
  updatePrivacySettings,
} from "../lib/api";
import type { BlockedUser, PrivacySettings, SecurityInfo } from "../lib/api";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function Settings() {
  const {
    currentUser,
    isAuthenticated,
    logout,
    updateProfile,
    uploadAvatar,
    removeAvatar,
    linkGoogle,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState(searchParams.get("tab") || "profile");
  const [mobileIndex, setMobileIndex] = useState(
    () => typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(max-width: 760px)").matches
      && !searchParams.has("tab"),
  );
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [avatarError, setAvatarError] = useState("");

  const [security, setSecurity] = useState<SecurityInfo | null>(null);
  const [securityLoading, setSecurityLoading] = useState(true);
  const [securityError, setSecurityError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [privacy, setPrivacy] = useState<PrivacySettings>({
    discoverable: true,
    profile_visibility: "registered",
    allow_new_conversations: true,
    show_online_status: true,
    show_last_seen: true,
  });
  const [privacyLoading, setPrivacyLoading] = useState(true);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyMessage, setPrivacyMessage] = useState("");
  const [privacyError, setPrivacyError] = useState("");

  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(true);
  const [blockedError, setBlockedError] = useState("");
  const [unblocking, setUnblocking] = useState<string | null>(null);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [pushAvailable, setPushAvailable] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteUsername, setDeleteUsername] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (isAuthenticated === false) navigate("/", { replace: true });
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (currentUser) {
      setUsername(currentUser.username);
      setDisplayName(currentUser.display_name);
      setBio(currentUser.bio ?? "");
      setStatus(currentUser.status);
    }
  }, [currentUser]);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  useEffect(() => {
    setPushAvailable(pushSupported());
    if (!pushSupported()) return;
    Promise.all([pushStatus(), currentPushSubscription()])
      .then(([permission, subscription]) => {
        setPushEnabled(permission === "granted" && Boolean(subscription));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getSecurityInfo()
      .then((info) => {
        if (!cancelled) setSecurity(info);
      })
      .catch((err) => {
        if (!cancelled) setSecurityError(err instanceof Error ? err.message : "Unable to load security information.");
      })
      .finally(() => {
        if (!cancelled) setSecurityLoading(false);
      });
    getPrivacySettings()
      .then((settings) => {
        if (!cancelled) setPrivacy(settings);
      })
      .catch((err) => {
        if (!cancelled) setPrivacyError(err instanceof Error ? err.message : "Unable to load privacy settings.");
      })
      .finally(() => {
        if (!cancelled) setPrivacyLoading(false);
      });
    getBlockedUsers()
      .then((users) => {
        if (!cancelled) setBlocked(users);
      })
      .catch((err) => {
        if (!cancelled) setBlockedError(err instanceof Error ? err.message : "Unable to load blocked users.");
      })
      .finally(() => {
        if (!cancelled) setBlockedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdate = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await updateProfile({
        username: username.trim(),
        display_name: displayName.trim(),
        bio: bio.trim(),
        status: status.trim(),
      });
      setMessage("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarError("");
    if (!ALLOWED_TYPES.includes(file.type)) {
      setAvatarError("Choose a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError("Image must be 5 MB or smaller.");
      return;
    }
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview(URL.createObjectURL(file));
    setAvatarFile(file);
  };

  const handleAvatarUpload = async () => {
    if (!avatarFile) return;
    setAvatarSaving(true);
    setAvatarError("");
    setMessage("");
    try {
      await uploadAvatar(avatarFile);
      setAvatarFile(null);
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(null);
      setAvatarVersion(Date.now());
      setMessage("Profile picture updated.");
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Unable to upload the picture.");
    } finally {
      setAvatarSaving(false);
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarSaving(true);
    setAvatarError("");
    setMessage("");
    try {
      await removeAvatar();
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(null);
      setAvatarFile(null);
      setAvatarVersion(Date.now());
      setMessage("Profile picture removed.");
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Unable to remove the picture.");
    } finally {
      setAvatarSaving(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      const result = await changePassword(currentPassword, newPassword);
      setPasswordMessage(result.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      getSecurityInfo().then(setSecurity).catch(() => undefined);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Unable to change password.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const handlePrivacySave = async () => {
    setPrivacySaving(true);
    setPrivacyError("");
    setPrivacyMessage("");
    try {
      setPrivacy(await updatePrivacySettings(privacy));
      setPrivacyMessage("Privacy settings updated.");
    } catch (err) {
      setPrivacyError(err instanceof Error ? err.message : "Unable to update privacy settings.");
    } finally {
      setPrivacySaving(false);
    }
  };

  const handleUnblock = async (user: BlockedUser) => {
    setUnblocking(user.id);
    setBlockedError("");
    try {
      await unblockUser(user.id);
      setBlocked((current) => current.filter((item) => item.id !== user.id));
    } catch (err) {
      setBlockedError(err instanceof Error ? err.message : "Unable to unblock this user.");
    } finally {
      setUnblocking(null);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteAccount({
        confirm_username: deleteUsername.trim(),
        confirmation: "DELETE",
        ...(deletePassword ? { password: deletePassword } : {}),
      });
      setDeleteOpen(false);
      void logout().finally(() => navigate("/", { replace: true }));
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Unable to delete the account.");
    } finally {
      setDeleting(false);
    }
  };

  const handlePushToggle = async () => {
    setPushBusy(true);
    setPushError("");
    try {
      if (pushEnabled) {
        await disablePushNotifications();
        setPushEnabled(false);
      } else {
        await enablePushNotifications();
        setPushEnabled(true);
      }
    } catch (err) {
      setPushError(err instanceof Error ? err.message : "Unable to update notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleGoogleLink = async (credential: string) => {
    setError("");
    try {
      setMessage(await linkGoogle(credential));
      getSecurityInfo().then(setSecurity).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to link Google account.");
    }
  };

  if (isAuthenticated === null || !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-50 to-white">
        <div className="text-blue-900">Loading account…</div>
      </div>
    );
  }

  const baseAvatarUrl = mediaUrl(currentUser.avatar_url);
  const avatarSrc = avatarPreview
    ? avatarPreview
    : baseAvatarUrl
      ? `${baseAvatarUrl}${baseAvatarUrl.includes("?") ? "&" : "?"}v=${avatarVersion}`
      : undefined;

  return (
    <div className={`settings-page min-h-screen ${mobileIndex ? "settings-index-open" : "settings-detail-open"}`}>
      <AppNav />
      <div className="settings-workspace mx-auto max-w-6xl px-4 py-8">
        <div className="settings-page-header">
          <h1>Settings</h1>
        </div>

        <Tabs value={tab} onValueChange={(value) => { setTab(value); setMobileIndex(false); }}>
          <div className="settings-layout">
            <aside className="settings-sidebar">
              <div className="settings-account-summary">
                <Avatar className="settings-account-avatar">
                  <AvatarImage src={avatarSrc} alt={displayName || currentUser.display_name} />
                  <AvatarFallback>{initials(currentUser.display_name || currentUser.username)}</AvatarFallback>
                </Avatar>
                <span><strong>{currentUser.display_name}</strong><small>@{currentUser.username}</small></span>
              </div>
              <TabsList className="settings-tabs mb-6">
                <TabsTrigger className="settings-tab" value="profile" onClick={() => setMobileIndex(false)}><UserRound /><span className="settings-tab-copy"><strong>Profile</strong><small>Name and photo</small></span><ChevronRight className="settings-tab-chevron" /></TabsTrigger>
                <TabsTrigger className="settings-tab" value="security" onClick={() => setMobileIndex(false)}><Shield /><span className="settings-tab-copy"><strong>Security</strong><small>Password and sign-in</small></span><ChevronRight className="settings-tab-chevron" /></TabsTrigger>
                <TabsTrigger className="settings-tab" value="privacy" onClick={() => setMobileIndex(false)}><Eye /><span className="settings-tab-copy"><strong>Privacy</strong><small>Profile and activity</small></span><ChevronRight className="settings-tab-chevron" /></TabsTrigger>
                <TabsTrigger className="settings-tab" value="blocked" onClick={() => setMobileIndex(false)}><Ban /><span className="settings-tab-copy"><strong>Blocked users</strong><small>Manage blocked contacts</small></span><ChevronRight className="settings-tab-chevron" /></TabsTrigger>
                <TabsTrigger className="settings-tab" value="account" onClick={() => setMobileIndex(false)}><Settings2 /><span className="settings-tab-copy"><strong>Account</strong><small>Account controls</small></span><ChevronRight className="settings-tab-chevron" /></TabsTrigger>
              </TabsList>
            </aside>
            <main className="settings-content">
              <button type="button" className="settings-mobile-back" onClick={() => setMobileIndex(true)}><ChevronLeft className="h-4 w-4" /> Settings</button>

          <TabsContent value="profile">
            <section className="settings-profile-panel rounded-xl bg-white p-6 shadow-lg sm:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold text-blue-900">Profile</h2>
                <Button asChild variant="outline" size="sm" className="border-blue-300 text-blue-700">
                  <Link to={`/u/${encodeURIComponent(currentUser.username)}`}>View public profile</Link>
                </Button>
              </div>

              <div className="settings-preview mb-8 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-blue-500">
                  Live preview
                </p>
                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16 border-2 border-white shadow">
                    <AvatarImage src={avatarSrc} alt={displayName || username} />
                    <AvatarFallback className="bg-blue-200 text-blue-900">
                      {initials(displayName || username) || <User />}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold text-blue-900">
                      {displayName || username || "Your name"}
                    </p>
                    <p className="truncate text-sm text-blue-600">@{username || "username"}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-blue-700">
                      {bio || "Your bio will appear here."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mb-8 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarSaving}
                  className="border-blue-300 text-blue-700"
                >
                  <Camera className="mr-2 h-4 w-4" />
                  Choose picture
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleAvatarUpload()}
                  disabled={!avatarFile || avatarSaving}
                  className="bg-blue-500 text-white hover:bg-blue-600"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {avatarSaving ? "Saving…" : "Upload"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleAvatarRemove()}
                  disabled={avatarSaving || !currentUser.avatar_url}
                  className="settings-remove-picture border-red-200 text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Remove picture
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ALLOWED_TYPES.join(",")}
                  onChange={handleAvatarSelected}
                  className="hidden"
                />
                <p className="w-full text-xs text-gray-500">
                  JPEG, PNG, WebP or GIF; maximum 5 MB. Images are resized and stored as WebP.
                </p>
              </div>
              {avatarError && (
                <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
                  {avatarError}
                </p>
              )}

              <form onSubmit={handleUpdate} className="space-y-5">
                <div>
                  <Label htmlFor="username">Username</Label>
                  <div className="relative mt-1">
                    <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-900" />
                    <Input
                      id="username"
                      className="bg-blue-50 pl-10"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      minLength={2}
                      maxLength={64}
                      required
                    />
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    Unique, including letter case. Changing it changes your profile URL.
                  </p>
                </div>
                <div>
                  <Label htmlFor="displayName">Display name</Label>
                  <div className="relative mt-1">
                    <UserRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-900" />
                    <Input
                      id="displayName"
                      className="bg-blue-50 pl-10"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      minLength={1}
                      maxLength={80}
                      required
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="bio">Bio</Label>
                  <Textarea
                    id="bio"
                    className="mt-1 bg-blue-50"
                    value={bio}
                    onChange={(event) => setBio(event.target.value)}
                    maxLength={500}
                    rows={4}
                    placeholder="Tell people a little about yourself"
                  />
                  <p className="mt-1 text-right text-xs text-gray-500">{bio.length}/500</p>
                </div>
                <div>
                  <Label htmlFor="status">Status message</Label>
                  <div className="relative mt-1">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-blue-900" />
                    <Textarea
                      id="status"
                      className="bg-blue-50 pl-10"
                      value={status}
                      onChange={(event) => setStatus(event.target.value)}
                      maxLength={120}
                      rows={2}
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={saving || !username.trim() || !displayName.trim()}
                  className="w-full bg-gradient-to-br from-blue-500 to-blue-600 text-white hover:from-blue-600 hover:to-blue-700"
                >
                  {saving ? "Saving…" : "Save profile"}
                </Button>
              </form>
              {(message || error) && (
                <p
                  role={error ? "alert" : "status"}
                  className={`mt-4 rounded-md p-3 text-sm ${error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}
                >
                  {error || message}
                </p>
              )}
            </section>
          </TabsContent>

          <TabsContent value="security">
            <div className="space-y-6">
              <section className="rounded-xl bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold text-blue-900">
                  <Shield className="h-5 w-5 text-blue-500" /> Security
                </h2>
                <p className="mb-6 text-sm text-blue-600">How your account is protected.</p>
                {securityLoading ? (
                  <p className="text-sm text-blue-500">Loading security information…</p>
                ) : securityError ? (
                  <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{securityError}</p>
                ) : security ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-500">Email</p>
                      <p className="mt-1 break-all text-sm text-blue-900">{security.email || "Not set"}</p>
                      <p className={`mt-1 text-xs ${security.email_verified ? "text-green-700" : "text-amber-700"}`}>
                        {security.email_verified ? "Verified" : "Not verified"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-500">Password</p>
                      <p className="mt-1 text-sm text-blue-900">
                        {security.has_password ? "Password sign-in enabled" : "No password set"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-500">Google</p>
                      <p className="mt-1 text-sm text-blue-900">
                        {security.google_linked ? "Linked" : "Not linked"}
                      </p>
                    </div>
                    <div className="rounded-lg bg-blue-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-500">Active sessions</p>
                      <p className="mt-1 text-sm text-blue-900">{security.active_sessions}</p>
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="rounded-xl bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold text-blue-900">
                  <Lock className="h-5 w-5 text-blue-500" /> Change password
                </h2>
                <p className="mb-5 text-sm text-blue-600">
                  Changing your password signs out every other session.
                </p>
                {security?.has_password ? (
                  <form onSubmit={handlePasswordChange} className="space-y-4">
                    <div>
                      <Label htmlFor="currentPassword">Current password</Label>
                      <Input
                        id="currentPassword"
                        type="password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="newPassword">New password</Label>
                      <Input
                        id="newPassword"
                        type="password"
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                      <p className="mt-1 text-xs text-blue-500">Use at least 8 characters.</p>
                    </div>
                    <div>
                      <Label htmlFor="confirmPassword">Confirm new password</Label>
                      <Input
                        id="confirmPassword"
                        type="password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={passwordSaving}
                      className="w-full bg-blue-500 text-white hover:bg-blue-600"
                    >
                      {passwordSaving ? "Updating…" : "Update password"}
                    </Button>
                  </form>
                ) : (
                  <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-700">
                    This account uses Google sign-in and has no password to change.
                  </p>
                )}
                {(passwordMessage || passwordError) && (
                  <p
                    role={passwordError ? "alert" : "status"}
                    className={`mt-4 rounded-md p-3 text-sm ${passwordError ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}
                  >
                    {passwordError || passwordMessage}
                  </p>
                )}
              </section>

              <section className="settings-notifications-panel rounded-xl bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold text-blue-900"><Bell className="h-5 w-5" /> Notifications</h2>
                <p className="settings-notification-copy mb-4 text-sm text-gray-600">
                  Get alerts for new messages while Engage is closed. Muted conversations stay quiet.
                </p>
                {pushAvailable ? (
                  <Button
                    onClick={() => void handlePushToggle()}
                    disabled={pushBusy}
                    className={`settings-notification-button ${
                      pushEnabled
                        ? "border border-blue-300 bg-white text-blue-700 hover:bg-blue-50"
                        : "bg-blue-500 text-white hover:bg-blue-600"
                    }`}
                  >
                    <Bell className="h-4 w-4" />
                    {pushBusy
                      ? "Updating…"
                      : pushEnabled
                        ? "Turn off notifications"
                        : "Turn on notifications"}
                  </Button>
                ) : (
                  <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-700">
                    This browser does not support Web Push notifications.
                  </p>
                )}
                {pushError && (
                  <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
                    {pushError}
                  </p>
                )}
              </section>

              <section className="settings-google-panel rounded-xl bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-2 text-xl font-semibold text-blue-900">Link a Google account</h2>
                <p className="mb-4 text-sm text-gray-600">
                  Linking requires a verified Google sign-in and never merges accounts based only on
                  matching email addresses.
                </p>
                <div className="settings-google-button">
                  <GoogleIdentityButton
                    onCredential={handleGoogleLink}
                    text="continue_with"
                    shape="pill"
                    logoAlignment="center"
                  />
                </div>
              </section>
            </div>
          </TabsContent>

          <TabsContent value="privacy">
            <section className="rounded-xl bg-white p-6 shadow-lg sm:p-8">
              <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold text-blue-900">
                <Eye className="h-5 w-5 text-blue-500" /> Privacy
              </h2>
              <p className="mb-6 text-sm text-blue-600">
                These controls are enforced by the API, not only hidden in the interface.
              </p>
              {privacyLoading ? (
                <p className="text-sm text-blue-500">Loading privacy settings…</p>
              ) : (
                <div className="space-y-6">
                  <div className="flex items-start justify-between gap-4 rounded-lg border border-blue-100 p-4">
                    <div>
                      <p className="font-medium text-blue-900">Discoverable</p>
                      <p className="text-sm text-blue-600">
                        Let other people find you in search and suggestions.
                      </p>
                    </div>
                    <Switch
                      aria-label="Discoverable"
                      checked={privacy.discoverable}
                      onCheckedChange={(checked) =>
                        setPrivacy((current) => ({ ...current, discoverable: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-start justify-between gap-4 rounded-lg border border-blue-100 p-4">
                    <div>
                      <p className="font-medium text-blue-900">Allow new conversations</p>
                      <p className="text-sm text-blue-600">
                        When off, new direct and group conversations cannot include you. Existing
                        conversations are unchanged.
                      </p>
                    </div>
                    <Switch
                      aria-label="Allow new conversations"
                      checked={privacy.allow_new_conversations}
                      onCheckedChange={(checked) =>
                        setPrivacy((current) => ({ ...current, allow_new_conversations: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-start justify-between gap-4 rounded-lg border border-blue-100 p-4">
                    <div>
                      <p className="font-medium text-blue-900">Show when I am online</p>
                      <p className="text-sm text-blue-600">
                        When off, other people see you as offline and typing indicators are hidden.
                      </p>
                    </div>
                    <Switch
                      aria-label="Show online status"
                      checked={privacy.show_online_status}
                      onCheckedChange={(checked) =>
                        setPrivacy((current) => ({ ...current, show_online_status: checked }))
                      }
                    />
                  </div>

                  <div className="flex items-start justify-between gap-4 rounded-lg border border-blue-100 p-4">
                    <div>
                      <p className="font-medium text-blue-900">Show my last seen time</p>
                      <p className="text-sm text-blue-600">
                        When off, the “last seen” timestamp is hidden from everyone.
                      </p>
                    </div>
                    <Switch
                      aria-label="Show last seen"
                      checked={privacy.show_last_seen}
                      onCheckedChange={(checked) =>
                        setPrivacy((current) => ({ ...current, show_last_seen: checked }))
                      }
                    />
                  </div>

                  <div className="rounded-lg border border-blue-100 p-4">
                    <p className="font-medium text-blue-900">Who can view your profile</p>
                    <p className="mb-3 text-sm text-blue-600">
                      Conversation participants can still see your name and picture inside chats.
                    </p>
                    <Select
                      value={privacy.profile_visibility}
                      onValueChange={(value) =>
                        setPrivacy((current) => ({
                          ...current,
                          profile_visibility: value as PrivacySettings["profile_visibility"],
                        }))
                      }
                    >
                      <SelectTrigger className="w-full sm:w-64">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="settings-select-content">
                        <SelectItem value="everyone">Everyone (including signed-out visitors)</SelectItem>
                        <SelectItem value="registered">Signed-in Engage users</SelectItem>
                        <SelectItem value="private">Only me</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    onClick={() => void handlePrivacySave()}
                    disabled={privacySaving}
                    className="w-full bg-blue-500 text-white hover:bg-blue-600"
                  >
                    {privacySaving ? "Saving…" : "Save privacy settings"}
                  </Button>
                  {(privacyMessage || privacyError) && (
                    <p
                      role={privacyError ? "alert" : "status"}
                      className={`rounded-md p-3 text-sm ${privacyError ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"}`}
                    >
                      {privacyError || privacyMessage}
                    </p>
                  )}
                </div>
              )}
            </section>
          </TabsContent>

          <TabsContent value="blocked">
            <section className="rounded-xl bg-white p-6 shadow-lg sm:p-8">
              <h2 className="mb-1 flex items-center gap-2 text-xl font-semibold text-blue-900">
                <Ban className="h-5 w-5 text-blue-500" /> Blocked users
              </h2>
              <p className="mb-6 text-sm text-blue-600">
                Blocked users cannot start conversations with you or exchange messages. Existing
                history is kept.
              </p>
              {blockedLoading ? (
                <p className="text-sm text-blue-500">Loading blocked users…</p>
              ) : blocked.length === 0 ? (
                <div className="rounded-lg bg-blue-50 p-6 text-center">
                  <Ban className="mx-auto mb-2 h-8 w-8 text-blue-200" />
                  <p className="text-sm font-medium text-blue-900">No blocked users</p>
                  <p className="mt-1 text-xs text-blue-500">
                    You can block someone from their public profile.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {blocked.map((person) => (
                    <div
                      key={person.id}
                      className="flex items-center gap-3 rounded-lg border border-blue-100 p-3"
                    >
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={mediaUrl(person.avatar_url)} />
                        <AvatarFallback className="bg-blue-100 text-blue-900">
                          {initials(person.display_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-blue-900">{person.display_name}</p>
                        <p className="truncate text-sm text-blue-500">@{person.username}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={unblocking === person.id}
                        onClick={() => void handleUnblock(person)}
                        className="border-blue-300 text-blue-700"
                      >
                        {unblocking === person.id ? "Unblocking…" : "Unblock"}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {blockedError && (
                <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
                  {blockedError}
                </p>
              )}
            </section>
          </TabsContent>

          <TabsContent value="account">
            <div className="space-y-6">
              <section className="settings-account-panel rounded-xl bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-5 text-xl font-semibold text-blue-900">Account</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 rounded-lg bg-gray-50 p-4">
                    <span className="text-gray-600">Username</span>
                    <span className="font-medium text-gray-900">@{currentUser.username}</span>
                  </div>
                  <div className="flex justify-between gap-4 rounded-lg bg-gray-50 p-4">
                    <span className="text-gray-600">Email</span>
                    <span className="break-all font-medium text-gray-900">
                      {currentUser.email || "Not set"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 rounded-lg bg-gray-50 p-4">
                    <span className="text-gray-600">Account created</span>
                    <span className="font-medium text-gray-900">
                      {new Date(currentUser.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                <Button
                  onClick={() => {
                    void logout().finally(() => navigate("/"));
                  }}
                  variant="outline"
                  className="mt-6 w-full border-blue-300 text-blue-700"
                >
                  Log out
                </Button>
              </section>

              <section className="settings-delete-panel rounded-xl border border-red-200 bg-white p-6 shadow-lg sm:p-8">
                <h2 className="mb-2 flex items-center gap-2 text-xl font-semibold text-red-700">
                  <AlertTriangle className="h-5 w-5" /> Delete account
                </h2>
                <p className="mb-4 text-sm text-gray-600">
                  Your profile will be anonymised and you’ll be signed out. Your messages remain
                  visible to others as “Deleted user.” This can’t be undone.
                </p>
                <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                  Delete my account
                </Button>
              </section>
            </div>
          </TabsContent>
            </main>
          </div>
        </Tabs>
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This anonymises your profile and signs out all sessions. Message history is retained.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="deleteUsername">Type your username</Label>
              <Input
                id="deleteUsername"
                value={deleteUsername}
                onChange={(event) => setDeleteUsername(event.target.value)}
                placeholder={currentUser.username}
                autoComplete="off"
              />
            </div>
            {security?.has_password !== false && (
              <div>
                <Label htmlFor="deletePassword">Password</Label>
                <Input
                  id="deletePassword"
                  type="password"
                  value={deletePassword}
                  onChange={(event) => setDeletePassword(event.target.value)}
                  autoComplete="current-password"
                />
              </div>
            )}
            <div>
              <Label htmlFor="deleteConfirmation">Type DELETE</Label>
              <Input
                id="deleteConfirmation"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                autoComplete="off"
              />
            </div>
            {deleteError && (
              <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                {deleteError}
              </p>
            )}
          </div>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={
                deleting ||
                deleteConfirmation !== "DELETE" ||
                deleteUsername.trim() !== currentUser.username ||
                (security?.has_password !== false && !deletePassword)
              }
              onClick={() => void handleDelete()}
            >
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default Settings;
