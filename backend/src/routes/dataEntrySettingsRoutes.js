import { Router } from 'express';
import {
  handleAddPlatformConfig,
  handleGetAllDataEntrySettings,
  handleGetPlatformConfig,
  handleReorderPlatforms,
  handleRestoreDefaults,
  handleTogglePlatformStatus,
  handleUpdatePlatformConfig,
  handleUpdatePlatformFieldConfig,
} from '../controllers/dataEntrySettingsController.js';

const router = Router();

router.get('/', handleGetAllDataEntrySettings);
router.post('/restore-defaults', handleRestoreDefaults);
router.put('/platforms/reorder', handleReorderPlatforms);
router.post('/platforms', handleAddPlatformConfig);
router.get('/platforms/:platformId', handleGetPlatformConfig);
router.put('/platforms/:platformId', handleUpdatePlatformConfig);
router.patch('/platforms/:platformId/status', handleTogglePlatformStatus);
router.put('/platforms/:platformId/fields/:fieldKey', handleUpdatePlatformFieldConfig);

export default router;
