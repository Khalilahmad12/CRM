import { useCallback, useEffect, useState } from 'react';
import AppShell from './layouts/AppShell.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import LeadsPage from './pages/LeadsPage.jsx';
import LeadDetailsPage from './pages/LeadDetailsPage.jsx';
import FollowupsPage from './pages/FollowupsPage.jsx';
import TaxonomyPage from './pages/TaxonomyPage.jsx';
import SystemPage from './pages/SystemPage.jsx';
import MapDataEntryPage from './pages/MapDataEntryPage.jsx';
import FacebookDataEntryPage from './pages/FacebookDataEntryPage.jsx';
import DataEntrySettingsPage from './pages/DataEntrySettingsPage.jsx';
import ApplicationSecurityPage from './pages/ApplicationSecurityPage.jsx';
import LockScreen from './components/LockScreen.jsx';
import LeadFormModal from './components/LeadFormModal.jsx';
import { getPlatformSettings } from './utils/dataEntryConfig.js';
import {
  authApi,
  categoriesApi,
  clearAuthToken,
  countriesApi,
  dashboardApi,
  dataEntrySettingsApi,
  dataTransferApi,
  getApiErrorMessage,
  healthApi,
  leadsApi,
  setUnauthorizedHandler,
} from './services/api.js';

export default function App() {
  const [authState, setAuthState] = useState('checking'); // 'checking' | 'locked' | 'unlocked'
  const [setupRequired, setSetupRequired] = useState(false);
  const [lockNotice, setLockNotice] = useState(null);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [dashboard, setDashboard] = useState(null);
  const [countries, setCountries] = useState([]);
  const [categories, setCategories] = useState([]);
  const [health, setHealth] = useState(null);
  const [capabilities, setCapabilities] = useState(null);
  const [dataEntrySettings, setDataEntrySettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [leadModalMode, setLeadModalMode] = useState('create');
  const [editingLead, setEditingLead] = useState(null);
  const [toast, setToast] = useState(null);

  const resetSensitiveState = useCallback(() => {
    setDashboard(null);
    setCountries([]);
    setCategories([]);
    setHealth(null);
    setCapabilities(null);
    setDataEntrySettings(null);
    setSelectedLeadId('');
    setLeadStatusFilter('');
    setLeadModalOpen(false);
    setEditingLead(null);
    setToast(null);
    setError('');
    setActiveTab('dashboard');
  }, []);

  const lockWorkspace = useCallback(
    (notice = null) => {
      clearAuthToken();
      resetSensitiveState();
      setLockNotice(notice);
      setAuthState('locked');
    },
    [resetSensitiveState]
  );

  const checkAuthStatus = useCallback(async () => {
    clearAuthToken();
    setAuthState('checking');
    try {
      const response = await authApi.getStatus();
      setSetupRequired(Boolean(response?.data?.setupRequired));
      setAuthState('locked');
    } catch (err) {
      setSetupRequired(false);
      setLockNotice({
        type: 'info',
        text: `Unable to reach backend server: ${getApiErrorMessage(err)}`,
      });
      setAuthState('locked');
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((message) => {
      lockWorkspace({ type: 'info', text: message });
    });
    checkAuthStatus();
    return () => setUnauthorizedHandler(null);
  }, [checkAuthStatus, lockWorkspace]);

  const loadSharedData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, ctryRes, catRes, healthRes, capRes, deSettingsRes] =
        await Promise.all([
          dashboardApi.getSummary(),
          countriesApi.list(),
          categoriesApi.list(),
          healthApi.check(),
          dataTransferApi.getCapabilities(),
          dataEntrySettingsApi.getAll().catch(() => null),
        ]);
      setDashboard(dashRes.data || null);
      setCountries(ctryRes.data || []);
      setCategories(catRes.data || []);
      setHealth(healthRes || null);
      setCapabilities(capRes.data || null);
      if (deSettingsRes?.data) {
        setDataEntrySettings(deSettingsRes.data);
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authState === 'unlocked') {
      loadSharedData();
    }
  }, [authState, loadSharedData]);

  const handleUnlocked = () => {
    setSetupRequired(false);
    setLockNotice(null);
    setActiveTab('dashboard');
    setAuthState('unlocked');
  };

  const handleLockNow = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless of network outcome
    }
    lockWorkspace({
      type: 'info',
      text: 'CRM locked. Enter your password to continue.',
    });
  };

  const handlePasswordChanged = (message) => {
    lockWorkspace({
      type: 'success',
      text:
        message ||
        'Password updated successfully. Please unlock with your new password.',
    });
  };

  const notifyAllChanged = useCallback(async () => {
    setRefreshKey((k) => k + 1);
    await loadSharedData();
  }, [loadSharedData]);

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const openAddLead = () => {
    setLeadModalMode('create');
    setEditingLead(null);
    setLeadModalOpen(true);
  };

  const openEditLead = (lead) => {
    setLeadModalMode('edit');
    setEditingLead(lead);
    setLeadModalOpen(true);
  };

  const openLeadDetails = (leadId) => {
    setSelectedLeadId(leadId);
    setActiveTab('lead-details');
  };

  const handleSaveLead = async (formValues) => {
    if (leadModalMode === 'edit' && editingLead) {
      const res = await leadsApi.update(editingLead.id, formValues);
      setLeadModalOpen(false);
      await notifyAllChanged();
      const autoNotes = [];
      if (res.autoCreated?.country) autoNotes.push(`country "${res.autoCreated.country.name}"`);
      if (res.autoCreated?.category) autoNotes.push(`category "${res.autoCreated.category.name}"`);
      showToast(
        autoNotes.length > 0
          ? `Lead updated and auto-registered ${autoNotes.join(' & ')}.`
          : 'Lead updated.'
      );
      return;
    }

    const res = await leadsApi.create(formValues);
    setLeadModalOpen(false);
    await notifyAllChanged();
    const autoNotes = [];
    if (res.autoCreated?.country) autoNotes.push(`country "${res.autoCreated.country.name}"`);
    if (res.autoCreated?.category) autoNotes.push(`category "${res.autoCreated.category.name}"`);
    showToast(
      autoNotes.length > 0
        ? `Lead saved and auto-registered ${autoNotes.join(' & ')}.`
        : 'Lead saved to local storage.'
    );
  };

  const handleFilterByStatus = (status) => {
    setLeadStatusFilter(status || '');
    setActiveTab('leads');
  };

  const handleDataEntrySaved = async (_savedLead, { keepOpen = false, message = '' } = {}) => {
    await notifyAllChanged();
    if (message) showToast(message);
    if (!keepOpen) {
      setLeadStatusFilter('');
      setActiveTab('leads');
    }
  };

  const pageTitle =
    activeTab === 'lead-details'
      ? 'Lead Details'
      : activeTab === 'taxonomy'
        ? 'Countries & Categories'
        : activeTab === 'system'
          ? 'Data & Storage'
          : activeTab === 'data-entry-settings'
            ? 'Data Entry Settings'
            : activeTab === 'application-security'
              ? 'Application Security'
              : undefined;

  const handleDataEntrySettingsChanged = async (nextSettings) => {
    if (nextSettings) {
      setDataEntrySettings(nextSettings);
    }
    await loadSharedData();
  };

  if (authState !== 'unlocked') {
    return (
      <LockScreen
        checking={authState === 'checking'}
        setupRequired={setupRequired}
        notice={lockNotice}
        onUnlocked={handleUnlocked}
        onRetryStatus={checkAuthStatus}
      />
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      pageTitle={pageTitle}
      dataEntrySettings={dataEntrySettings}
      onSelectTab={(tab) => {
        if (tab === 'leads') setLeadStatusFilter('');
        setActiveTab(tab);
      }}
      onOpenAddLead={openAddLead}
      onLockNow={handleLockNow}
    >
      {error && (
        <div
          role="alert"
          className="mb-4 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <span>Unable to reach backend API: {error}</span>
          <button
            type="button"
            onClick={notifyAllChanged}
            className="text-sm font-medium text-rose-900 underline self-start sm:self-auto"
          >
            Retry
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`mb-4 px-4 py-3 rounded-lg border text-sm ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {activeTab === 'dashboard' && (
        <DashboardPage
          dashboard={dashboard}
          loading={loading}
          onAddLead={openAddLead}
          onOpenFollowups={() => setActiveTab('followups')}
          onSelectLead={openLeadDetails}
          onFilterByStatus={handleFilterByStatus}
        />
      )}

      {activeTab === 'leads' && (
        <LeadsPage
          countries={countries}
          categories={categories}
          initialStatusFilter={leadStatusFilter}
          refreshKey={refreshKey}
          onAddLead={openAddLead}
          onEditLead={openEditLead}
          onViewLead={openLeadDetails}
          onDataChanged={loadSharedData}
        />
      )}

      {activeTab === 'lead-details' && selectedLeadId && (
        <LeadDetailsPage
          leadId={selectedLeadId}
          refreshKey={refreshKey}
          onBack={() => setActiveTab('leads')}
          onEdit={openEditLead}
          onDeleted={() => {
            showToast('Lead deleted.');
            setActiveTab('leads');
          }}
          onDataChanged={notifyAllChanged}
        />
      )}

      {activeTab === 'followups' && (
        <FollowupsPage
          refreshKey={refreshKey}
          onViewLead={openLeadDetails}
          onDataChanged={loadSharedData}
        />
      )}

      {activeTab === 'taxonomy' && (
        <TaxonomyPage
          countries={countries}
          categories={categories}
          onChanged={notifyAllChanged}
        />
      )}

      {activeTab === 'system' && (
        <SystemPage
          health={health}
          capabilities={capabilities}
          countries={countries}
          categories={categories}
          onRefresh={notifyAllChanged}
          onOpenDataEntrySettings={() => setActiveTab('data-entry-settings')}
          onOpenSecurity={() => setActiveTab('application-security')}
        />
      )}

      {activeTab === 'data-entry-settings' && (
        <DataEntrySettingsPage
          settings={dataEntrySettings}
          onSettingsChanged={handleDataEntrySettingsChanged}
        />
      )}

      {activeTab === 'application-security' && (
        <ApplicationSecurityPage
          onPasswordChanged={handlePasswordChanged}
          onLockNow={handleLockNow}
        />
      )}

      {activeTab === 'data-entry-map' && (
        <MapDataEntryPage
          countries={countries}
          categories={categories}
          platformConfig={getPlatformSettings(dataEntrySettings, 'google_maps')}
          onViewExistingLead={openLeadDetails}
          onUseExistingLead={openLeadDetails}
          onSaved={handleDataEntrySaved}
          onCancel={() => setActiveTab('leads')}
        />
      )}

      {activeTab === 'data-entry-facebook' && (
        <FacebookDataEntryPage
          countries={countries}
          categories={categories}
          platformConfig={getPlatformSettings(dataEntrySettings, 'facebook')}
          onSaved={handleDataEntrySaved}
          onCancel={() => setActiveTab('leads')}
        />
      )}

      <LeadFormModal
        open={leadModalOpen}
        mode={leadModalMode}
        initialLead={editingLead}
        countries={countries}
        categories={categories}
        onSave={handleSaveLead}
        onClose={() => setLeadModalOpen(false)}
      />
    </AppShell>
  );
}
