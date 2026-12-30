/**
 * OwnTV webOS Persistence Layer
 * - Small metadata (settings, sources list, favorites, history, resume) -> localStorage
 * - Large catalogs (channels, movies, series, EPG programs) -> IndexedDB (no 5MB limit)
 */

const LS_PREFIX = 'owntv_webos_v1_';
const DB_NAME = 'owntv_webos_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

export const DEFAULT_SETTINGS = {
  accent: 'olive',
  engine: 'auto', // 'auto' | 'native' | 'hls' | 'mpegts'
  aspectRatio: 'contain', // 'contain' | 'cover' | 'fill'
  livePreview: true,
  epgOffsetHours: 0,
  epgUrl: '',
  activeSourceId: ''
};

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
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

  getSources() {
    return readLS('sources', []);
  },
  saveSources(sources) {
    writeLS('sources', sources);
  },

  getFavorites() {
    return readLS('favorites', []);
  },
  saveFavorites(favorites) {
    writeLS('favorites', favorites);
  },

  getHistory() {
    return readLS('history', []);
  },
  saveHistory(history) {
    writeLS('history', history.slice(0, 60));
  },

  getResumeMap() {
    return readLS('resume', {});
  },
  saveResumeMap(map) {
    writeLS('resume', map);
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

  exportBackup() {
    return JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      sources: this.getSources(),
      favorites: this.getFavorites(),
      history: this.getHistory(),
      resume: this.getResumeMap()
    }, null, 2);
  },

  importBackup(jsonText) {
    const data = JSON.parse(jsonText);
    if (data.settings) this.saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (Array.isArray(data.sources)) this.saveSources(data.sources);
    if (Array.isArray(data.favorites)) this.saveFavorites(data.favorites);
    if (Array.isArray(data.history)) this.saveHistory(data.history);
    if (data.resume && typeof data.resume === 'object') this.saveResumeMap(data.resume);
    return data;
  }
};
