import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileDown,
  FileStack,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  dataTransferApi,
  getApiErrorMessage,
  leadsApi,
  resolveApiErrorMessage,
} from '../services/api.js';
import {
  CONTACT_TRACKING_STATUSES,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  formatDaysRemaining,
  formatShortDate,
} from '../utils/constants.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ContactTrackingBadge from '../components/ContactTrackingBadge.jsx';
import PdfExportModal from '../components/PdfExportModal.jsx';

const EMPTY_FILTERS = {
  search: '',
  countryId: '',
  categoryId: '',
  status: '',
  contactStatus: '',
  priority: '',
  source: '',
  followupDate: '',
  createdFrom: '',
  createdTo: '',
  sortBy: 'createdAt',
  sortDir: 'desc',
};

export default function LeadsPage({
  countries,
  categories,
  initialStatusFilter = '',
  refreshKey = 0,
  onAddLead,
  onEditLead,
  onViewLead,
  onDataChanged,
}) {
  const [filters, setFilters] = useState({
    ...EMPTY_FILTERS,
    status: initialStatusFilter,
  });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [showFilters, setShowFilters] = useState(Boolean(initialStatusFilter));

  const [leads, setLeads] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [sources, setSources] = useState(LEAD_SOURCES);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [exporting, setExporting] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedSerialId, setCopiedSerialId] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [exportingLeadId, setExportingLeadId] = useState('');
  const [bulkExporting, setBulkExporting] = useState('');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfModalMode, setPdfModalMode] = useState('report');

  const pageIds = leads.map((item) => item.id);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleSelectLead = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllOnPage = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleExportSinglePdf = async (lead) => {
    if (exportingLeadId) return;
    setExportingLeadId(lead.id);
    setFeedback(null);
    try {
      const res = await leadsApi.exportPdf(lead.id);
      setFeedback({ type: 'success', text: `Downloaded ${res.filename}` });
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setExportingLeadId('');
    }
  };

  const handleQuickBulkPdf = async (mode) => {
    if (bulkExporting || selectedIds.length === 0) return;
    setBulkExporting(mode);
    setFeedback(null);
    try {
      const res = await leadsApi.exportBulkPdf({ mode, leadIds: selectedIds });
      setFeedback({ type: 'success', text: `Downloaded ${res.filename}` });
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setBulkExporting('');
    }
  };

  const handleCopySerial = async (leadId, serialNumber) => {
    if (!serialNumber) return;
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerialId(leadId);
      setTimeout(() => {
        setCopiedSerialId((prev) => (prev === leadId ? '' : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts — fail silently without alert()
    }
  };

  useEffect(() => {
    if (initialStatusFilter !== undefined) {
      setFilters((prev) => ({ ...prev, status: initialStatusFilter }));
      setPage(1);
      if (initialStatusFilter) setShowFilters(true);
    }
  }, [initialStatusFilter]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit, sortBy: filters.sortBy, sortDir: filters.sortDir };
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.countryId) params.countryId = filters.countryId;
      if (filters.categoryId) params.categoryId = filters.categoryId;
      if (filters.status) params.status = filters.status;
      if (filters.contactStatus) params.contactStatus = filters.contactStatus;
      if (filters.priority) params.priority = filters.priority;
      if (filters.source) params.source = filters.source;
      if (filters.followupDate) params.followupDate = filters.followupDate;
      if (filters.createdFrom) params.createdFrom = filters.createdFrom;
      if (filters.createdTo) params.createdTo = filters.createdTo;

      const response = await leadsApi.list(params);
      setLeads(response.data || []);
      setTotal(response.total ?? 0);
      setTotalPages(response.totalPages ?? 1);
      if (Array.isArray(response.sources) && response.sources.length > 0) {
        setSources(response.sources);
      }
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [filters, page, limit]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads, refreshKey]);

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const resetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const activeFilterCount = [
    filters.countryId,
    filters.categoryId,
    filters.status,
    filters.contactStatus,
    filters.priority,
    filters.source,
    filters.followupDate,
    filters.createdFrom,
    filters.createdTo,
  ].filter(Boolean).length;

  const confirmDeleteLead = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await leadsApi.remove(pendingDelete.id);
      setFeedback({
        type: 'success',
        text: `Deleted "${pendingDelete.businessName}".`,
      });
      setSelectedIds((prev) => prev.filter((id) => id !== pendingDelete.id));
      setPendingDelete(null);
      await fetchLeads();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    setFeedback(null);
    try {
      const exportParams = {};
      if (filters.search.trim()) exportParams.search = filters.search.trim();
      if (filters.countryId) exportParams.countryId = filters.countryId;
      if (filters.categoryId) exportParams.categoryId = filters.categoryId;
      if (filters.status) exportParams.status = filters.status;
      if (filters.priority) exportParams.priority = filters.priority;
      if (filters.source) exportParams.source = filters.source;
      if (filters.followupDate) exportParams.followupDate = filters.followupDate;
      if (filters.createdFrom) exportParams.createdFrom = filters.createdFrom;
      if (filters.createdTo) exportParams.createdTo = filters.createdTo;
      await dataTransferApi.downloadExport(format, exportParams);
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search + Filter Toggle + Exports */}
      <section className="bg-white border border-zinc-200 rounded-xl p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              placeholder="Search serial, business, email, phone, website, city, contact..."
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] rounded-lg border text-sm font-medium transition-colors whitespace-nowrap ${
                showFilters || activeFilterCount > 0
                  ? 'border-[#FE9A00] bg-[#FFF6E5] text-zinc-950'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPdfModalMode('report');
                setPdfModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 whitespace-nowrap transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#FE9A00]" />
              <span>PDF Reports</span>
            </button>

            <div className="hidden md:flex items-center gap-1.5">
              {['csv', 'xlsx', 'pdf'].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleExport(fmt)}
                  disabled={Boolean(exporting)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 min-h-[44px] rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 uppercase whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exporting === fmt ? '...' : fmt}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible combined filters panel */}
        {showFilters && (
          <div className="pt-3.5 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              aria-label="Filter by country"
              value={filters.countryId}
              onChange={(e) => updateFilter('countryId', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={filters.categoryId}
              onChange={(e) => updateFilter('categoryId', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => updateFilter('status', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All statuses</option>
              {LEAD_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by contact tracking status"
              value={filters.contactStatus}
              onChange={(e) => updateFilter('contactStatus', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All contact states</option>
              {CONTACT_TRACKING_STATUSES.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={filters.priority}
              onChange={(e) => updateFilter('priority', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All priorities</option>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by source"
              value={filters.source}
              onChange={(e) => updateFilter('source', e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
            >
              <option value="">All sources</option>
              {sources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>

            <label className="space-y-1 text-xs text-zinc-500">
              <span className="block">Follow-up date</span>
              <input
                type="date"
                value={filters.followupDate}
                onChange={(e) => updateFilter('followupDate', e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
              />
            </label>

            <label className="space-y-1 text-xs text-zinc-500">
              <span className="block">Created from</span>
              <input
                type="date"
                value={filters.createdFrom}
                onChange={(e) => updateFilter('createdFrom', e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
              />
            </label>

            <label className="space-y-1 text-xs text-zinc-500">
              <span className="block">Created to</span>
              <input
                type="date"
                value={filters.createdTo}
                onChange={(e) => updateFilter('createdTo', e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
              />
            </label>

            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-zinc-500 text-xs">Sort:</span>
                <select
                  aria-label="Sort by"
                  value={`${filters.sortBy}:${filters.sortDir}`}
                  onChange={(e) => {
                    const [sb, sd] = e.target.value.split(':');
                    setFilters((prev) => ({ ...prev, sortBy: sb, sortDir: sd }));
                    setPage(1);
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg border border-zinc-300 bg-white text-xs text-zinc-800"
                >
                  <option value="createdAt:desc">Newest first</option>
                  <option value="createdAt:asc">Oldest first</option>
                  <option value="serialNumber:asc">Serial number (low–high)</option>
                  <option value="serialNumber:desc">Serial number (high–low)</option>
                  <option value="businessName:asc">Business name A–Z</option>
                  <option value="businessName:desc">Business name Z–A</option>
                  <option value="nextFollowupDate:asc">Next follow-up soonest</option>
                  <option value="priority:desc">Highest priority</option>
                  <option value="updatedAt:desc">Recently updated</option>
                </select>
              </div>

              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset filters</span>
              </button>
            </div>

            {/* Mobile exports inside filter panel */}
            <div className="md:hidden grid grid-cols-3 gap-2 pt-2 border-t border-zinc-100">
              {['csv', 'xlsx', 'pdf'].map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleExport(fmt)}
                  disabled={Boolean(exporting)}
                  className="inline-flex items-center justify-center gap-1 min-h-[42px] rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 uppercase"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exporting === fmt ? '...' : fmt}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <section className="bg-zinc-900 text-white rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded bg-[#FE9A00] text-zinc-950 font-mono text-xs font-bold tabular-nums">
              {selectedIds.length}
            </span>
            <span className="font-medium">
              {selectedIds.length === 1 ? 'lead selected' : 'leads selected'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(bulkExporting)}
              onClick={() => handleQuickBulkPdf('combined')}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#FE9A00] text-zinc-950 text-xs font-semibold hover:bg-[#E58A00] disabled:opacity-60"
            >
              {bulkExporting === 'combined' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileStack className="w-3.5 h-3.5" />
              )}
              <span>Combined PDF</span>
            </button>
            <button
              type="button"
              disabled={Boolean(bulkExporting)}
              onClick={() => handleQuickBulkPdf('zip')}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white text-xs font-medium hover:bg-zinc-700 disabled:opacity-60"
            >
              {bulkExporting === 'zip' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileArchive className="w-3.5 h-3.5 text-[#FE9A00]" />
              )}
              <span>Separate PDFs (ZIP)</span>
            </button>
            <button
              type="button"
              disabled={Boolean(bulkExporting)}
              onClick={() => {
                setPdfModalMode('bulk');
                setPdfModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-medium hover:bg-zinc-700"
            >
              <span>Options</span>
            </button>
            <button
              type="button"
              disabled={Boolean(bulkExporting)}
              onClick={() => setSelectedIds([])}
              className="min-h-[36px] px-2.5 text-xs text-zinc-300 hover:text-white underline"
            >
              Clear
            </button>
          </div>
        </section>
      )}

      {/* Results count */}
      <div className="flex items-center justify-between gap-3 px-0.5 text-xs text-zinc-500">
        <span className="tabular-nums">
          {loading ? 'Loading leads...' : `${total} ${total === 1 ? 'lead' : 'leads'} found`}
        </span>
        <label className="inline-flex items-center gap-1.5">
          <span>Per page</span>
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="min-h-[32px] px-2 rounded border border-zinc-300 bg-white text-xs text-zinc-800"
          >
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Empty state */}
      {!loading && leads.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-8 text-center space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-zinc-900">
              {activeFilterCount > 0 || filters.search.trim()
                ? 'No leads match your current filters'
                : 'No leads in your pipeline yet'}
            </p>
            <p className="text-sm text-zinc-500">
              {activeFilterCount > 0 || filters.search.trim()
                ? 'Try clearing filters or broadening your search term.'
                : 'Add your first business lead to start tracking follow-ups and history.'}
            </p>
          </div>
          {activeFilterCount > 0 || filters.search.trim() ? (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50"
            >
              Clear filters
            </button>
          ) : (
            <button
              type="button"
              onClick={onAddLead}
              className="min-h-[42px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00]"
            >
              Add First Lead
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden lg:block bg-white border border-zinc-200 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-semibold text-zinc-600">
                  <th className="py-3 pl-3 pr-1 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all leads on this page"
                      checked={allPageSelected}
                      onChange={toggleSelectAllOnPage}
                      className="w-4 h-4 rounded border-zinc-300 accent-[#FE9A00] cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Serial #</th>
                  <th className="py-3 px-3">Business & Contact</th>
                  <th className="py-3 px-3">Location & Category</th>
                  <th className="py-3 px-3 whitespace-nowrap">Contact</th>
                  <th className="py-3 px-3 whitespace-nowrap">Follow-up</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap w-[156px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-sm">
                {leads.map((lead) => (
                  <tr
                    key={lead.id}
                    className={`transition-colors ${
                      selectedIds.includes(lead.id)
                        ? 'bg-[#FFF6E5]/50'
                        : 'hover:bg-zinc-50/70'
                    }`}
                  >
                    <td className="py-3 pl-3 pr-1 w-9">
                      <input
                        type="checkbox"
                        aria-label={`Select ${lead.businessName}`}
                        checked={selectedIds.includes(lead.id)}
                        onChange={() => toggleSelectLead(lead.id)}
                        className="w-4 h-4 rounded border-zinc-300 accent-[#FE9A00] cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {lead.serialNumber ? (
                        <div className="inline-flex items-center gap-1">
                          <span className="font-mono text-xs font-semibold text-zinc-900 bg-zinc-100 border border-zinc-200 px-2 py-0.5 rounded tabular-nums">
                            {lead.serialNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopySerial(lead.id, lead.serialNumber)}
                            aria-label={`Copy serial number ${lead.serialNumber}`}
                            title={copiedSerialId === lead.id ? 'Copied' : 'Copy serial number'}
                            className="p-1 rounded text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100"
                          >
                            {copiedSerialId === lead.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => onViewLead(lead.id)}
                        className="font-semibold text-zinc-900 hover:text-[#CC7A00] text-left transition-colors break-words"
                      >
                        {lead.businessName}
                      </button>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        {[lead.contactPerson, lead.email, lead.phone]
                          .filter(Boolean)
                          .join(' · ') || 'No contact info'}
                      </p>
                    </td>
                    <td className="py-3 px-3 max-w-[200px]">
                      <p className="text-zinc-900 text-xs font-medium truncate">
                        {lead.countryName || '—'}
                        {lead.city ? ` · ${lead.city}` : ''}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        {[lead.categoryName || 'Uncategorized', lead.source]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <ContactTrackingBadge
                          status={lead.contactTracking?.status || 'NO CONTACT'}
                          size="xs"
                          onClick={() => onViewLead(lead.id)}
                          title={`${lead.contactTracking?.stageLabel || 'No Contact'} — click to manage`}
                        />
                        {lead.contactTracking?.messageCount > 0 && (
                          <span className="text-[11px] text-zinc-500 tabular-nums">
                            Msg #{lead.contactTracking.messageCount}
                            {lead.contactTracking.status !== 'INACTIVE' &&
                            lead.contactTracking.status !== 'DEAL CANCELLED'
                              ? ` · ${formatDaysRemaining(
                                  lead.contactTracking.daysRemaining,
                                  lead.contactTracking.status
                                )}`
                              : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-zinc-600 tabular-nums whitespace-nowrap">
                      {lead.contactTracking?.status === 'DEAL CANCELLED' ? (
                        <span className="text-rose-700 font-medium">Cancelled</span>
                      ) : lead.contactTracking?.status === 'INACTIVE' ? (
                        <span className="text-zinc-400">Paused</span>
                      ) : (
                        formatShortDate(
                          lead.contactTracking?.nextFollowupDate || lead.nextFollowupDate
                        )
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          disabled={exportingLeadId === lead.id}
                          onClick={() => handleExportSinglePdf(lead)}
                          aria-label={`Export PDF for ${lead.businessName}`}
                          title="Export Individual PDF"
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-[#FFF6E5] hover:text-[#CC7A00] disabled:opacity-50"
                        >
                          {exportingLeadId === lead.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <FileDown className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewLead(lead.id)}
                          aria-label={`View ${lead.businessName}`}
                          title="View Details"
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditLead(lead)}
                          aria-label={`Edit ${lead.businessName}`}
                          title="Edit Lead"
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(lead)}
                          aria-label={`Delete ${lead.businessName}`}
                          title="Delete Lead"
                          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet cards (360px, 390px, 768px) */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {leads.map((lead) => (
              <article
                key={lead.id}
                className={`border rounded-xl p-4 space-y-3 transition-colors ${
                  selectedIds.includes(lead.id)
                    ? 'bg-[#FFF6E5]/40 border-[#F7C97E]'
                    : 'bg-white border-zinc-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      aria-label={`Select ${lead.businessName}`}
                      checked={selectedIds.includes(lead.id)}
                      onChange={() => toggleSelectLead(lead.id)}
                      className="mt-1 w-4 h-4 rounded border-zinc-300 accent-[#FE9A00] shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                    {lead.serialNumber && (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-zinc-900 bg-zinc-100 border border-zinc-200 px-2 py-0.5 rounded tabular-nums">
                          {lead.serialNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopySerial(lead.id, lead.serialNumber)}
                          aria-label={`Copy serial number ${lead.serialNumber}`}
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 px-1.5 py-0.5 rounded hover:bg-zinc-100"
                        >
                          {copiedSerialId === lead.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-700" />
                              <span className="text-emerald-700 font-medium">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onViewLead(lead.id)}
                      className="text-left block w-full min-w-0"
                    >
                      <h3 className="font-semibold text-base text-zinc-900 truncate">
                        {lead.businessName}
                      </h3>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        {[lead.countryName, lead.city, lead.categoryName, lead.source]
                          .filter(Boolean)
                          .join(' · ') || 'No location or category'}
                      </p>
                    </button>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <ContactTrackingBadge
                        status={lead.contactTracking?.status || 'NO CONTACT'}
                        size="xs"
                        onClick={() => onViewLead(lead.id)}
                      />
                      {lead.contactTracking?.messageCount > 0 && (
                        <span className="text-[11px] text-zinc-500 tabular-nums">
                          Msg #{lead.contactTracking.messageCount} ·{' '}
                          {formatDaysRemaining(
                            lead.contactTracking.daysRemaining,
                            lead.contactTracking.status
                          )}
                        </span>
                      )}
                    </div>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0 -mr-1.5 -mt-1.5">
                    <button
                      type="button"
                      disabled={exportingLeadId === lead.id}
                      onClick={() => handleExportSinglePdf(lead)}
                      aria-label={`Export PDF for ${lead.businessName}`}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-[#FFF6E5] hover:text-[#CC7A00] disabled:opacity-50"
                    >
                      {exportingLeadId === lead.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileDown className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditLead(lead)}
                      aria-label={`Edit ${lead.businessName}`}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(lead)}
                      aria-label={`Delete ${lead.businessName}`}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {(lead.contactPerson || lead.phone || lead.email) && (
                  <div className="text-xs text-zinc-600 space-y-0.5">
                    {lead.contactPerson && <p className="font-medium">{lead.contactPerson}</p>}
                    {lead.phone && <p className="tabular-nums">{lead.phone}</p>}
                    {lead.email && <p className="truncate">{lead.email}</p>}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs text-zinc-500">
                  <span className="tabular-nums truncate">
                    Follow-up:{' '}
                    {lead.contactTracking?.status === 'DEAL CANCELLED' ? (
                      <span className="text-rose-700 font-medium">Cancelled</span>
                    ) : lead.contactTracking?.status === 'INACTIVE' ? (
                      <span className="text-zinc-400">Paused</span>
                    ) : (
                      formatShortDate(
                        lead.contactTracking?.nextFollowupDate || lead.nextFollowupDate
                      )
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onViewLead(lead.id)}
                    className="inline-flex items-center gap-1 font-semibold text-[#CC7A00] hover:underline whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View details</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-zinc-500 tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Lead"
        message={
          pendingDelete
            ? `Permanently delete "${pendingDelete.businessName}" and any linked follow-ups? This cannot be undone.`
            : ''
        }
        busy={deleting}
        onConfirm={confirmDeleteLead}
        onCancel={() => setPendingDelete(null)}
      />

      <PdfExportModal
        open={pdfModalOpen}
        initialMode={pdfModalMode}
        selectedLeadIds={selectedIds}
        initialFilters={filters}
        countries={countries}
        categories={categories}
        sources={sources}
        onClose={() => setPdfModalOpen(false)}
        onExported={(msg) => setFeedback({ type: 'success', text: msg })}
      />
    </div>
  );
}
