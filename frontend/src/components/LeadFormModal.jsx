import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from '../utils/constants.js';
import { getApiErrorMessage } from '../services/api.js';

function createInitialForm(lead) {
  return {
    businessName: lead?.businessName || lead?.companyName || '',
    category: lead?.categoryName || '',
    country: lead?.countryName || '',
    state: lead?.state || '',
    city: lead?.city || '',
    address: lead?.address || '',
    website: lead?.website || '',
    email: lead?.email || '',
    phone: lead?.phone || '',
    whatsapp: lead?.whatsapp || '',
    contactPerson: lead?.contactPerson || lead?.contactName || '',
    decisionMaker: lead?.decisionMaker || '',
    source: lead?.source || 'Manual',
    status: lead?.status || 'New Lead',
    priority: lead?.priority || 'Medium',
    lastContactDate: lead?.lastContactDate || '',
    nextFollowupDate: lead?.nextFollowupDate || '',
    notes: lead?.notes || '',
  };
}

export default function LeadFormModal({
  open,
  mode = 'create',
  initialLead = null,
  countries = [],
  categories = [],
  sources = LEAD_SOURCES,
  onSave,
  onClose,
}) {
  const [form, setForm] = useState(() => createInitialForm(initialLead));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(createInitialForm(initialLead));
      setError('');
    }
  }, [open, initialLead]);

  if (!open) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.businessName.trim()) {
      setError('Business name is required.');
      return;
    }

    setSubmitting(true);
    try {
      await onSave(form);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lead-form-title"
    >
      <button
        type="button"
        aria-label="Close lead form"
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative z-10 w-full sm:max-w-3xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 shrink-0">
          <h2 id="lead-form-title" className="font-display text-lg font-semibold text-zinc-900">
            {mode === 'edit' ? 'Edit Lead' : 'Add New Lead'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <form id="akorix-lead-form" onSubmit={handleSubmit} className="overflow-y-auto flex-1 p-5 space-y-6">
          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg border border-rose-200 bg-rose-50 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          {/* Business Details */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Business Information
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-sm sm:col-span-2">
                <span className="font-medium text-zinc-700">Business Name *</span>
                <input
                  type="text"
                  name="businessName"
                  required
                  value={form.businessName}
                  onChange={handleChange}
                  placeholder="e.g. Crescent Logistics LLC"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Business Category</span>
                <input
                  type="text"
                  name="category"
                  list="lead-form-categories"
                  value={form.category}
                  onChange={handleChange}
                  placeholder="Auto-registers if new"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
                <datalist id="lead-form-categories">
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name} />
                  ))}
                </datalist>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Website</span>
                <input
                  type="text"
                  name="website"
                  value={form.website}
                  onChange={handleChange}
                  placeholder="https://example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            </div>
          </fieldset>

          {/* Location */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Location
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Country</span>
                <input
                  type="text"
                  name="country"
                  list="lead-form-countries"
                  value={form.country}
                  onChange={handleChange}
                  placeholder="Auto-registers if new"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
                <datalist id="lead-form-countries">
                  {countries.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">State / Province</span>
                <input
                  type="text"
                  name="state"
                  value={form.state}
                  onChange={handleChange}
                  placeholder="e.g. Punjab"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">City</span>
                <input
                  type="text"
                  name="city"
                  value={form.city}
                  onChange={handleChange}
                  placeholder="e.g. Lahore"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm sm:col-span-3">
                <span className="font-medium text-zinc-700">Complete Address</span>
                <input
                  type="text"
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  placeholder="Street, suite, building, postal code"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            </div>
          </fieldset>

          {/* Contacts */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Contact Information
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Contact Person</span>
                <input
                  type="text"
                  name="contactPerson"
                  value={form.contactPerson}
                  onChange={handleChange}
                  placeholder="Full name"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Decision Maker</span>
                <input
                  type="text"
                  name="decisionMaker"
                  value={form.decisionMaker}
                  onChange={handleChange}
                  placeholder="Name or role (e.g. CEO)"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm sm:col-span-2">
                <span className="font-medium text-zinc-700">Business Email</span>
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="hello@company.com"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Phone Number</span>
                <input
                  type="tel"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="+971 50 123 4567"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">WhatsApp Number</span>
                <input
                  type="tel"
                  name="whatsapp"
                  value={form.whatsapp}
                  onChange={handleChange}
                  placeholder="+971 50 123 4567"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            </div>
          </fieldset>

          {/* Pipeline & Dates */}
          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold text-zinc-500 uppercase tracking-wide">
              Pipeline & Follow-up
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Lead Source</span>
                <input
                  type="text"
                  name="source"
                  list="lead-form-sources"
                  value={form.source}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                />
                <datalist id="lead-form-sources">
                  {sources.map((src) => (
                    <option key={src} value={src} />
                  ))}
                </datalist>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Lead Status</span>
                <select
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                >
                  {LEAD_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Priority</span>
                <select
                  name="priority"
                  value={form.priority}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                >
                  {LEAD_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Last Contact Date</span>
                <input
                  type="date"
                  name="lastContactDate"
                  value={form.lastContactDate}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                />
              </label>

              <label className="space-y-1.5 text-sm sm:col-span-2">
                <span className="font-medium text-zinc-700">Next Follow-up Date</span>
                <input
                  type="date"
                  name="nextFollowupDate"
                  value={form.nextFollowupDate}
                  onChange={handleChange}
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                />
              </label>

              <label className="space-y-1.5 text-sm sm:col-span-3">
                <span className="font-medium text-zinc-700">Notes</span>
                <textarea
                  name="notes"
                  rows={3}
                  value={form.notes}
                  onChange={handleChange}
                  placeholder="Context, requirements, budget notes..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            </div>
          </fieldset>
        </form>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-zinc-200 bg-zinc-50/70 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] sm:min-h-[40px] px-5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="akorix-lead-form"
            disabled={submitting}
            className="min-h-[44px] sm:min-h-[40px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 transition-colors"
          >
            {submitting
              ? 'Saving...'
              : mode === 'edit'
                ? 'Save Changes'
                : 'Save Lead'}
          </button>
        </div>
      </div>
    </div>
  );
}
