import React, { useEffect, useState, useCallback } from 'react';
import { Megaphone, Send } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorAnnouncementsPage: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.phase6.listAnnouncements();
      setItems(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateAndPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setError(null);
    try {
      const created = await api.phase6.createAnnouncement({ title: title.trim(), body: body.trim() });
      await api.phase6.publishAnnouncement(created.id);
      setTitle('');
      setBody('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish announcement.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Megaphone className="w-5 h-5 text-[var(--accent)]" />
        <h1 className="text-lg font-bold text-[var(--text)]">Institution Announcements</h1>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      <form onSubmit={handleCreateAndPublish} className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-3">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Announcement title"
          required
          className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write an announcement for enrolled students..."
          rows={3}
          required
          className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
        />
        <button
          type="submit"
          className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
        >
          <Send className="w-3.5 h-3.5" />
          Publish Announcement
        </button>
      </form>

      {loading ? (
        <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading announcements...</div>
      ) : items.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)]">
          No announcements published yet.
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((a) => (
            <div key={a.id} className="glass-card rounded-xl p-4 border border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text)]">{a.title}</h3>
                <span className="text-[10px] font-mono uppercase text-[var(--accent)]">{a.status}</span>
              </div>
              <p className="text-xs text-[var(--muted)] mt-1">{a.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
