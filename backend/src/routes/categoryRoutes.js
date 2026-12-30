import { Router } from 'express';
import {
  handleCreateCategory,
  handleDeleteCategory,
  handleListCategories,
  handleUpdateCategory,
} from '../controllers/categoryController.js';

const router = Router();

router.get('/', handleListCategories);
router.post('/', handleCreateCategory);
router.put('/:id', handleUpdateCategory);
router.delete('/:id', handleDeleteCategory);

export default router;
