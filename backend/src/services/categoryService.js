import { getStorageRepository } from './storage/index.js';
import { generateId } from '../utils/idGenerator.js';
import { formatDisplayName, normalizeKey, collapseWhitespace } from '../utils/normalize.js';
import { logActivity } from './activityLogService.js';

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function listCategories({ search = '' } = {}) {
  const storage = getStorageRepository();
  const [categories, leads] = await Promise.all([
    storage.list('categories'),
    storage.list('leads'),
  ]);

  const usageMap = new Map();
  for (const lead of leads) {
    if (lead.categoryId) {
      usageMap.set(lead.categoryId, (usageMap.get(lead.categoryId) || 0) + 1);
    }
  }

  const query = collapseWhitespace(search).toLowerCase();

  return categories
    .map((category) => ({
      ...category,
      leadCount: usageMap.get(category.id) || 0,
    }))
    .filter((category) => {
      if (!query) return true;
      return (
        category.name.toLowerCase().includes(query) ||
        (category.description && category.description.toLowerCase().includes(query))
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCategoryById(id) {
  const storage = getStorageRepository();
  return storage.getById('categories', id);
}

/**
 * Atomically checks categories.json using a normalized key and registers
 * the business category if missing.
 */
export async function ensureCategoryExists(
  rawName,
  { description = '', source = 'auto' } = {}
) {
  const displayName = formatDisplayName(rawName);
  const normalizedName = normalizeKey(displayName);

  if (!normalizedName) {
    return { category: null, created: false };
  }

  const storage = getStorageRepository();
  const { record: category, created } = await storage.findOrCreate(
    'categories',
    (item) => item.normalizedName === normalizedName,
    () => {
      const now = new Date().toISOString();
      return {
        id: generateId('category'),
        name: displayName,
        normalizedName,
        description: collapseWhitespace(description),
        source: source === 'manual' ? 'manual' : 'auto',
        createdAt: now,
        updatedAt: now,
      };
    }
  );

  if (created) {
    await logActivity({
      action: source === 'manual' ? 'category.created' : 'category.auto_registered',
      entityType: 'category',
      entityId: category.id,
      summary:
        source === 'manual'
          ? `Added category "${category.name}".`
          : `Auto-registered category "${category.name}" from lead entry.`,
      metadata: { normalizedName: category.normalizedName, source: category.source },
    });
  }

  return { category, created };
}

export async function createCategory({ name, description = '' }) {
  const displayName = formatDisplayName(name);
  const normalizedName = normalizeKey(displayName);
  if (!normalizedName) {
    throw createAppError('Business category name is required.', 400, 'INVALID_CATEGORY');
  }

  const storage = getStorageRepository();
  const existing = await storage.findOne(
    'categories',
    (item) => item.normalizedName === normalizedName
  );

  if (existing) {
    throw createAppError(
      `Category "${existing.name}" already exists.`,
      409,
      'DUPLICATE_CATEGORY'
    );
  }

  const result = await ensureCategoryExists(displayName, {
    description,
    source: 'manual',
  });
  return result.category;
}

export async function updateCategory(id, { name, description }) {
  const storage = getStorageRepository();
  const existing = await storage.getById('categories', id);
  if (!existing) {
    throw createAppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  }

  const nextName = name !== undefined ? formatDisplayName(name) : existing.name;
  const nextNormalized = normalizeKey(nextName);
  if (!nextNormalized) {
    throw createAppError('Category name cannot be empty.', 400, 'INVALID_CATEGORY');
  }

  const conflict = await storage.findOne(
    'categories',
    (item) => item.id !== id && item.normalizedName === nextNormalized
  );
  if (conflict) {
    throw createAppError(
      `Another category named "${conflict.name}" already exists.`,
      409,
      'DUPLICATE_CATEGORY'
    );
  }

  const updated = await storage.update('categories', id, (current) => ({
    ...current,
    name: nextName,
    normalizedName: nextNormalized,
    description:
      description !== undefined ? collapseWhitespace(description) : current.description,
    updatedAt: new Date().toISOString(),
  }));

  if (nextName !== existing.name) {
    const linkedLeads = await storage.list('leads', (lead) => lead.categoryId === id);
    for (const lead of linkedLeads) {
      await storage.update('leads', lead.id, (current) => ({
        ...current,
        categoryName: nextName,
        updatedAt: new Date().toISOString(),
      }));
    }
  }

  await logActivity({
    action: 'category.updated',
    entityType: 'category',
    entityId: id,
    summary: `Updated category "${updated.name}".`,
  });

  return updated;
}

export async function deleteCategory(id, { reassignTo = '' } = {}) {
  const storage = getStorageRepository();
  const existing = await storage.getById('categories', id);
  if (!existing) {
    throw createAppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
  }

  const linkedLeads = await storage.list('leads', (lead) => lead.categoryId === id);
  if (linkedLeads.length > 0) {
    if (!reassignTo) {
      throw createAppError(
        `Cannot delete "${existing.name}" because ${linkedLeads.length} lead(s) use it. Choose a replacement category first.`,
        409,
        'CATEGORY_IN_USE'
      );
    }

    if (reassignTo === id) {
      throw createAppError(
        'Replacement category must be different from the category being deleted.',
        400,
        'INVALID_REASSIGNMENT'
      );
    }

    const target = await storage.getById('categories', reassignTo);
    if (!target) {
      throw createAppError('Replacement category not found.', 404, 'CATEGORY_NOT_FOUND');
    }

    const now = new Date().toISOString();
    for (const lead of linkedLeads) {
      await storage.update('leads', lead.id, (current) => ({
        ...current,
        categoryId: target.id,
        categoryName: target.name,
        updatedAt: now,
      }));
    }

    await logActivity({
      action: 'category.reassigned',
      entityType: 'category',
      entityId: target.id,
      summary: `Reassigned ${linkedLeads.length} lead(s) from "${existing.name}" to "${target.name}".`,
    });
  }

  await storage.remove('categories', id);
  await logActivity({
    action: 'category.deleted',
    entityType: 'category',
    entityId: id,
    summary: `Deleted category "${existing.name}".`,
  });

  return { removed: existing, reassignedCount: linkedLeads.length };
}
