"use client";

import { useState } from "react";
import type { UserRole } from "@/lib/auth";
import PasswordInput from "@/components/ui/PasswordInput";
import { validateEmail, validatePassword, validatePersonName } from "@/lib/form-validation";

export interface AdminUserRow {
  id: string;
  full_name: string | null;
  email?: string | null;
  phone: string | null;
  role: UserRole;
  is_active?: boolean;
  created_at?: string;
}

export default function AdminUsersTab({
  users,
  onRefresh,
  notify,
}: {
  users: AdminUserRow[];
  onRefresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<UserRole>("gate_staff");
  const [adminAccessKey, setAdminAccessKey] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameCheck = validatePersonName(fullName, { required: true, label: "Full Name" });
    if (!nameCheck.valid) {
      notify(nameCheck.error || "Enter a valid full name.");
      return;
    }
    const emailCheck = validateEmail(email, { required: true });
    if (!emailCheck.valid || !emailCheck.normalized) {
      notify(emailCheck.error || "Enter a valid email address.");
      return;
    }
    const passCheck = validatePassword(password, { required: true, minLength: 8 });
    if (!passCheck.valid) {
      notify(passCheck.error || "Password must be at least 8 characters.");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailCheck.normalized,
          password,
          fullName: nameCheck.normalized || fullName.trim(),
          role,
          adminAccessKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create user");
      notify(`Account created for ${emailCheck.normalized} (${role}).`);
      setEmail("");
      setPassword("");
      setFullName("");
      setAdminAccessKey("");
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to create user");
    } finally {
      setCreating(false);
    }
  };

  const updateUser = async (
    userId: string,
    updates: { role?: UserRole; isActive?: boolean; newPassword?: string }
  ) => {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...updates }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      notify(updates.newPassword ? "Temporary password updated." : "User permissions updated.");
      await onRefresh();
    } else {
      notify(data.error || "Failed to update user.");
    }
  };

  const handleResetPassword = async (u: AdminUserRow) => {
    const nextPw = prompt(
      `Enter temporary password (minimum 8 characters) for ${u.email || u.full_name || "user"}:`
    );
    if (nextPw === null) return;
    if (nextPw.trim().length < 8) {
      notify("Password must be at least 8 characters.");
      return;
    }
    await updateUser(u.id, { newPassword: nextPw.trim() });
  };

  const handleDeleteUser = async (u: AdminUserRow) => {
    const label = u.email || u.full_name || u.id;
    if (!confirm(`Permanently delete account ${label}? This cannot be undone.`)) return;
    const res = await fetch(`/api/admin/users?id=${encodeURIComponent(u.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      notify(`Deleted user ${label}.`);
      await onRefresh();
    } else {
      notify(data.error || "Could not delete user.");
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="panel !p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Full Name</label>
          <input
            required
            placeholder="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Email Address</label>
          <input
            type="email"
            required
            placeholder="Email Address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Password</label>
          <PasswordInput
            required
            minLength={8}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Role</label>
          <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            <option value="gate_staff">Gate Staff</option>
            <option value="organizer">Organizer</option>
            <option value="admin">Super Admin</option>
            <option value="buyer">Buyer</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Admin Access Key</label>
          <PasswordInput
            required
            autoComplete="off"
            placeholder="Access Key"
            value={adminAccessKey}
            onChange={(e) => setAdminAccessKey(e.target.value)}
            className="font-mono"
          />
        </div>
        <button type="submit" disabled={creating} className="btn text-xs font-bold">
          {creating ? "Creating…" : "+ Add Staff / User"}
        </button>
      </form>

      <div className="panel !p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--line)] text-[var(--mute)]">
              <th className="py-2.5 px-3">User</th>
              <th className="py-2.5 px-3">Email</th>
              <th className="py-2.5 px-3">Role</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]/50">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 px-3 font-semibold">{u.full_name || "Unnamed"}</td>
                <td className="py-3 px-3 text-[var(--mute)]">{u.email || u.id.slice(0, 8)}</td>
                <td className="py-3 px-3">
                  <select
                    value={u.role}
                    onChange={(e) => updateUser(u.id, { role: e.target.value as UserRole })}
                    className="!py-1 !px-2 !text-xs max-w-[160px]"
                  >
                    <option value="buyer">buyer</option>
                    <option value="gate_staff">gate_staff</option>
                    <option value="organizer">organizer</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td className="py-3 px-3">
                  <button
                    type="button"
                    aria-pressed={u.is_active ?? true}
                    onClick={() => updateUser(u.id, { isActive: !(u.is_active ?? true) })}
                    className={`chip !min-h-0 !py-1 !px-2.5 !text-[10px] font-bold ${
                      u.is_active ?? true ? "on" : ""
                    }`}
                  >
                    {u.is_active ?? true ? "Active" : "Disabled"}
                  </button>
                </td>
                <td className="py-3 px-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleResetPassword(u)}
                      className="btn ghost !min-h-0 !py-1 !px-2.5 !text-[10px]"
                    >
                      Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUser(u)}
                      className="kenya-flag-btn !min-h-0 !py-1 !px-2.5 !text-[10px]"
                    >
                      Delete User
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
