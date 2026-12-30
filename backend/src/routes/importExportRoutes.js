import { Router } from 'express';
import {
  handleCommitImport,
  handleExportLeads,
  handleGetCapabilities,
  handlePreviewImport,
} from '../controllers/importExportController.js';
import {
  handleDownloadStoredFile,
  handleListStoredFiles,
} from '../controllers/storageController.js';
import { uploadImportFile } from '../middleware/upload.js';

const router = Router();

router.get('/capabilities', handleGetCapabilities);
router.post('/import/preview', uploadImportFile.single('file'), handlePreviewImport);
router.post('/import/commit', handleCommitImport);
router.get('/export', handleExportLeads);
router.get('/files', handleListStoredFiles);
router.get('/files/:id/download', handleDownloadStoredFile);

export default router;
