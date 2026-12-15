"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import {
  Alert,
  Avatar,
  Button,
  Card,
  Field,
  Input,
  KeyValue,
  RoleBadge,
  SectionHeader,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import type { UserProfile } from "@/lib/types";
import { passwordPolicyError, requiredText } from "@/lib/validation";

export function AccountPanel({ user }: { user: UserProfile }) {
  const router = useRouter();
  const { refreshUser, signOut } = useAuth();

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const profileAction = useAction();
  const passwordAction = useAction();

  const [profileSource, setProfileSource] = useState({
    fullName: user.full_name,
    phone: user.phone ?? "",
  });
  if (
    profileSource.fullName !== user.full_name ||
    profileSource.phone !== (user.phone ?? "")
  ) {
    setProfileSource({ fullName: user.full_name, phone: user.phone ?? "" });
    setFullName(user.full_name);
    setPhone(user.phone ?? "");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    profileAction.reset();

    const validation = requiredText(fullName, "Full name");
    if (validation) {
      profileAction.setError(validation);
      return;
    }

    await profileAction.run(async () => {
      await api.users.update(user.id, {
        full_name: fullName.trim(),
        phone: phone.trim() || null,
      });
      await refreshUser();
    }, "Profile updated.");
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    passwordAction.reset();

    const validation =
      passwordPolicyError(newPassword) ??
      (newPassword !== confirmPassword ? "New passwords do not match." : null) ??
      (newPassword === currentPassword
        ? "The new password must be different from the current password."
        : null);
    if (validation) {
      passwordAction.setError(validation);
      return;
    }

    const ok = await passwordAction.run(async () => {
      await api.auth.changePassword(currentPassword, newPassword);
    });
    if (ok) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await signOut();
      router.replace("/login?changed=1");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <SectionHeader
          title="Profile"
          description="You can update your display name and phone number. Email and role are managed by an administrator."
        />

        <div className="mt-5 flex items-center gap-4">
          <Avatar name={user.full_name} />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-white">
              {user.full_name}
            </p>
            <p className="truncate text-sm text-slate-400">{user.email}</p>
            <div className="mt-2">
              <RoleBadge role={user.role} />
            </div>
          </div>
        </div>

        <dl className="mt-5">
          <KeyValue label="Status" value={user.is_active ? "Active" : "Inactive"} />
          <KeyValue
            label={user.role === "STUDENT" ? "Roll number" : user.role === "FACULTY" ? "Employee ID" : "Identifier"}
            value={
              user.role === "STUDENT"
                ? (user.roll_number ?? "—")
                : user.role === "FACULTY"
                  ? (user.employee_id ?? "—")
                  : "—"
            }
          />
          <KeyValue label="Department" value={user.department ?? "—"} />
          <KeyValue label="Last login" value={formatDateTime(user.last_login_at)} />
        </dl>

        <form className="mt-6 space-y-4" onSubmit={saveProfile}>
          {profileAction.error ? (
            <Alert tone="error">{profileAction.error}</Alert>
          ) : null}
          {profileAction.success ? (
            <Alert tone="success">{profileAction.success}</Alert>
          ) : null}

          <Field label="Full name" htmlFor="account-full-name">
            <Input
              id="account-full-name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              maxLength={120}
            />
          </Field>
          <Field label="Phone" htmlFor="account-phone" hint="Optional">
            <Input
              id="account-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={20}
              autoComplete="tel"
              placeholder="+91-9000000000"
            />
          </Field>
          <Button type="submit" loading={profileAction.busy}>
            Save profile
          </Button>
        </form>
      </Card>

      <Card>
        <SectionHeader
          title="Change password"
          description="Changing your password revokes every refresh token. You will need to sign in again on this and other devices."
        />

        <form className="mt-6 space-y-4" onSubmit={changePassword}>
          {passwordAction.error ? (
            <Alert tone="error">{passwordAction.error}</Alert>
          ) : null}

          <Field label="Current password" htmlFor="current-password">
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </Field>
          <Field
            label="New password"
            htmlFor="new-password"
            hint="12–128 characters, with at least one letter and one number."
          >
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm-new-password">
            <Input
              id="confirm-new-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </Field>

          <Alert tone="warning">
            This is a security-sensitive action. If you did not request it, sign out
            and contact an administrator.
          </Alert>

          <Button type="submit" loading={passwordAction.busy}>
            Change password and sign out
          </Button>
        </form>
      </Card>
    </div>
  );
}
