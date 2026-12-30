import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { BACKEND_ROOT, DATA_ROOT, COLLECTION_FILES } from '../src/config/paths.js';

function timestampSlug() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

async function copyFileVerified(src, dest) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const content = await fs.readFile(src);
  await fs.writeFile(dest, content, { mode: 0o600 });
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  return { bytes: content.length, sha256: hash };
}

export async function createJsonDataBackup(label = 'json-backup') {
  const safeLabel = String(label || 'json-backup').replace(/[^a-zA-Z0-9_-]+/g, '-');
  const backupDir = path.join(BACKEND_ROOT, 'backups', `${safeLabel}-${timestampSlug()}`);
  await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });

  const files = [];
  for (const [collectionKey, relativePath] of Object.entries(COLLECTION_FILES)) {
    const srcPath = path.join(DATA_ROOT, relativePath);
    try {
      await fs.access(srcPath);
    } catch {
      continue;
    }
    const destPath = path.join(backupDir, relativePath);
    const meta = await copyFileVerified(srcPath, destPath);
    files.push({
      collection: collectionKey,
      relativePath: relativePath.replace(/\\/g, '/'),
      bytes: meta.bytes,
      sha256: meta.sha256,
    });
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    sourceDirectory: 'backend/data',
    fileCount: files.length,
    files,
  };
  await fs.writeFile(
    path.join(backupDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    { mode: 0o600 }
  );

  return { backupDir, manifest };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  createJsonDataBackup('json-backup')
    .then(({ backupDir, manifest }) => {
      console.log(
        `[Backup] Created verified JSON backup at ${path.relative(BACKEND_ROOT, backupDir)} (${manifest.fileCount} files).`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Backup] Failed to create JSON backup:', err.message);
      process.exit(1);
    });
}
