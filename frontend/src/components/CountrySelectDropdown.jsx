import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export default function CountrySelectDropdown({
  countries = [],
  value = '',
  selectedIso2 = '',
  onSelect,
  error = '',
  placeholder = 'Search and select country...',
  required = false,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const selectedCountry = useMemo(() => {
    if (selectedIso2) {
      const byIso = countries.find(
        (c) => String(c.iso2 || '').toUpperCase() === String(selectedIso2).toUpperCase()
      );
      if (byIso) return byIso;
    }
    const cleanVal = String(value || '').trim().toLowerCase();
    if (!cleanVal) return null;
    return (
      countries.find((c) => String(c.name || '').toLowerCase() === cleanVal) ||
      countries.find((c) => String(c.label || '').toLowerCase() === cleanVal) ||
      null
    );
  }, [countries, value, selectedIso2]);

  const filteredCountries = useMemo(() => {
    const query = search.trim().toLowerCase();
    const cleanedCode = query.replace(/^\+/, '');
    if (!query) return countries;
    return countries.filter((c) => {
      const name = String(c.name || '').toLowerCase();
      const iso = String(c.iso2 || '').toLowerCase();
      const code = String(c.callingCode || '').toLowerCase();
      const digits = String(c.callingCodeDigits || '').toLowerCase();
      return (
        name.includes(query) ||
        iso === query ||
        iso.startsWith(query) ||
        code.includes(query) ||
        (cleanedCode && digits.startsWith(cleanedCode))
      );
    });
  }, [countries, search]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [open]);

  const handlePick = (country) => {
    onSelect?.(country);
    setOpen(false);
    setSearch('');
  };

  const handleClear = (event) => {
    event.stopPropagation();
    onSelect?.(null);
    setSearch('');
  };

  const buttonClass = error
    ? 'w-full min-h-[44px] px-3.5 rounded-lg border border-rose-400 bg-rose-50/30 text-sm text-zinc-900 flex items-center justify-between gap-2 text-left focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
    : 'w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 flex items-center justify-between gap-2 text-left focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-required={required}
        onClick={() => setOpen((prev) => !prev)}
        className={buttonClass}
      >
        <span className={`truncate ${selectedCountry || value ? 'text-zinc-900' : 'text-zinc-400'}`}>
          {selectedCountry
            ? `${selectedCountry.name} (${selectedCountry.callingCode})`
            : value || placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selectedCountry?.iso2 && (
            <span className="text-[11px] font-medium text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
              {selectedCountry.iso2}
            </span>
          )}
          {(selectedCountry || value) && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selected country"
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleClear(e);
                }
              }}
              className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="All countries"
          className="absolute z-40 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-lg overflow-hidden"
        >
          <div className="p-2 border-b border-zinc-100 bg-zinc-50/70">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Type country name, ISO2, or +code..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20"
              />
            </div>
          </div>

          <ul className="max-h-64 overflow-y-auto py-1 divide-y divide-zinc-50">
            {filteredCountries.length === 0 ? (
              <li className="px-3.5 py-4 text-xs text-zinc-500 text-center">
                No country matches &ldquo;{search}&rdquo;.
              </li>
            ) : (
              filteredCountries.map((country) => {
                const isSelected = selectedCountry?.iso2 === country.iso2;
                return (
                  <li key={country.iso2}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handlePick(country)}
                      className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[#FFF6E5] text-zinc-950 font-medium'
                          : 'text-zinc-800 hover:bg-zinc-50'
                      }`}
                    >
                      <span className="truncate">
                        {country.name}{' '}
                        <span className="text-zinc-500 font-normal">({country.callingCode})</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-zinc-400 font-mono">
                          {country.iso2}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-[#CC7A00]" />}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
