import { Router } from 'express';
import {
  handleCreateBackup,
  handleListBackups,
  handleRestoreBackup,
} from '../controllers/storageController.js';

const router = Router();

router.get('/backups', handleListBackups);
router.post('/backups', handleCreateBackup);
router.post('/backups/:backupId/restore', handleRestoreBackup);

export default router;
