import { Check } from 'lucide-react';

export default function MultiSelectChips({
  options = [],
  selected = [],
  onChange,
  label,
}) {
  const selectedSet = new Set(selected);

  const toggle = (option) => {
    const next = selectedSet.has(option)
      ? selected.filter((item) => item !== option)
      : [...selected, option];
    onChange(next);
  };

  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isActive = selectedSet.has(option);
        return (
          <button
            key={option}
            type="button"
            aria-pressed={isActive}
            onClick={() => toggle(option)}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors text-left ${
              isActive
                ? 'border-[#FE9A00] bg-[#FFF6E5] text-zinc-950'
                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Check
              className={`w-3.5 h-3.5 shrink-0 ${
                isActive ? 'text-[#CC7A00] opacity-100' : 'text-zinc-300 opacity-0'
              }`}
            />
            <span>{option}</span>
          </button>
        );
      })}
    </div>
  );
}
