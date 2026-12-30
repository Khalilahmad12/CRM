/**
 * Small, compact contact tracking status button/badge.
 * Color mapping:
 *   NO CONTACT -> Red
 *   CONTACTED  -> Green
 *   PENDING    -> Yellow
 *   INACTIVE       -> Neutral gray
 *   DEAL CANCELLED -> Dark rose
 */
const STATUS_STYLE_MAP = {
  'NO CONTACT': 'bg-red-600 text-white border-red-700 hover:bg-red-700',
  CONTACTED: 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700',
  PENDING: 'bg-amber-400 text-zinc-950 border-amber-500 hover:bg-amber-500',
  INACTIVE: 'bg-zinc-200 text-zinc-700 border-zinc-300 hover:bg-zinc-300',
  'DEAL CANCELLED': 'bg-rose-800 text-white border-rose-900 hover:bg-rose-900',
};

export default function ContactTrackingBadge({
  status = 'NO CONTACT',
  title = '',
  onClick,
  size = 'sm',
}) {
  const normalized = String(status || 'NO CONTACT').toUpperCase();
  const colorClasses =
    STATUS_STYLE_MAP[normalized] || STATUS_STYLE_MAP['NO CONTACT'];
  const sizeClasses =
    size === 'xs'
      ? 'h-5 px-2 text-[10px] tracking-wide'
      : 'h-6 px-2.5 text-[10px] tracking-wider';

  const baseClasses = `inline-flex items-center justify-center rounded-md border font-bold uppercase leading-none whitespace-nowrap transition-colors ${sizeClasses} ${colorClasses}`;

  if (typeof onClick === 'function') {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || `Contact tracking status: ${normalized}`}
        className={`${baseClasses} cursor-pointer`}
      >
        {normalized}
      </button>
    );
  }

  return (
    <span
      title={title || `Contact tracking status: ${normalized}`}
      className={baseClasses}
    >
      {normalized}
    </span>
  );
}
