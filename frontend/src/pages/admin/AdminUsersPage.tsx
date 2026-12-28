import React, { useEffect, useState, useCallback } from 'react';
import { Users, Ban, RotateCcw, KeyRound } from 'lucide-react';
import { api } from '../../services/api';

export const AdminUsersPage: React.FC = () => {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.admin.listUsers({ search: search || undefined, role: roleFilter || undefined, limit: 50 });
      setUsers(res.users || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSuspend = async (u: any) => {
    const reason = window.prompt(`Enter mandatory reason to suspend ${u.email}:`);
    if (!reason || !reason.trim()) return;
    try {
      await api.phase7.suspendUser(u.id, reason.trim());
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to suspend user.');
    }
  };

  const handleRestore = async (u: any) => {
    try {
      await api.phase7.restoreUser(u.id, 'Restored by Super Admin');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to restore user.');
    }
  };

  const handleRevokeSessions = async (u: any) => {
    try {
      await api.phase7.revokeUserSessions(u.id, 'Manual session revocation');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke sessions.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-[var(--accent)]" />
          <h1 className="text-lg font-bold text-[var(--text)]">Global User Administration</h1>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email..."
            className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
          />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text)]"
          >
            <option value="">All Roles</option>
            <option value="student">Student</option>
            <option value="professor">Professor</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      {loading ? (
        <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading users...</div>
      ) : (
        <div className="overflow-x-auto glass-card rounded-2xl border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] text-[var(--muted)] font-mono uppercase">
              <tr>
                <th className="p-3">User</th>
                <th className="p-3">Role</th>
                <th className="p-3">Status</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3">
                    <div className="font-semibold text-[var(--text)]">{u.name}</div>
                    <div className="text-[11px] text-[var(--muted)]">{u.email}</div>
                  </td>
                  <td className="p-3 font-mono text-[var(--accent)]">{u.role}</td>
                  <td className="p-3 font-mono">{u.account_status || 'active'}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {u.account_status === 'suspended' ? (
                        <button type="button" onClick={() => handleRestore(u)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 text-emerald-400 text-[11px]">
                          <RotateCcw className="w-3 h-3" /> Restore
                        </button>
                      ) : (
                        <button type="button" onClick={() => handleSuspend(u)} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 text-rose-400 text-[11px]">
                          <Ban className="w-3 h-3" /> Suspend
                        </button>
                      )}
                      <button type="button" onClick={() => handleRevokeSessions(u)} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border)] text-[var(--muted)] text-[11px]">
                        <KeyRound className="w-3 h-3" /> Revoke Sessions
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
