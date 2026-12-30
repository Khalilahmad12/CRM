import axios from 'axios';

/**
 * Centralized Axios API client.
 * Every frontend network request goes through this module.
 * Business records and authentication tokens are never persisted in browser storage.
 */
let memoryAuthToken = null;
let unauthorizedHandler = null;

export function setAuthToken(token) {
  memoryAuthToken = typeof token === 'string' && token.length > 0 ? token : null;
}

export function clearAuthToken() {
  memoryAuthToken = null;
}

export function hasAuthToken() {
  return Boolean(memoryAuthToken);
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

apiClient.interceptors.request.use((config) => {
  if (memoryAuthToken) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url || '');
    const isAuthRoute =
      reqUrl.startsWith('/auth/unlock') ||
      reqUrl.startsWith('/auth/status') ||
      reqUrl.startsWith('/auth/setup') ||
      reqUrl.startsWith('/auth/change-password');

    if (status === 401 && !isAuthRoute) {
      clearAuthToken();
      const message =
        error?.response?.data?.error?.message ||
        'Your session has expired. Please unlock with your password.';
      unauthorizedHandler?.(message);
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(error) {
  if (error?.response?.data?.error?.message) {
    return error.response.data.error.message;
  }
  if (error?.message) {
    return error.message;
  }
  return 'Request failed. Please verify the backend server is running.';
}

/**
 * Extracts a readable error message even when Axios responseType is "blob".
 */
export async function resolveApiErrorMessage(error) {
  const data = error?.response?.data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      // Fallback below
    }
  }
  return getApiErrorMessage(error);
}

function parseDownloadFilename(contentDisposition, fallback) {
  if (!contentDisposition || typeof contentDisposition !== 'string') {
    return fallback;
  }
  const utfMatch = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utfMatch && utfMatch[1]) {
    try {
      return decodeURIComponent(utfMatch[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      // Fall through to plain filename
    }
  }
  const plainMatch = contentDisposition.match(/filename\s*=\s*("?)([^";\r\n]+)\1/i);
  if (plainMatch && plainMatch[2]) {
    return plainMatch[2].trim();
  }
  return fallback;
}

function triggerBlobDownload(blob, filename) {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export const authApi = {
  async getStatus() {
    const response = await apiClient.get('/auth/status');
    return response.data;
  },
  async setup({ newPassword, confirmPassword }) {
    const response = await apiClient.post('/auth/setup', {
      newPassword,
      confirmPassword,
    });
    return response.data;
  },
  async unlock(password) {
    const response = await apiClient.post('/auth/unlock', { password });
    return response.data;
  },
  async logout() {
    const response = await apiClient.post('/auth/logout');
    clearAuthToken();
    return response.data;
  },
  async changePassword({ currentPassword, newPassword, confirmPassword }) {
    const response = await apiClient.post('/auth/change-password', {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    return response.data;
  },
};

export const healthApi = {
  async check() {
    const response = await apiClient.get('/health');
    return response.data;
  },
};

export const dashboardApi = {
  async getSummary() {
    const response = await apiClient.get('/dashboard');
    return response.data;
  },
};

export const leadsApi = {
  async list(params = {}) {
    const response = await apiClient.get('/leads', { params });
    return response.data;
  },
  async get(id) {
    const response = await apiClient.get(`/leads/${encodeURIComponent(id)}`);
    return response.data;
  },
  async create(payload) {
    const response = await apiClient.post('/leads', payload);
    return response.data;
  },
  async checkDuplicate(payload) {
    const response = await apiClient.post('/leads/check-duplicate', payload);
    return response.data;
  },
  async checkDuplicates(payload) {
    const response = await apiClient.post('/leads/check-duplicates', payload);
    return response.data;
  },
  async update(id, payload) {
    const response = await apiClient.put(`/leads/${encodeURIComponent(id)}`, payload);
    return response.data;
  },
  async remove(id) {
    const response = await apiClient.delete(`/leads/${encodeURIComponent(id)}`);
    return response.data;
  },
  async addHistory(id, payload) {
    const response = await apiClient.post(
      `/leads/${encodeURIComponent(id)}/history`,
      payload
    );
    return response.data;
  },
  async deleteHistory(id, entryId) {
    const response = await apiClient.delete(
      `/leads/${encodeURIComponent(id)}/history/${encodeURIComponent(entryId)}`
    );
    return response.data;
  },
  async updateContactTracking(id, payload) {
    const response = await apiClient.patch(
      `/leads/${encodeURIComponent(id)}/contact-tracking`,
      payload
    );
    return response.data;
  },
  async setContactTrackingActive(id, active) {
    return leadsApi.updateContactTracking(id, {
      action: active ? 'reactivate' : 'inactive',
      active: Boolean(active),
    });
  },
  async exportPdf(id, fallbackFilename = 'AKorix-Lead-Report.pdf') {
    const response = await apiClient.get(`/leads/${encodeURIComponent(id)}/pdf`, {
      responseType: 'blob',
      timeout: 60000,
    });
    const filename = parseDownloadFilename(
      response.headers?.['content-disposition'],
      fallbackFilename
    );
    triggerBlobDownload(response.data, filename);
    return { filename };
  },
  async exportAdvancedPdf({ reportType = 'all', filters = {}, leadIds = [] } = {}) {
    const response = await apiClient.post(
      '/leads/export/pdf',
      { reportType, filters, leadIds },
      {
        responseType: 'blob',
        timeout: 90000,
      }
    );
    const filename = parseDownloadFilename(
      response.headers?.['content-disposition'],
      `AKorix-${reportType}-Report.pdf`
    );
    triggerBlobDownload(response.data, filename);
    return { filename };
  },
  async exportBulkPdf({ mode = 'combined', leadIds = [], filters = {} } = {}) {
    const response = await apiClient.post(
      '/leads/export/pdf/bulk',
      { mode, leadIds, filters },
      {
        responseType: 'blob',
        timeout: 120000,
      }
    );
    const ext = mode === 'zip' ? 'zip' : 'pdf';
    const fallback =
      mode === 'zip' ? 'AKorix-Leads-Individual-PDFs.zip' : 'AKorix-Bulk-Combined-Leads-Report.pdf';
    const filename = parseDownloadFilename(
      response.headers?.['content-disposition'],
      fallback || `AKorix-Bulk-Report.${ext}`
    );
    triggerBlobDownload(response.data, filename);
    return { filename };
  },
};

export const followupsApi = {
  async list(params = {}) {
    const response = await apiClient.get('/followups', { params });
    return response.data;
  },
  async create(payload) {
    const response = await apiClient.post('/followups', payload);
    return response.data;
  },
  async update(id, payload) {
    const response = await apiClient.put(`/followups/${encodeURIComponent(id)}`, payload);
    return response.data;
  },
  async remove(id) {
    const response = await apiClient.delete(`/followups/${encodeURIComponent(id)}`);
    return response.data;
  },
};

export const countriesApi = {
  async list(params = {}) {
    const response = await apiClient.get('/countries', { params });
    return response.data;
  },
  async getCatalog(search = '') {
    const response = await apiClient.get('/countries/catalog', {
      params: search ? { search } : undefined,
    });
    return response.data;
  },
  async create(payload) {
    const response = await apiClient.post('/countries', payload);
    return response.data;
  },
  async update(id, payload) {
    const response = await apiClient.put(`/countries/${encodeURIComponent(id)}`, payload);
    return response.data;
  },
  async remove(id, reassignTo = '') {
    const response = await apiClient.delete(`/countries/${encodeURIComponent(id)}`, {
      params: reassignTo ? { reassignTo } : undefined,
    });
    return response.data;
  },
};

export const categoriesApi = {
  async list(params = {}) {
    const response = await apiClient.get('/categories', { params });
    return response.data;
  },
  async create(payload) {
    const response = await apiClient.post('/categories', payload);
    return response.data;
  },
  async update(id, payload) {
    const response = await apiClient.put(`/categories/${encodeURIComponent(id)}`, payload);
    return response.data;
  },
  async remove(id, reassignTo = '') {
    const response = await apiClient.delete(`/categories/${encodeURIComponent(id)}`, {
      params: reassignTo ? { reassignTo } : undefined,
    });
    return response.data;
  },
};

export const activityLogsApi = {
  async list(params = {}) {
    const response = await apiClient.get('/activity-logs', { params });
    return response.data;
  },
};

export const settingsApi = {
  async get() {
    const response = await apiClient.get('/settings');
    return response.data;
  },
  async update(payload) {
    const response = await apiClient.put('/settings', payload);
    return response.data;
  },
};

export const dataEntrySettingsApi = {
  async getAll() {
    const response = await apiClient.get('/settings/data-entry');
    return response.data;
  },
  async getPlatform(platformId) {
    const response = await apiClient.get(
      `/settings/data-entry/platforms/${encodeURIComponent(platformId)}`
    );
    return response.data;
  },
  async addPlatform(payload) {
    const response = await apiClient.post('/settings/data-entry/platforms', payload);
    return response.data;
  },
  async updatePlatform(platformId, payload) {
    const response = await apiClient.put(
      `/settings/data-entry/platforms/${encodeURIComponent(platformId)}`,
      payload
    );
    return response.data;
  },
  async setPlatformStatus(platformId, enabled) {
    const response = await apiClient.patch(
      `/settings/data-entry/platforms/${encodeURIComponent(platformId)}/status`,
      { enabled }
    );
    return response.data;
  },
  async updateField(platformId, fieldKey, payload) {
    const response = await apiClient.put(
      `/settings/data-entry/platforms/${encodeURIComponent(platformId)}/fields/${encodeURIComponent(fieldKey)}`,
      payload
    );
    return response.data;
  },
  async reorderPlatforms(order) {
    const response = await apiClient.put('/settings/data-entry/platforms/reorder', {
      order,
    });
    return response.data;
  },
  async restoreDefaults(platformId = '') {
    const response = await apiClient.post(
      '/settings/data-entry/restore-defaults',
      platformId ? { platformId } : {}
    );
    return response.data;
  },
};

export const dataTransferApi = {
  async getCapabilities() {
    const response = await apiClient.get('/data-transfer/capabilities');
    return response.data;
  },
  async previewFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post('/data-transfer/import/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
  async commitRows(rows, fieldMapping) {
    const response = await apiClient.post('/data-transfer/import/commit', {
      rows,
      fieldMapping,
    });
    return response.data;
  },
  async downloadExport(format = 'csv', filters = {}) {
    const response = await apiClient.get('/data-transfer/export', {
      params: { format, ...filters },
      responseType: 'blob',
    });
    const extension = format === 'excel' ? 'xlsx' : format;
    const filename = parseDownloadFilename(
      response.headers?.['content-disposition'],
      `akorix-leads.${extension}`
    );
    triggerBlobDownload(response.data, filename);
  },
  async listFiles(params = {}) {
    const response = await apiClient.get('/data-transfer/files', { params });
    return response.data;
  },
  async downloadFile(fileId, fallbackFilename = 'akorix-file.bin') {
    const response = await apiClient.get(
      `/data-transfer/files/${encodeURIComponent(fileId)}/download`,
      {
        responseType: 'blob',
        timeout: 60000,
      }
    );
    const filename = parseDownloadFilename(
      response.headers?.['content-disposition'],
      fallbackFilename
    );
    triggerBlobDownload(response.data, filename);
    return { filename };
  },
};

export const storageApi = {
  async listBackups() {
    const response = await apiClient.get('/storage/backups');
    return response.data;
  },
  async createBackup() {
    const response = await apiClient.post('/storage/backups');
    return response.data;
  },
  async restoreBackup(backupId) {
    const response = await apiClient.post(
      `/storage/backups/${encodeURIComponent(backupId)}/restore`,
      { confirm: true }
    );
    return response.data;
  },
};

export default apiClient;
