import { Router } from 'express';
import {
  handleAuthSetup,
  handleAuthStatus,
  handleChangePassword,
  handleLogout,
  handleUnlock,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/status', handleAuthStatus);
router.post('/setup', handleAuthSetup);
router.post('/unlock', handleUnlock);
router.post('/logout', handleLogout);
router.post('/change-password', requireAuth, handleChangePassword);

export default router;
