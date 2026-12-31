import { getStorageRepository } from '../services/storage/index.js';
import { createContentDispositionHeader } from '../services/importExport/pdfReportService.js';

function isPdfExportRecord(file) {
  if (!file || file.kind !== 'export') return false;
  const fmt = String(file.format || '').toLowerCase();
  const reportType = String(file.reportType || '').toLowerCase();
  const name = String(file.filename || '').toLowerCase();
  return fmt === 'pdf' || reportType === 'bulk-zip' || name.endsWith('.pdf');
}

export async function handleListStoredFiles(req, res, next) {
  try {
    const storage = getStorageRepository();
    const kind = String(req.query.kind || '').trim().toLowerCase();
    const allowedKind = kind === 'export' || kind === 'upload' ? kind : '';
    const requestedLimit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    const files = await storage.listStoredFiles({
      kind: allowedKind,
      limit: 200,
    });
    const visibleFiles = files
      .filter((item) => !isPdfExportRecord(item))
      .slice(0, requestedLimit);
    return res.json({ ok: true, count: visibleFiles.length, data: visibleFiles });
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
