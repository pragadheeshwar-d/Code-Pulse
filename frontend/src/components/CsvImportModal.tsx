import React, { useState } from 'react';
import { Upload, X, Download, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import { api } from '../services/api';

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

function parseCsvText(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, '_'));
  const emailIdx = headers.indexOf('email');
  const regIdx = headers.indexOf('register_number');
  const deptIdx = headers.indexOf('department');
  const yearIdx = headers.indexOf('year') !== -1 ? headers.indexOf('year') : headers.indexOf('academic_year');
  const secIdx = headers.indexOf('section');

  if (emailIdx === -1 || regIdx === -1 || deptIdx === -1 || yearIdx === -1) {
    throw new Error('CSV must include columns: email, register_number, department, year, section');
  }

  return lines.slice(1).map((line, i) => {
    const cols = splitLine(line);
    return {
      row_number: i + 2,
      email: cols[emailIdx] || '',
      register_number: cols[regIdx] || '',
      department: cols[deptIdx] || '',
      year: cols[yearIdx] || '',
      section: secIdx !== -1 ? (cols[secIdx] || '') : ''
    };
  });
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [filename, setFilename] = useState('');
  const [rawRows, setRawRows] = useState<any[]>([]);
  const [preview, setPreview] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    setError(null);
    setResult(null);
    setPreview(null);
    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.length === 0) throw new Error('CSV has no data rows.');
      setFilename(file.name);
      setRawRows(parsed);
      setBusy(true);
      const prev = await api.professor.previewCsv(parsed);
      setPreview(prev);
    } catch (err: any) {
      setError(err?.message || 'Failed to parse CSV');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.professor.confirmCsv(filename || 'students.csv', rawRows);
      setResult(res);
      onSuccess();
    } catch (err: any) {
      setError(err?.message || 'CSV import failed');
    } finally {
      setBusy(false);
    }
  };

  const downloadErrorCsv = () => {
    if (!result?.error_csv) return;
    const blob = new Blob([result.error_csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'csv-import-errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              Bulk CSV Student Enrollment
            </h3>
            <p className="text-xs text-slate-500">Required columns: email, register_number, department, year, section</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!result && (
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-2xl p-6 cursor-pointer hover:border-blue-500 bg-slate-50/70">
            <Upload className="w-7 h-7 text-blue-600 mb-2" />
            <span className="text-sm font-semibold text-slate-700">
              {filename ? `Selected: ${filename}` : 'Click to select a .csv file'}
            </span>
            <span className="text-xs text-slate-400 mt-1">Up to 500 rows per upload</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </label>
        )}

        {preview && !result && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-100"><div className="font-bold text-base">{preview.summary.total_rows}</div><div>Total</div></div>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700"><div className="font-bold text-base">{preview.summary.ready_count}</div><div>Ready</div></div>
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700"><div className="font-bold text-base">{preview.summary.already_enrolled_count}</div><div>Already Enrolled</div></div>
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700"><div className="font-bold text-base">{preview.summary.unregistered_count}</div><div>Unregistered</div></div>
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700"><div className="font-bold text-base">{preview.summary.duplicate_count + preview.summary.invalid_count}</div><div>Invalid / Dup</div></div>
            </div>

            <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-3">Row</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Reg #</th>
                    <th className="py-2 px-3">Batch</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.rows.slice(0, 100).map((r: any) => (
                    <tr key={r.row_number}>
                      <td className="py-1.5 px-3">{r.row_number}</td>
                      <td className="py-1.5 px-3">{r.email}</td>
                      <td className="py-1.5 px-3">{r.register_number}</td>
                      <td className="py-1.5 px-3">{r.batch_name}</td>
                      <td className="py-1.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.status === 'ready' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {r.reason}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100">Cancel</button>
              <button
                onClick={handleConfirm}
                disabled={busy || preview.summary.ready_count === 0}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 disabled:opacity-40"
              >
                {busy ? 'Importing...' : `Confirm Enroll (${preview.summary.ready_count})`}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <strong>Import Completed:</strong> {result.success_count} enrolled • {result.already_enrolled_count} already enrolled • {result.unregistered_count} unregistered • {result.failure_count} skipped/failed
              </div>
            </div>
            <div className="flex justify-between">
              {result.errors?.length > 0 ? (
                <button onClick={downloadErrorCsv} className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" />
                  Download Error CSV ({result.errors.length})
                </button>
              ) : <span />}
              <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white">Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
