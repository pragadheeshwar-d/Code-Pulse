import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, Download, Printer } from 'lucide-react';
import { api } from '../../services/api';

export const ProfessorReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState<'institution' | 'batch' | 'student' | 'assignment' | 'monthly'>('institution');
  const [studentId, setStudentId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [students, setStudents] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.professor.listStudents({ limit: 100 }).then((r) => setStudents(r.students || [])).catch(() => {});
    api.professor.listBatches({ status: 'active' }).then(setBatches).catch(() => {});
    api.professor.listAssignments({}).then(setAssignments).catch(() => {});
  }, []);

  const generate = async () => {
    setLoading(true);
    try {
      const res = await api.professor.getReport({
        type: reportType,
        student_id: reportType === 'student' ? studentId : undefined,
        batch_id: reportType === 'batch' ? batchId : undefined,
        assignment_id: reportType === 'assignment' ? assignmentId : undefined,
        format: 'json'
      });
      setReport(res);
    } catch (err: any) {
      alert(err?.message || 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const downloadCsv = () => {
    if (!report?.csv) return;
    const blob = new Blob([report.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codepulse-${reportType}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <FileSpreadsheet className="w-6 h-6 text-blue-600" />
          Institutional Reports
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Generate and export CSV or print-ready PDF reports for students, batches, assignments, and monthly activity.
        </p>
      </div>

      <div className="rounded-2xl bg-white/90 border border-slate-200/80 shadow-sm p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => {
                setReportType(e.target.value as any);
                setReport(null);
              }}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="institution">Institution Performance Report</option>
              <option value="batch">Batch Performance Report</option>
              <option value="student">Individual Student Report</option>
              <option value="assignment">Assignment Completion Report</option>
              <option value="monthly">Monthly Coding Activity Report</option>
            </select>
          </div>

          {reportType === 'batch' && (
            <div>
              <label className="text-xs font-semibold text-slate-700">Select Batch</label>
              <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="">Choose batch...</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
          )}

          {reportType === 'student' && (
            <div>
              <label className="text-xs font-semibold text-slate-700">Select Student</label>
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="">Choose student...</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.register_number || s.email})</option>)}
              </select>
            </div>
          )}

          {reportType === 'assignment' && (
            <div>
              <label className="text-xs font-semibold text-slate-700">Select Assignment</label>
              <select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                <option value="">Choose assignment...</option>
                {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={generate}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
          >
            {loading ? 'Generating...' : 'Generate Report'}
          </button>
          {report && (
            <>
              <button
                onClick={downloadCsv}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </>
          )}
        </div>
      </div>

      {report && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">{report.title}</h2>
            <span className="text-xs text-slate-500">{report.rows.length} rows</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  {report.headers.map((h: string) => (
                    <th key={h} className="py-2.5 px-3 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.length === 0 ? (
                  <tr><td colSpan={report.headers.length} className="py-8 text-center text-slate-400">No records in report.</td></tr>
                ) : (
                  report.rows.map((row: any[], idx: number) => (
                    <tr key={idx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2 px-3 text-slate-800">{String(cell ?? '')}</td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
