import { Router } from 'express';
import {
  handleCreateFollowup,
  handleDeleteFollowup,
  handleListFollowups,
  handleUpdateFollowup,
} from '../controllers/followupController.js';

const router = Router();

router.get('/', handleListFollowups);
router.post('/', handleCreateFollowup);
router.put('/:id', handleUpdateFollowup);
router.delete('/:id', handleDeleteFollowup);

export default router;
