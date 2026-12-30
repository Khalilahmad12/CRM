import { listActivityLogs } from '../services/activityLogService.js';
import { getSettings, updateSettings } from '../services/settingsService.js';

export async function handleListActivityLogs(req, res, next) {
  try {
    const logs = await listActivityLogs({
      limit: req.query.limit,
      entityType: req.query.entityType,
    });
    res.json({ ok: true, count: logs.length, data: logs });
  } catch (error) {
    next(error);
  }
}

export async function handleGetSettings(_req, res, next) {
  try {
    const settings = await getSettings();
    res.json({ ok: true, data: settings });
  } catch (error) {
    next(error);
  }
}

export async function handleUpdateSettings(req, res, next) {
  try {
    const updated = await updateSettings(req.body || {});
    res.json({ ok: true, data: updated });
  } catch (error) {
    next(error);
  }
}
