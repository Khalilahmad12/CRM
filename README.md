# AKorix Lead Management CRM

Two independent **JavaScript-only** applications inside one repository:

- **`frontend/`**: React + Vite (JSX) running locally on `http://localhost:5173`
- **`backend/`**: Node.js + Express.js running locally on `http://localhost:5000` with **Backblaze B2** cloud storage via its S3-compatible API (`@aws-sdk/client-s3`). Local JSON under `backend/data/` is supported only in non-production development when `B2_*` credentials are unset and is kept untouched as a migration archive.

## Backblaze B2 Bucket Structure

```
akorix-crm/
  database/
    leads.json
    countries.json
    categories.json
    followups.json
    users.json
    activity-logs.json
    settings.json
    data-entry-settings.json
    serial-sequences.json
    security.json
    files.json
  backups/
    <timestamp>-<trigger>-<id>/
      manifest.json
      leads.json
      ...
  exports/
    <YYYY>/<MM>/<fileId>-<filename>
  uploads/
    <YYYY>/<MM>/<fileId>-<filename>
```

## Environment Variables

### Backend (`backend/.env` locally, Render Environment Variables in production)

```env
NODE_ENV=development
PORT=5000
STORAGE_DRIVER=b2
B2_ENDPOINT=https://s3.<region>.backblazeb2.com
B2_REGION=<region>
B2_BUCKET_NAME=<your-bucket-name>
B2_KEY_ID=<your-b2-key-id>
B2_APPLICATION_KEY=<your-b2-application-key>
B2_PREFIX=akorix-crm
B2_BACKUP_INTERVAL_HOURS=24
B2_BACKUP_RETENTION_COUNT=30
CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173
APP_LOCK_INITIAL_PASSWORD=
AUTH_TOKEN_TTL_MINUTES=30
```

> **Security**: Never commit `.env` files or Backblaze B2 credentials to GitHub. In Backblaze B2, create a **private** bucket and a restricted Application Key scoped strictly to that single bucket with `listFiles`, `readFiles`, `writeFiles`, and `deleteFiles` capabilities. In production (`NODE_ENV=production`), the backend refuses to start without valid `B2_*` credentials and never falls back to temporary local disk.

### Frontend (`frontend/.env` locally, Render Static Site env vars in production)

```env
VITE_API_BASE_URL=/api
VITE_BACKEND_URL=http://localhost:5000
VITE_PORT=5173
```

In production on Render, set `VITE_API_BASE_URL=https://<your-backend-service>.onrender.com/api`.

## Local Development

```bash
npm install
npm run dev
```

Starts both `backend` (`http://localhost:5000`) and `frontend` (`http://localhost:5173`) via `concurrently`.

## Migrating Existing Data to Backblaze B2

1. Add your `B2_*` credentials to `backend/.env`.
2. Preview local JSON source counts and integrity checks without uploading:
   ```bash
   npm run migrate:b2:dry --prefix backend
   ```
3. Run the safe, idempotent migration (creates a local timestamped backup first, uploads each collection to `akorix-crm/database/`, verifies SHA-256 checksum & record count by reading back from B2, and keeps `backend/data/` untouched):
   ```bash
   npm run migrate:b2 --prefix backend
   ```
   Pass `--overwrite-existing` only when intentionally replacing objects already present in B2.

## Automatic & Manual Backups / Restore

- The backend scheduler checks hourly and automatically writes a dated `auto-daily` backup whenever no completed daily backup exists within `B2_BACKUP_INTERVAL_HOURS` (default `24`).
- Manual backups and confirmed restores are available inside the **Data Storage & Transfers** page of the CRM UI as well as via CLI:
  ```bash
  npm run backup:b2 --prefix backend
  npm run restore:b2 --prefix backend -- --id=<backupId> --confirm-restore
  ```
- Every restore validates all collection JSON files and SHA-256 checksums in memory before touching live data and captures a `pre-restore` safety backup first.

## Render Deployment

### Backend Web Service
- **Root Directory**: `backend`
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/healthz`
- **Required Environment Variables**: `NODE_ENV=production`, `STORAGE_DRIVER=b2`, `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET_NAME`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, `CORS_ORIGIN=https://<your-frontend-url>.onrender.com`

### Frontend Static Site
- **Root Directory**: `frontend`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`
- **Required Environment Variables**: `VITE_API_BASE_URL=https://<your-backend-url>.onrender.com/api`

## Core REST Endpoints

- `GET /healthz` — Minimal public Backblaze B2 readiness probe (zero credentials exposed)
- `GET /api/health` — Authenticated storage & B2 connectivity summary
- `GET /api/storage/backups` / `POST /api/storage/backups` / `POST /api/storage/backups/:backupId/restore`
- `GET /api/data-transfer/files` / `GET /api/data-transfer/files/:id/download`
- `GET/POST /api/leads`, `GET/PUT/DELETE /api/leads/:id`, `PATCH /api/leads/:id/contact-tracking`, `GET /api/leads/:id/pdf`
- `GET/POST /api/countries`, `PUT/DELETE /api/countries/:id`
- `GET/POST /api/categories`, `PUT/DELETE /api/categories/:id`
- `GET/POST /api/followups`, `PUT/DELETE /api/followups/:id`
- `GET /api/activity-logs`
- `GET/PUT /api/settings` & `/api/settings/data-entry/*`
- `GET/POST /api/data-transfer/*` — CSV, Excel (.xlsx), and PDF export/import preview
