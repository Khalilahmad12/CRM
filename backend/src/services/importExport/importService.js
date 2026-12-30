import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import csvParser from 'csv-parser';
import ExcelJS from 'exceljs';
import { createLead, findDuplicateLead } from '../leadService.js';
import { validateLeadInput } from '../../validators/leadValidator.js';
import { generateId } from '../../utils/idGenerator.js';
import { resolveSafePath, UPLOADS_ROOT } from '../../config/paths.js';

export const IMPORT_FIELDS = Object.freeze([
  'companyName',
  'contactName',
  'email',
  'phone',
  'country',
  'category',
  'city',
  'website',
  'status',
  'source',
  'notes',
]);

async function parseCsvFile(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    const headers = new Set();
    fs.createReadStream(filePath)
      .pipe(csvParser())
      .on('headers', (cols) => cols.forEach((c) => headers.add(c)))
      .on('data', (row) => rows.push(row))
      .on('end', () => resolve({ headers: Array.from(headers), rows }))
      .on('error', reject);
  });
}

async function parseExcelFile(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return { headers: [], rows: [] };
  }

  const headers = [];
  const headerRow = sheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value ?? '').trim();
  });

  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj = {};
    headers.forEach((header, idx) => {
      if (!header) return;
      const cellVal = row.getCell(idx + 1).value;
      obj[header] =
        cellVal && typeof cellVal === 'object' && 'text' in cellVal
          ? String(cellVal.text ?? '').trim()
          : String(cellVal ?? '').trim();
    });
    if (Object.values(obj).some((val) => val !== '')) {
      rows.push(obj);
    }
  });

  return { headers: headers.filter(Boolean), rows };
}

async function extractPdfText(filePath) {
  const buffer = await fsp.readFile(filePath);
  try {
    const pdfModule = await import('pdf-parse');
    if (typeof pdfModule.PDFParse === 'function') {
      const parser = new pdfModule.PDFParse({ data: buffer });
      const result = await parser.getText();
      await parser.destroy?.();
      const text = String(result?.text || '').trim();
      return {
        extractedText: text,
        pageCount: result?.total || result?.pages?.length || 0,
        requiresOcr: text.length < 20,
      };
    }

    const parser = pdfModule.default || pdfModule;
    if (typeof parser === 'function') {
      const result = await parser(buffer);
      const text = String(result?.text || '').trim();
      return {
        extractedText: text,
        pageCount: result?.numpages || 0,
        requiresOcr: text.length < 20,
      };
    }
    return {
      extractedText: '',
      pageCount: 0,
      requiresOcr: true,
    };
  } catch (error) {
    return {
      extractedText: '',
      pageCount: 0,
      requiresOcr: true,
      note: `PDF parser unavailable for this file: ${error.message}`,
    };
  }
}

export function getImportCapabilities() {
  return {
    formats: [
      { id: 'csv', label: 'CSV Spreadsheet', status: 'ready', extensions: ['.csv'] },
      { id: 'xlsx', label: 'Excel Workbook', status: 'ready', extensions: ['.xlsx'] },
      {
        id: 'pdf-text',
        label: 'PDF Text & Table Extraction',
        status: 'prepared',
        extensions: ['.pdf'],
      },
      {
        id: 'pdf-ocr',
        label: 'Scanned PDF OCR Pipeline',
        status: 'interface-ready',
        extensions: ['.pdf'],
      },
    ],
    pipelineStages: [
      'Upload & file validation',
      'Preview rows & detect columns',
      'Field mapping',
      'Row validation & duplicate detection',
      'Commit via leadService + auto country/category registration',
    ],
    targetFields: IMPORT_FIELDS,
  };
}

export async function previewUploadedFile(uploadedFile) {
  const safePath = resolveSafePath(UPLOADS_ROOT, path.basename(uploadedFile.path));
  const ext = path.extname(uploadedFile.originalname).toLowerCase();

  try {
    if (ext !== '.csv' && ext !== '.xlsx' && ext !== '.pdf') {
      const error = new Error(`Unsupported file extension: ${ext}`);
      error.statusCode = 400;
      throw error;
    }

    const fileBuffer = await fsp.readFile(safePath);
    const { getStorageRepository } = await import('../storage/index.js');
    const storage = getStorageRepository();
    const storedFile = await storage.storeFileObject({
      kind: 'upload',
      filename: uploadedFile.originalname,
      buffer: fileBuffer,
      contentType: uploadedFile.mimetype || 'application/octet-stream',
      format: ext.replace(/^\./, ''),
      metadata: {
        originalName: uploadedFile.originalname,
      },
    });

    if (ext === '.csv') {
      const { headers, rows } = await parseCsvFile(safePath);
      return {
        format: 'csv',
        fileName: uploadedFile.originalname,
        storedFileId: storedFile.id,
        storedObjectKey: storedFile.objectKey,
        headers,
        totalRows: rows.length,
        previewRows: rows.slice(0, 10),
        suggestedMapping: buildSuggestedMapping(headers),
      };
    }

    if (ext === '.xlsx') {
      const { headers, rows } = await parseExcelFile(safePath);
      return {
        format: 'xlsx',
        fileName: uploadedFile.originalname,
        storedFileId: storedFile.id,
        storedObjectKey: storedFile.objectKey,
        headers,
        totalRows: rows.length,
        previewRows: rows.slice(0, 10),
        suggestedMapping: buildSuggestedMapping(headers),
      };
    }

    if (ext === '.pdf') {
      const pdfInfo = await extractPdfText(safePath);
      return {
        format: 'pdf',
        fileName: uploadedFile.originalname,
        storedFileId: storedFile.id,
        storedObjectKey: storedFile.objectKey,
        headers: [],
        totalRows: 0,
        previewRows: [],
        pdf: {
          pageCount: pdfInfo.pageCount,
          requiresOcr: pdfInfo.requiresOcr,
          textSample: pdfInfo.extractedText.slice(0, 1200),
          note: pdfInfo.requiresOcr
            ? 'Scanned or image-based PDF detected. Connect an OCR engine adapter (e.g. Tesseract.js) in Phase 2.'
            : 'Text extracted from PDF. Table-to-column mapping will be enabled in Phase 2.',
        },
      };
    }

    const error = new Error(`Unsupported file extension: ${ext}`);
    error.statusCode = 400;
    throw error;
  } finally {
    await fsp.unlink(safePath).catch(() => {});
  }
}

function buildSuggestedMapping(headers) {
  const aliases = {
    companyName: ['company', 'company name', 'business', 'organization', 'org'],
    contactName: ['contact', 'contact name', 'name', 'person', 'owner'],
    email: ['email', 'email address', 'mail'],
    phone: ['phone', 'telephone', 'mobile', 'tel', 'whatsapp'],
    country: ['country', 'nation', 'region'],
    category: ['category', 'industry', 'sector', 'business category', 'niche'],
    city: ['city', 'town', 'location'],
    website: ['website', 'url', 'domain', 'web'],
    status: ['status', 'stage'],
    source: ['source', 'origin'],
    notes: ['notes', 'note', 'comments', 'description'],
  };

  const mapping = {};
  for (const header of headers) {
    const clean = header.toLowerCase().trim();
    for (const [targetField, list] of Object.entries(aliases)) {
      if (list.includes(clean)) {
        mapping[targetField] = header;
        break;
      }
    }
  }
  return mapping;
}

export async function validateAndCommitMappedRows(rows, fieldMapping = {}) {
  const batchId = generateId('batch');
  const summary = {
    batchId,
    total: rows.length,
    imported: 0,
    duplicates: 0,
    invalid: 0,
    autoCreatedCountries: [],
    autoCreatedCategories: [],
    errors: [],
  };

  for (let index = 0; index < rows.length; index += 1) {
    const rawRow = rows[index] || {};
    const mapped = {};
    for (const targetField of IMPORT_FIELDS) {
      const sourceCol = fieldMapping[targetField] || targetField;
      mapped[targetField] = rawRow[sourceCol] ?? '';
    }

    const validation = validateLeadInput(mapped);
    if (!validation.valid) {
      summary.invalid += 1;
      summary.errors.push({ row: index + 1, errors: validation.errors });
      continue;
    }

    const duplicate = await findDuplicateLead(validation.data);
    if (duplicate) {
      summary.duplicates += 1;
      continue;
    }

    const result = await createLead(
      {
        ...validation.data,
        source: validation.data.source || 'import',
        importBatchId: batchId,
      },
      { source: 'import', allowDuplicate: false }
    );

    summary.imported += 1;
    if (result.autoCreated.country) {
      summary.autoCreatedCountries.push(result.autoCreated.country.name);
    }
    if (result.autoCreated.category) {
      summary.autoCreatedCategories.push(result.autoCreated.category.name);
    }
  }

  return summary;
}
