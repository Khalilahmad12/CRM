import {
  createFollowup,
  deleteFollowup,
  listFollowups,
  updateFollowup,
} from '../services/followupService.js';

export async function handleListFollowups(req, res, next) {
  try {
    const result = await listFollowups({
      leadId: req.query.leadId,
      bucket: req.query.bucket,
      status: req.query.status,
      dueDate: req.query.dueDate,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      search: req.query.search,
      includeInactive: req.query.includeInactive,
    });
    res.json({
      ok: true,
      count: result.items.length,
      counts: result.counts,
      data: result.items,
    });
  } catch (error) {
    next(error);
  }
}

export async function handleCreateFollowup(req, res, next) {
  try {
    if (!req.body?.leadId) {
      return res.status(400).json({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'A linked lead is required.' },
      });
    }
    const created = await createFollowup(req.body);
    return res.status(201).json({ ok: true, data: created });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdateFollowup(req, res, next) {
  try {
    const updated = await updateFollowup(req.params.id, req.body || {});
    return res.json({ ok: true, data: updated });
  } catch (error) {
    return next(error);
  }
}

export async function handleDeleteFollowup(req, res, next) {
  try {
    const removed = await deleteFollowup(req.params.id);
    return res.json({ ok: true, data: removed });
  } catch (error) {
    return next(error);
  }
}
