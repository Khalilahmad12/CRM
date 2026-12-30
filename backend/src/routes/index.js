import { Router } from 'express';
import authRoutes from './authRoutes.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import healthRoutes from './healthRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import leadRoutes from './leadRoutes.js';
import countryRoutes from './countryRoutes.js';
import categoryRoutes from './categoryRoutes.js';
import followupRoutes from './followupRoutes.js';
import importExportRoutes from './importExportRoutes.js';
import storageRoutes from './storageRoutes.js';
import dataEntrySettingsRoutes from './dataEntrySettingsRoutes.js';
import { activityLogRoutes, settingsRoutes } from './systemRoutes.js';

const apiRouter = Router();

// Public authentication routes (only endpoints accessible before unlocking)
apiRouter.use('/auth', authRoutes);

// All CRM endpoints below require a valid short-lived Bearer session token
apiRouter.use(requireAuth);

apiRouter.use('/health', healthRoutes);
apiRouter.use('/storage', storageRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/leads', leadRoutes);
apiRouter.use('/countries', countryRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.use('/followups', followupRoutes);
apiRouter.use('/activity-logs', activityLogRoutes);
apiRouter.use('/settings/data-entry', dataEntrySettingsRoutes);
apiRouter.use('/settings', settingsRoutes);
apiRouter.use('/data-transfer', importExportRoutes);

export default apiRouter;
