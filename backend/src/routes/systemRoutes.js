import { Router } from 'express';
import {
  handleGetSettings,
  handleListActivityLogs,
  handleUpdateSettings,
} from '../controllers/systemController.js';

export const activityLogRoutes = Router();
activityLogRoutes.get('/', handleListActivityLogs);

export const settingsRoutes = Router();
settingsRoutes.get('/', handleGetSettings);
settingsRoutes.put('/', handleUpdateSettings);
