import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  dataTransferApi,
  getApiErrorMessage,
  resolveApiErrorMessage,
} from '../services/api.js';
import { formatBytes, formatDateTime, formatUptime } from '../utils/format.js';
import PdfExportModal from '../components/PdfExportModal.jsx';

export default function SystemPage({
  health,
  capabilities,
  countries = [],
  categories = [],
  onRefresh,
  onOpenDataEntrySettings,
  onOpenSecurity,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const [storedFiles, setStoredFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [downloadingFileId, setDownloadingFileId] = useState('');

  const collections = health?.storage?.collections || [];
  const runtime = health?.runtime;
  const formats = capabilities?.formats || [];
  const driver = health?.storage?.driver || '';
  const isB2 = driver === 'b2';

  const loadStoredFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const response = await dataTransferApi.listFiles({ limit: 25 });
      const items = Array.isArray(response?.data) ? response.data : [];
      const nonPdfItems = items.filter((file) => {
        if (file?.kind !== 'export') return true;
        const fmt = String(file.format || '').toLowerCase();
        const reportType = String(file.reportType || '').toLowerCase();
        const name = String(file.filename || '').toLowerCase();
        return fmt !== 'pdf' && reportType !== 'bulk-zip' && !name.endsWith('.pdf');
      });
      setStoredFiles(nonPdfItems);
    } catch {
      // Keep page resilient if files archive is empty or temporarily unreachable
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    loadStoredFiles();
  }, [loadStoredFiles]);

  const handleRefreshAll = async () => {
    setError('');
    await Promise.all([
      Promise.resolve(onRefresh?.()),
      loadStoredFiles(),
    ]);
  };

  const handleDownloadStoredFile = async (file) => {
    setDownloadingFileId(file.id);
    setError('');
    try {
      await dataTransferApi.downloadFile(file.id, file.filename);
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setError(msg);
    } finally {
      setDownloadingFileId('');
    }
  };

  const handleFilePreview = async (event) => {
    event.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setError('');
    setPreview(null);
    try {
      const response = await dataTransferApi.previewFile(selectedFile);
      setPreview(response.data);
      loadStoredFiles();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleExport = async (format) => {
    setExporting(format);
    setError('');
    try {
      await dataTransferApi.downloadExport(format);
      if (format !== 'pdf') {
        loadStoredFiles();
      }
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setError(msg);
    } finally {
      setExporting('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl lg:text-2xl font-bold text-zinc-900">
            Data Storage & Transfers
          </h2>
          <p className="text-sm text-zinc-600">
            Inspect active storage collections (
            {isB2 ? 'Backblaze B2 Cloud Storage' : 'local JSON development storage'}),
            or export leads.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenDataEntrySettings && (
            <button
              type="button"
              onClick={onOpenDataEntrySettings}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#FE9A00] bg-[#FFF6E5] text-sm font-medium text-zinc-950 hover:bg-[#FEECC8]"
            >
              <Settings className="w-4 h-4 text-[#CC7A00]" />
              <span>Data Entry Settings</span>
            </button>
          )}
          {onOpenSecurity && (
            <button
              type="button"
              onClick={onOpenSecurity}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <ShieldCheck className="w-4 h-4 text-[#CC7A00]" />
              <span>Application Security</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRefreshAll}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border bg-rose-50 border-rose-200 text-rose-800 text-sm"
        >
          {error}
        </div>
      )}

      {/* Storage health table */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            {isB2 ? 'Backblaze B2 Collections' : 'Local JSON Files'}
          </h3>
          <span className="text-xs text-zinc-500">
            {isB2
              ? `backblaze-b2 (${health?.database?.status || 'connected'}${health?.storage?.bucket ? ` · ${health.storage.bucket}` : ''})`
              : driver === 'json'
                ? 'local-json'
                : 'offline'}{' '}
            · Node {runtime?.nodeVersion || '—'} · Up {formatUptime(runtime?.uptimeSeconds)}
          </span>
        </div>

        <div className="hidden md:block">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-semibold text-zinc-600">
                <th className="py-2.5 px-4">Collection</th>
                <th className="py-2.5 px-4">Object / Path</th>
                <th className="py-2.5 px-4 text-right">Count</th>
                <th className="py-2.5 px-4 text-right">Size</th>
                <th className="py-2.5 px-4 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {collections.map((item) => (
                <tr key={item.collection}>
                  <td className="py-2.5 px-4 font-medium text-zinc-900 capitalize">
                    {item.collection.replace(/([A-Z])/g, ' $1')}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-zinc-600">
                    {item.file}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-900">
                    {item.recordCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-600">
                    {formatBytes(item.sizeBytes)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-xs text-zinc-500 tabular-nums">
                    {formatDateTime(item.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="md:hidden divide-y divide-zinc-200">
          {collections.map((item) => (
            <div key={item.collection} className="p-4 space-y-1">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium text-zinc-900 capitalize">
                  {item.collection.replace(/([A-Z])/g, ' $1')}
                </span>
                <span className="font-mono text-xs tabular-nums text-zinc-700">
                  {item.recordCount}
                </span>
              </div>
              <p className="font-mono text-xs text-zinc-500 break-all">{item.file}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Export + Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Export All Leads
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Download CSV, Excel (.xlsx), or PDF. CSV and Excel exports are archived in{' '}
              {isB2 ? 'Backblaze B2 exports/' : 'storage'}; PDF downloads directly without saving.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['csv', 'xlsx', 'pdf'].map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => handleExport(fmt)}
                disabled={Boolean(exporting)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50 uppercase"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting === fmt ? '...' : fmt}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPdfModalOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
          >
            <FileText className="w-4 h-4 text-[#FE9A00]" />
            <span>Open Advanced PDF Reports</span>
          </button>

          <div className="pt-3 border-t border-zinc-200 space-y-2">
            <p className="text-xs font-semibold text-zinc-700">Import Handlers Ready</p>
            <div className="space-y-1.5 text-xs text-zinc-600">
              {formats.map((f) => (
                <div key={f.id} className="flex justify-between gap-2">
                  <span>{f.label}</span>
                  <span className="capitalize text-zinc-500">{f.status.replace('-', ' ')}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Preview Import File
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Upload `.csv`, `.xlsx`, or `.pdf` to inspect detected columns before importing.
            </p>
          </div>

          <form onSubmit={handleFilePreview} className="space-y-3">
            <input
              type="file"
              accept=".csv,.xlsx,.pdf"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-zinc-600 file:mr-3 file:min-h-[40px] file:px-3.5 file:rounded-lg file:border file:border-zinc-300 file:bg-zinc-50 file:text-xs file:font-medium file:text-zinc-800"
            />
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Inspecting...' : 'Preview File'}</span>
            </button>
          </form>

          {preview && (
            <div className="pt-3 border-t border-zinc-200 space-y-2 text-xs text-zinc-700">
              <p className="font-medium text-zinc-900">
                {preview.fileName} · {preview.format.toUpperCase()}
                {preview.totalRows > 0 ? ` · ${preview.totalRows} rows` : ''}
              </p>
              {preview.headers?.length > 0 && (
                <p className="font-mono text-zinc-600">
                  Columns: {preview.headers.join(', ')}
                </p>
              )}
              {preview.pdf?.note && <p className="text-zinc-600">{preview.pdf.note}</p>}
            </div>
          )}
        </section>
      </div>

      {/* Stored Exports & Uploads */}
      <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            Recent Exports & Uploads
          </h3>
          <span className="text-xs text-zinc-500">
            {loadingFiles ? 'Loading...' : `${storedFiles.length} file(s)`}
          </span>
        </div>
        {storedFiles.length === 0 ? (
          <p className="p-5 text-sm text-zinc-500">
            Generated Excel and CSV exports and uploaded import files will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-semibold text-zinc-600">
                  <th className="py-2.5 px-4">File</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4 text-right">Size</th>
                  <th className="py-2.5 px-4 text-right">Created</th>
                  <th className="py-2.5 px-4 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-sm">
                {storedFiles.map((file) => (
                  <tr key={file.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-zinc-800">{file.filename}</td>
                    <td className="py-2.5 px-4 text-xs capitalize text-zinc-600">
                      {file.kind} · {(file.format || '').toUpperCase() || 'FILE'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-zinc-600">
                      {formatBytes(file.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs text-zinc-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(file.createdAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDownloadStoredFile(file)}
                        disabled={downloadingFileId === file.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingFileId === file.id ? '...' : 'Download'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PdfExportModal
        open={pdfModalOpen}
        initialMode="report"
        countries={countries}
        categories={categories}
        onClose={() => setPdfModalOpen(false)}
      />
    </div>
  );
}
