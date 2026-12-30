import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config/env.js';
import { UPLOADS_ROOT } from '../config/paths.js';
import { generateId } from '../utils/idGenerator.js';

const ALLOWED_EXTENSIONS = new Set(['.csv', '.xlsx', '.pdf']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
    cb(null, UPLOADS_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${generateId('batch')}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    const error = new Error('Only .csv, .xlsx, and .pdf files are supported.');
    error.statusCode = 400;
    return cb(error, false);
  }
  return cb(null, true);
}

export const uploadImportFile = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.maxUploadBytes,
    files: 1,
  },
});
