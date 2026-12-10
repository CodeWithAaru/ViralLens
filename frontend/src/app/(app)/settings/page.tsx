"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApiError, authApi, setToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SettingsPage() {
  const { user, setUser, logout, refresh } = useAuth();
  const router = useRouter();

  const [name, setName] = useState(user?.name || "");

  useEffect(() => {
    setName(user?.name || "");
  }, [user?.name]);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  async function handleProfile(event: FormEvent) {
    event.preventDefault();
    setProfileBusy(true);
    setProfileError(null);
    setProfileMessage(null);
    try {
      const data = await authApi.updateProfile({ name: name.trim() || null });
      setUser(data.user);
      setProfileMessage("Profile updated");
      await refresh();
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : "Failed to update profile");
    } finally {
      setProfileBusy(false);
    }
  }

  async function handlePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordMessage(null);
    try {
      const data = await authApi.changePassword({ currentPassword, newPassword });
      setToken(data.token);
      setUser(data.user);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Password updated. You remain signed in with a new session.");
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Failed to change password");
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Account settings"
        description="Manage your profile and sign-in credentials."
      />

      <Card className="p-6">
        <h2 className="font-display text-xl text-ink-950">Profile</h2>
        <form className="mt-4 space-y-4" onSubmit={(e) => void handleProfile(e)}>
          <Input label="Email" value={user?.email || ""} disabled />
          <Input
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Optional"
          />
          {profileError && <Alert>{profileError}</Alert>}
          {profileMessage && <Alert tone="success">{profileMessage}</Alert>}
          <Button variant="accent" type="submit" disabled={profileBusy}>
            {profileBusy ? "Saving…" : "Save profile"}
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-xl text-ink-950">Change password</h2>
        <form className="mt-4 space-y-4" onSubmit={(e) => void handlePassword(e)}>
          <Input
            label="Current password"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
          />
          <Input
            label="New password"
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          {passwordError && <Alert>{passwordError}</Alert>}
          {passwordMessage && <Alert tone="success">{passwordMessage}</Alert>}
          <Button variant="primary" type="submit" disabled={passwordBusy}>
            {passwordBusy ? "Updating…" : "Update password"}
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-xl text-ink-950">Session</h2>
        <p className="mt-2 text-sm text-ink-600">
          Sign out to revoke this device’s access token.
        </p>
        <Button
          variant="danger"
          className="mt-4"
          onClick={() => {
            void logout().then(() => router.replace("/"));
          }}
        >
          Sign out
        </Button>
      </Card>
    </div>
  );
}
