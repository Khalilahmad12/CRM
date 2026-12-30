import {
  Briefcase,
  Camera,
  FilePlus2,
  Globe,
  MapPin,
  Search,
  Share2,
} from 'lucide-react';

export const PLATFORM_ICON_MAP = {
  map_pin: MapPin,
  share: Share2,
  linkedin: Briefcase,
  instagram: Camera,
  search: Search,
  globe: Globe,
  file: FilePlus2,
};

export function getPlatformIcon(iconKey) {
  return PLATFORM_ICON_MAP[iconKey] || FilePlus2;
}

/**
 * Fallback built-in platform definitions used if backend settings
 * have not loaded yet or encounter a network error.
 */
export const DATA_ENTRY_PLATFORMS = [
  {
    id: 'google_maps',
    tabId: 'data-entry-map',
    label: 'Map Data Entry',
    shortLabel: 'Google Maps',
    description: 'Manual research from Google Maps listings',
    leadSource: 'Google Maps',
    icon: MapPin,
    enabled: true,
    showInDropdown: true,
    isImplemented: true,
    order: 1,
  },
  {
    id: 'facebook',
    tabId: 'data-entry-facebook',
    label: 'Facebook Data Entry',
    shortLabel: 'Facebook',
    description: 'Manual research from Facebook business pages',
    leadSource: 'Facebook',
    icon: Share2,
    enabled: true,
    showInDropdown: true,
    isImplemented: true,
    order: 2,
  },
];

export const IMPLEMENTED_PLATFORM_TABS = {
  google_maps: 'data-entry-map',
  facebook: 'data-entry-facebook',
};

export function getTabIdForPlatform(platformId) {
  return IMPLEMENTED_PLATFORM_TABS[platformId] || '';
}

/**
 * Resolves the live list of Data Entry platforms for the header dropdown
 * and sidebar from backend Data Entry Settings, falling back safely to
 * built-in defaults if settings are absent or malformed.
 */
export function resolveNavPlatforms(settings) {
  const rawList = Array.isArray(settings?.platforms) ? settings.platforms : null;
  if (!rawList || rawList.length === 0) {
    return DATA_ENTRY_PLATFORMS;
  }

  return [...rawList]
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99))
    .filter((p) => p && p.enabled && p.showInDropdown)
    .map((p) => ({
      id: p.id,
      tabId: getTabIdForPlatform(p.id),
      label: p.name || p.id,
      shortLabel: p.shortName || p.name || p.id,
      description: p.description || '',
      leadSource: p.defaults?.leadSource || p.shortName || p.name || p.id,
      icon: getPlatformIcon(p.icon),
      enabled: Boolean(p.enabled),
      showInDropdown: Boolean(p.showInDropdown),
      isImplemented: Boolean(getTabIdForPlatform(p.id)),
      order: Number(p.order) || 99,
    }));
}

export function getDataEntryPlatformByTab(tabId, settings = null) {
  const rawList = Array.isArray(settings?.platforms) ? settings.platforms : [];
  for (const p of rawList) {
    if (getTabIdForPlatform(p.id) === tabId) {
      return {
        id: p.id,
        tabId,
        label: p.name || p.id,
        shortLabel: p.shortName || p.name || p.id,
        description: p.description || '',
        icon: getPlatformIcon(p.icon),
        enabled: Boolean(p.enabled),
      };
    }
  }
  return DATA_ENTRY_PLATFORMS.find((platform) => platform.tabId === tabId) || null;
}
