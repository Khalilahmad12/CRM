import {
  createBackup,
  listBackups,
  restoreBackup,
} from '../services/backupService.js';
import { getStorageRepository } from '../services/storage/index.js';
import { createContentDispositionHeader } from '../services/importExport/pdfReportService.js';

export async function handleListBackups(_req, res, next) {
  try {
    const data = await listBackups();
    return res.json({ ok: true, data });
  } catch (error) {
    return next(error);
  }
}

export async function handleCreateBackup(_req, res, next) {
  try {
    const manifest = await createBackup({ trigger: 'manual', logEvent: true });
    return res.status(201).json({ ok: true, data: manifest });
  } catch (error) {
    return next(error);
  }
}

export async function handleRestoreBackup(req, res, next) {
  try {
    const backupId = String(req.params.backupId || '').trim();
    const confirm = req.body?.confirm === true;
    const result = await restoreBackup(backupId, { confirm });
    return res.json({ ok: true, data: result });
  } catch (error) {
    return next(error);
  }
}

export async function handleListStoredFiles(req, res, next) {
  try {
    const storage = getStorageRepository();
    const kind = String(req.query.kind || '').trim().toLowerCase();
    const allowedKind = kind === 'export' || kind === 'upload' ? kind : '';
    const files = await storage.listStoredFiles({
      kind: allowedKind,
      limit: req.query.limit,
    });
    return res.json({ ok: true, count: files.length, data: files });
  } catch (error) {
    return next(error);
  }
}

export async function handleDownloadStoredFile(req, res, next) {
  try {
    const storage = getStorageRepository();
    const fileId = String(req.params.id || '').trim();
    if (!fileId) {
      return res.status(400).json({
        ok: false,
        error: { code: 'INVALID_FILE_ID', message: 'A valid file ID is required.' },
      });
    }
    const result = await storage.getStoredFileWithContent(fileId);
    if (!result) {
      return res.status(404).json({
        ok: false,
        error: { code: 'FILE_NOT_FOUND', message: 'Stored file not found.' },
      });
    }
    res.setHeader('Content-Type', result.record.contentType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      createContentDispositionHeader(result.record.filename || 'download.bin')
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(result.buffer);
  } catch (error) {
    return next(error);
  }
}
