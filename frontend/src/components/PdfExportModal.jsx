import { useEffect, useState } from 'react';
import {
  FileArchive,
  FileDown,
  FileStack,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import { leadsApi, resolveApiErrorMessage } from '../services/api.js';
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from '../utils/constants.js';

const REPORT_OPTIONS = [
  {
    value: 'all',
    label: 'All Leads Report',
    description: 'Complete directory summary of all matching CRM leads.',
  },
  {
    value: 'selected',
    label: 'Selected Leads Report',
    description: 'Table report scoped exclusively to your checked leads.',
  },
  {
    value: 'country',
    label: 'Country-wise Leads Report',
    description: 'Grouped summary breakdown plus leads organized by country.',
  },
  {
    value: 'category',
    label: 'Category-wise Leads Report',
    description: 'Grouped summary breakdown plus leads organized by business category.',
  },
  {
    value: 'status',
    label: 'Status-wise Leads Report',
    description: 'Pipeline breakdown organized by current lead status.',
  },
  {
    value: 'priority',
    label: 'Priority-wise Leads Report',
    description: 'Leads grouped from Urgent down to Low priority.',
  },
  {
    value: 'followup',
    label: 'Follow-up Report',
    description: 'Overdue, due today, upcoming, and completed follow-up schedule.',
  },
  {
    value: 'date-range',
    label: 'Date-range Leads Report',
    description: 'Leads created within your specified start and end dates.',
  },
];

const FOLLOWUP_BUCKETS = [
  { value: '', label: 'All buckets' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'completed', label: 'Completed' },
];

export default function PdfExportModal({
  open,
  initialMode = 'report',
  selectedLeadIds = [],
  initialFilters = {},
  countries = [],
  categories = [],
  sources = LEAD_SOURCES,
  onClose,
  onExported,
}) {
  const [mode, setMode] = useState(initialMode);
  const [reportType, setReportType] = useState('all');
  const [bulkMode, setBulkMode] = useState('combined');
  const [filters, setFilters] = useState({
    search: '',
    countryId: '',
    categoryId: '',
    status: '',
    priority: '',
    source: '',
    dateFrom: '',
    dateTo: '',
    bucket: '',
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode === 'bulk' ? 'bulk' : 'report');
    setReportType(initialMode === 'report' ? 'all' : 'all');
    setBulkMode('combined');
    setFeedback(null);
    setFilters({
      search: initialFilters.search || '',
      countryId: initialFilters.countryId || '',
      categoryId: initialFilters.categoryId || '',
      status: initialFilters.status || '',
      priority: initialFilters.priority || '',
      source: initialFilters.source || '',
      dateFrom: initialFilters.createdFrom || initialFilters.dateFrom || '',
      dateTo: initialFilters.createdTo || initialFilters.dateTo || '',
      bucket: initialFilters.bucket || '',
    });
  }, [open, initialMode, initialFilters]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const selectedCount = selectedLeadIds.length;
  const activeOption =
    REPORT_OPTIONS.find((opt) => opt.value === reportType) || REPORT_OPTIONS[0];

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const buildCleanFilters = () => {
    const out = {};
    if (filters.search.trim()) out.search = filters.search.trim();
    if (filters.countryId) out.countryId = filters.countryId;
    if (filters.categoryId) out.categoryId = filters.categoryId;
    if (filters.status) out.status = filters.status;
    if (filters.priority) out.priority = filters.priority;
    if (filters.source) out.source = filters.source;
    if (filters.dateFrom) out.dateFrom = filters.dateFrom;
    if (filters.dateTo) out.dateTo = filters.dateTo;
    if (filters.bucket) out.bucket = filters.bucket;
    return out;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setFeedback(null);

    if (mode === 'report') {
      if (reportType === 'selected' && selectedCount === 0) {
        setFeedback({
          type: 'error',
          text: 'Select at least one lead from the Leads table first.',
        });
        return;
      }

      setBusy(true);
      try {
        const res = await leadsApi.exportAdvancedPdf({
          reportType,
          filters: buildCleanFilters(),
          leadIds: reportType === 'selected' ? selectedLeadIds : [],
        });
        const message = `Downloaded ${res.filename}`;
        setFeedback({ type: 'success', text: message });
        onExported?.(message);
      } catch (err) {
        const msg = await resolveApiErrorMessage(err);
        setFeedback({ type: 'error', text: msg });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Bulk export mode
    if (selectedCount === 0) {
      setFeedback({
        type: 'error',
        text: 'Select at least one lead from the Leads table to run bulk PDF export.',
      });
      return;
    }

    setBusy(true);
    try {
      const res = await leadsApi.exportBulkPdf({
        mode: bulkMode,
        leadIds: selectedLeadIds,
      });
      const message = `Downloaded ${res.filename}`;
      setFeedback({ type: 'success', text: message });
      onExported?.(message);
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-export-modal-title"
      onClick={() => {
        if (!busy) onClose?.();
      }}
    >
      <div
        className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 shadow-xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-zinc-200 bg-zinc-50/70">
          <div className="space-y-0.5 min-w-0">
            <h2
              id="pdf-export-modal-title"
              className="font-display text-lg font-bold text-zinc-900"
            >
              AKorix PDF Report Center
            </h2>
            <p className="text-xs text-zinc-600">
              Generate branded, multi-page PDF reports or bulk archives directly from backend storage.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close PDF export modal"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 border-b border-zinc-200 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('report');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              mode === 'report'
                ? 'border-[#FE9A00] text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Advanced Report</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('bulk');
              setFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              mode === 'bulk'
                ? 'border-[#FE9A00] text-zinc-950'
                : 'border-transparent text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <FileStack className="w-4 h-4" />
            <span>
              Bulk Selected Leads{selectedCount > 0 ? ` (${selectedCount})` : ''}
            </span>
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
          {feedback && (
            <div
              role="status"
              className={`px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {mode === 'report' ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="pdf-report-type"
                  className="block text-xs font-semibold text-zinc-700"
                >
                  Report Type
                </label>
                <select
                  id="pdf-report-type"
                  value={reportType}
                  disabled={busy}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900"
                >
                  {REPORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                      {opt.value === 'selected' ? ` (${selectedCount} selected)` : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-zinc-500">{activeOption.description}</p>
              </div>

              {reportType === 'selected' && selectedCount === 0 && (
                <div className="px-3.5 py-2.5 rounded-lg border border-[#F7C97E] bg-[#FFF6E5] text-xs text-zinc-900">
                  No leads are currently checked. Close this dialog and select leads in the Leads
                  table first, or choose another report type.
                </div>
              )}

              <div className="pt-3 border-t border-zinc-200 space-y-3">
                <p className="text-xs font-semibold text-zinc-700">
                  Filters Applied Before Export
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs text-zinc-600 sm:col-span-2">
                    <span>Search keyword</span>
                    <input
                      type="text"
                      disabled={busy}
                      value={filters.search}
                      onChange={(e) => updateFilter('search', e.target.value)}
                      placeholder="Business name, city, phone, serial, notes..."
                      className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400"
                    />
                  </label>

                  {reportType !== 'followup' ? (
                    <>
                      <label className="space-y-1 text-xs text-zinc-600">
                        <span>Country</span>
                        <select
                          disabled={busy}
                          value={filters.countryId}
                          onChange={(e) => updateFilter('countryId', e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                        >
                          <option value="">All countries</option>
                          {countries.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-xs text-zinc-600">
                        <span>Category</span>
                        <select
                          disabled={busy}
                          value={filters.categoryId}
                          onChange={(e) => updateFilter('categoryId', e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                        >
                          <option value="">All categories</option>
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-xs text-zinc-600">
                        <span>Status</span>
                        <select
                          disabled={busy}
                          value={filters.status}
                          onChange={(e) => updateFilter('status', e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                        >
                          <option value="">All statuses</option>
                          {LEAD_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-xs text-zinc-600">
                        <span>Priority</span>
                        <select
                          disabled={busy}
                          value={filters.priority}
                          onChange={(e) => updateFilter('priority', e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                        >
                          <option value="">All priorities</option>
                          {LEAD_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-xs text-zinc-600 sm:col-span-2">
                        <span>Source</span>
                        <select
                          disabled={busy}
                          value={filters.source}
                          onChange={(e) => updateFilter('source', e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                        >
                          <option value="">All sources</option>
                          {sources.map((src) => (
                            <option key={src} value={src}>
                              {src}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : (
                    <label className="space-y-1 text-xs text-zinc-600 sm:col-span-2">
                      <span>Follow-up Bucket</span>
                      <select
                        disabled={busy}
                        value={filters.bucket}
                        onChange={(e) => updateFilter('bucket', e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                      >
                        {FOLLOWUP_BUCKETS.map((b) => (
                          <option key={b.value} value={b.value}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="space-y-1 text-xs text-zinc-600">
                    <span>{reportType === 'followup' ? 'Due date from' : 'Created from'}</span>
                    <input
                      type="date"
                      disabled={busy}
                      value={filters.dateFrom}
                      onChange={(e) => updateFilter('dateFrom', e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                    />
                  </label>

                  <label className="space-y-1 text-xs text-zinc-600">
                    <span>{reportType === 'followup' ? 'Due date to' : 'Created to'}</span>
                    <input
                      type="date"
                      disabled={busy}
                      value={filters.dateTo}
                      onChange={(e) => updateFilter('dateTo', e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
                    />
                  </label>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="px-4 py-3 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-800">
                <span className="font-semibold tabular-nums">{selectedCount}</span>{' '}
                {selectedCount === 1 ? 'lead' : 'leads'} currently selected for full individual
                report generation (sections A–I).
              </div>

              {selectedCount === 0 && (
                <div className="px-3.5 py-2.5 rounded-lg border border-[#F7C97E] bg-[#FFF6E5] text-xs text-zinc-900">
                  Check one or more leads in the Leads table to export combined or separate PDF
                  files.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`cursor-pointer rounded-xl border p-4 space-y-1.5 transition-colors ${
                    bulkMode === 'combined'
                      ? 'border-[#FE9A00] bg-[#FFF6E5]'
                      : 'border-zinc-200 bg-white hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-semibold text-sm text-zinc-900">
                      <FileStack className="w-4 h-4 text-[#CC7A00]" />
                      <span>Combined PDF</span>
                    </div>
                    <input
                      type="radio"
                      name="bulk-pdf-mode"
                      checked={bulkMode === 'combined'}
                      onChange={() => setBulkMode('combined')}
                      className="mt-0.5 accent-[#FE9A00]"
                    />
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    One PDF with a cover index & summary page. Each selected lead starts on a fresh
                    page with its full history and follow-ups.
                  </p>
                </label>

                <label
                  className={`cursor-pointer rounded-xl border p-4 space-y-1.5 transition-colors ${
                    bulkMode === 'zip'
                      ? 'border-[#FE9A00] bg-[#FFF6E5]'
                      : 'border-zinc-200 bg-white hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-semibold text-sm text-zinc-900">
                      <FileArchive className="w-4 h-4 text-[#CC7A00]" />
                      <span>Separate PDFs (ZIP)</span>
                    </div>
                    <input
                      type="radio"
                      name="bulk-pdf-mode"
                      checked={bulkMode === 'zip'}
                      onChange={() => setBulkMode('zip')}
                      className="mt-0.5 accent-[#FE9A00]"
                    />
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Generates one individual PDF per lead with a clean, unique filename, packaged
                    together in a single downloadable ZIP archive.
                  </p>
                </label>
              </div>
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-3 border-t border-zinc-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={
                busy ||
                (mode === 'bulk' && selectedCount === 0) ||
                (mode === 'report' && reportType === 'selected' && selectedCount === 0)
              }
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-50 transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {mode === 'bulk' && bulkMode === 'zip'
                      ? 'Building ZIP...'
                      : 'Generating PDF...'}
                  </span>
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  <span>
                    {mode === 'report'
                      ? 'Download PDF Report'
                      : bulkMode === 'zip'
                        ? 'Download ZIP Archive'
                        : 'Download Combined PDF'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
