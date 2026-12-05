"use client";

import { useState } from "react";
import type { UserRole } from "@/lib/auth";
import PasswordInput from "@/components/ui/PasswordInput";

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
    setCreating(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, fullName, role, adminAccessKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create user");
      notify(`Account created for ${email} (${role}).`);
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

  const updateUser = async (userId: string, updates: { role?: UserRole; isActive?: boolean }) => {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...updates }),
    });
    if (res.ok) {
      notify("User permissions updated.");
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="panel !p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Full Name</label>
          <input
            required
            placeholder="Your name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Email</label>
          <input
            type="email"
            required
            placeholder="Your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Password</label>
          <PasswordInput
            required
            minLength={8}
            placeholder="Min 8 chars"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Role</label>
          <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            <option value="gate_staff">Gate Staff (Scanner)</option>
            <option value="organizer">Organizer (Dashboard)</option>
            <option value="admin">Super Admin</option>
            <option value="buyer">Buyer</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-[var(--mute)] mb-1">Admin Access Key</label>
          <PasswordInput
            required
            autoComplete="off"
            placeholder="Access key"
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
                    onClick={() => updateUser(u.id, { isActive: !(u.is_active ?? true) })}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer border ${
                      u.is_active ?? true
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                        : "bg-red-500/20 text-red-300 border-red-500/40"
                    }`}
                  >
                    {u.is_active ?? true ? "Active" : "Disabled"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
