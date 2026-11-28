// src/pages/ProfileSetup.tsx
import { useEffect, useRef, useState } from "react";
import { Camera, Upload, User, UserRound } from "lucide-react";
import { useAuth } from "../context/AppContext";
import { Avatar, AvatarFallback, AvatarImage } from "../components/ui/avatar";
import { Label } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Button } from "../components/ui/button";
import { mediaUrl } from "../lib/api";

interface Props {
  onComplete: () => void;
}

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

function ProfileSetup({ onComplete }: Props) {
  const { currentUser, updateProfile, uploadAvatar } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [status, setStatus] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!currentUser) return;
    setUsername(currentUser.username);
    setDisplayName(currentUser.display_name);
    setBio(currentUser.bio ?? "");
    setStatus(currentUser.status);
  }, [currentUser]);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError("Please select a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("File size must be less than 5MB.");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(URL.createObjectURL(file));
    setAvatarFile(file);
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await updateProfile({
        username: username.trim(),
        display_name: displayName.trim(),
        bio: bio.trim(),
        status: status.trim(),
      });
      if (avatarFile) {
        await uploadAvatar(avatarFile);
      }
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const currentAvatar = imagePreview ?? mediaUrl(currentUser?.avatar_url);

  return (
    <div className="mx-auto mb-8 max-w-md rounded-xl bg-white p-8 shadow-lg">
      <h3 className="mb-6 text-center text-xl font-semibold text-blue-900">Complete Your Profile</h3>
      <form onSubmit={saveProfile} className="space-y-6">
        <div>
          <Label htmlFor="username" className="font-medium text-blue-900">
            Username
          </Label>
          <div className="relative mt-1">
            <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-900" />
            <Input
              type="text"
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="border-gray-300 bg-blue-50 pl-10 text-blue-900 focus:border-blue-500"
              placeholder="Choose a username"
              minLength={2}
              maxLength={64}
              required
            />
          </div>
        </div>

        <div>
          <Label htmlFor="displayName" className="font-medium text-blue-900">
            Display name
          </Label>
          <div className="relative mt-1">
            <UserRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-900" />
            <Input
              type="text"
              id="displayName"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="border-gray-300 bg-blue-50 pl-10 text-blue-900 focus:border-blue-500"
              placeholder="How your name appears to others"
              minLength={1}
              maxLength={80}
              required
            />
          </div>
        </div>

        <div>
          <Label htmlFor="bio" className="font-medium text-blue-900">
            Bio (optional)
          </Label>
          <Textarea
            id="bio"
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            className="mt-1 border-gray-300 bg-blue-50 text-blue-900 focus:border-blue-500"
            placeholder="Tell people a little about yourself"
            maxLength={500}
            rows={3}
          />
        </div>

        <div>
          <Label htmlFor="status" className="font-medium text-blue-900">
            Status (optional)
          </Label>
          <div className="relative mt-1">
            <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-900" />
            <Input
              type="text"
              id="status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="border-gray-300 bg-blue-50 pl-10 text-blue-900 focus:border-blue-500"
              placeholder="What's on your mind?"
              maxLength={120}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="profilePicture" className="font-medium text-blue-900">
            Profile Picture (optional)
          </Label>
          <div className="mt-2 space-y-3">
            <div className="flex justify-center">
              <div className="relative">
                <Avatar className="h-24 w-24 border-2 border-blue-300">
                  <AvatarImage src={currentAvatar} alt="Profile preview" />
                  <AvatarFallback className="bg-blue-100">
                    <User className="h-8 w-8 text-blue-400" />
                  </AvatarFallback>
                </Avatar>
                <button
                  type="button"
                  onClick={handleUploadClick}
                  className="absolute -bottom-1 -right-1 rounded-full bg-blue-500 p-1.5 text-white transition-colors hover:bg-blue-600"
                >
                  <Camera className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleUploadClick}
                className="border-blue-300 text-blue-600 hover:bg-blue-50"
              >
                <Upload className="mr-2 h-4 w-4" />
                {imagePreview ? "Change Picture" : "Upload Picture"}
              </Button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_TYPES.join(",")}
              onChange={handleFileUpload}
              className="hidden"
            />

            <p className="text-center text-xs text-blue-600">
              Supported formats: JPEG, PNG, WebP, GIF (max 5MB)
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <Button
          type="submit"
          disabled={saving || !username.trim() || !displayName.trim()}
          className="w-full rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 py-3 font-medium text-white transition-all duration-200 hover:from-blue-600 hover:to-blue-700"
        >
          {saving ? "Saving..." : "Complete Profile"}
        </Button>
      </form>
    </div>
  );
}

export default ProfileSetup;
