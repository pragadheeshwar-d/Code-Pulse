import React, { useEffect, useState, useCallback } from 'react';
import { Bell, CheckCheck, Circle } from 'lucide-react';
import { api, type NotificationItem } from '../services/api';

interface NotificationsPageProps {
  onNavigate?: (link: string) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getNotifications();
      setItems(data.items || []);
      setUnreadCount(Number(data.unreadCount || 0));
    } catch (err: any) {
      setError(err?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, is_read: true } : it)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setItems((prev) => prev.map((it) => ({ ...it, is_read: true })));
      setUnreadCount(0);
    } catch {}
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-sm font-bold text-[var(--text)] uppercase tracking-wider font-mono">
            Notifications
          </h2>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-[var(--accent)]/15 text-[var(--accent)]">
              {unreadCount} unread
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs text-[var(--text)]"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading notifications...</div>
      ) : error ? (
        <div className="glass-card rounded-xl p-6 text-xs text-rose-400">{error}</div>
      ) : items.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center space-y-2 border border-dashed border-[var(--border)]">
          <Bell className="w-6 h-6 mx-auto text-[var(--muted)]" />
          <p className="text-sm font-semibold text-[var(--text)]">You are all caught up</p>
          <p className="text-xs text-[var(--muted)]">Updates about synchronization, goals, and institution enrollment appear here.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n.id}
              className={`glass-card rounded-xl p-4 border flex items-start justify-between gap-3 ${
                n.is_read ? 'border-[var(--border)] opacity-80' : 'border-[var(--accent)]/40'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {!n.is_read && <Circle className="w-2.5 h-2.5 mt-1.5 fill-[var(--accent)] text-[var(--accent)] shrink-0" />}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text)]">{n.title}</div>
                  <p className="text-xs text-[var(--muted)] mt-0.5">{n.message}</p>
                  <div className="text-[10px] font-mono text-[var(--muted)] mt-1">
                    {new Date(n.created_at).toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.link && onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(n.link!)}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Open
                  </button>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="text-[11px] px-2 py-1 rounded border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
