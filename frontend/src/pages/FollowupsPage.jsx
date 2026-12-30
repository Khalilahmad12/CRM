import { useCallback, useEffect, useState } from 'react';
import { Check, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import {
  followupsApi,
  getApiErrorMessage,
  leadsApi,
} from '../services/api.js';
import {
  CONTACT_METHODS,
  formatShortDate,
  getPriorityTextClass,
  getTodayIsoDate,
} from '../utils/constants.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ContactTrackingBadge from '../components/ContactTrackingBadge.jsx';

const BUCKET_TABS = [
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All' },
];

export default function FollowupsPage({ refreshKey = 0, onViewLead, onDataChanged }) {
  const [bucket, setBucket] = useState('all');
  const [dueDate, setDueDate] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    today: 0,
    overdue: 0,
    upcoming: 0,
    completed: 0,
    inactiveExcluded: 0,
    cancelledExcluded: 0,
    pausedExcluded: 0,
  });
  const [includeInactive, setIncludeInactive] = useState(false);
  const [leadOptions, setLeadOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [form, setForm] = useState({
    leadId: '',
    dueDate: getTodayIsoDate(),
    channel: 'Phone',
    note: '',
  });
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadFollowups = useCallback(async () => {
    setLoading(true);
    try {
      const params = { bucket };
      if (dueDate) params.dueDate = dueDate;
      if (search.trim()) params.search = search.trim();
      if (includeInactive) params.includeInactive = true;
      const res = await followupsApi.list(params);
      setItems(res.data || []);
      if (res.counts) setCounts(res.counts);
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [bucket, dueDate, search, includeInactive]);

  useEffect(() => {
    loadFollowups();
  }, [loadFollowups, refreshKey]);

  useEffect(() => {
    leadsApi
      .list({ limit: 'all', sortBy: 'businessName', sortDir: 'asc' })
      .then((res) => setLeadOptions(res.data || []))
      .catch(() => {});
  }, [refreshKey]);

  const handleCreate = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await followupsApi.create(form);
      setForm({
        leadId: '',
        dueDate: getTodayIsoDate(),
        channel: 'Phone',
        note: '',
      });
      setShowCreateForm(false);
      setFeedback({ type: 'success', text: 'Follow-up scheduled.' });
      await loadFollowups();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item) => {
    setFeedback(null);
    try {
      const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
      await followupsApi.update(item.id, { status: nextStatus });
      await loadFollowups();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await followupsApi.remove(pendingDelete.id);
      setPendingDelete(null);
      await loadFollowups();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl lg:text-2xl font-bold text-zinc-900">
            Follow-up Schedule
          </h2>
          <p className="text-sm text-zinc-600">
            Track overdue, today, upcoming, and completed outreach linked to your leads.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Follow-up</span>
        </button>
      </div>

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

      {showCreateForm && (
        <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            New Follow-up
          </h3>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="space-y-1 text-sm sm:col-span-2">
              <span className="font-medium text-zinc-700">Lead *</span>
              <select
                required
                value={form.leadId}
                onChange={(e) => setForm((p) => ({ ...p, leadId: e.target.value }))}
                className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-zinc-900"
              >
                <option value="">Select a lead...</option>
                {leadOptions.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.businessName}
                    {lead.countryName ? ` (${lead.countryName})` : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm">
              <span className="font-medium text-zinc-700">Due Date *</span>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
              />
            </label>

            <label className="space-y-1 text-sm">
              <span className="font-medium text-zinc-700">Method</span>
              <select
                value={form.channel}
                onChange={(e) => setForm((p) => ({ ...p, channel: e.target.value }))}
                className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-zinc-900"
              >
                {CONTACT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-3">
              <span className="font-medium text-zinc-700">Note</span>
              <input
                type="text"
                value={form.note}
                onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="Reminder or talking point..."
                className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
              />
            </label>

            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[44px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Bucket segmented tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-zinc-200/70 p-1 rounded-xl w-full sm:w-fit">
        {BUCKET_TABS.map((tab) => {
          const isActive = bucket === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBucket(tab.id)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                isActive
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {tab.label} ({counts[tab.id] || 0})
            </button>
          );
        })}
      </div>

      {/* Search & date filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search follow-ups by business, contact, or note"
            className="w-full min-h-[44px] pl-10 pr-3.5 rounded-lg border border-zinc-300 bg-white text-sm"
          />
        </div>
        <input
          type="date"
          aria-label="Filter by due date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-800"
        />
        {(dueDate || search) && (
          <button
            type="button"
            onClick={() => {
              setDueDate('');
              setSearch('');
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {((counts.pausedExcluded ?? (counts.inactiveExcluded || 0) + (counts.cancelledExcluded || 0)) > 0 ||
        includeInactive) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-zinc-100 border border-zinc-200 text-xs text-zinc-700">
          <span>
            {includeInactive
              ? 'Showing paused reminders for INACTIVE and DEAL CANCELLED leads (excluded from active Overdue / Today / Upcoming counts).'
              : `${
                  counts.pausedExcluded ??
                  (counts.inactiveExcluded || 0) + (counts.cancelledExcluded || 0)
                } paused ${
                  (counts.pausedExcluded ??
                    (counts.inactiveExcluded || 0) + (counts.cancelledExcluded || 0)) === 1
                    ? 'reminder'
                    : 'reminders'
                } from INACTIVE / DEAL CANCELLED leads hidden from active follow-ups.`}
          </span>
          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-zinc-300 accent-[#FE9A00]"
            />
            <span>Show paused</span>
          </label>
        </div>
      )}

      {/* Follow-up list */}
      <section className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-200">
        {loading ? (
          <p className="p-6 text-sm text-zinc-500">Loading follow-ups...</p>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-zinc-500">
            No follow-ups in this view. Schedule one above or log a contact history entry
            with a next follow-up date.
          </p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(item)}
                  aria-label={
                    item.status === 'completed'
                      ? `Mark follow-up for ${item.leadBusinessName} pending`
                      : `Mark follow-up for ${item.leadBusinessName} completed`
                  }
                  className={`mt-0.5 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border shrink-0 transition-colors ${
                    item.status === 'completed'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-zinc-300 bg-white text-zinc-400 hover:border-[#FE9A00] hover:text-[#CC7A00]'
                  }`}
                >
                  <Check className="w-4 h-4" />
                </button>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {item.leadExists ? (
                      <button
                        type="button"
                        onClick={() => onViewLead(item.leadId)}
                        className={`text-sm font-semibold text-left hover:text-[#CC7A00] ${
                          item.status === 'completed'
                            ? 'line-through text-zinc-500'
                            : 'text-zinc-900'
                        }`}
                      >
                        {item.leadBusinessName}
                      </button>
                    ) : (
                      <span className="text-sm font-semibold text-zinc-500">
                        {item.leadBusinessName}
                      </span>
                    )}
                    {item.leadExists && (
                      <ContactTrackingBadge
                        status={item.leadContactTrackingStatus || 'NO CONTACT'}
                        size="xs"
                        onClick={() => onViewLead(item.leadId)}
                      />
                    )}
                    {item.autoTracking && item.messageNumber && (
                      <span className="text-[11px] font-medium text-zinc-500 bg-zinc-100 border border-zinc-200 rounded px-1.5 py-0.5 tabular-nums">
                        Msg #{item.messageNumber}
                      </span>
                    )}
                    <span className={`text-xs ${getPriorityTextClass(item.leadPriority)}`}>
                      {item.leadPriority}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    <span
                      className={`tabular-nums font-medium ${
                        item.bucket === 'overdue'
                          ? 'text-rose-700'
                          : item.bucket === 'today'
                            ? 'text-[#CC7A00]'
                            : 'text-zinc-600'
                      }`}
                    >
                      {formatShortDate(item.dueDate)}
                    </span>
                    {' · '}
                    <span>{item.channel}</span>
                    {item.leadContactPerson ? ` · ${item.leadContactPerson}` : ''}
                    {item.bucket !== 'completed' ? ` · ${item.bucket}` : ' · Completed'}
                  </p>
                  {item.note && (
                    <p className="text-xs sm:text-sm text-zinc-700 break-words pt-0.5">
                      {item.note}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 sm:pl-2">
                {item.leadExists && (
                  <button
                    type="button"
                    onClick={() => onViewLead(item.leadId)}
                    className="min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50 whitespace-nowrap"
                  >
                    View lead
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  aria-label="Delete follow-up"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Follow-up"
        message={
          pendingDelete
            ? `Delete the scheduled follow-up for "${pendingDelete.leadBusinessName}"?`
            : ''
        }
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
