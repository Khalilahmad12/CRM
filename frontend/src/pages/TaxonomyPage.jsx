import { useMemo, useState } from 'react';
import { Check, Pencil, Search, Trash2, X } from 'lucide-react';
import {
  categoriesApi,
  countriesApi,
  getApiErrorMessage,
} from '../services/api.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

export default function TaxonomyPage({ countries, categories, onChanged }) {
  const [countrySearch, setCountrySearch] = useState('');
  const [categorySearch, setCategorySearch] = useState('');

  const [countryName, setCountryName] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [categoryDescription, setCategoryDescription] = useState('');

  const [editingCountryId, setEditingCountryId] = useState('');
  const [editCountryName, setEditCountryName] = useState('');
  const [editCountryCode, setEditCountryCode] = useState('');

  const [editingCategoryId, setEditingCategoryId] = useState('');
  const [editCategoryName, setEditCategoryName] = useState('');
  const [editCategoryDescription, setEditCategoryDescription] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null); // { type, item }
  const [reassignTo, setReassignTo] = useState('');
  const [deleting, setDeleting] = useState(false);

  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState('');

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.toLowerCase().includes(q))
    );
  }, [countries, countrySearch]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (cat) =>
        cat.name.toLowerCase().includes(q) ||
        (cat.description && cat.description.toLowerCase().includes(q))
    );
  }, [categories, categorySearch]);

  const handleAddCountry = async (event) => {
    event.preventDefault();
    setBusy('country');
    setFeedback(null);
    try {
      await countriesApi.create({ name: countryName, code: countryCode });
      setCountryName('');
      setCountryCode('');
      setFeedback({ type: 'success', text: 'Country saved to countries.json.' });
      await onChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy('');
    }
  };

  const handleSaveCountryEdit = async (id) => {
    setFeedback(null);
    try {
      await countriesApi.update(id, {
        name: editCountryName,
        code: editCountryCode,
      });
      setEditingCountryId('');
      setFeedback({ type: 'success', text: 'Country updated.' });
      await onChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleAddCategory = async (event) => {
    event.preventDefault();
    setBusy('category');
    setFeedback(null);
    try {
      await categoriesApi.create({
        name: categoryName,
        description: categoryDescription,
      });
      setCategoryName('');
      setCategoryDescription('');
      setFeedback({ type: 'success', text: 'Category saved to categories.json.' });
      await onChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setBusy('');
    }
  };

  const handleSaveCategoryEdit = async (id) => {
    setFeedback(null);
    try {
      await categoriesApi.update(id, {
        name: editCategoryName,
        description: editCategoryDescription,
      });
      setEditingCategoryId('');
      setFeedback({ type: 'success', text: 'Category updated.' });
      await onChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const openDeleteDialog = (type, item) => {
    setDeleteTarget({ type, item });
    setReassignTo('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, item } = deleteTarget;
    if (item.leadCount > 0 && !reassignTo) {
      setFeedback({
        type: 'error',
        text: `Select a replacement ${type} before deleting "${item.name}".`,
      });
      return;
    }

    setDeleting(true);
    setFeedback(null);
    try {
      if (type === 'country') {
        await countriesApi.remove(item.id, reassignTo);
      } else {
        await categoriesApi.remove(item.id, reassignTo);
      }
      setFeedback({
        type: 'success',
        text:
          item.leadCount > 0
            ? `Reassigned ${item.leadCount} lead(s) and deleted "${item.name}".`
            : `Deleted "${item.name}".`,
      });
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const replacementOptions =
    deleteTarget?.type === 'country'
      ? countries.filter((c) => c.id !== deleteTarget.item.id)
      : deleteTarget?.type === 'category'
        ? categories.filter((c) => c.id !== deleteTarget.item.id)
        : [];

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Countries */}
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-zinc-200 space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-zinc-900">
                Countries
              </h2>
              <span className="text-xs text-zinc-500 tabular-nums">
                {countries.length} total
              </span>
            </div>

            <form onSubmit={handleAddCountry} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={countryName}
                onChange={(e) => setCountryName(e.target.value)}
                placeholder="Add country name"
                className="flex-1 min-h-[42px] px-3.5 rounded-lg border border-zinc-300 text-sm"
              />
              <input
                type="text"
                maxLength={3}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                placeholder="Code"
                className="sm:w-20 min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm font-mono uppercase"
              />
              <button
                type="submit"
                disabled={busy === 'country'}
                className="min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 whitespace-nowrap"
              >
                Add
              </button>
            </form>

            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search countries"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-zinc-200 bg-zinc-50/70 text-sm"
              />
            </div>
          </div>

          <div className="divide-y divide-zinc-200">
            {filteredCountries.length === 0 ? (
              <p className="p-5 text-sm text-zinc-500">
                {countries.length === 0
                  ? 'No countries registered yet.'
                  : 'No countries match your search.'}
              </p>
            ) : (
              filteredCountries.map((country) => (
                <div key={country.id} className="px-4 sm:px-5 py-3.5">
                  {editingCountryId === country.id ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={editCountryName}
                        onChange={(e) => setEditCountryName(e.target.value)}
                        className="flex-1 min-h-[40px] px-3 rounded-lg border border-zinc-300 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={3}
                        value={editCountryCode}
                        onChange={(e) => setEditCountryCode(e.target.value)}
                        placeholder="Code"
                        className="sm:w-20 min-h-[40px] px-2.5 rounded-lg border border-zinc-300 text-sm font-mono uppercase"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSaveCountryEdit(country.id)}
                          aria-label="Save country"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#FE9A00] text-zinc-950"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCountryId('')}
                          aria-label="Cancel edit"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-zinc-300 text-zinc-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 truncate">
                          {country.name}
                          {country.code ? (
                            <span className="ml-2 font-mono text-xs text-zinc-500">
                              {country.code}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-zinc-500">
                          <span>{country.source === 'auto' ? 'Auto' : 'Manual'}</span>
                          {' · '}
                          <span className="tabular-nums">
                            {country.leadCount} {country.leadCount === 1 ? 'lead' : 'leads'}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCountryId(country.id);
                            setEditCountryName(country.name);
                            setEditCountryCode(country.code || '');
                          }}
                          aria-label={`Edit ${country.name}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteDialog('country', country)}
                          aria-label={`Delete ${country.name}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Categories */}
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-zinc-200 space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-zinc-900">
                Business Categories
              </h2>
              <span className="text-xs text-zinc-500 tabular-nums">
                {categories.length} total
              </span>
            </div>

            <form onSubmit={handleAddCategory} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="Add category name"
                  className="flex-1 min-h-[42px] px-3.5 rounded-lg border border-zinc-300 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy === 'category'}
                  className="min-h-[42px] px-4 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 whitespace-nowrap"
                >
                  Add
                </button>
              </div>
              <input
                type="text"
                value={categoryDescription}
                onChange={(e) => setCategoryDescription(e.target.value)}
                placeholder="Optional short description"
                className="w-full min-h-[40px] px-3.5 rounded-lg border border-zinc-300 text-sm"
              />
            </form>

            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Search categories"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-zinc-200 bg-zinc-50/70 text-sm"
              />
            </div>
          </div>

          <div className="divide-y divide-zinc-200">
            {filteredCategories.length === 0 ? (
              <p className="p-5 text-sm text-zinc-500">
                {categories.length === 0
                  ? 'No categories registered yet.'
                  : 'No categories match your search.'}
              </p>
            ) : (
              filteredCategories.map((cat) => (
                <div key={cat.id} className="px-4 sm:px-5 py-3.5">
                  {editingCategoryId === cat.id ? (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editCategoryName}
                          onChange={(e) => setEditCategoryName(e.target.value)}
                          className="flex-1 min-h-[40px] px-3 rounded-lg border border-zinc-300 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(cat.id)}
                          aria-label="Save category"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#FE9A00] text-zinc-950"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCategoryId('')}
                          aria-label="Cancel edit"
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-zinc-300 text-zinc-600"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={editCategoryDescription}
                        onChange={(e) => setEditCategoryDescription(e.target.value)}
                        placeholder="Description"
                        className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-300 text-xs"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-zinc-900 truncate">
                          {cat.name}
                        </p>
                        <p className="text-xs text-zinc-500">
                          <span>{cat.source === 'auto' ? 'Auto' : 'Manual'}</span>
                          {' · '}
                          <span className="tabular-nums">
                            {cat.leadCount} {cat.leadCount === 1 ? 'lead' : 'leads'}
                          </span>
                        </p>
                        {cat.description && (
                          <p className="text-xs text-zinc-600 mt-1">{cat.description}</p>
                        )}
                      </div>
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCategoryId(cat.id);
                            setEditCategoryName(cat.name);
                            setEditCategoryDescription(cat.description || '');
                          }}
                          aria-label={`Edit ${cat.name}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteDialog('category', cat)}
                          aria-label={`Delete ${cat.name}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Safe Delete + Reassign Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget
            ? `Delete ${deleteTarget.type === 'country' ? 'Country' : 'Category'}`
            : ''
        }
        message={
          deleteTarget?.item.leadCount > 0
            ? `"${deleteTarget.item.name}" is used by ${deleteTarget.item.leadCount} lead(s). Choose a replacement ${deleteTarget.type} to reassign those leads safely before deletion.`
            : deleteTarget
              ? `Delete "${deleteTarget.item.name}"? No leads currently reference it.`
              : ''
        }
        confirmLabel={
          deleteTarget?.item.leadCount > 0 ? 'Reassign & Delete' : 'Delete'
        }
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      >
        {deleteTarget?.item.leadCount > 0 && (
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-zinc-700">
              Reassign leads to *
            </span>
            {replacementOptions.length === 0 ? (
              <p className="text-xs text-rose-700">
                Add another {deleteTarget.type} first so you can reassign these leads safely.
              </p>
            ) : (
              <select
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900"
              >
                <option value="">Select replacement...</option>
                {replacementOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            )}
          </label>
        )}
      </ConfirmDialog>
    </div>
  );
}
