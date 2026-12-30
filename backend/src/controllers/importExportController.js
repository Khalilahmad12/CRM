import {
  getImportCapabilities,
  previewUploadedFile,
  validateAndCommitMappedRows,
} from '../services/importExport/importService.js';
import {
  exportLeadsAsCsv,
  exportLeadsAsExcel,
  exportLeadsAsPdf,
} from '../services/importExport/exportService.js';
import {
  buildReportFilename,
  createContentDispositionHeader,
} from '../services/importExport/pdfReportService.js';
import { getStorageRepository } from '../services/storage/index.js';

export function handleGetCapabilities(_req, res) {
  res.json({ ok: true, data: getImportCapabilities() });
}

export async function handlePreviewImport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        ok: false,
        error: { code: 'FILE_REQUIRED', message: 'Please attach a CSV, XLSX, or PDF file.' },
      });
    }
    const preview = await previewUploadedFile(req.file);
    return res.json({ ok: true, data: preview });
  } catch (error) {
    return next(error);
  }
}

export async function handleCommitImport(req, res, next) {
  try {
    const { rows, fieldMapping } = req.body || {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({
        ok: false,
        error: { code: 'ROWS_REQUIRED', message: 'Provide a non-empty rows array to import.' },
      });
    }
    const summary = await validateAndCommitMappedRows(rows, fieldMapping || {});
    return res.json({ ok: true, data: summary });
  } catch (error) {
    return next(error);
  }
}

export async function handleExportLeads(req, res, next) {
  try {
    const storage = getStorageRepository();
    const format = String(req.query.format || 'csv').toLowerCase();
    const filters = {
      search: req.query.search,
      countryId: req.query.countryId,
      categoryId: req.query.categoryId,
      status: req.query.status,
      priority: req.query.priority,
      source: req.query.source,
      followupDate: req.query.followupDate,
      createdFrom: req.query.createdFrom || req.query.dateFrom,
      createdTo: req.query.createdTo || req.query.dateTo,
    };

    if (format === 'csv') {
      const csv = await exportLeadsAsCsv(filters);
      const buffer = Buffer.from(csv, 'utf8');
      const filename = buildReportFilename('all-leads', 'csv');
      const stored = await storage.storeFileObject({
        kind: 'export',
        filename,
        buffer,
        contentType: 'text/csv; charset=utf-8',
        format: 'csv',
        reportType: 'leads-export',
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="akorix-leads.csv"');
      res.setHeader('X-Export-File-Id', stored.id);
      return res.send(buffer);
    }

    if (format === 'xlsx' || format === 'excel') {
      const rawBuffer = await exportLeadsAsExcel(filters);
      const buffer = Buffer.from(rawBuffer);
      const filename = buildReportFilename('all-leads', 'xlsx');
      const contentType =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const stored = await storage.storeFileObject({
        kind: 'export',
        filename,
        buffer,
        contentType,
        format: 'xlsx',
        reportType: 'leads-export',
      });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', 'attachment; filename="akorix-leads.xlsx"');
      res.setHeader('X-Export-File-Id', stored.id);
      return res.send(buffer);
    }

    if (format === 'pdf') {
      const buffer = await exportLeadsAsPdf(filters);
      const filename = buildReportFilename('all', 'pdf');
      const stored = await storage.storeFileObject({
        kind: 'export',
        filename,
        buffer,
        contentType: 'application/pdf',
        format: 'pdf',
        reportType: 'leads-export',
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', createContentDispositionHeader(filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Export-File-Id', stored.id);
      return res.send(buffer);
    }

    return res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_FORMAT',
        message: 'Supported export formats are: csv, xlsx, pdf.',
      },
    });
  } catch (error) {
    return next(error);
  }
}
