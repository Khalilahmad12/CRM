import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { formatShortDate, getSafeWebsiteUrl } from '../utils/constants.js';

function MatchCard({ match, category, onViewExisting, onUseExisting }) {
  const safeWebsite = getSafeWebsiteUrl(match.website);
  const safeMapsUrl = getSafeWebsiteUrl(match.googleMapsUrl || match.sourceUrl);
  const isExact = category === 'exact';

  return (
    <div
      className={`rounded-lg border p-3.5 space-y-2.5 bg-white ${
        isExact ? 'border-rose-200' : 'border-amber-200'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="font-semibold text-sm text-zinc-900 break-words">
              {match.businessName || 'Unnamed Business'}
            </h5>
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-zinc-900 text-white text-xs font-mono font-semibold tabular-nums">
              {match.serialNumber || 'No Serial'}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                isExact
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-[#FFF6E5] text-zinc-900 border border-amber-300'
              }`}
            >
              {isExact ? 'Exact Match' : 'Possible Match'}
            </span>
          </div>
          <p className="text-xs text-zinc-600">
            {[match.city, match.countryName].filter(Boolean).join(', ') || 'Location not recorded'}
            {' · '}
            <span>{match.status || 'New Lead'}</span>
            {' · '}
            <span>{match.priority || 'Medium'} Priority</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onViewExisting && (
            <button
              type="button"
              onClick={() => onViewExisting(match.id)}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View Existing Lead</span>
            </button>
          )}
          {onUseExisting && (
            <button
              type="button"
              onClick={() => onUseExisting(match.id)}
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-[#FE9A00] text-zinc-950 text-xs font-semibold hover:bg-[#E58A00]"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Use Existing Lead</span>
            </button>
          )}
        </div>
      </div>

      {/* Match details grid */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 text-xs pt-2 border-t border-zinc-100">
        <div>
          <dt className="text-zinc-400">Matched On</dt>
          <dd className="text-zinc-900 font-medium">
            {(match.matchingReasons || match.matchedFields || []).join(', ') || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-400">Phone</dt>
          <dd className="text-zinc-800 tabular-nums">{match.phone || '—'}</dd>
        </div>
        <div>
          <dt className="text-zinc-400">Website</dt>
          <dd className="text-zinc-800 truncate">
            {safeWebsite ? (
              <a
                href={safeWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#CC7A00] hover:underline"
              >
                <span className="truncate">{match.website}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-400">Google Maps URL</dt>
          <dd className="text-zinc-800 truncate">
            {safeMapsUrl ? (
              <a
                href={safeMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#CC7A00] hover:underline"
              >
                <span>Open listing</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-400">Date Added</dt>
          <dd className="text-zinc-800 tabular-nums">
            {match.createdAt ? formatShortDate(match.createdAt.slice(0, 10)) : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-zinc-400">Last Contact Date</dt>
          <dd className="text-zinc-800 tabular-nums">
            {match.lastContactDate ? formatShortDate(match.lastContactDate) : 'Not contacted yet'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function GoogleMapsDuplicatePanel({
  ready = false,
  checking = false,
  checked = false,
  error = '',
  exactMatch = [],
  possibleMatches = [],
  overrideConfirmed = false,
  overrideReason = '',
  onOverrideReasonChange,
  onConfirmOverride,
  onClearOverride,
  onViewExisting,
  onUseExisting,
}) {
  const [showOverrideForm, setShowOverrideForm] = useState(false);

  const hasExact = exactMatch.length > 0;
  const hasPossible = possibleMatches.length > 0;
  const hasMatches = hasExact || hasPossible;

  if (!ready && !hasMatches && !error) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-xs text-zinc-500">
        Select Country, enter Business Name, and enter City to automatically check for existing duplicates before researching further.
      </div>
    );
  }

  if (checking) {
    return (
      <div
        role="status"
        className="rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-3 text-xs text-zinc-700 flex items-center gap-2"
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#FE9A00] shrink-0" />
        <span>Checking existing CRM leads for duplicates...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
      >
        Could not verify duplicates right now: {error}
      </div>
    );
  }

  if (checked && !hasMatches) {
    return (
      <div
        role="status"
        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2"
      >
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
        <span>No existing duplicate found. You can continue your research.</span>
      </div>
    );
  }

  if (!hasMatches) return null;

  return (
    <div
      id="google-maps-duplicate-panel"
      role="alert"
      className={`rounded-xl border p-4 space-y-3.5 ${
        hasExact ? 'border-rose-300 bg-rose-50/60' : 'border-amber-300 bg-[#FFF6E5]/70'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-start gap-2.5">
          {hasExact ? (
            <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-[#CC7A00] shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <h4 className={`text-sm font-semibold ${hasExact ? 'text-rose-900' : 'text-zinc-900'}`}>
              {hasExact
                ? `${exactMatch.length} exact duplicate${exactMatch.length === 1 ? '' : 's'} detected`
                : `${possibleMatches.length} possible duplicate${possibleMatches.length === 1 ? '' : 's'} found`}
            </h4>
            <p className="text-xs text-zinc-700">
              Review the existing record{exactMatch.length + possibleMatches.length === 1 ? '' : 's'} below before spending time on full research. Existing leads are never overwritten or deleted automatically.
            </p>
          </div>
        </div>
      </div>

      {hasExact && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-800">
            Exact Matches
          </p>
          {exactMatch.map((match) => (
            <MatchCard
              key={match.id}
              match={match}
              category="exact"
              onViewExisting={onViewExisting}
              onUseExisting={onUseExisting}
            />
          ))}
        </div>
      )}

      {hasPossible && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-700">
            Possible Matches (Same City &amp; Country)
          </p>
          {possibleMatches.map((match) => (
            <MatchCard
              key={match.id}
              match={match}
              category="possible"
              onViewExisting={onViewExisting}
              onUseExisting={onUseExisting}
            />
          ))}
        </div>
      )}

      {/* Override confirmation controls */}
      <div className="pt-2 border-t border-zinc-200/80 space-y-2.5">
        {overrideConfirmed ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-xs">
            <span className="text-zinc-800">
              <strong>Override confirmed:</strong> You chose to continue anyway and save this as a separate lead.
              {overrideReason ? ` Reason: "${overrideReason}"` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                onClearOverride?.();
                setShowOverrideForm(false);
              }}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline self-start sm:self-auto"
            >
              Undo override
            </button>
          </div>
        ) : !showOverrideForm ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-zinc-600">
              Need to add this business as a separate branch or intentional record?
            </span>
            <button
              type="button"
              onClick={() => setShowOverrideForm(true)}
              className="inline-flex items-center min-h-[38px] px-3.5 rounded-lg border border-zinc-400 bg-white text-xs font-semibold text-zinc-900 hover:bg-zinc-50"
            >
              Continue Anyway
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-zinc-300 bg-white p-3 space-y-2.5">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-zinc-800">
                Reason for continuing despite duplicate warning (logged in activity history)
              </span>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => onOverrideReasonChange?.(e.target.value)}
                placeholder="e.g. Different branch location, franchise, or verified separate owner"
                className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20"
              />
            </label>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowOverrideForm(false)}
                className="min-h-[36px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirmOverride?.();
                  setShowOverrideForm(false);
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800"
              >
                Confirm Intentional Duplicate
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
