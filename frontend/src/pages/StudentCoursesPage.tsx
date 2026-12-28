import React, { useEffect, useState } from 'react';
import { BookOpen, Building2 } from 'lucide-react';
import { api } from '../services/api';

interface StudentCoursesPageProps {
  onGoToInstitution?: () => void;
}

export const StudentCoursesPage: React.FC<StudentCoursesPageProps> = ({ onGoToInstitution }) => {
  const [loading, setLoading] = useState(true);
  const [enrolled, setEnrolled] = useState(false);
  const [courses, setCourses] = useState<any[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.phase6
      .getStudentCoursesV6()
      .then((res) => {
        if (!active) return;
        setEnrolled(Boolean(res.enrolled));
        setCourses(res.courses || []);
      })
      .catch(() => {
        if (!active) return;
        setMessage('Unable to load courses right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="glass-card rounded-xl p-6 text-xs text-[var(--muted)]">Loading courses...</div>;
  }

  if (!enrolled) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center space-y-3 border border-dashed border-[var(--border)]">
        <Building2 className="w-7 h-7 mx-auto text-[var(--accent)]" />
        <h2 className="text-sm font-bold text-[var(--text)]">Institution Enrollment Required</h2>
        <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
          Courses are published by educational institutions. Join your institution using an enrollment code to view assigned courses.
        </p>
        {onGoToInstitution && (
          <button
            type="button"
            onClick={onGoToInstitution}
            className="liquid-btn px-4 py-2 rounded-xl border border-[var(--accent)]/40 text-xs font-semibold text-[var(--text)]"
          >
            Open My Institution
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BookOpen className="w-4 h-4 text-[var(--accent)]" />
        <h2 className="text-sm font-bold text-[var(--text)] uppercase tracking-wider font-mono">Courses</h2>
      </div>
      {courses.length === 0 ? (
        <div className="glass-card rounded-xl p-8 text-center space-y-2 border border-dashed border-[var(--border)]">
          <BookOpen className="w-6 h-6 mx-auto text-[var(--muted)]" />
          <p className="text-sm font-semibold text-[var(--text)]">No published courses yet</p>
          <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
            {message || 'Course modules and instructor authoring are scheduled for Phase 6.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {courses.map((c) => (
            <div key={c.id} className="glass-card rounded-xl p-4 border border-[var(--border)]">
              <div className="text-sm font-bold text-[var(--text)]">{c.title}</div>
              <p className="text-xs text-[var(--muted)] mt-1">{c.description}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
