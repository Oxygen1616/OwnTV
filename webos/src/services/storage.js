/**
 * OwnTV webOS Persistence Layer (v1.1.0)
 * - Multi-profile support (each profile has its own favorites, history, resume, accent)
 * - IndexedDB for large catalogs (channels, movies, series, EPG)
 * - Channel customizations (renamed / hidden channels)
 * - Full JSON Backup & Restore
 */

const LS_PREFIX = 'owntv_webos_v2_';
const DB_NAME = 'owntv_webos_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

export const AVATAR_PRESETS = [
  { id: 'gamepad', emoji: '🎮', bg: 'linear-gradient(135deg,#06b6d4,#0284c7)' },
  { id: 'tv', emoji: '📺', bg: 'linear-gradient(135deg,#84cc16,#4d7c0f)' },
  { id: 'film', emoji: '🎬', bg: 'linear-gradient(135deg,#f59e0b,#d97706)' },
  { id: 'star', emoji: '⭐', bg: 'linear-gradient(135deg,#a855f7,#7c3aed)' },
  { id: 'rocket', emoji: '🚀', bg: 'linear-gradient(135deg,#ef4444,#dc2626)' },
  { id: 'kids', emoji: '🧸', bg: 'linear-gradient(135deg,#ec4899,#db2777)' }
];

export const DEFAULT_SETTINGS = {
  theme: 'light', // 'light' | 'dark'
  accent: 'olive',
  appIcon: 'sunflower', // 'sunflower' | 'olive'
  uiScale: 100, // 90 | 100 | 110
  showClock: true,
  engine: 'auto', // 'auto' | 'native' | 'hls' | 'mpegts'
  vodEngine: 'auto', // 'auto' | 'native' | 'hls'
  autoFallback: true,
  aspectRatio: 'contain', // 'contain' | 'cover' | 'fill'
  livePreview: true,
  okPreviewsFirst: true,
  liveLayout: 'sheet', // 'sheet' (OwnTV default) | 'separate'
  liveStartsIn: 'list', // 'list' | 'guide'
  showSportsTab: true,
  showKeepWatching: true,
  showHints: true,
  numberKeysTune: true,
  swapChKeys: false,
  playerUpDown: 'channel', // 'channel' | 'controls' | 'off'
  seekStep: 15,
  resumeEnabled: true,
  historyLimit: 60,
  cleanChannelNames: false,
  customStripWords: '',
  defaultAudioLang: 'System',
  subtitlesDefault: false,
  subtitleSize: 'Medium',
  epgOffsetHours: 0,
  epgUrl: '',
  activeSourceId: 'ALL', // 'ALL' or specific sourceId
  askProfileOnStart: false,
  myTeams: [],
  pinnedQuick: ['theme', 'engine', 'livePreview', 'aspectRatio', 'liveLayout', 'cleanChannelNames']
};

export const DEFAULT_PROFILE = {
  id: 'profile_default',
  name: 'Owner',
  avatarId: 'gamepad',
  kidsMode: false,
  pin: ''
};

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (raw) return JSON.parse(raw);
    // Migrate from v1 if present
    const v1 = localStorage.getItem('owntv_webos_v1_' + key);
    return v1 ? JSON.parse(v1) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch (err) {
    console.warn('[Storage] localStorage write failed:', err);
  }
}

let dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function idbGet(key, fallback = null) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return fallback;
  }
}

export async function idbSet(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[Storage] IndexedDB write failed:', err);
  }
}

export async function idbDelete(key) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export const storage = {
  getSettings() {
    return { ...DEFAULT_SETTINGS, ...readLS('settings', {}) };
  },
  saveSettings(settings) {
    writeLS('settings', settings);
  },

  getProfiles() {
    const list = readLS('profiles', null);
    return Array.isArray(list) && list.length ? list : [DEFAULT_PROFILE];
  },
  saveProfiles(profiles) {
    writeLS('profiles', profiles);
  },
  getActiveProfileId() {
    return readLS('active_profile_id', DEFAULT_PROFILE.id);
  },
  saveActiveProfileId(id) {
    writeLS('active_profile_id', id);
  },

  getSources() {
    return readLS('sources', []);
  },
  saveSources(sources) {
    writeLS('sources', sources);
  },

  getFavorites(profileId) {
    return readLS(`favorites_${profileId}`, profileId === DEFAULT_PROFILE.id ? readLS('favorites', []) : []);
  },
  saveFavorites(profileId, favorites) {
    writeLS(`favorites_${profileId}`, favorites);
  },

  getHistory(profileId) {
    return readLS(`history_${profileId}`, profileId === DEFAULT_PROFILE.id ? readLS('history', []) : []);
  },
  saveHistory(profileId, history) {
    writeLS(`history_${profileId}`, history.slice(0, 80));
  },

  getResumeMap(profileId) {
    return readLS(`resume_${profileId}`, profileId === DEFAULT_PROFILE.id ? readLS('resume', {}) : {});
  },
  saveResumeMap(profileId, map) {
    writeLS(`resume_${profileId}`, map);
  },

  getChannelCustomizations() {
    return readLS('channel_custom', { renamed: {}, hidden: [] });
  },
  saveChannelCustomizations(custom) {
    writeLS('channel_custom', custom);
  },

  async getCatalog(sourceId) {
    return idbGet(`catalog_${sourceId}`, { live: [], movies: [], series: [], updatedAt: 0 });
  },
  async saveCatalog(sourceId, catalog) {
    return idbSet(`catalog_${sourceId}`, catalog);
  },
  async deleteCatalog(sourceId) {
    return idbDelete(`catalog_${sourceId}`);
  },

  async getEpg() {
    return idbGet('epg_data', { byChannel: {}, updatedAt: 0 });
  },
  async saveEpg(epgData) {
    return idbSet('epg_data', epgData);
  },

  exportBackup(profileId) {
    return JSON.stringify({
      version: 2,
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      profiles: this.getProfiles(),
      sources: this.getSources(),
      favorites: this.getFavorites(profileId),
      history: this.getHistory(profileId),
      resume: this.getResumeMap(profileId),
      channelCustom: this.getChannelCustomizations()
    }, null, 2);
  },

  importBackup(jsonText, profileId) {
    const data = JSON.parse(jsonText);
    if (data.settings) this.saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (Array.isArray(data.profiles) && data.profiles.length) this.saveProfiles(data.profiles);
    if (Array.isArray(data.sources)) this.saveSources(data.sources);
    if (Array.isArray(data.favorites)) this.saveFavorites(profileId, data.favorites);
    if (Array.isArray(data.history)) this.saveHistory(profileId, data.history);
    if (data.resume && typeof data.resume === 'object') this.saveResumeMap(profileId, data.resume);
    if (data.channelCustom) this.saveChannelCustomizations(data.channelCustom);
    return data;
  }
};
