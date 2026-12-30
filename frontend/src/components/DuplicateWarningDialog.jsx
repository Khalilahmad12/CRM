import { AlertTriangle, ExternalLink } from 'lucide-react';
import {
  SOURCE_PLATFORM_LABELS,
  getSafeWebsiteUrl,
} from '../utils/constants.js';

export default function DuplicateWarningDialog({
  open,
  duplicates = [],
  busy = false,
  onCancel,
  onProceed,
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-zinc-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-dialog-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#FFF6E5] text-[#CC7A00] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2
              id="duplicate-dialog-title"
              className="font-display text-base font-semibold text-zinc-900"
            >
              Possible Duplicate Lead Detected
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 mt-0.5">
              {duplicates.length === 1
                ? 'An existing lead in the CRM matches details you entered.'
                : `${duplicates.length} existing leads match details you entered.`}
            </p>
          </div>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto">
          {duplicates.map((dup) => {
            const safeUrl = getSafeWebsiteUrl(dup.sourceUrl || dup.website);
            const platformLabel =
              SOURCE_PLATFORM_LABELS[dup.sourcePlatform] || dup.source || 'Manual';
            return (
              <div
                key={dup.id}
                className="p-3.5 rounded-lg border border-zinc-200 bg-zinc-50/70 space-y-1.5 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-zinc-900">{dup.businessName}</p>
                  <span className="text-xs text-zinc-600 shrink-0">{dup.status}</span>
                </div>
                <p className="text-xs text-zinc-600">
                  {[platformLabel, dup.countryName, dup.city].filter(Boolean).join(' · ')}
                </p>
                <p className="text-xs font-medium text-[#CC7A00]">
                  Matched on: {(dup.matchedFields || []).join(', ')}
                </p>
                {(dup.phone || dup.email || safeUrl) && (
                  <div className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-600">
                    {dup.phone && <span className="tabular-nums">{dup.phone}</span>}
                    {dup.email && <span>{dup.email}</span>}
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#CC7A00] hover:underline"
                      >
                        <span>Open link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-xs text-zinc-500">
            Cancel to review your entry, or save anyway to intentionally create a separate record.
          </p>
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-200 bg-zinc-50/60 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onProceed}
            className="min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Save Anyway'}
          </button>
        </div>
      </div>
    </div>
  );
}
