import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Plus, CheckCircle2, Archive } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorCoursesPage: React.FC = () => {
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.phase6.listCourses();
      setCourses(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      await api.phase6.createCourse({ title: title.trim(), description: description.trim() || undefined });
      setTitle('');
      setDescription('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to create course.');
    } finally {
      setCreating(false);
    }
  };

  const handlePublish = async (id: string) => {
    try {
      await api.phase6.publishCourse(id);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish course.');
    }
  };

  const handleArchive = async (id: string) => {
    try {
      await api.phase6.archiveCourse(id);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to archive course.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <BookOpen className="w-5 h-5 text-[var(--accent)]" />
        <h1 className="text-lg font-bold text-[var(--text)]">Course Management</h1>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400">{error}</div>}

      <form onSubmit={handleCreate} className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-3">
        <div className="text-xs font-bold uppercase font-mono text-[var(--muted)]">Create Draft Course</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Course title (e.g. Data Structures & Algorithms)"
            required
            className="px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description"
            className="px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)]"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{creating ? 'Creating...' : 'Create Course'}</span>
        </button>
      </form>

      {loading ? (
        <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading courses...</div>
      ) : courses.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)]">
          No courses yet. Create your first draft course above.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {courses.map((c) => (
            <div key={c.id} className="glass-card rounded-2xl p-4 border border-[var(--border)] space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">{c.title}</h3>
                  {c.description && <p className="text-xs text-[var(--muted)] mt-0.5">{c.description}</p>}
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase border border-[var(--border)] text-[var(--accent)]">
                  {c.status}
                </span>
              </div>
              <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-3">
                <span>Modules: {c.module_count ?? 0}</span>
                <span>Enrolled: {c.student_count ?? 0}</span>
              </div>
              <div className="flex items-center gap-2 pt-1">
                {c.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => handlePublish(c.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Publish
                  </button>
                )}
                {c.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => handleArchive(c.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border)] text-[var(--muted)] text-xs"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive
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
