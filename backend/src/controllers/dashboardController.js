import { getDashboardSummary } from '../services/dashboardService.js';

export async function handleGetDashboard(_req, res, next) {
  try {
    const summary = await getDashboardSummary();
    res.json({ ok: true, data: summary });
  } catch (error) {
    next(error);
  }
}
