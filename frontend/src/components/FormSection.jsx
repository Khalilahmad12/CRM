import { ChevronDown } from 'lucide-react';

export default function FormSection({
  title,
  description,
  stepLabel,
  open = true,
  onToggle,
  hasError = false,
  children,
}) {
  return (
    <section
      className={`bg-white border rounded-xl overflow-hidden transition-colors ${
        hasError ? 'border-rose-300' : 'border-zinc-200'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/70 transition-colors min-h-[52px]"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {stepLabel && (
              <span className="text-xs font-semibold text-[#CC7A00] shrink-0">
                {stepLabel}
              </span>
            )}
            <h2 className="font-display text-base font-semibold text-zinc-900 truncate">
              {title}
            </h2>
            {hasError && (
              <span className="text-xs font-medium text-rose-600 shrink-0">
                Needs attention
              </span>
            )}
          </div>
          {description && (
            <p className="text-xs text-zinc-500 mt-0.5 truncate">{description}</p>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="px-4 sm:px-5 py-4 sm:py-5 border-t border-zinc-200">
          {children}
        </div>
      )}
    </section>
  );
}
