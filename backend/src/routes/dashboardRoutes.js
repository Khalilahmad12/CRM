import { Router } from 'express';
import { handleGetDashboard } from '../controllers/dashboardController.js';

const router = Router();
router.get('/', handleGetDashboard);

export default router;
