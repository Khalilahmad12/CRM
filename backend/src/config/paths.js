import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');
export const DATA_ROOT = path.resolve(BACKEND_ROOT, 'data');
export const UPLOADS_ROOT = path.resolve(BACKEND_ROOT, 'src', 'uploads');

export const COLLECTION_FILES = Object.freeze({
  leads: path.join('leads', 'leads.json'),
  countries: path.join('countries', 'countries.json'),
  categories: path.join('categories', 'categories.json'),
  followups: path.join('followups', 'followups.json'),
  users: path.join('users', 'users.json'),
  activityLogs: path.join('activity-logs', 'activity-logs.json'),
  settings: path.join('settings', 'settings.json'),
  dataEntrySettings: path.join('settings', 'data-entry-settings.json'),
  serialSequences: path.join('settings', 'serial-sequences.json'),
  security: path.join('settings', 'security.json'),
  files: path.join('files', 'files.json'),
});

export function resolveSafePath(baseDir, relativeTarget) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativeTarget);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Unsafe file path rejected outside allowed directory');
  }
  return resolvedTarget;
}

export function getCollectionPath(collectionKey) {
  const relativePath = COLLECTION_FILES[collectionKey];
  if (!relativePath) {
    throw new Error(`Unknown storage collection: ${String(collectionKey)}`);
  }
  return resolveSafePath(DATA_ROOT, relativePath);
}
