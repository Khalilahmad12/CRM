import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  dataEntrySettingsApi,
  getApiErrorMessage,
} from '../services/api.js';
import {
  LEAD_PRIORITIES,
  LEAD_STATUSES,
} from '../utils/constants.js';
import { getPlatformIcon } from '../config/dataEntryPlatforms.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

const INPUT_CLASS =
  'w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20';
const COMPACT_INPUT_CLASS =
  'w-full min-h-[38px] px-2.5 rounded-lg border border-zinc-300 bg-white text-xs sm:text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20';

function clonePlatform(platform) {
  return platform ? JSON.parse(JSON.stringify(platform)) : null;
}

export default function DataEntrySettingsPage({
  settings,
  onSettingsChanged,
}) {
  const platforms = useMemo(
    () =>
      Array.isArray(settings?.platforms)
        ? [...settings.platforms].sort((a, b) => (a.order || 99) - (b.order || 99))
        : [],
    [settings]
  );
  const templates = Array.isArray(settings?.templates) ? settings.templates : [];

  const [selectedId, setSelectedId] = useState(platforms[0]?.id || 'google_maps');
  const [draft, setDraft] = useState(() => clonePlatform(platforms[0] || null));
  const [activeEditorTab, setActiveEditorTab] = useState('general');
  const [fieldSectionFilter, setFieldSectionFilter] = useState('all');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null); // null | 'all' | platformId
  const [pendingSwitchId, setPendingSwitchId] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newPlatform, setNewPlatform] = useState({
    templateKey: 'linkedin',
    id: 'linkedin',
    name: 'LinkedIn Data Entry',
    shortName: 'LinkedIn',
    description: 'Manual research from LinkedIn company and decision maker profiles',
    leadSource: 'LinkedIn',
    icon: 'linkedin',
    enabled: false,
    showInDropdown: false,
  });

  // Sync draft when server settings change or selectedId switches
  const serverSelected = useMemo(
    () => platforms.find((p) => p.id === selectedId) || platforms[0] || null,
    [platforms, selectedId]
  );

  useEffect(() => {
    if (serverSelected && (!draft || draft.id !== serverSelected.id)) {
      setSelectedId(serverSelected.id);
      setDraft(clonePlatform(serverSelected));
    }
  }, [serverSelected, draft]);

  const isDirty = useMemo(() => {
    if (!draft || !serverSelected) return false;
    return JSON.stringify(draft) !== JSON.stringify(serverSelected);
  }, [draft, serverSelected]);

  // Browser tab unload guard when unsaved changes exist
  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const requestSelectPlatform = (id) => {
    if (id === selectedId) return;
    if (isDirty) {
      setPendingSwitchId(id);
      return;
    }
    const next = platforms.find((p) => p.id === id);
    if (next) {
      setSelectedId(id);
      setDraft(clonePlatform(next));
      setFieldSectionFilter('all');
      setFeedback(null);
    }
  };

  const confirmSwitchPlatform = () => {
    const next = platforms.find((p) => p.id === pendingSwitchId);
    if (next) {
      setSelectedId(next.id);
      setDraft(clonePlatform(next));
      setFieldSectionFilter('all');
    }
    setPendingSwitchId('');
  };

  const handleToggleEnabled = async (platform) => {
    setBusy(true);
    setFeedback(null);
    try {
      const nextEnabled = !platform.enabled;
      const res = await dataEntrySettingsApi.setPlatformStatus(platform.id, nextEnabled);
      await onSettingsChanged(res.settings);
      if (draft?.id === platform.id) {
        setDraft((prev) => (prev ? { ...prev, enabled: nextEnabled } : prev));
      }
      setFeedback({
        type: 'success',
        text: `${platform.name} ${nextEnabled ? 'enabled' : 'disabled'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleMovePlatform = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= platforms.length) return;
    const reordered = [...platforms];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setBusy(true);
    setFeedback(null);
    try {
      const res = await dataEntrySettingsApi.reorderPlatforms(reordered.map((p) => p.id));
      await onSettingsChanged(res.data);
      const refreshed = res.data?.platforms?.find((p) => p.id === selectedId);
      if (refreshed && !isDirty) {
        setDraft(clonePlatform(refreshed));
      }
      setFeedback({ type: 'success', text: 'Navigation order updated.' });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await dataEntrySettingsApi.updatePlatform(draft.id, {
        name: draft.name,
        shortName: draft.shortName,
        description: draft.description,
        enabled: draft.enabled,
        showInDropdown: draft.showInDropdown,
        defaults: draft.defaults,
        sections: draft.sections,
        fields: draft.fields,
      });
      await onSettingsChanged(res.settings);
      setDraft(clonePlatform(res.data));
      setFeedback({
        type: 'success',
        text: `Saved Data Entry settings for "${res.data.name}". Changes apply immediately to the dropdown and forms.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const targetId = restoreTarget === 'all' ? '' : restoreTarget;
      const res = await dataEntrySettingsApi.restoreDefaults(targetId);
      await onSettingsChanged(res.data);
      const nextPlatform =
        res.data?.platforms?.find((p) => p.id === selectedId) || res.data?.platforms?.[0];
      if (nextPlatform) {
        setSelectedId(nextPlatform.id);
        setDraft(clonePlatform(nextPlatform));
      }
      setRestoreTarget(null);
      setFeedback({
        type: 'success',
        text: targetId
          ? `Restored default configuration for ${nextPlatform?.name || targetId}.`
          : 'Restored all Data Entry settings to defaults.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleSelectTemplate = (templateKey) => {
    if (templateKey === 'custom') {
      setNewPlatform({
        templateKey: 'custom',
        id: '',
        name: '',
        shortName: '',
        description: '',
        leadSource: '',
        icon: 'file',
        enabled: false,
        showInDropdown: false,
      });
      return;
    }
    const tpl = templates.find((t) => t.templateKey === templateKey);
    if (!tpl) return;
    setNewPlatform({
      templateKey: tpl.templateKey,
      id: tpl.id,
      name: tpl.name,
      shortName: tpl.shortName,
      description: tpl.description,
      leadSource: tpl.leadSource,
      icon: tpl.icon,
      enabled: false,
      showInDropdown: false,
    });
  };

  const handleCreatePlatform = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await dataEntrySettingsApi.addPlatform(newPlatform);
      await onSettingsChanged(res.settings);
      setAddModalOpen(false);
      setSelectedId(res.data.id);
      setDraft(clonePlatform(res.data));
      setFeedback({
        type: 'success',
        text: `Added platform configuration "${res.data.name}". No fake leads were created.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const updateSection = (sectionId, patch) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId
          ? {
              ...s,
              ...patch,
              visible: s.protectedVisible ? true : patch.visible !== undefined ? patch.visible : s.visible,
            }
          : s
      ),
    }));
  };

  const moveSection = (index, delta) => {
    setDraft((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.sections.length) return prev;
      const list = [...prev.sections].sort((a, b) => a.order - b.order);
      const [moved] = list.splice(index, 1);
      list.splice(target, 0, moved);
      return {
        ...prev,
        sections: list.map((s, i) => ({ ...s, order: i + 1 })),
      };
    });
  };

  const updateField = (fieldKey, patch) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => {
        if (f.key !== fieldKey) return f;
        const locked = Boolean(f.protectedRequired);
        return {
          ...f,
          ...patch,
          visible: locked ? true : patch.visible !== undefined ? patch.visible : f.visible,
          required: locked ? true : patch.required !== undefined ? patch.required : f.required,
        };
      }),
    }));
  };

  const moveFieldInSection = (sectionId, fieldKey, delta) => {
    setDraft((prev) => {
      const secFields = prev.fields
        .filter((f) => f.sectionId === sectionId)
        .sort((a, b) => a.order - b.order);
      const idx = secFields.findIndex((f) => f.key === fieldKey);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= secFields.length) return prev;
      const [moved] = secFields.splice(idx, 1);
      secFields.splice(target, 0, moved);
      const reordered = secFields.map((f, i) => ({ ...f, order: i + 1 }));
      const reorderedMap = new Map(reordered.map((f) => [f.key, f]));
      return {
        ...prev,
        fields: prev.fields.map((f) => reorderedMap.get(f.key) || f),
      };
    });
  };

  const orderedSections = useMemo(
    () =>
      draft?.sections
        ? [...draft.sections].sort((a, b) => (a.order || 99) - (b.order || 99))
        : [],
    [draft]
  );

  const visibleSectionGroups = useMemo(() => {
    if (!draft) return [];
    const targetSections =
      fieldSectionFilter === 'all'
        ? orderedSections
        : orderedSections.filter((s) => s.id === fieldSectionFilter);
    return targetSections.map((sec) => ({
      section: sec,
      fields: draft.fields
        .filter((f) => f.sectionId === sec.id)
        .sort((a, b) => (a.order || 99) - (b.order || 99)),
    }));
  }, [draft, orderedSections, fieldSectionFilter]);

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl lg:text-2xl font-bold text-zinc-900">
            Data Entry Settings
          </h2>
          <p className="text-sm text-zinc-600 mt-0.5">
            Manage platforms, dropdown order, sections, labels, defaults, and optional field rules. Stored safely in{' '}
            <span className="font-mono text-xs">backend/data/settings/data-entry-settings.json</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Add Platform</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setRestoreTarget('all')}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restore Defaults</span>
          </button>
        </div>
      </div>

      {settings?.recovered && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg border border-amber-200 bg-[#FFF6E5] text-sm text-zinc-900"
        >
          Missing or invalid settings were automatically repaired with safe defaults.
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-lg border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isDirty && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl border border-[#FE9A00] bg-[#FFF6E5] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
        >
          <p className="text-sm font-medium text-zinc-900">
            You have unsaved configuration changes for <strong>{draft?.name}</strong>.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft(clonePlatform(serverSelected))}
              className="min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-xs font-semibold hover:bg-[#E58A00]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Platform Management List */}
        <section className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-zinc-900">
              Configured Platforms ({platforms.length})
            </h3>
            <span className="text-[11px] text-zinc-500">Order sets dropdown</span>
          </div>

          <div className="divide-y divide-zinc-200">
            {platforms.map((platform, idx) => {
              const Icon = getPlatformIcon(platform.icon);
              const isSelected = platform.id === selectedId;
              return (
                <div
                  key={platform.id}
                  className={`p-3.5 transition-colors ${
                    isSelected ? 'bg-[#FFF6E5]/70' : 'hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => requestSelectPlatform(platform.id)}
                      className="flex-1 min-w-0 flex items-start gap-2.5 text-left"
                    >
                      <Icon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          isSelected ? 'text-[#CC7A00]' : 'text-zinc-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 truncate">
                          {platform.name}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">
                          {platform.id} ·{' '}
                          {platform.isImplemented ? 'Form active' : 'Template only'} ·{' '}
                          {platform.showInDropdown ? 'In dropdown' : 'Hidden'}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => handleMovePlatform(idx, -1)}
                        aria-label={`Move ${platform.name} up`}
                        className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === platforms.length - 1}
                        onClick={() => handleMovePlatform(idx, 1)}
                        aria-label={`Move ${platform.name} down`}
                        className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 pl-6 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleEnabled(platform)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors ${
                        platform.enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100'
                      }`}
                    >
                      {platform.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      onClick={() => requestSelectPlatform(platform.id)}
                      className="text-xs font-medium text-[#CC7A00] hover:underline"
                    >
                      Configure
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Platform Configuration Editor */}
        {draft && (
          <section className="lg:col-span-8 bg-white border border-zinc-200 rounded-xl overflow-hidden">
            {/* Editor header */}
            <div className="px-4 sm:px-5 py-4 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-zinc-900 truncate">
                  {draft.name}
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Platform ID: <span className="font-mono">{draft.id}</span> · Lead Source:{' '}
                  <span className="font-medium text-zinc-700">{draft.defaults?.leadSource}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {draft.isBuiltIn && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRestoreTarget(draft.id)}
                    className="min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Reset Platform
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || !isDirty}
                  onClick={handleSaveDraft}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-xs font-semibold hover:bg-[#E58A00] disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busy ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>

            {/* Editor tabs */}
            <div className="px-4 sm:px-5 border-b border-zinc-200 flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'general', label: 'General & Defaults' },
                { id: 'sections', label: `Sections (${orderedSections.length})` },
                { id: 'fields', label: `Fields (${draft.fields.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveEditorTab(tab.id)}
                  className={`px-3.5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    activeEditorTab === tab.id
                      ? 'border-[#FE9A00] text-zinc-950'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4 sm:p-5">
              {/* TAB: General & Defaults */}
              {activeEditorTab === 'general' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5 text-sm">
                      <span className="font-medium text-zinc-700">Display Name</span>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5 text-sm">
                      <span className="font-medium text-zinc-700">Short Name</span>
                      <input
                        type="text"
                        value={draft.shortName}
                        onChange={(e) => setDraft((p) => ({ ...p, shortName: e.target.value }))}
                        className={INPUT_CLASS}
                      />
                    </label>
                    <label className="space-y-1.5 text-sm sm:col-span-2">
                      <span className="font-medium text-zinc-700">Description</span>
                      <input
                        type="text"
                        value={draft.description}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, description: e.target.value }))
                        }
                        className={INPUT_CLASS}
                      />
                    </label>
                  </div>

                  <div className="pt-4 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-zinc-200 cursor-pointer">
                      <div>
                        <p className="text-sm font-medium text-zinc-900">Platform Enabled</p>
                        <p className="text-xs text-zinc-500">
                          Allow this platform in CRM Data Entry
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.enabled)}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, enabled: e.target.checked }))
                        }
                        className="w-5 h-5 accent-[#FE9A00]"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-lg border border-zinc-200 cursor-pointer">
                      <div>
                        <p className="text-sm font-medium text-zinc-900">
                          Show in Header Dropdown
                        </p>
                        <p className="text-xs text-zinc-500">
                          Display under Data Entry navigation menu
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.showInDropdown)}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, showInDropdown: e.target.checked }))
                        }
                        className="w-5 h-5 accent-[#FE9A00]"
                      />
                    </label>
                  </div>

                  <div className="pt-4 border-t border-zinc-200 space-y-3">
                    <div>
                      <h4 className="text-sm font-semibold text-zinc-900">
                        Default Values
                      </h4>
                      <p className="text-xs text-zinc-500">
                        Platform identity fields are locked to protect lead data integrity.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium text-zinc-700 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 text-zinc-400" />
                          Source Platform
                        </span>
                        <input
                          type="text"
                          readOnly
                          value={draft.defaults?.sourcePlatform || draft.id}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-200 bg-zinc-50 text-sm font-mono text-zinc-600"
                        />
                      </label>

                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium text-zinc-700 inline-flex items-center gap-1">
                          {draft.isBuiltIn && <Lock className="w-3 h-3 text-zinc-400" />}
                          Lead Source
                        </span>
                        <input
                          type="text"
                          readOnly={draft.isBuiltIn}
                          value={draft.defaults?.leadSource || ''}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              defaults: { ...p.defaults, leadSource: e.target.value },
                            }))
                          }
                          className={
                            draft.isBuiltIn
                              ? 'w-full min-h-[42px] px-3 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-600'
                              : INPUT_CLASS
                          }
                        />
                      </label>

                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium text-zinc-700">Default Lead Status</span>
                        <select
                          value={draft.defaults?.status || 'New Lead'}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              defaults: { ...p.defaults, status: e.target.value },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          {LEAD_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium text-zinc-700">Default Priority</span>
                        <select
                          value={draft.defaults?.priority || 'Medium'}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              defaults: { ...p.defaults, priority: e.target.value },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          {LEAD_PRIORITIES.map((pr) => (
                            <option key={pr} value={pr}>
                              {pr}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1.5 text-sm sm:col-span-2">
                        <span className="font-medium text-zinc-700">Date Found Default</span>
                        <select
                          value={draft.defaults?.dateFoundMode || 'today'}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              defaults: { ...p.defaults, dateFoundMode: e.target.value },
                            }))
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="today">Current date (auto-filled)</option>
                          <option value="empty">Leave blank</option>
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: Sections */}
              {activeEditorTab === 'sections' && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-500">
                    Reorder, rename, or hide optional form sections. Hiding a section never deletes saved lead data.
                  </p>
                  <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
                    {orderedSections.map((sec, idx) => (
                      <div key={sec.id} className="p-3.5 sm:p-4 bg-white space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-mono text-zinc-400">
                              #{idx + 1}
                            </span>
                            <span className="text-xs font-mono text-zinc-500 truncate">
                              {sec.id}
                            </span>
                            {sec.protectedVisible && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#CC7A00]">
                                <Lock className="w-3 h-3" /> Core section
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSection(idx, -1)}
                              aria-label={`Move ${sec.label} up`}
                              className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedSections.length - 1}
                              onClick={() => moveSection(idx, 1)}
                              aria-label={`Move ${sec.label} down`}
                              className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={sec.protectedVisible}
                              onClick={() =>
                                updateSection(sec.id, { visible: !sec.visible })
                              }
                              aria-label={`${sec.visible ? 'Hide' : 'Show'} ${sec.label}`}
                              className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-md border text-xs font-medium disabled:opacity-50 ${
                                sec.visible
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-zinc-300 bg-zinc-50 text-zinc-600'
                              }`}
                            >
                              {sec.visible ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" /> Visible
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" /> Hidden
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="space-y-1 text-xs text-zinc-600">
                            <span>Display Label</span>
                            <input
                              type="text"
                              value={sec.label}
                              onChange={(e) =>
                                updateSection(sec.id, { label: e.target.value })
                              }
                              className={COMPACT_INPUT_CLASS}
                            />
                          </label>
                          <label className="space-y-1 text-xs text-zinc-600">
                            <span>Description</span>
                            <input
                              type="text"
                              value={sec.description || ''}
                              onChange={(e) =>
                                updateSection(sec.id, { description: e.target.value })
                              }
                              className={COMPACT_INPUT_CLASS}
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: Fields */}
              {activeEditorTab === 'fields' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <p className="text-xs text-zinc-500">
                      Core required fields cannot be hidden or made optional. Data keys remain fixed to preserve existing leads.
                    </p>
                    <select
                      aria-label="Filter fields by section"
                      value={fieldSectionFilter}
                      onChange={(e) => setFieldSectionFilter(e.target.value)}
                      className="min-h-[38px] px-3 rounded-lg border border-zinc-300 bg-white text-xs text-zinc-800 shrink-0"
                    >
                      <option value="all">All sections</option>
                      {orderedSections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-5">
                    {visibleSectionGroups.map(({ section, fields }) => (
                      <div key={section.id} className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                          {section.label} ({fields.length})
                        </h4>
                        <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
                          {fields.map((fld, idx) => (
                            <div
                              key={fld.key}
                              className={`p-3.5 space-y-3 ${
                                fld.visible ? 'bg-white' : 'bg-zinc-50/80'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-mono text-zinc-400">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-xs font-mono text-zinc-600 truncate">
                                    {fld.key}
                                  </span>
                                  {fld.protectedRequired && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#CC7A00]">
                                      <Lock className="w-3 h-3" /> Core required
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      moveFieldInSection(section.id, fld.key, -1)
                                    }
                                    aria-label={`Move ${fld.label} up`}
                                    className="min-h-[32px] min-w-[30px] flex items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-30"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === fields.length - 1}
                                    onClick={() =>
                                      moveFieldInSection(section.id, fld.key, 1)
                                    }
                                    aria-label={`Move ${fld.label} down`}
                                    className="min-h-[32px] min-w-[30px] flex items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-30"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={fld.protectedRequired}
                                    onClick={() =>
                                      updateField(fld.key, { visible: !fld.visible })
                                    }
                                    className={`min-h-[32px] px-2.5 rounded-md border text-xs font-medium disabled:opacity-50 ${
                                      fld.visible
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : 'border-zinc-300 bg-white text-zinc-600'
                                    }`}
                                  >
                                    {fld.visible ? 'Visible' : 'Hidden'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={fld.protectedRequired}
                                    onClick={() =>
                                      updateField(fld.key, { required: !fld.required })
                                    }
                                    className={`min-h-[32px] px-2.5 rounded-md border text-xs font-medium disabled:opacity-50 ${
                                      fld.required
                                        ? 'border-[#FE9A00] bg-[#FFF6E5] text-zinc-950'
                                        : 'border-zinc-300 bg-white text-zinc-600'
                                    }`}
                                  >
                                    {fld.required ? 'Required' : 'Optional'}
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                <label className="space-y-1 text-xs text-zinc-600">
                                  <span>Display Label</span>
                                  <input
                                    type="text"
                                    value={fld.label}
                                    onChange={(e) =>
                                      updateField(fld.key, { label: e.target.value })
                                    }
                                    className={COMPACT_INPUT_CLASS}
                                  />
                                </label>
                                <label className="space-y-1 text-xs text-zinc-600">
                                  <span>Placeholder</span>
                                  <input
                                    type="text"
                                    value={fld.placeholder || ''}
                                    onChange={(e) =>
                                      updateField(fld.key, { placeholder: e.target.value })
                                    }
                                    className={COMPACT_INPUT_CLASS}
                                  />
                                </label>
                                <label className="space-y-1 text-xs text-zinc-600 sm:col-span-2 lg:col-span-1">
                                  <span>Help Text</span>
                                  <input
                                    type="text"
                                    value={fld.helpText || ''}
                                    onChange={(e) =>
                                      updateField(fld.key, { helpText: e.target.value })
                                    }
                                    placeholder="Shown beneath field"
                                    className={COMPACT_INPUT_CLASS}
                                  />
                                </label>
                                {fld.supportsDefault && (
                                  <label className="space-y-1 text-xs text-zinc-600">
                                    <span>Default Value</span>
                                    <input
                                      type="text"
                                      value={fld.defaultValue || ''}
                                      onChange={(e) =>
                                        updateField(fld.key, {
                                          defaultValue: e.target.value,
                                        })
                                      }
                                      className={COMPACT_INPUT_CLASS}
                                    />
                                  </label>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Add Platform Modal */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-platform-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-zinc-950/50 backdrop-blur-[1px]"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-xl border border-zinc-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <h3
                id="add-platform-title"
                className="font-display text-base font-semibold text-zinc-900"
              >
                Add Platform Configuration
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close modal"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePlatform} className="p-5 space-y-4">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Template</span>
                <select
                  value={newPlatform.templateKey}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {templates.map((tpl) => (
                    <option key={tpl.templateKey} value={tpl.templateKey}>
                      {tpl.shortName} ({tpl.id})
                    </option>
                  ))}
                  <option value="custom">Custom Platform...</option>
                </select>
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Platform ID *</span>
                <input
                  type="text"
                  required
                  value={newPlatform.id}
                  onChange={(e) =>
                    setNewPlatform((p) => ({
                      ...p,
                      id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                    }))
                  }
                  placeholder="e.g. linkedin"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Display Name *</span>
                <input
                  type="text"
                  required
                  value={newPlatform.name}
                  onChange={(e) =>
                    setNewPlatform((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="e.g. LinkedIn Data Entry"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Lead Source Label</span>
                <input
                  type="text"
                  value={newPlatform.leadSource}
                  onChange={(e) =>
                    setNewPlatform((p) => ({ ...p, leadSource: e.target.value }))
                  }
                  placeholder="e.g. LinkedIn"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-zinc-700">Description</span>
                <input
                  type="text"
                  value={newPlatform.description}
                  onChange={(e) =>
                    setNewPlatform((p) => ({ ...p, description: e.target.value }))
                  }
                  className={INPUT_CLASS}
                />
              </label>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60"
                >
                  {busy ? 'Adding...' : 'Add Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title={restoreTarget === 'all' ? 'Restore All Defaults' : 'Reset Platform Defaults'}
        message={
          restoreTarget === 'all'
            ? 'Reset all Data Entry platform configurations, sections, labels, and field rules back to built-in defaults? Existing saved leads will not be affected.'
            : 'Reset this platform configuration back to built-in defaults? Existing saved leads will not be affected.'
        }
        confirmLabel="Restore Defaults"
        cancelLabel="Cancel"
        danger
        busy={busy}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingSwitchId)}
        title="Unsaved Configuration Changes"
        message="Switching platforms will discard your unsaved edits. Continue without saving?"
        confirmLabel="Discard Changes"
        cancelLabel="Stay Here"
        danger
        onConfirm={confirmSwitchPlatform}
        onCancel={() => setPendingSwitchId('')}
      />
    </div>
  );
}
