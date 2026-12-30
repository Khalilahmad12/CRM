export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm Delete',
  cancelLabel = 'Cancel',
  busy = false,
  danger = true,
  onConfirm,
  onCancel,
  children,
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <button
        type="button"
        aria-label="Close dialog"
        className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px]"
        onClick={onCancel}
      />
      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="space-y-1.5">
          <h3
            id="confirm-dialog-title"
            className="font-display text-lg font-semibold text-zinc-900"
          >
            {title}
          </h3>
          {message && <p className="text-sm text-zinc-600 leading-relaxed">{message}</p>}
        </div>

        {children}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[44px] sm:min-h-[40px] px-4 rounded-lg text-sm font-medium disabled:opacity-60 transition-colors ${
              danger
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-[#FE9A00] text-zinc-950 hover:bg-[#E58A00]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
