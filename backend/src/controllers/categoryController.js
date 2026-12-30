import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../services/categoryService.js';
import { validateCategoryInput } from '../validators/taxonomyValidator.js';

export async function handleListCategories(req, res, next) {
  try {
    const categories = await listCategories({ search: req.query.search });
    res.json({ ok: true, count: categories.length, data: categories });
  } catch (error) {
    next(error);
  }
}

export async function handleCreateCategory(req, res, next) {
  try {
    const validation = validateCategoryInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }
    const category = await createCategory(validation.data);
    return res.status(201).json({ ok: true, data: category });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdateCategory(req, res, next) {
  try {
    const validation = validateCategoryInput(req.body, { partial: true });
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }
    const category = await updateCategory(req.params.id, validation.data);
    return res.json({ ok: true, data: category });
  } catch (error) {
    return next(error);
  }
}

export async function handleDeleteCategory(req, res, next) {
  try {
    const reassignTo = String(req.query.reassignTo || req.body?.reassignTo || '').trim();
    const result = await deleteCategory(req.params.id, { reassignTo });
    return res.json({
      ok: true,
      data: result.removed,
      reassignedCount: result.reassignedCount,
    });
  } catch (error) {
    return next(error);
  }
}
