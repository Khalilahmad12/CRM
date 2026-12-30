import { ArrowRight, CalendarClock, Plus } from 'lucide-react';
import {
  formatShortDate,
  getPriorityTextClass,
  getStatusBarColor,
  getStatusTextClass,
} from '../utils/constants.js';
import { formatDateTime } from '../utils/format.js';

export default function DashboardPage({
  dashboard,
  loading,
  onAddLead,
  onOpenFollowups,
  onSelectLead,
  onFilterByStatus,
}) {
  if (loading && !dashboard) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-zinc-200 rounded-xl" />
        <div className="h-64 bg-zinc-200 rounded-xl" />
      </div>
    );
  }

  const metrics = dashboard?.metrics || {
    totalLeads: 0,
    newLeads: 0,
    notContacted: 0,
    contacted: 0,
    interested: 0,
    followupRequired: 0,
    meetingsScheduled: 0,
    proposalsSent: 0,
    wonLeads: 0,
    lostLeads: 0,
  };

  const primaryKpis = [
    { label: 'Total Leads', value: metrics.totalLeads, status: '' },
    { label: 'New Leads', value: metrics.newLeads, status: 'New Lead' },
    { label: 'Not Contacted', value: metrics.notContacted, status: 'Not Contacted' },
    { label: 'Contacted', value: metrics.contacted, status: 'Contacted' },
    { label: 'Interested', value: metrics.interested, status: 'Interested' },
  ];

  const secondaryKpis = [
    {
      label: 'Follow-up Required',
      value: metrics.followupRequired,
      status: 'Follow-up Required',
    },
    {
      label: 'Meetings Scheduled',
      value: metrics.meetingsScheduled,
      status: 'Meeting Scheduled',
    },
    { label: 'Proposals Sent', value: metrics.proposalsSent, status: 'Proposal Sent' },
    { label: 'Won Leads', value: metrics.wonLeads, status: 'Won', accent: 'text-emerald-700' },
    { label: 'Lost Leads', value: metrics.lostLeads, status: 'Lost', accent: 'text-rose-700' },
  ];

  const byStatus = dashboard?.byStatus || [];
  const maxStatusCount = Math.max(1, ...byStatus.map((item) => item.count));

  const byCountry = dashboard?.byCountry || [];
  const maxCountryCount = Math.max(1, ...byCountry.map((item) => item.count));

  const byCategory = dashboard?.byCategory || [];
  const maxCategoryCount = Math.max(1, ...byCategory.map((item) => item.count));

  const recentLeads = dashboard?.recentLeads || [];
  const upcomingFollowups = dashboard?.upcomingFollowups || [];
  const recentActivity = dashboard?.recentActivity || [];
  const followupCounts = dashboard?.followupCounts || {};

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Header & Quick Actions */}
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-zinc-900">
            Sales Pipeline Overview
          </h2>
          <p className="text-sm text-zinc-600">
            Live metrics calculated directly from local JSON lead and follow-up records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onAddLead}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Lead</span>
          </button>
          <button
            type="button"
            onClick={onOpenFollowups}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 transition-colors whitespace-nowrap"
          >
            <CalendarClock className="w-4 h-4 shrink-0" />
            <span>
              Follow-ups
              {(followupCounts.overdue || 0) + (followupCounts.today || 0) > 0
                ? ` (${(followupCounts.overdue || 0) + (followupCounts.today || 0)})`
                : ''}
            </span>
          </button>
        </div>
      </section>

      {/* All 10 pipeline KPIs in two crisp flat rows */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden divide-y divide-zinc-200">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200">
          {primaryKpis.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onFilterByStatus(item.status)}
              className="p-4 text-left hover:bg-zinc-50 transition-colors space-y-1"
            >
              <p className="text-xs font-medium text-zinc-500">{item.label}</p>
              <p className="font-display text-2xl font-bold text-zinc-900 tabular-nums">
                {item.value}
              </p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 bg-zinc-50/40">
          {secondaryKpis.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onFilterByStatus(item.status)}
              className="p-4 text-left hover:bg-zinc-100/70 transition-colors space-y-1"
            >
              <p className="text-xs font-medium text-zinc-500">{item.label}</p>
              <p
                className={`font-display text-xl font-bold tabular-nums ${
                  item.accent || 'text-zinc-900'
                }`}
              >
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Status Distribution Chart + Country/Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Status Distribution Chart */}
        <section className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Lead Status Distribution
            </h3>
            <span className="text-xs text-zinc-500 tabular-nums">
              {metrics.totalLeads} total
            </span>
          </div>

          <div className="space-y-2.5">
            {byStatus.map((item) => {
              const pct =
                metrics.totalLeads > 0
                  ? Math.round((item.count / metrics.totalLeads) * 100)
                  : 0;
              const widthPct =
                item.count > 0 ? Math.max(4, (item.count / maxStatusCount) * 100) : 0;

              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() => onFilterByStatus(item.status)}
                  className="w-full text-left group space-y-1"
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-zinc-700 group-hover:text-zinc-950 truncate">
                      {item.status}
                    </span>
                    <span className="font-mono text-zinc-600 tabular-nums shrink-0">
                      {item.count} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: getStatusBarColor(item.status),
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Country & Category Breakdown */}
        <div className="space-y-6">
          <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3.5">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Leads by Country
            </h3>
            {byCountry.length === 0 ? (
              <p className="text-sm text-zinc-500">No country data recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {byCountry.map((row) => (
                  <div key={row.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-800 truncate">{row.name}</span>
                      <span className="font-mono text-zinc-600 tabular-nums shrink-0">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#FE9A00]"
                        style={{
                          width: `${Math.max(5, (row.count / maxCountryCount) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-zinc-200 rounded-xl p-4 sm:p-5 space-y-3.5">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Leads by Category
            </h3>
            {byCategory.length === 0 ? (
              <p className="text-sm text-zinc-500">No category data recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {byCategory.map((row) => (
                  <div key={row.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-zinc-800 truncate">{row.name}</span>
                      <span className="font-mono text-zinc-600 tabular-nums shrink-0">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-zinc-800"
                        style={{
                          width: `${Math.max(5, (row.count / maxCategoryCount) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Recent Leads & Upcoming Follow-ups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Recently Added Leads
            </h3>
            <button
              type="button"
              onClick={() => onFilterByStatus('')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentLeads.length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">
              No leads added yet. Use Add Lead to create your first record.
            </p>
          ) : (
            <div className="divide-y divide-zinc-200">
              {recentLeads.map((lead) => (
                <button
                  key={lead.id}
                  type="button"
                  onClick={() => onSelectLead(lead.id)}
                  className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-zinc-50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 truncate">
                      {lead.businessName}
                    </p>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">
                      {[lead.countryName, lead.categoryName].filter(Boolean).join(' · ') ||
                        'No location/category'}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <p className={`text-xs font-medium ${getStatusTextClass(lead.status)}`}>
                      {lead.status}
                    </p>
                    <p className={`text-[11px] ${getPriorityTextClass(lead.priority)}`}>
                      {lead.priority}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Upcoming Follow-ups
            </h3>
            <button
              type="button"
              onClick={onOpenFollowups}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {upcomingFollowups.length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">
              No pending follow-ups scheduled.
            </p>
          ) : (
            <div className="divide-y divide-zinc-200">
              {upcomingFollowups.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => item.leadExists && onSelectLead(item.leadId)}
                  className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-zinc-50 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 truncate">
                      {item.leadBusinessName}
                    </p>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">
                      {item.channel}
                      {item.note ? ` · ${item.note}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    <p
                      className={`text-xs font-medium tabular-nums ${
                        item.bucket === 'overdue'
                          ? 'text-rose-700'
                          : item.bucket === 'today'
                            ? 'text-[#CC7A00]'
                            : 'text-zinc-700'
                      }`}
                    >
                      {formatShortDate(item.dueDate)}
                    </p>
                    <p className="text-[11px] text-zinc-500 capitalize">{item.bucket}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activity */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            Recent Activity
          </h3>
        </div>
        {recentActivity.length === 0 ? (
          <p className="p-5 text-sm text-zinc-500">No activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-zinc-200">
            {recentActivity.map((entry) => (
              <div
                key={entry.id}
                className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
              >
                <p className="text-sm text-zinc-800">{entry.summary}</p>
                <span className="text-xs text-zinc-500 tabular-nums shrink-0">
                  {formatDateTime(entry.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
