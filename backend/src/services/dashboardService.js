import {
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  canonicalizePriority,
  canonicalizeStatus,
} from '../config/constants.js';
import { getStorageRepository } from './storage/index.js';
import { listFollowups } from './followupService.js';
import { listActivityLogs } from './activityLogService.js';

export async function getDashboardSummary() {
  const storage = getStorageRepository();
  const [leads, countries, categories, followupsData, recentActivity] = await Promise.all([
    storage.list('leads'),
    storage.list('countries'),
    storage.list('categories'),
    listFollowups(),
    listActivityLogs({ limit: 8 }),
  ]);

  const countriesById = new Map(countries.map((c) => [c.id, c]));
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  const statusCounts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
  const priorityCounts = Object.fromEntries(LEAD_PRIORITIES.map((p) => [p, 0]));
  const countryMap = new Map();
  const categoryMap = new Map();

  for (const lead of leads) {
    const status = canonicalizeStatus(lead.status, 'New Lead') || 'New Lead';
    const priority = canonicalizePriority(lead.priority, 'Medium') || 'Medium';
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    priorityCounts[priority] = (priorityCounts[priority] || 0) + 1;

    const countryName =
      (lead.countryId && countriesById.get(lead.countryId)?.name) ||
      lead.countryName ||
      'Unspecified';
    countryMap.set(countryName, (countryMap.get(countryName) || 0) + 1);

    const categoryName =
      (lead.categoryId && categoriesById.get(lead.categoryId)?.name) ||
      lead.categoryName ||
      'Unspecified';
    categoryMap.set(categoryName, (categoryMap.get(categoryName) || 0) + 1);
  }

  const recentLeads = [...leads]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 6)
    .map((lead) => ({
      id: lead.id,
      businessName: lead.businessName || lead.companyName || '',
      contactPerson: lead.contactPerson || lead.contactName || '',
      countryName:
        (lead.countryId && countriesById.get(lead.countryId)?.name) || lead.countryName || '',
      categoryName:
        (lead.categoryId && categoriesById.get(lead.categoryId)?.name) ||
        lead.categoryName ||
        '',
      status: canonicalizeStatus(lead.status, 'New Lead') || 'New Lead',
      priority: canonicalizePriority(lead.priority, 'Medium') || 'Medium',
      source: lead.source || 'Manual',
      sourcePlatform: lead.sourcePlatform || '',
      createdAt: lead.createdAt,
    }));

  const upcomingFollowups = followupsData.items
    .filter((item) => item.status !== 'completed' && item.status !== 'cancelled')
    .slice(0, 6);

  return {
    metrics: {
      totalLeads: leads.length,
      newLeads: statusCounts['New Lead'] || 0,
      notContacted: statusCounts['Not Contacted'] || 0,
      contacted: statusCounts['Contacted'] || 0,
      interested: statusCounts['Interested'] || 0,
      followupRequired: statusCounts['Follow-up Required'] || 0,
      meetingsScheduled: statusCounts['Meeting Scheduled'] || 0,
      proposalsSent: statusCounts['Proposal Sent'] || 0,
      wonLeads: statusCounts['Won'] || 0,
      lostLeads: statusCounts['Lost'] || 0,
    },
    byStatus: LEAD_STATUSES.map((status) => ({
      status,
      count: statusCounts[status] || 0,
    })),
    byPriority: LEAD_PRIORITIES.map((priority) => ({
      priority,
      count: priorityCounts[priority] || 0,
    })),
    byCountry: Array.from(countryMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8),
    byCategory: Array.from(categoryMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8),
    followupCounts: followupsData.counts,
    recentLeads,
    upcomingFollowups,
    recentActivity,
  };
}
