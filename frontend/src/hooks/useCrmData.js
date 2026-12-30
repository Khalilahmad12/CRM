import { useCallback, useEffect, useState } from 'react';
import {
  activityLogsApi,
  categoriesApi,
  countriesApi,
  dataTransferApi,
  getApiErrorMessage,
  healthApi,
  leadsApi,
} from '../services/api.js';

export function useCrmData() {
  const [health, setHealth] = useState(null);
  const [leads, setLeads] = useState([]);
  const [countries, setCountries] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [capabilities, setCapabilities] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const [
        healthRes,
        leadsRes,
        countriesRes,
        categoriesRes,
        logsRes,
        capabilitiesRes,
      ] = await Promise.all([
        healthApi.check(),
        leadsApi.list(),
        countriesApi.list(),
        categoriesApi.list(),
        activityLogsApi.list({ limit: 25 }),
        dataTransferApi.getCapabilities(),
      ]);

      setHealth(healthRes);
      setLeads(leadsRes.data || []);
      setCountries(countriesRes.data || []);
      setCategories(categoriesRes.data || []);
      setActivityLogs(logsRes.data || []);
      setCapabilities(capabilitiesRes.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return {
    health,
    leads,
    countries,
    categories,
    activityLogs,
    capabilities,
    loading,
    refreshing,
    error,
    refresh: () => loadAll({ silent: true }),
  };
}
