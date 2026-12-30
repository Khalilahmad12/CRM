import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronDown,
  Database,
  FilePlus2,
  Globe,
  LayoutDashboard,
  Lock,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  getDataEntryPlatformByTab,
  resolveNavPlatforms,
} from '../config/dataEntryPlatforms.js';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', fullLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', fullLabel: 'Leads', icon: Users },
  { id: 'followups', label: 'Follow-ups', fullLabel: 'Follow-ups', icon: CalendarClock },
  { id: 'taxonomy', label: 'Taxonomy', fullLabel: 'Countries & Categories', icon: Globe },
  { id: 'system', label: 'Storage', fullLabel: 'Data & Storage', icon: Database },
];

export default function AppShell({
  activeTab,
  pageTitle,
  dataEntrySettings,
  onSelectTab,
  onOpenAddLead,
  onLockNow,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dataEntryOpen, setDataEntryOpen] = useState(false);
  const dropdownRef = useRef(null);

  const navPlatforms = resolveNavPlatforms(dataEntrySettings);
  const activeItem =
    NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];
  const activePlatform = getDataEntryPlatformByTab(activeTab, dataEntrySettings);

  useEffect(() => {
    if (!dataEntryOpen) return undefined;
    const handleOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDataEntryOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setDataEntryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [dataEntryOpen]);

  const handleNavClick = (tabId) => {
    if (!tabId) return;
    onSelectTab(tabId);
    setDrawerOpen(false);
    setDataEntryOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-zinc-900 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-white border-r border-zinc-200 sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-zinc-200">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-md bg-[#FE9A00] text-zinc-950 font-display font-bold text-sm flex items-center justify-center shrink-0"
          >
            A
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0">
            AKorix CRM
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (activeTab === 'lead-details' && item.id === 'leads');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#FFF6E5] text-zinc-950'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#CC7A00]' : 'text-zinc-500'
                  }`}
                />
                <span>{item.fullLabel}</span>
              </button>
            );
          })}

          {navPlatforms.length > 0 && (
            <div className="pt-4 mt-4 border-t border-zinc-200 space-y-1">
              <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Data Entry
              </p>
              {navPlatforms.map((platform) => {
                const Icon = platform.icon;
                const isActive = Boolean(platform.tabId && activeTab === platform.tabId);
                return (
                  <button
                    key={platform.id}
                    type="button"
                    disabled={!platform.isImplemented}
                    onClick={() => handleNavClick(platform.tabId)}
                    title={
                      platform.isImplemented
                        ? platform.label
                        : `${platform.label} (form coming soon)`
                    }
                    className={`w-full flex items-center gap-3 px-3.5 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                      isActive
                        ? 'bg-[#FFF6E5] text-zinc-950'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#CC7A00]' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{platform.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-4 mt-4 border-t border-zinc-200 space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Settings
            </p>
            <button
              type="button"
              onClick={() => handleNavClick('data-entry-settings')}
              className={`w-full flex items-center gap-3 px-3.5 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'data-entry-settings'
                  ? 'bg-[#FFF6E5] text-zinc-950'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              <Settings
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'data-entry-settings'
                    ? 'text-[#CC7A00]'
                    : 'text-zinc-500'
                }`}
              />
              <span>Data Entry Settings</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('application-security')}
              className={`w-full flex items-center gap-3 px-3.5 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'application-security'
                  ? 'bg-[#FFF6E5] text-zinc-950'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  activeTab === 'application-security'
                    ? 'text-[#CC7A00]'
                    : 'text-zinc-500'
                }`}
              />
              <span>Application Security</span>
            </button>
          </div>
        </nav>

        <div className="px-4 py-3.5 border-t border-zinc-200 space-y-2.5">
          {onLockNow && (
            <button
              type="button"
              onClick={onLockNow}
              className="w-full flex items-center justify-center gap-2 min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock CRM</span>
            </button>
          )}
          <div className="text-xs text-zinc-500 space-y-0.5 px-1">
            <p className="font-medium text-zinc-800">AKorix Digital Solutions</p>
            <p>Local JSON Storage</p>
          </div>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-zinc-200 shadow-xl">
            <div className="px-4 h-14 flex items-center justify-between border-b border-zinc-200">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-md bg-[#FE9A00] text-zinc-950 font-display font-bold text-sm flex items-center justify-center shrink-0"
                >
                  A
                </span>
                <span className="font-display text-base font-bold text-zinc-900 whitespace-nowrap">
                  AKorix CRM
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Mobile drawer navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTab === item.id ||
                  (activeTab === 'lead-details' && item.id === 'leads');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#FFF6E5] text-zinc-950'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#CC7A00]' : 'text-zinc-500'
                      }`}
                    />
                    <span>{item.fullLabel}</span>
                  </button>
                );
              })}

              {navPlatforms.length > 0 && (
                <div className="pt-3 mt-3 border-t border-zinc-200 space-y-1">
                  <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Data Entry
                  </p>
                  {navPlatforms.map((platform) => {
                    const Icon = platform.icon;
                    const isActive = Boolean(platform.tabId && activeTab === platform.tabId);
                    return (
                      <button
                        key={platform.id}
                        type="button"
                        disabled={!platform.isImplemented}
                        onClick={() => handleNavClick(platform.tabId)}
                        className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                          isActive
                            ? 'bg-[#FFF6E5] text-zinc-950'
                            : 'text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#CC7A00]' : 'text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{platform.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 mt-3 border-t border-zinc-200 space-y-1">
                <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Settings
                </p>
                <button
                  type="button"
                  onClick={() => handleNavClick('data-entry-settings')}
                  className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'data-entry-settings'
                      ? 'bg-[#FFF6E5] text-zinc-950'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  <Settings
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'data-entry-settings'
                        ? 'text-[#CC7A00]'
                        : 'text-zinc-500'
                    }`}
                  />
                  <span>Data Entry Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavClick('application-security')}
                  className={`w-full flex items-center gap-3 px-3.5 min-h-[46px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'application-security'
                      ? 'bg-[#FFF6E5] text-zinc-950'
                      : 'text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === 'application-security'
                        ? 'text-[#CC7A00]'
                        : 'text-zinc-500'
                    }`}
                  />
                  <span>Application Security</span>
                </button>
              </div>
            </nav>
            <div className="px-4 py-3.5 border-t border-zinc-200 space-y-2.5 text-xs text-zinc-500">
              {onLockNow && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onLockNow();
                  }}
                  className="w-full flex items-center justify-center gap-2 min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock CRM</span>
                </button>
              )}
              <div className="px-1">
                <p className="font-medium text-zinc-800">AKorix Digital Solutions</p>
                <p className="mt-0.5">backend/data/ · JSON Storage</p>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-zinc-200 px-3.5 sm:px-5 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base lg:text-lg font-semibold text-zinc-900 truncate">
              {pageTitle || activePlatform?.label || activeItem.fullLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Settings-driven Header Data Entry Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={dataEntryOpen}
                onClick={() => setDataEntryOpen((open) => !open)}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] lg:min-h-[38px] rounded-lg border text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activePlatform || dataEntryOpen
                    ? 'border-[#FE9A00] bg-[#FFF6E5] text-zinc-950'
                    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                }`}
              >
                <FilePlus2
                  className={`w-4 h-4 shrink-0 ${
                    activePlatform || dataEntryOpen ? 'text-[#CC7A00]' : 'text-zinc-500'
                  }`}
                />
                <span className="hidden sm:inline">Data Entry</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    dataEntryOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {dataEntryOpen && (
                <div
                  role="menu"
                  aria-label="Data Entry platforms"
                  className="absolute right-0 mt-2 w-64 bg-white border border-zinc-200 rounded-xl shadow-lg py-1.5 z-50"
                >
                  <p className="px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Research Platforms
                  </p>
                  {navPlatforms.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-zinc-500">
                      No platforms enabled for dropdown.
                    </p>
                  ) : (
                    navPlatforms.map((platform) => {
                      const Icon = platform.icon;
                      const isSelected = Boolean(
                        platform.tabId && activeTab === platform.tabId
                      );
                      return (
                        <button
                          key={platform.id}
                          type="button"
                          role="menuitem"
                          disabled={!platform.isImplemented}
                          onClick={() => handleNavClick(platform.tabId)}
                          className={`w-full px-3.5 py-2.5 flex items-start gap-3 text-left transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                            isSelected
                              ? 'bg-[#FFF6E5] text-zinc-950'
                              : 'hover:bg-zinc-50 text-zinc-800'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isSelected ? 'text-[#CC7A00]' : 'text-zinc-500'
                            }`}
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium leading-tight">
                              {platform.label}
                            </span>
                            <span className="block text-xs text-zinc-500 mt-0.5 leading-snug">
                              {platform.isImplemented
                                ? platform.description
                                : 'Configuration ready · Form coming soon'}
                            </span>
                          </span>
                        </button>
                      );
                    })
                  )}
                  <div className="mt-1 pt-1 border-t border-zinc-100">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNavClick('data-entry-settings')}
                      className="w-full px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Manage Data Entry Settings</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenAddLead}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[40px] lg:min-h-[38px] rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Add Lead</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 py-4 pb-24 sm:px-5 sm:py-6 lg:px-8 lg:py-8 lg:pb-12 min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile thumb-zone bottom navigation (56px + 64px = 120px total sticky < 15% of mobile viewport) */}
      <nav
        aria-label="Mobile quick tabs"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-t border-zinc-200 grid grid-cols-5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id ||
            (activeTab === 'lead-details' && item.id === 'leads');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                isActive ? 'text-[#CC7A00]' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium leading-none truncate max-w-full px-1">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
