import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, RotateCcw, Save } from 'lucide-react';
import { getApiErrorMessage, leadsApi } from '../services/api.js';
import {
  applyPlatformDefaults,
  buildConfigLookup,
} from '../utils/dataEntryConfig.js';
import FormSection from './FormSection.jsx';
import MultiSelectChips from './MultiSelectChips.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import DuplicateWarningDialog from './DuplicateWarningDialog.jsx';
import CountrySelectDropdown from './CountrySelectDropdown.jsx';
import GoogleMapsDuplicatePanel from './GoogleMapsDuplicatePanel.jsx';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20';
const ERROR_INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 rounded-lg border border-rose-400 bg-rose-50/30 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200';
const TEXTAREA_CLASS =
  'w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20';
const ERROR_TEXTAREA_CLASS =
  'w-full px-3.5 py-2.5 rounded-lg border border-rose-400 bg-rose-50/30 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200';

function isValidOptionalUrl(value) {
  const cleaned = String(value || '').trim();
  if (!cleaned) return true;
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname.includes('.') || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

export default function DynamicDataEntryForm({
  platformId,
  leadSource,
  subtitle,
  fallbackSections,
  fallbackFields,
  createBaseForm,
  buildPayload,
  countries = [],
  categories = [],
  countryCatalog = [],
  platformConfig = null,
  googleMapsMode = false,
  onViewExistingLead,
  onUseExistingLead,
  onSaved,
  onCancel,
}) {
  const configLookup = useMemo(
    () => buildConfigLookup(platformConfig, fallbackSections, fallbackFields),
    [platformConfig, fallbackSections, fallbackFields]
  );

  const buildInitialState = () => applyPlatformDefaults(createBaseForm(), platformConfig);

  const [form, setForm] = useState(buildInitialState);
  const [openSections, setOpenSections] = useState(() => {
    const map = {};
    for (const s of fallbackSections) map[s.id] = true;
    return map;
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [duplicates, setDuplicates] = useState([]);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState('save');

  // Google Maps inline pre-entry duplicate detection state (only active when googleMapsMode=true)
  const checkTokenRef = useRef(0);
  const [gmDupState, setGmDupState] = useState({
    checking: false,
    checked: false,
    error: '',
    exactMatch: [],
    possibleMatches: [],
    overrideConfirmed: false,
    overrideReason: '',
  });

  // Re-apply configured defaults when user has not edited the form yet
  const isDirty = useMemo(() => {
    const initial = applyPlatformDefaults(createBaseForm(), platformConfig);
    return Object.keys(initial).some((key) => {
      if (Array.isArray(initial[key])) {
        return (form[key] || []).length > 0;
      }
      return form[key] !== initial[key];
    });
  }, [form, createBaseForm, platformConfig]);

  useEffect(() => {
    if (!isDirty) {
      setForm(applyPlatformDefaults(createBaseForm(), platformConfig));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platformConfig?.updatedAt]);

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const resetGmDupState = () => {
    checkTokenRef.current += 1;
    setGmDupState({
      checking: false,
      checked: false,
      error: '',
      exactMatch: [],
      possibleMatches: [],
      overrideConfirmed: false,
      overrideReason: '',
    });
  };

  // Core 3 fields required before Google Maps pre-entry duplicate check triggers
  const gmBusinessName = String(form.businessName || '').trim();
  const gmCountry = String(form.country || '').trim();
  const gmCountryISO2 = String(form.countryISO2 || '').trim();
  const gmCity = String(form.city || '').trim();
  const gmPhone = String(form.phone || '').trim();
  const gmWebsite = String(form.website || '').trim();
  const gmPlaceId = String(form.placeId || '').trim();
  const gmSourceUrl = String(form.sourceUrl || '').trim();
  const gmDupReady = Boolean(googleMapsMode && gmBusinessName && gmCountry && gmCity);

  // Debounced (600ms) pre-entry duplicate check strictly for Google Maps Data Entry
  useEffect(() => {
    if (!googleMapsMode) return undefined;

    if (!gmDupReady) {
      checkTokenRef.current += 1;
      setGmDupState({
        checking: false,
        checked: false,
        error: '',
        exactMatch: [],
        possibleMatches: [],
        overrideConfirmed: false,
        overrideReason: '',
      });
      return undefined;
    }

    const token = checkTokenRef.current + 1;
    checkTokenRef.current = token;

    setGmDupState((prev) => ({
      ...prev,
      checking: true,
      error: '',
      overrideConfirmed: false,
    }));

    const timer = setTimeout(async () => {
      try {
        const res = await leadsApi.checkDuplicates({
          businessName: gmBusinessName,
          country: gmCountry,
          countryISO2: gmCountryISO2,
          city: gmCity,
          phone: gmPhone,
          website: gmWebsite,
          googleMapsPlaceId: gmPlaceId,
          googleMapsUrl: gmSourceUrl,
          sourceUrl: gmSourceUrl,
        });
        if (checkTokenRef.current !== token) return;
        setGmDupState((prev) => ({
          ...prev,
          checking: false,
          checked: true,
          error: '',
          exactMatch: Array.isArray(res.exactMatch) ? res.exactMatch : [],
          possibleMatches: Array.isArray(res.possibleMatches) ? res.possibleMatches : [],
          overrideConfirmed: false,
        }));
      } catch (err) {
        if (checkTokenRef.current !== token) return;
        setGmDupState((prev) => ({
          ...prev,
          checking: false,
          checked: false,
          error: getApiErrorMessage(err),
        }));
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [
    googleMapsMode,
    gmDupReady,
    gmBusinessName,
    gmCountry,
    gmCountryISO2,
    gmCity,
    gmPhone,
    gmWebsite,
    gmPlaceId,
    gmSourceUrl,
  ]);

  const toggleSection = (key) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const orderedSections = useMemo(() => {
    const list = configLookup.orderedSections
      .map((sec) => {
        const fb = fallbackSections.find((s) => s.id === sec.id);
        return fb ? configLookup.getSection(sec.id, fb) : null;
      })
      .filter(Boolean);
    return list.filter((s) => s.visible).sort((a, b) => a.order - b.order);
  }, [configLookup, fallbackSections]);

  const getSectionFields = (sectionId) => {
    const base = fallbackFields.filter((f) => f.sectionId === sectionId);
    return configLookup.getOrderedVisibleFields(sectionId, base);
  };

  const validateClient = () => {
    const errors = {};
    const fieldSectionMap = {};

    for (const fb of fallbackFields) {
      const cfg = configLookup.getField(fb.key, fb);
      fieldSectionMap[fb.key] = cfg.sectionId;
      const val = form[fb.key];

      // Enforce required (core protected required always enforced even if hidden in malformed config)
      const isRequired = Boolean(fb.protectedRequired || (cfg.visible && cfg.required));
      if (isRequired) {
        if (Array.isArray(val) ? val.length === 0 : !String(val ?? '').trim()) {
          errors[fb.key] = `${cfg.label} is required.`;
          continue;
        }
      }

      if (!val || Array.isArray(val)) continue;
      const str = String(val).trim();
      if (!str) continue;

      if (fb.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
        errors[fb.key] = 'Enter a valid email address.';
      } else if (fb.type === 'url' && !isValidOptionalUrl(str)) {
        errors[fb.key] = `Enter a valid http/https ${cfg.label}.`;
      } else if (fb.type === 'number') {
        const num = Number(str);
        if (!Number.isFinite(num)) {
          errors[fb.key] = `${cfg.label} must be a valid number.`;
        } else if (fb.min !== undefined && num < fb.min) {
          errors[fb.key] = `${cfg.label} must be at least ${fb.min}.`;
        } else if (fb.max !== undefined && num > fb.max) {
          errors[fb.key] = `${cfg.label} must be at most ${fb.max}.`;
        }
      }
    }

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setOpenSections((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(errors)) {
          if (fieldSectionMap[key]) next[fieldSectionMap[key]] = true;
        }
        return next;
      });
    }

    return Object.keys(errors).length === 0;
  };

  const scrollToGoogleMapsDupPanel = () => {
    setOpenSections((prev) => ({ ...prev, business: true }));
    setTimeout(() => {
      const el = document.getElementById('google-maps-duplicate-panel');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 50);
  };

  const executeSave = async (mode, allowDuplicate = false, overrideReason = '') => {
    setSubmitting(true);
    setBanner(null);
    try {
      const payload = buildPayload(form, allowDuplicate);
      // Enforce platform identity immutability client-side as well
      payload.sourcePlatform = platformId;
      payload.source = leadSource;
      if (googleMapsMode) {
        delete payload.serialNumber;
        if (allowDuplicate) {
          payload.duplicateOverrideReason = String(overrideReason || '').trim();
        }
      }

      const res = await leadsApi.create(payload);
      setDuplicateOpen(false);
      setDuplicates([]);
      if (googleMapsMode) {
        resetGmDupState();
      }

      const autoNotes = [];
      if (res.autoCreated?.country) autoNotes.push(`country "${res.autoCreated.country.name}"`);
      if (res.autoCreated?.category) {
        autoNotes.push(`category "${res.autoCreated.category.name}"`);
      }

      const serialTag =
        googleMapsMode && res.data?.serialNumber ? ` [${res.data.serialNumber}]` : '';
      const savedMessage =
        autoNotes.length > 0
          ? `${leadSource} lead "${res.data.businessName}"${serialTag} saved and auto-registered ${autoNotes.join(' & ')}.`
          : `${leadSource} lead "${res.data.businessName}"${serialTag} saved.`;

      if (mode === 'another') {
        setForm(buildInitialState());
        setFieldErrors({});
        setBanner({ type: 'success', text: `${savedMessage} Ready for next entry.` });
        await onSaved?.(res.data, { keepOpen: true, message: savedMessage });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setForm(buildInitialState());
        setFieldErrors({});
        await onSaved?.(res.data, { keepOpen: false, message: savedMessage });
      }
    } catch (err) {
      const errCode = err?.response?.data?.error?.code;
      const errDetails = err?.response?.data?.error?.details;
      const matched = errDetails?.duplicates;
      if (googleMapsMode && errCode === 'DUPLICATE_LEAD') {
        setGmDupState((prev) => ({
          ...prev,
          checking: false,
          checked: true,
          error: '',
          exactMatch: Array.isArray(errDetails?.exactMatch) ? errDetails.exactMatch : [],
          possibleMatches: Array.isArray(errDetails?.possibleMatches)
            ? errDetails.possibleMatches
            : [],
          overrideConfirmed: false,
        }));
        setBanner({
          type: 'error',
          text: 'Duplicate lead detected. Review the inline warning panel above or confirm "Continue Anyway" before saving.',
        });
        scrollToGoogleMapsDupPanel();
      } else if (errCode === 'DUPLICATE_LEAD' && Array.isArray(matched) && matched.length > 0) {
        setDuplicates(matched);
        setPendingMode(mode);
        setDuplicateOpen(true);
      } else {
        setBanner({ type: 'error', text: getApiErrorMessage(err) });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (mode = 'save') => {
    if (submitting) return;
    setBanner(null);

    if (!validateClient()) {
      setBanner({
        type: 'error',
        text: 'Please fix the highlighted fields before saving.',
      });
      return;
    }

    if (googleMapsMode) {
      if (gmDupState.overrideConfirmed) {
        await executeSave(mode, true, gmDupState.overrideReason);
        return;
      }

      setSubmitting(true);
      try {
        const dupCheck = await leadsApi.checkDuplicates({
          businessName: gmBusinessName,
          country: gmCountry,
          countryISO2: gmCountryISO2,
          city: gmCity,
          phone: gmPhone,
          website: gmWebsite,
          googleMapsPlaceId: gmPlaceId,
          googleMapsUrl: gmSourceUrl,
          sourceUrl: gmSourceUrl,
        });

        if (dupCheck.duplicateFound) {
          setGmDupState((prev) => ({
            ...prev,
            checking: false,
            checked: true,
            error: '',
            exactMatch: Array.isArray(dupCheck.exactMatch) ? dupCheck.exactMatch : [],
            possibleMatches: Array.isArray(dupCheck.possibleMatches)
              ? dupCheck.possibleMatches
              : [],
            overrideConfirmed: false,
          }));
          setBanner({
            type: 'error',
            text: 'Existing match found. Review the matches in Business Information or click "Continue Anyway" and confirm to save intentionally.',
          });
          setSubmitting(false);
          scrollToGoogleMapsDupPanel();
          return;
        }
      } catch {
        // Proceed to authoritative backend validation & duplicate check on POST /api/leads
      }

      await executeSave(mode, false, '');
      return;
    }

    setSubmitting(true);
    try {
      const dupCheck = await leadsApi.checkDuplicate({
        sourceUrl: String(form.sourceUrl || '').trim(),
        facebookUrl: String(form.facebookUrl || form.sourceUrl || '').trim(),
        businessName: String(form.businessName || '').trim(),
        website: String(form.website || '').trim(),
        phone: String(form.phone || '').trim(),
        whatsapp: String(form.whatsapp || '').trim(),
        email: String(form.email || '').trim(),
      });

      if (dupCheck.hasDuplicates && Array.isArray(dupCheck.duplicates)) {
        setDuplicates(dupCheck.duplicates);
        setPendingMode(mode);
        setDuplicateOpen(true);
        setSubmitting(false);
        return;
      }
    } catch {
      // Proceed to server validation/duplicate check if pre-check fails
    }

    await executeSave(mode, false);
  };

  const handleResetRequest = () => {
    if (isDirty) {
      setResetConfirmOpen(true);
    } else {
      setForm(buildInitialState());
      setFieldErrors({});
      setBanner(null);
      if (googleMapsMode) resetGmDupState();
    }
  };

  const confirmReset = () => {
    setForm(buildInitialState());
    setFieldErrors({});
    setBanner(null);
    setResetConfirmOpen(false);
    if (googleMapsMode) resetGmDupState();
  };

  const renderField = (fieldMeta) => {
    const fb = fallbackFields.find((item) => item.key === fieldMeta.key);
    if (!fb) return null;
    const error = fieldErrors[fieldMeta.key];
    const spanClass =
      fb.span === 2 ? 'sm:col-span-2' : fb.span === 3 ? 'sm:col-span-2 lg:col-span-3' : '';

    if (fb.type === 'multiselect') {
      const selected = Array.isArray(form[fb.key]) ? form[fb.key] : [];
      return (
        <div key={fb.key} className={`space-y-2 ${spanClass || 'sm:col-span-2'}`}>
          <p className="text-sm font-medium text-zinc-700">
            {fieldMeta.label}{' '}
            {fieldMeta.required && <span className="text-rose-600">*</span>}{' '}
            <span className="text-xs font-normal text-zinc-500">
              ({selected.length} selected)
            </span>
          </p>
          <MultiSelectChips
            label={fieldMeta.label}
            options={fb.options || []}
            selected={selected}
            onChange={(next) => setField(fb.key, next)}
          />
          {fieldMeta.helpText && (
            <span className="block text-xs text-zinc-500">{fieldMeta.helpText}</span>
          )}
          {error && <span className="block text-xs text-rose-600">{error}</span>}
        </div>
      );
    }

    if (googleMapsMode && fb.key === 'country') {
      return (
        <div key={fb.key} className={`space-y-1.5 text-sm ${spanClass}`}>
          <span className="block font-medium text-zinc-700">
            {fieldMeta.label} {fieldMeta.required && <span className="text-rose-600">*</span>}
          </span>
          <CountrySelectDropdown
            countries={countryCatalog}
            value={form.country ?? ''}
            selectedIso2={form.countryISO2 ?? ''}
            required={fieldMeta.required}
            error={error}
            placeholder="Search all countries (+code)..."
            onSelect={(selected) => {
              setForm((prev) => ({
                ...prev,
                country: selected ? selected.name : '',
                countryISO2: selected ? selected.iso2 : '',
                callingCode: selected ? selected.callingCode : '',
              }));
              if (fieldErrors.country) {
                setFieldErrors((prev) => {
                  const next = { ...prev };
                  delete next.country;
                  return next;
                });
              }
            }}
          />
          {fieldMeta.helpText && (
            <span className="block text-xs text-zinc-500">{fieldMeta.helpText}</span>
          )}
          {error && <span className="block text-xs text-rose-600">{error}</span>}
        </div>
      );
    }

    const listId =
      fb.datalist === 'countries'
        ? `${platformId}-country-list`
        : fb.datalist === 'categories'
          ? `${platformId}-category-list`
          : undefined;

    return (
      <label key={fb.key} className={`space-y-1.5 text-sm ${spanClass}`}>
        <span className="font-medium text-zinc-700">
          {fieldMeta.label} {fieldMeta.required && <span className="text-rose-600">*</span>}
        </span>

        {fb.type === 'select' ? (
          <select
            value={form[fb.key] ?? ''}
            onChange={(e) => setField(fb.key, e.target.value)}
            required={fieldMeta.required}
            className={error ? ERROR_INPUT_CLASS : INPUT_CLASS}
          >
            {(fb.options || []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : fb.type === 'textarea' ? (
          <textarea
            rows={fb.rows || 3}
            value={form[fb.key] ?? ''}
            onChange={(e) => setField(fb.key, e.target.value)}
            placeholder={fieldMeta.placeholder}
            required={fieldMeta.required}
            className={error ? ERROR_TEXTAREA_CLASS : TEXTAREA_CLASS}
          />
        ) : (
          <>
            <input
              type={fb.type || 'text'}
              list={listId}
              min={fb.min}
              max={fb.max}
              step={fb.step}
              required={fieldMeta.required}
              value={form[fb.key] ?? ''}
              onChange={(e) => setField(fb.key, e.target.value)}
              placeholder={fieldMeta.placeholder}
              className={error ? ERROR_INPUT_CLASS : INPUT_CLASS}
            />
            {fb.datalist === 'countries' && (
              <datalist id={listId}>
                {countries.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            )}
            {fb.datalist === 'categories' && (
              <datalist id={listId}>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name} />
                ))}
              </datalist>
            )}
          </>
        )}

        {fieldMeta.helpText && (
          <span className="block text-xs text-zinc-500">{fieldMeta.helpText}</span>
        )}
        {error && <span className="block text-xs text-rose-600">{error}</span>}
      </label>
    );
  };

  const disabledInSettings = platformConfig && platformConfig.enabled === false;

  return (
    <div className="space-y-4 lg:space-y-5">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-950 mb-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <p className="text-sm text-zinc-500">{subtitle}</p>
        </div>
        <p className="text-xs text-zinc-500 shrink-0">
          Fields marked <span className="text-rose-600 font-semibold">*</span> are required
        </p>
      </div>

      {disabledInSettings && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg border border-amber-200 bg-[#FFF6E5] text-sm text-zinc-900"
        >
          This platform is currently disabled in Data Entry Settings. Existing leads remain intact and protected.
        </div>
      )}

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-lg border text-sm ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit('save');
        }}
        className="space-y-4"
      >
        {orderedSections.map((section, idx) => {
          const fields = getSectionFields(section.id);
          const hasSectionError = fields.some((f) => Boolean(fieldErrors[f.key]));
          const stepLabel = `${String.fromCharCode(65 + idx)}.`;

          return (
            <FormSection
              key={section.id}
              stepLabel={stepLabel}
              title={section.label}
              description={section.description}
              open={openSections[section.id] !== false}
              onToggle={() => toggleSection(section.id)}
              hasError={hasSectionError}
            >
              <div className="space-y-4">
                {section.id === 'management' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-4 border-b border-zinc-100">
                    <label className="space-y-1.5 text-sm">
                      <span className="font-medium text-zinc-700">Lead Source</span>
                      <input
                        type="text"
                        readOnly
                        value={leadSource}
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-700"
                      />
                    </label>
                    {googleMapsMode && (
                      <label className="space-y-1.5 text-sm">
                        <span className="font-medium text-zinc-700">Lead Serial Number</span>
                        <input
                          type="text"
                          readOnly
                          value={
                            form.callingCode
                              ? `Auto (${form.callingCode.replace(/^\+/, '')}-#)`
                              : 'Auto-assigned on save'
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-500 font-mono"
                        />
                      </label>
                    )}
                    <label
                      className={`space-y-1.5 text-sm ${googleMapsMode ? '' : 'sm:col-span-2'}`}
                    >
                      <span className="font-medium text-zinc-700">Source URL</span>
                      <input
                        type="text"
                        readOnly
                        value={form.sourceUrl || `Mirrors ${leadSource} URL`}
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-500 truncate"
                      />
                    </label>
                  </div>
                )}

                {fields.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    All optional fields in this section are currently hidden in Data Entry Settings.
                  </p>
                ) : googleMapsMode && section.id === 'business' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {fields
                        .filter((f) =>
                          ['businessName', 'country', 'city', 'category', 'state'].includes(f.key)
                        )
                        .map(renderField)}
                    </div>
                    <GoogleMapsDuplicatePanel
                      ready={gmDupReady}
                      checking={gmDupState.checking}
                      checked={gmDupState.checked}
                      error={gmDupState.error}
                      exactMatch={gmDupState.exactMatch}
                      possibleMatches={gmDupState.possibleMatches}
                      overrideConfirmed={gmDupState.overrideConfirmed}
                      overrideReason={gmDupState.overrideReason}
                      onOverrideReasonChange={(val) =>
                        setGmDupState((prev) => ({ ...prev, overrideReason: val }))
                      }
                      onConfirmOverride={() =>
                        setGmDupState((prev) => ({ ...prev, overrideConfirmed: true }))
                      }
                      onClearOverride={() =>
                        setGmDupState((prev) => ({ ...prev, overrideConfirmed: false }))
                      }
                      onViewExisting={onViewExistingLead}
                      onUseExisting={onUseExistingLead}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {fields
                        .filter(
                          (f) =>
                            !['businessName', 'country', 'city', 'category', 'state'].includes(
                              f.key
                            )
                        )
                        .map(renderField)}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {fields.map(renderField)}
                  </div>
                )}
              </div>
            </FormSection>
          );
        })}

        {/* Form actions bar */}
        <div className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-[44px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleResetRequest}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Form</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit('another')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-lg border border-[#FE9A00] bg-[#FFF6E5] text-sm font-semibold text-zinc-950 hover:bg-[#FEECC8] disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save & Add Another</span>
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{submitting ? 'Saving...' : 'Save Lead'}</span>
            </button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={resetConfirmOpen}
        title={`Reset ${leadSource} Form`}
        message="You have unsaved research details. Clearing the form will discard everything entered so far."
        confirmLabel="Reset Form"
        cancelLabel="Keep Editing"
        danger
        onConfirm={confirmReset}
        onCancel={() => setResetConfirmOpen(false)}
      />

      {!googleMapsMode && (
        <DuplicateWarningDialog
          open={duplicateOpen}
          duplicates={duplicates}
          busy={submitting}
          onCancel={() => setDuplicateOpen(false)}
          onProceed={() => executeSave(pendingMode, true)}
        />
      )}
    </div>
  );
}
