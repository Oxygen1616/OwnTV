import { storage, AVATAR_PRESETS } from './services/storage.js';
import {
  parseM3U,
  fetchM3uSource,
  fetchXtreamSource,
  fetchXtreamCategoryItems,
  fetchXtreamSeriesEpisodes,
  fetchAndParseXmltv,
  getChannelEpg,
  buildDemoCatalog
} from './services/parsers.js';
import { fetchSportsMatches, SPORTS_LEAGUES } from './services/sports.js';
import { SETTINGS_ROWS } from './services/settingsSchema.js';
import { createQrPairingSession, startQrPolling } from './services/qrRemote.js';
import { VideoEngineController } from './services/player.js';
import {
  LG_KEYS,
  isTypingTarget,
  focusElement,
  moveSpatialFocus,
  exitWebOSApp
} from './services/remote.js';

const ACCENTS = [
  { id: 'olive', name: 'Olive Lime', color: '#84cc16' },
  { id: 'cobalt', name: 'Cobalt', color: '#3b82f6' },
  { id: 'petrol', name: 'Petrol', color: '#14b8a6' },
  { id: 'sunflower', name: 'Sunflower', color: '#eab308' },
  { id: 'tomato', name: 'Tomato', color: '#ef4444' },
  { id: 'eggshell', name: 'Eggshell', color: '#e5e5d8' }
];

// Exact OwnTV Left Rail items (including Sports Hub + bottom Profile avatar)
const NAV_ITEMS = [
  { id: 'search', label: 'Search', icon: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>' },
  { id: 'home', label: 'Home', icon: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>' },
  { id: 'live', label: 'Live TV', icon: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M8 21h8"/><path d="M9 3l3 3 3-3"/>' },
  { id: 'sports', label: 'Sports', icon: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>' },
  { id: 'epg', label: 'TV Guide', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M9 4v16"/>' },
  { id: 'movies', label: 'Movies', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 12h18"/>' },
  { id: 'series', label: 'Series', icon: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M7 3h10"/>' },
  { id: 'more', label: 'More & Settings', icon: '<rect x="4" y="4" width="6" height="6" rx="2"/><rect x="14" y="4" width="6" height="6" rx="2"/><rect x="4" y="14" width="6" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>' }
];

const SETTINGS_TILES = [
  { id: 'quick', title: 'Quick', sub: 'The toggles you reach for most', count: 6, icon: '✨' },
  { id: 'profile', title: 'Profile', sub: 'Viewers, kids mode, PIN locks', count: 3, icon: '👤' },
  { id: 'sources', title: 'Sources & guide', sub: 'Playlists, EPG, clean names', count: 8, icon: '☰' },
  { id: 'appearance', title: 'Appearance', sub: 'Theme, accent, app icon', count: 9, icon: '🎨' },
  { id: 'layout', title: 'Layout', sub: 'Navigation, panels, Home, menus', count: 10, icon: '⊞' },
  { id: 'content', title: 'Content & metadata', sub: 'Categories, clean channel names', count: 4, icon: '🗂' },
  { id: 'player', title: 'Player', sub: 'Which player, streaming engine', count: 10, icon: '▶' },
  { id: 'picture', title: 'Picture', sub: 'Aspect ratio, zoom, fit mode', count: 12, icon: '⛶' },
  { id: 'sound', title: 'Sound & subtitles', sub: 'Audio & subtitle tracks', count: 13, icon: '🎧' },
  { id: 'live_settings', title: 'Live TV', sub: 'Preview, OK previews first', count: 12, icon: '📺' },
  { id: 'watching', title: 'Watching & recording', sub: 'Skip, resume, playback step', count: 13, icon: '↺' },
  { id: 'app_info', title: 'App', sub: 'Diagnostics, webOS info', count: 10, icon: 'ⓘ' }
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(ms) {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtDurationSec(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

function cleanName(name, enabled) {
  if (!enabled || !name) return name;
  return name
    .replace(/^(\[[A-Z0-9\s-]{2,6}\]|[A-Z]{2,3}\s*[:|–-]\s*)/i, '')
    .replace(/\s+(UHD|FHD|HD|4K|HEVC|H\.?265|RAW|VIP)$/i, '')
    .trim() || name;
}

export class OwnTVApp {
  constructor(root) {
    this.root = root;
    this.settings = storage.getSettings();
    this.profiles = storage.getProfiles();
    this.activeProfileId = storage.getActiveProfileId();
    this.sources = storage.getSources();
    this.custom = storage.getChannelCustomizations();

    this.favorites = [];
    this.history = [];
    this.resumeMap = {};

    this.catalog = { live: [], movies: [], series: [], liveCategories: [], vodCategories: [], seriesCategories: [], updatedAt: 0 };
    this.loadedXtreamCats = new Set();
    this.epg = { byChannel: {}, updatedAt: 0 };

    this.route = 'home';
    this.showProfilePicker = Boolean(this.settings.askProfileOnStart && this.profiles.length > 1);
    this.moreSection = 'settings'; // 'settings' | 'favorites' | 'history' | 'backup' | 'errors' | 'about'
    this.settingsPage = null; // null = 3x4 grid, or tile id ('sources', 'profile', 'appearance', ...)
    this.settingsSearch = '';
    this.focusedSettingKey = null;
    this.selectedPlaylistId = null;
    this.showAddSourceForm = false;

    this.liveCategory = 'ALL';
    this.liveSort = 'provider'; // 'provider' | 'az' | 'favorites'
    this.liveSearch = '';
    this.liveLimit = 120;
    this.categorySheetOpen = false; // slide-in categories sheet for Live/Movies/Series

    this.movieCategory = 'ALL';
    this.movieSort = 'provider';
    this.movieSearch = '';
    this.movieLimit = 90;
    this.focusedMovie = null;

    this.seriesCategory = 'ALL';
    this.seriesSort = 'provider';
    this.seriesSearch = '';
    this.seriesLimit = 90;
    this.focusedSeries = null;

    // Full-page Series Detail state (matches Series_Episodes.png)
    this.activeSeriesDetail = null; // { series, info, seasons, selectedSeason, epView: 'grid'|'list', epSort: 'asc'|'desc' }

    this.searchQuery = '';
    this.selectedLiveChannel = null;
    this.heroIndex = 0;

    // Sports Hub state
    this.sportsTab = 'scores'; // 'scores' | 'leagues'
    this.sportsFilter = 'ALL'; // 'ALL' | 'MY_TEAMS' | 'Football' | 'Basketball' | 'NFL'
    this.sportsMatches = [];
    this.sportsLoading = false;

    this.previewEngine = new VideoEngineController();
    this.playerEngine = new VideoEngineController();

    this.playerState = {
      open: false,
      item: null,
      hudVisible: true,
      drawer: null, // null | 'channels' | 'recent'
      stats: { engine: 'native', resolution: '', isLive: true },
      paused: false
    };

    this.modal = null; // { type: 'exit'|'options'|'rename'|'addProfile'|'sourcePicker'|'qrRemote', data }
    this.stopQrPoll = null;
    this.toastTimer = null;
    this.hudTimer = null;
    this.numBuffer = '';
    this.numTimer = null;
    this.clockTimer = null;
    this.resumeTimer = null;
    this.okDownAt = 0;
  }

  getActiveProfile() {
    return this.profiles.find((p) => p.id === this.activeProfileId) || this.profiles[0];
  }

  getAvatar(avatarId) {
    return AVATAR_PRESETS.find((a) => a.id === avatarId) || AVATAR_PRESETS[0];
  }

  loadProfileData() {
    const pid = this.getActiveProfile().id;
    this.favorites = storage.getFavorites(pid);
    this.history = storage.getHistory(pid);
    this.resumeMap = storage.getResumeMap(pid);
  }

  async init() {
    this.applyTheme();
    this.loadProfileData();
    this.bindGlobalEvents();
    this.epg = await storage.getEpg();
    await this.loadActiveCatalog();
    this.render();
    this.startClock();
    this.focusDefault();
  }

  async loadActiveCatalog() {
    if (!this.sources.length) {
      this.catalog = { live: [], movies: [], series: [], liveCategories: [], vodCategories: [], seriesCategories: [], updatedAt: 0 };
    this.loadedXtreamCats = new Set();
      this.selectedLiveChannel = null;
      return;
    }

    const activeId = this.settings.activeSourceId || 'ALL';
    this.loadedXtreamCats = new Set();
    if (activeId === 'ALL' || !this.sources.some((s) => s.id === activeId)) {
      const merged = { live: [], movies: [], series: [], liveCategories: [], vodCategories: [], seriesCategories: [], updatedAt: 0 };
      for (const s of this.sources) {
        const c = await storage.getCatalog(s.id);
        merged.live.push(...(c.live || []));
        merged.movies.push(...(c.movies || []));
        merged.series.push(...(c.series || []));
        if (Array.isArray(c.liveCategories)) merged.liveCategories.push(...c.liveCategories.map((x) => ({ ...x, sourceId: s.id })));
        if (Array.isArray(c.vodCategories)) merged.vodCategories.push(...c.vodCategories.map((x) => ({ ...x, sourceId: s.id })));
        if (Array.isArray(c.seriesCategories)) merged.seriesCategories.push(...c.seriesCategories.map((x) => ({ ...x, sourceId: s.id })));
        merged.updatedAt = Math.max(merged.updatedAt, c.updatedAt || 0);
      }
      this.catalog = merged;
    } else {
      const c = await storage.getCatalog(activeId);
      this.catalog = {
        live: c.live || [],
        movies: c.movies || [],
        series: c.series || [],
        liveCategories: (c.liveCategories || []).map((x) => ({ ...x, sourceId: activeId })),
        vodCategories: (c.vodCategories || []).map((x) => ({ ...x, sourceId: activeId })),
        seriesCategories: (c.seriesCategories || []).map((x) => ({ ...x, sourceId: activeId })),
        updatedAt: c.updatedAt || 0
      };
    }

    this.selectedLiveChannel = this.catalog.live[0] || null;
    this.focusedMovie = this.catalog.movies[0] || null;
    this.focusedSeries = this.catalog.series[0] || null;
  }

  async ensureCategoryLoaded(kind, catName) {
    if (!catName || catName === 'ALL' || catName === '__FAV__') return;
    const catList = kind === 'live' ? this.catalog.liveCategories : kind === 'movies' ? this.catalog.vodCategories : this.catalog.seriesCategories;
    const match = (catList || []).find((c) => c.name === catName);
    if (!match) return;
    const cacheKey = `${match.sourceId}_${kind}_${match.id}`;
    if (this.loadedXtreamCats.has(cacheKey)) return;
    if (this.catalog[kind].some((it) => it.group === catName && it.sourceId === match.sourceId)) {
      this.loadedXtreamCats.add(cacheKey);
      return;
    }
    const source = this.sources.find((s) => s.id === match.sourceId);
    if (!source || source.type !== 'xtream') return;
    this.showToast(`Loading ${catName}...`, 2200);
    try {
      const items = await fetchXtreamCategoryItems(source, kind, match);
      this.loadedXtreamCats.add(cacheKey);
      const existingIds = new Set(this.catalog[kind].map((x) => x.id));
      const fresh = items.filter((x) => !existingIds.has(x.id));
      this.catalog[kind] = [...fresh, ...this.catalog[kind]].slice(0, 8000);
      if (kind === 'live' && fresh[0]) this.selectedLiveChannel = fresh[0];
      if (kind === 'movies' && fresh[0]) this.focusedMovie = fresh[0];
      if (kind === 'series' && fresh[0]) this.focusedSeries = fresh[0];
      this.render();
      this.focusDefault();
    } catch (err) {
      this.showToast(`Failed loading ${catName}: ${err.message}`, 4000);
    }
  }

  getDisplayName(item) {
    if (!item) return '';
    if (this.custom.renamed?.[item.id]) return this.custom.renamed[item.id];
    return cleanName(item.name || item.title || '', this.settings.cleanChannelNames);
  }

  isHidden(id) {
    return Array.isArray(this.custom.hidden) && this.custom.hidden.includes(id);
  }

  applyTheme() {
    document.body.setAttribute('data-theme', this.settings.theme || 'light');
    document.body.setAttribute('data-accent', this.settings.accent || 'olive');
    const scale = Number(this.settings.uiScale) || 100;
    document.documentElement.style.fontSize = `${Math.round(19 * (scale / 100))}px`;
  }

  togglePinQuick(key) {
    const pinned = Array.isArray(this.settings.pinnedQuick) ? [...this.settings.pinnedQuick] : [];
    const idx = pinned.indexOf(key);
    if (idx >= 0) {
      pinned.splice(idx, 1);
      this.showToast('Unpinned from Quick settings');
    } else {
      pinned.push(key);
      this.showToast('Pinned to Quick settings');
    }
    this.settings.pinnedQuick = pinned;
    storage.saveSettings(this.settings);
    this.render();
  }

  showToast(msg, ms = 3200) {
    const existing = document.getElementById('owntv-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'owntv-toast';
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.remove(), ms);
  }

  startClock() {
    clearInterval(this.clockTimer);
    const update = () => {
      const timeEl = document.getElementById('topbar-clock-time');
      const dateEl = document.getElementById('topbar-clock-date');
      if (!timeEl || !dateEl) return;
      const now = new Date();
      timeEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      dateEl.textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    };
    update();
    this.clockTimer = setInterval(update, 10000);
  }

  getActiveSourceLabel() {
    if (!this.sources.length) return 'Add Playlist';
    if (this.settings.activeSourceId === 'ALL' && this.sources.length > 1) return 'All playlists';
    const src = this.sources.find((s) => s.id === this.settings.activeSourceId) || this.sources[0];
    return src ? src.name : 'All playlists';
  }

  isFavorite(item) {
    return item ? this.favorites.some((f) => f.id === item.id) : false;
  }

  toggleFavorite(item) {
    if (!item) return;
    const pid = this.getActiveProfile().id;
    const idx = this.favorites.findIndex((f) => f.id === item.id);
    if (idx >= 0) {
      this.favorites.splice(idx, 1);
      this.showToast(`Removed "${this.getDisplayName(item)}" from Favorites`);
    } else {
      this.favorites.unshift({
        id: item.id,
        kind: item.kind,
        name: item.name || item.title,
        logo: item.logo || '',
        group: item.group || '',
        url: item.url || '',
        fallbackTsUrl: item.fallbackTsUrl || '',
        tvgId: item.tvgId || '',
        tvgName: item.tvgName || '',
        seriesId: item.seriesId || '',
        sourceId: item.sourceId || ''
      });
      this.showToast(`Added "${this.getDisplayName(item)}" to Favorites`);
    }
    storage.saveFavorites(pid, this.favorites);
    this.render();
  }

  recordHistory(item) {
    if (!item) return;
    const pid = this.getActiveProfile().id;
    this.history = this.history.filter((h) => h.id !== item.id);
    this.history.unshift({
      id: item.id,
      kind: item.kind,
      name: item.name || item.title,
      logo: item.logo || '',
      group: item.group || '',
      url: item.url,
      fallbackTsUrl: item.fallbackTsUrl || '',
      tvgId: item.tvgId || '',
      tvgName: item.tvgName || '',
      watchedAt: Date.now()
    });
    storage.saveHistory(pid, this.history);
  }

  getCategories(items, kind = 'live') {
    const counts = new Map();
    for (const it of items) {
      if (this.isHidden(it.id)) continue;
      const g = it.group || 'General';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    const extraCats = kind === 'live' ? this.catalog.liveCategories : kind === 'movies' ? this.catalog.vodCategories : this.catalog.seriesCategories;
    if (Array.isArray(extraCats)) {
      for (const c of extraCats) {
        if (!counts.has(c.name)) counts.set(c.name, '›');
      }
    }
    return [
      { name: 'ALL', label: 'All (Loaded)', count: items.filter((i) => !this.isHidden(i.id)).length },
      { name: '__FAV__', label: '★ Favorites', count: items.filter((i) => this.isFavorite(i)).length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, label: name, count }))
    ];
  }

  getFilteredLive() {
    let list = this.catalog.live.filter((c) => !this.isHidden(c.id));
    if (this.liveCategory === '__FAV__') {
      list = list.filter((c) => this.isFavorite(c));
    } else if (this.liveCategory !== 'ALL') {
      list = list.filter((c) => (c.group || 'General') === this.liveCategory);
    }
    if (this.liveSearch.trim()) {
      const q = this.liveSearch.trim().toLowerCase();
      list = list.filter((c) => this.getDisplayName(c).toLowerCase().includes(q) || (c.group || '').toLowerCase().includes(q));
    }
    if (this.liveSort === 'az') {
      list = [...list].sort((a, b) => this.getDisplayName(a).localeCompare(this.getDisplayName(b)));
    } else if (this.liveSort === 'favorites') {
      list = [...list].sort((a, b) => (this.isFavorite(b) ? 1 : 0) - (this.isFavorite(a) ? 1 : 0));
    }
    return list;
  }

  getFilteredMovies() {
    let list = this.catalog.movies.filter((m) => !this.isHidden(m.id));
    if (this.movieCategory === '__FAV__') list = list.filter((m) => this.isFavorite(m));
    else if (this.movieCategory !== 'ALL') list = list.filter((m) => (m.group || 'Movies') === this.movieCategory);
    if (this.movieSearch.trim()) {
      const q = this.movieSearch.trim().toLowerCase();
      list = list.filter((m) => this.getDisplayName(m).toLowerCase().includes(q));
    }
    if (this.movieSort === 'az') list = [...list].sort((a, b) => this.getDisplayName(a).localeCompare(this.getDisplayName(b)));
    else if (this.movieSort === 'rating') list = [...list].sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0));
    return list;
  }

  getFilteredSeries() {
    let list = this.catalog.series.filter((s) => !this.isHidden(s.id));
    if (this.seriesCategory === '__FAV__') list = list.filter((s) => this.isFavorite(s));
    else if (this.seriesCategory !== 'ALL') list = list.filter((s) => (s.group || 'Series') === this.seriesCategory);
    if (this.seriesSearch.trim()) {
      const q = this.seriesSearch.trim().toLowerCase();
      list = list.filter((s) => this.getDisplayName(s).toLowerCase().includes(q));
    }
    if (this.seriesSort === 'az') list = [...list].sort((a, b) => this.getDisplayName(a).localeCompare(this.getDisplayName(b)));
    else if (this.seriesSort === 'rating') list = [...list].sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0));
    return list;
  }

  setRoute(nextRoute) {
    if (nextRoute === 'live' && this.settings.liveStartsIn === 'guide') {
      nextRoute = 'epg';
    }
    if (this.route !== nextRoute) {
      this.previewEngine.destroy();
    }
    this.route = nextRoute;
    this.categorySheetOpen = false;
    if (nextRoute !== 'series') this.activeSeriesDetail = null;
    this.render();
    this.focusDefault();
    if ((nextRoute === 'live' || nextRoute === 'epg') && this.settings.livePreview && this.selectedLiveChannel) {
      this.startPreview(this.selectedLiveChannel);
    }
    if (nextRoute === 'sports' && !this.sportsMatches.length && !this.sportsLoading) {
      this.loadSports();
    }
  }

  async loadSports() {
    this.sportsLoading = true;
    this.render();
    try {
      this.sportsMatches = await fetchSportsMatches('ALL');
    } catch {
      this.sportsMatches = [];
    }
    this.sportsLoading = false;
    if (this.route === 'sports') this.render();
  }

  toggleFollowTeam(teamName) {
    const list = Array.isArray(this.settings.myTeams) ? [...this.settings.myTeams] : [];
    const idx = list.indexOf(teamName);
    if (idx >= 0) {
      list.splice(idx, 1);
      this.showToast(`Unfollowed ${teamName}`);
    } else {
      list.push(teamName);
      this.showToast(`Following ${teamName}`);
    }
    this.settings.myTeams = list;
    storage.saveSettings(this.settings);
    this.render();
  }

  focusDefault() {
    setTimeout(() => {
      const scope = this.showProfilePicker
        ? document.querySelector('.profile-picker-screen')
        : this.modal
          ? document.querySelector('.modal-box')
          : this.categorySheetOpen
            ? document.querySelector('.sheet-drawer')
            : this.playerState.open
              ? document.querySelector('.player-overlay')
              : document.querySelector('.view-body') || document;
      const first = scope?.querySelector('[data-autofocus="true"]') || scope?.querySelector('[data-focusable="true"]');
      if (first) focusElement(first);
    }, 30);
  }

  startPreview(channel) {
    this.selectedLiveChannel = channel;
    if (!this.settings.livePreview || this.playerState.open) return;
    setTimeout(() => {
      const vid = document.getElementById('preview-video');
      if (!vid || !channel?.url) return;
      this.previewEngine.attach(vid);
      this.previewEngine.load(channel.url, {
        preferredEngine: this.settings.engine,
        muted: false,
        fallbackUrl: channel.fallbackTsUrl || ''
      });
    }, 40);
  }

  openPlayer(item) {
    if (!item?.url) {
      this.showToast('No playable stream URL for this item.');
      return;
    }
    this.previewEngine.destroy();
    this.recordHistory(item);
    this.playerState = {
      open: true,
      item,
      hudVisible: true,
      drawer: null,
      stats: { engine: this.settings.engine, resolution: '', isLive: item.kind === 'live' },
      paused: false
    };
    this.render();

    const videoEl = document.getElementById('fullscreen-video');
    if (videoEl) {
      this.playerEngine.attach(videoEl);
      this.playerEngine.onStats = (stats) => {
        this.playerState.stats = stats;
        const badge = document.getElementById('hud-stream-stats');
        if (badge) badge.textContent = `${stats.engine.toUpperCase()}${stats.resolution ? ' · ' + stats.resolution : ''}`;
      };
      this.playerEngine.onError = (msg) => this.showToast(`Stream error: ${msg}`, 4000);

      const savedSec = item.kind !== 'live' && this.settings.resumeEnabled !== false ? (this.resumeMap[item.id]?.time || 0) : 0;
      const eng = item.kind === 'live' ? this.settings.engine : (this.settings.vodEngine || 'auto');
      this.playerEngine.load(item.url, {
        preferredEngine: eng,
        startTime: savedSec,
        muted: false,
        fallbackUrl: item.fallbackTsUrl || ''
      });

      clearInterval(this.resumeTimer);
      const pid = this.getActiveProfile().id;
      this.resumeTimer = setInterval(() => {
        const v = document.getElementById('fullscreen-video');
        if (!v || !this.playerState.open) return;
        const dur = v.duration;
        const cur = v.currentTime;
        const fill = document.getElementById('hud-seek-fill');
        const timeText = document.getElementById('hud-time-text');
        if (Number.isFinite(dur) && dur > 0) {
          const pct = Math.min(100, Math.max(0, (cur / dur) * 100));
          if (fill) fill.style.width = `${pct}%`;
          if (timeText) timeText.textContent = `${fmtDurationSec(cur)} / ${fmtDurationSec(dur)}`;
          if (this.playerState.item?.kind !== 'live' && cur > 5) {
            this.resumeMap[this.playerState.item.id] = { time: cur, duration: dur, updatedAt: Date.now() };
            storage.saveResumeMap(pid, this.resumeMap);
          }
        } else {
          if (fill) fill.style.width = '100%';
          if (timeText) timeText.textContent = 'LIVE';
        }
      }, 1000);
    }

    this.bumpHudAutoHide();
    this.focusDefault();
  }

  closePlayer() {
    clearInterval(this.resumeTimer);
    clearTimeout(this.hudTimer);
    this.playerEngine.destroy();
    this.playerState.open = false;
    this.playerState.drawer = null;
    this.render();
    this.focusDefault();
    if ((this.route === 'live' || this.route === 'epg') && this.settings.livePreview && this.selectedLiveChannel) {
      this.startPreview(this.selectedLiveChannel);
    }
  }

  bumpHudAutoHide() {
    this.playerState.hudVisible = true;
    const hud = document.getElementById('player-hud');
    if (hud) hud.classList.remove('hidden');
    clearTimeout(this.hudTimer);
    if (!this.playerState.drawer && !this.playerState.paused) {
      this.hudTimer = setTimeout(() => {
        this.playerState.hudVisible = false;
        const h = document.getElementById('player-hud');
        if (h) h.classList.add('hidden');
      }, 5000);
    }
  }

  zapChannel(delta) {
    const list = this.getFilteredLive();
    if (!list.length) return;
    const curId = this.playerState.open ? this.playerState.item?.id : this.selectedLiveChannel?.id;
    let idx = list.findIndex((c) => c.id === curId);
    if (idx < 0) idx = 0;
    const next = list[(idx + delta + list.length) % list.length];
    this.selectedLiveChannel = next;
    if (this.playerState.open) this.openPlayer(next);
    else { this.render(); this.startPreview(next); }
  }

  handleNumberKey(digit) {
    this.numBuffer += digit;
    if (this.numBuffer.length > 5) this.numBuffer = digit;
    let hud = document.getElementById('num-zapper-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'num-zapper-hud';
      hud.className = 'num-zapper';
      document.body.appendChild(hud);
    }
    hud.textContent = this.numBuffer;
    clearTimeout(this.numTimer);
    this.numTimer = setTimeout(() => {
      const targetNum = Number(this.numBuffer);
      this.numBuffer = '';
      hud.remove();
      const ch = this.catalog.live.find((c) => Number(c.number) === targetNum) || this.catalog.live[targetNum - 1];
      if (ch) { this.selectedLiveChannel = ch; this.openPlayer(ch); }
      else this.showToast(`Channel #${targetNum} not found`);
    }, 1100);
  }

  cycleEngine() {
    const order = ['auto', 'native', 'hls', 'mpegts'];
    this.settings.engine = order[(order.indexOf(this.settings.engine) + 1) % order.length];
    storage.saveSettings(this.settings);
    this.showToast(`Player engine: ${this.settings.engine.toUpperCase()}`);
    if (this.playerState.open && this.playerState.item) this.openPlayer(this.playerState.item);
    else this.render();
  }

  cycleAspect() {
    const order = ['contain', 'cover', 'fill'];
    this.settings.aspectRatio = order[(order.indexOf(this.settings.aspectRatio) + 1) % order.length];
    storage.saveSettings(this.settings);
    this.showToast(`Aspect ratio: ${this.settings.aspectRatio.toUpperCase()}`);
    this.render();
  }

  openItemOptions(item) {
    if (!item) return;
    this.modal = { type: 'options', data: { item } };
    this.render();
    this.focusDefault();
  }

  bindGlobalEvents() {
    // Sync Magic Remote hover with focus ring + live cinematic Movie/Series backdrop preview
    document.addEventListener('mouseover', (e) => {
      const target = e.target.closest?.('[data-focusable="true"]');
      if (target) {
        document.querySelectorAll('.is-focused').forEach((n) => n.classList.remove('is-focused'));
        target.classList.add('is-focused');
        this.onFocusChanged(target);
      }
    });

    document.addEventListener('keyup', (e) => {
      if ((e.keyCode || e.which) === LG_KEYS.OK) {
        this.okDownAt = 0;
      }
    });

    document.addEventListener('keydown', (e) => {
      const code = e.keyCode || e.which;
      const typing = isTypingTarget(document.activeElement);

      const isBack = code === LG_KEYS.BACK || code === LG_KEYS.ESC || (!typing && code === LG_KEYS.BACKSPACE);
      if (isBack) {
        e.preventDefault();
        this.handleBack();
        return;
      }

      if (typing) {
        if (code === LG_KEYS.DOWN || code === LG_KEYS.UP) {
          document.activeElement.blur();
          moveSpatialFocus(code === LG_KEYS.DOWN ? 'down' : 'up');
        }
        return;
      }

      if (code >= 48 && code <= 57) {
        if (this.settings.numberKeysTune !== false) { e.preventDefault(); this.handleNumberKey(String(code - 48)); }
        return;
      }
      if (code === LG_KEYS.CH_UP || code === LG_KEYS.PAGE_UP) { e.preventDefault(); this.zapChannel(this.settings.swapChKeys ? 1 : -1); return; }
      if (code === LG_KEYS.CH_DOWN || code === LG_KEYS.PAGE_DOWN) { e.preventDefault(); this.zapChannel(this.settings.swapChKeys ? -1 : 1); return; }

      // Color keys
      if (code === LG_KEYS.RED) { e.preventDefault(); this.setRoute('live'); return; }
      if (code === LG_KEYS.GREEN) { e.preventDefault(); this.setRoute('epg'); return; }
      if (code === LG_KEYS.YELLOW) { e.preventDefault(); this.moreSection = 'favorites'; this.setRoute('more'); return; }
      if (code === LG_KEYS.BLUE) { e.preventDefault(); this.moreSection = 'settings'; this.settingsPage = null; this.setRoute('more'); return; }

      // Player shortcuts (exact OwnTV mapping)
      if (this.playerState.open && !this.modal) {
        const video = document.getElementById('fullscreen-video');
        const step = Number(this.settings.seekStep) || 15;
        if (code === LG_KEYS.PLAY) { e.preventDefault(); video?.play().catch(() => {}); this.playerState.paused = false; this.bumpHudAutoHide(); return; }
        if (code === LG_KEYS.PAUSE) { e.preventDefault(); video?.pause(); this.playerState.paused = true; this.bumpHudAutoHide(); return; }
        if (code === LG_KEYS.STOP) { e.preventDefault(); this.closePlayer(); return; }
        if (code === LG_KEYS.REWIND && video && Number.isFinite(video.duration)) { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - step); this.bumpHudAutoHide(); return; }
        if (code === LG_KEYS.FAST_FORWARD && video && Number.isFinite(video.duration)) { e.preventDefault(); video.currentTime = Math.min(video.duration, video.currentTime + step); this.bumpHudAutoHide(); return; }

        // When HUD is hidden in Live TV: Left = Channel list, Right = Recently watched, Up/Down = Zap channel, OK = Show HUD
        if (!this.playerState.hudVisible && !this.playerState.drawer) {
          if (this.playerState.item?.kind === 'live') {
            if (code === LG_KEYS.LEFT) { e.preventDefault(); this.playerState.drawer = 'channels'; this.render(); this.focusDefault(); return; }
            if (code === LG_KEYS.RIGHT) { e.preventDefault(); this.playerState.drawer = 'recent'; this.render(); this.focusDefault(); return; }
            if (code === LG_KEYS.UP) {
              e.preventDefault();
              if (this.settings.playerUpDown === 'controls') { this.bumpHudAutoHide(); this.focusDefault(); }
              else if (this.settings.playerUpDown !== 'off') this.zapChannel(this.settings.swapChKeys ? 1 : -1);
              return;
            }
            if (code === LG_KEYS.DOWN) {
              e.preventDefault();
              if (this.settings.playerUpDown === 'controls') { this.bumpHudAutoHide(); this.focusDefault(); }
              else if (this.settings.playerUpDown !== 'off') this.zapChannel(this.settings.swapChKeys ? -1 : 1);
              return;
            }
          } else if (video && Number.isFinite(video.duration)) {
            if (code === LG_KEYS.LEFT) { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - step); this.bumpHudAutoHide(); return; }
            if (code === LG_KEYS.RIGHT) { e.preventDefault(); video.currentTime = Math.min(video.duration, video.currentTime + step); this.bumpHudAutoHide(); return; }
          }
          if (code === LG_KEYS.OK) { e.preventDefault(); this.bumpHudAutoHide(); this.focusDefault(); return; }
        }
        this.bumpHudAutoHide();
      }

      // Long-press OK detection for OwnTV Options menu
      if (code === LG_KEYS.OK) {
        if (e.repeat) {
          if (this.okDownAt && Date.now() - this.okDownAt > 550) {
            this.okDownAt = 0;
            const focused = document.querySelector('.is-focused') || document.activeElement;
            const itemId = focused?.getAttribute('data-live-ch') || focused?.getAttribute('data-play-movie') || focused?.getAttribute('data-open-series');
            if (itemId) {
              const found = this.catalog.live.find((x) => x.id === itemId)
                || this.catalog.movies.find((x) => x.id === itemId)
                || this.catalog.series.find((x) => x.id === itemId);
              if (found) { e.preventDefault(); this.openItemOptions(found); return; }
            }
          }
          return;
        }
        this.okDownAt = Date.now();
        const focused = document.querySelector('.is-focused') || document.activeElement;
        if (focused && focused.getAttribute('data-focusable') === 'true') {
          e.preventDefault();
          focused.click();
        }
        return;
      }

      // Spatial D-pad
      const scope = this.showProfilePicker
        ? document.querySelector('.profile-picker-screen')
        : this.modal
          ? document.querySelector('.modal-box')
          : this.categorySheetOpen
            ? document.querySelector('.sheet-drawer')
            : this.playerState.open
              ? document.querySelector('.player-overlay')
              : document;

      let moved = null;
      if (code === LG_KEYS.LEFT) { e.preventDefault(); moved = moveSpatialFocus('left', scope); }
      else if (code === LG_KEYS.RIGHT) { e.preventDefault(); moved = moveSpatialFocus('right', scope); }
      else if (code === LG_KEYS.UP) { e.preventDefault(); moved = moveSpatialFocus('up', scope); }
      else if (code === LG_KEYS.DOWN) { e.preventDefault(); moved = moveSpatialFocus('down', scope); }

      if (moved) this.onFocusChanged(moved);
    });
  }

  onFocusChanged(el) {
    // Live-update cinematic Movie/Series hero as user navigates posters (matches Movies.png!)
    const movieId = el.getAttribute('data-play-movie');
    if (movieId && this.route === 'movies') {
      const m = this.catalog.movies.find((x) => x.id === movieId);
      if (m && m.id !== this.focusedMovie?.id) {
        this.focusedMovie = m;
        this.updateCinematicHero(m);
      }
    }
    const seriesId = el.getAttribute('data-open-series');
    if (seriesId && this.route === 'series' && !this.activeSeriesDetail) {
      const s = this.catalog.series.find((x) => x.id === seriesId);
      if (s && s.id !== this.focusedSeries?.id) {
        this.focusedSeries = s;
        this.updateCinematicHero(s);
      }
    }
    const settingKey = el.getAttribute('data-setting-row');
    if (settingKey && settingKey !== this.focusedSettingKey) {
      this.focusedSettingKey = settingKey;
      this.updateSettingsHelpPanel(settingKey);
    }
  }

  updateSettingsHelpPanel(key) {
    const panel = document.getElementById('settings-help-panel');
    const row = SETTINGS_ROWS.find((r) => r.key === key);
    if (!panel || !row) return;
    const pinned = (this.settings.pinnedQuick || []).includes(row.key);
    const val = row.getValue(this);
    const choicesHtml = row.type === 'choice' && Array.isArray(row.options) ? `
      <hr style="border:0;border-top:1px solid var(--border-subtle);margin:14px 0;" />
      <div style="font-size:12px;font-weight:800;letter-spacing:0.1em;color:var(--text-muted);margin-bottom:8px;">CHOICES</div>
      ${row.options.map((opt) => {
        const lbl = row.labels?.[opt] || String(opt);
        const cur = String(this.settings[row.key] ?? '') === String(opt);
        const rec = String(row.recommended ?? '') === String(opt);
        return `<div style="display:flex;align-items:center;gap:10px;padding:4px 0;font-size:16px;color:${cur ? 'var(--text-primary)' : 'var(--text-secondary)'};font-weight:${cur ? '700' : '500'};">
          <span style="color:${cur ? 'var(--accent-bright)' : 'var(--text-muted)'};">${cur ? '◉' : '○'}</span>
          <span>${esc(lbl)}</span>
          ${rec ? '<span class="badge fav">RECOMMENDED</span>' : ''}
        </div>`;
      }).join('')}
    ` : row.type === 'switch' ? `
      <hr style="border:0;border-top:1px solid var(--border-subtle);margin:14px 0;" />
      <div style="font-size:12px;font-weight:800;letter-spacing:0.1em;color:var(--text-muted);margin-bottom:8px;">STATE</div>
      <div style="font-size:16px;font-weight:700;color:var(--accent-bright);">${val ? '◉ On' : '○ Off'}</div>
    ` : '';

    panel.innerHTML = `
      <div style="font-size:12px;font-weight:800;letter-spacing:0.12em;color:var(--text-muted);text-transform:uppercase;">${esc(row.title)}</div>
      <p style="font-size:16px;color:var(--text-secondary);line-height:1.5;margin-top:6px;">${esc(row.help || row.desc)}</p>
      ${choicesHtml}
      <div style="margin-top:16px;font-size:14px;color:var(--text-muted);display:flex;gap:12px;flex-wrap:wrap;">
        <span><span class="key-cap">OK</span>Change</span>
        <span>${pinned ? '★ Pinned in Quick' : '☆ Click ★ to Pin'}</span>
      </div>
    `;
  }

  updateCinematicHero(item) {
    const titleEl = document.getElementById('cinematic-title');
    const metaEl = document.getElementById('cinematic-meta');
    const descEl = document.getElementById('cinematic-desc');
    const bgImg = document.getElementById('cinematic-bg-img');
    if (titleEl) titleEl.textContent = this.getDisplayName(item);
    if (metaEl) metaEl.textContent = [item.year, item.group, item.rating ? `★ ${item.rating}` : ''].filter(Boolean).join(' · ');
    if (descEl) descEl.textContent = item.plot || 'Press OK to play or open details. Hold OK for options.';
    if (bgImg && item.logo) { bgImg.src = item.logo; bgImg.style.display = 'block'; }
  }

  async openQrRemote() {
    this.closeQrPoll();
    this.showToast('Generating QR pairing code...');
    try {
      const session = await createQrPairingSession();
      this.modal = { type: 'qrRemote', data: { session } };
      this.render();
      this.focusDefault();
      this.stopQrPoll = startQrPolling(session, async (payload) => {
        this.closeQrPoll();
        this.modal = null;
        this.render();
        this.showToast('Received from phone! Importing...');
        if (payload.kind === 'xtream') {
          await this.addXtream(payload.name || 'Xtream IPTV', payload.server, payload.username, payload.password);
        } else if (payload.kind === 'm3u') {
          await this.addM3uUrl(payload.name || 'M3U Playlist', payload.url);
        } else if (payload.kind === 'epg') {
          await this.refreshEpg(payload.url);
        }
      });
    } catch (err) {
      this.showToast(`QR error: ${err.message}`, 4500);
    }
  }

  closeQrPoll() {
    if (this.stopQrPoll) {
      this.stopQrPoll();
      this.stopQrPoll = null;
    }
  }

  handleBack() {
    if (this.showProfilePicker) { this.showProfilePicker = false; this.render(); this.focusDefault(); return; }
    if (this.modal) { this.closeQrPoll(); this.modal = null; this.render(); this.focusDefault(); return; }
    if (this.categorySheetOpen) { this.categorySheetOpen = false; this.render(); this.focusDefault(); return; }
    if (this.playerState.open) {
      if (this.playerState.drawer) { this.playerState.drawer = null; this.render(); this.bumpHudAutoHide(); return; }
      this.closePlayer();
      return;
    }
    if (this.activeSeriesDetail) { this.activeSeriesDetail = null; this.render(); this.focusDefault(); return; }
    if (this.route === 'more' && this.moreSection === 'settings' && this.settingsPage) {
      this.settingsPage = null;
      this.showAddSourceForm = false;
      this.render();
      this.focusDefault();
      return;
    }
    if (this.route !== 'home') { this.setRoute('home'); return; }
    this.modal = { type: 'exit' };
    this.render();
    this.focusDefault();
  }

  /* ---- Source & Profile Actions ---- */
  async addM3uUrl(name, url) {
    if (!url.trim()) return this.showToast('Enter an M3U playlist URL');
    this.showToast('Importing M3U playlist...');
    try {
      const id = 'src_' + Date.now();
      const source = { id, type: 'm3u', name: name.trim() || 'M3U Playlist', url: url.trim(), counts: {} };
      const catalog = await fetchM3uSource(source);
      source.counts = { live: catalog.live.length, movies: catalog.movies.length, series: catalog.series.length };
      await storage.saveCatalog(id, catalog);
      this.sources.push(source);
      storage.saveSources(this.sources);
      this.settings.activeSourceId = id;
      storage.saveSettings(this.settings);
      await this.loadActiveCatalog();
      this.showAddSourceForm = false;
      this.selectedPlaylistId = id;
      this.render();
      this.showToast(`Loaded ${catalog.live.length} live · ${catalog.movies.length} movies · ${catalog.series.length} series`);
    } catch (err) {
      this.showToast(`M3U error: ${err.message}`, 5000);
    }
  }

  async addXtream(name, server, username, password) {
    let srv = (server || '').trim();
    const usr = (username || '').trim();
    const pwd = (password || '').trim();
    if (!srv || !usr || !pwd) return this.showToast('Fill Server, Username & Password');
    if (!/^https?:\/\//i.test(srv)) srv = 'http://' + srv;
    this.showToast('Connecting to Xtream Codes...');
    try {
      const id = 'src_' + Date.now();
      const source = { id, type: 'xtream', name: name.trim() || 'Xtream IPTV', server: srv, username: usr, password: pwd, counts: {} };
      const catalog = await fetchXtreamSource(source);
      source.counts = {
        live: catalog.liveCategories?.length ? `${catalog.liveCategories.length} cats` : catalog.live.length,
        movies: catalog.vodCategories?.length ? `${catalog.vodCategories.length} cats` : catalog.movies.length,
        series: catalog.seriesCategories?.length ? `${catalog.seriesCategories.length} cats` : catalog.series.length
      };
      await storage.saveCatalog(id, catalog);
      this.sources.push(source);
      storage.saveSources(this.sources);
      if (catalog.epgUrl && !this.settings.epgUrl) this.settings.epgUrl = catalog.epgUrl;
      this.settings.activeSourceId = id;
      storage.saveSettings(this.settings);
      await this.loadActiveCatalog();
      this.showAddSourceForm = false;
      this.selectedPlaylistId = id;
      this.render();
      this.showToast(`Connected! ${catalog.liveCategories?.length || 0} Live · ${catalog.vodCategories?.length || 0} Movie · ${catalog.seriesCategories?.length || 0} Series categories`, 4500);
    } catch (err) {
      this.showToast(`Xtream error: ${err.message}`, 5000);
    }
  }

  async addDemoSource() {
    const id = 'src_demo_' + Date.now();
    const catalog = buildDemoCatalog(id);
    const source = { id, type: 'demo', name: 'Open-Source Test Streams', counts: { live: catalog.live.length, movies: catalog.movies.length, series: catalog.series.length } };
    await storage.saveCatalog(id, catalog);
    this.sources.push(source);
    storage.saveSources(this.sources);
    this.settings.activeSourceId = id;
    storage.saveSettings(this.settings);
    await this.loadActiveCatalog();
    this.showAddSourceForm = false;
    this.render();
    this.showToast('Loaded open-source test streams');
  }

  async switchSource(sourceId) {
    this.settings.activeSourceId = sourceId;
    storage.saveSettings(this.settings);
    this.liveCategory = 'ALL';
    this.movieCategory = 'ALL';
    this.seriesCategory = 'ALL';
    await this.loadActiveCatalog();
    this.render();
  }

  async refreshSource(source) {
    if (!source) return;
    this.showToast(`Re-syncing ${source.name}...`);
    try {
      const catalog = source.type === 'xtream' ? await fetchXtreamSource(source) : await fetchM3uSource(source);
      source.counts = { live: catalog.live.length, movies: catalog.movies.length, series: catalog.series.length };
      storage.saveSources(this.sources);
      await storage.saveCatalog(source.id, catalog);
      await this.loadActiveCatalog();
      this.render();
      this.showToast(`Re-synced ${source.name} (${catalog.live.length} channels)`);
    } catch (err) {
      this.showToast(`Re-sync failed: ${err.message}`, 5000);
    }
  }

  async deleteSource(sourceId) {
    this.sources = this.sources.filter((s) => s.id !== sourceId);
    storage.saveSources(this.sources);
    await storage.deleteCatalog(sourceId);
    if (this.settings.activeSourceId === sourceId) {
      this.settings.activeSourceId = this.sources[0]?.id || 'ALL';
      storage.saveSettings(this.settings);
    }
    this.selectedPlaylistId = this.sources[0]?.id || null;
    await this.loadActiveCatalog();
    this.render();
    this.showToast('Playlist deleted');
  }

  async refreshEpg(url) {
    const target = (url || this.settings.epgUrl || '').trim();
    if (!target) return this.showToast('Enter an XMLTV EPG URL first');
    this.settings.epgUrl = target;
    storage.saveSettings(this.settings);
    this.showToast('Updating XMLTV TV Guide...');
    try {
      this.epg = await fetchAndParseXmltv(target);
      await storage.saveEpg(this.epg);
      this.render();
      this.showToast(`EPG loaded for ${Object.keys(this.epg.byChannel).length} channels`);
    } catch (err) {
      this.showToast(`EPG error: ${err.message}`, 5000);
    }
  }

  async openSeriesDetail(seriesItem) {
    if (seriesItem.url) { this.openPlayer(seriesItem); return; }
    const source = this.sources.find((s) => s.id === seriesItem.sourceId) || this.sources[0];
    if (!source || source.type !== 'xtream' || !seriesItem.seriesId) {
      return this.showToast('No episodes found for this series');
    }
    this.showToast(`Loading seasons for ${this.getDisplayName(seriesItem)}...`);
    try {
      const data = await fetchXtreamSeriesEpisodes(source, seriesItem.seriesId);
      this.activeSeriesDetail = {
        series: seriesItem,
        info: data.info || {},
        seasons: data.seasons || [],
        selectedSeason: data.seasons[0]?.season ?? null,
        epView: 'grid',
        epSort: 'asc'
      };
      this.route = 'series';
      this.render();
      this.focusDefault();
    } catch (err) {
      this.showToast(`Failed loading episodes: ${err.message}`, 4500);
    }
  }

  selectProfile(profileId) {
    this.activeProfileId = profileId;
    storage.saveActiveProfileId(profileId);
    this.loadProfileData();
    this.showProfilePicker = false;
    this.render();
    this.focusDefault();
    this.showToast(`Switched to ${this.getActiveProfile().name}`);
  }

  /* ---- Rendering ---- */
  render() {
    const profile = this.getActiveProfile();
    const avatar = this.getAvatar(profile.avatarId);
    const lastWatched = this.history[0] || null;
    const backdropItem = this.getBackdropItem();

    this.root.innerHTML = `
      ${backdropItem?.logo ? `<div class="screen-backdrop"><img id="cinematic-bg-img" src="${esc(backdropItem.logo)}" alt="" onerror="this.style.display='none'" /></div>` : '<div class="screen-backdrop"><img id="cinematic-bg-img" style="display:none" alt="" /></div>'}

      <div class="shell">
        <aside class="nav-rail-wrap">
          <nav class="nav-rail" aria-label="OwnTV navigation">
            <div class="nav-brand"><img src="${this.settings.appIcon === 'olive' ? './icon.png' : './icon-sunflower.png'}" alt="OwnTV" /></div>
            ${NAV_ITEMS.filter((n) => n.id !== 'sports' || this.settings.showSportsTab !== false).map((n) => `
              <button class="nav-item ${this.route === n.id ? 'active' : ''}" data-focusable="true" data-nav="${n.id}" tabindex="0" aria-label="${n.label}">
                <svg viewBox="0 0 24 24">${n.icon}</svg>
                <span class="nav-tooltip">${n.label}</span>
              </button>
            `).join('')}
            <button class="nav-avatar-btn" style="background:${avatar.bg}" data-focusable="true" data-action="open-profile-picker" tabindex="0" title="Switch Profile (${esc(profile.name)})">
              ${avatar.emoji}
            </button>
          </nav>
        </aside>

        <main class="main-stage">
          ${this.renderTopBar(lastWatched)}
          <section class="view-body">
            ${this.renderCurrentView()}
          </section>
        </main>
      </div>

      ${this.categorySheetOpen ? this.renderCategorySheet() : ''}
      ${this.playerState.open ? this.renderPlayerOverlay() : ''}
      ${this.showProfilePicker ? this.renderProfilePicker() : ''}
      ${this.modal ? this.renderModal() : ''}
    `;

    this.bindDomHandlers();
    this.startClock();
  }

  getHeroItems() {
    const pool = [...this.catalog.movies.slice(0, 5), ...this.catalog.series.slice(0, 5), ...this.history.slice(0, 3), ...this.catalog.live.slice(0, 2)];
    const seen = new Set();
    return pool.filter((x) => {
      if (!x || seen.has(x.id)) return false;
      seen.add(x.id);
      return true;
    }).slice(0, 8);
  }

  getBackdropItem() {
    if (this.route === 'home') {
      const items = this.getHeroItems();
      return items[this.heroIndex % Math.max(1, items.length)] || null;
    }
    if (this.route === 'movies') return this.focusedMovie || this.catalog.movies[0] || null;
    if (this.route === 'series') return this.activeSeriesDetail?.series || this.focusedSeries || this.catalog.series[0] || null;
    return null;
  }

  renderTopBar(lastWatched) {
    let leftHtml = '';
    if (this.route === 'live') {
      const catLabel = this.liveCategory === 'ALL' ? 'All channels' : this.liveCategory === '__FAV__' ? 'Favorites' : this.liveCategory;
      leftHtml = `
        <div class="page-title">Live TV</div>
        <button class="page-crumb" data-focusable="true" data-action="open-cat-sheet" tabindex="0">‹ ${esc(catLabel)}</button>
        <span class="page-count">· ${this.getFilteredLive().length} channels</span>
      `;
    } else if (this.route === 'movies') {
      const catLabel = this.movieCategory === 'ALL' ? 'All movies' : this.movieCategory === '__FAV__' ? 'Favorites' : this.movieCategory;
      leftHtml = `
        <div class="page-title">Movies</div>
        <button class="page-crumb" data-focusable="true" data-action="open-cat-sheet" tabindex="0">‹ ${esc(catLabel)}</button>
        <span class="page-count">· ${this.getFilteredMovies().length} titles</span>
      `;
    } else if (this.route === 'series' && this.activeSeriesDetail) {
      leftHtml = `
        <button class="page-crumb" data-focusable="true" data-action="close-series-detail" tabindex="0">‹ Series · ${esc(this.activeSeriesDetail.series.group || 'Shows')}</button>
      `;
    } else if (this.route === 'series') {
      const catLabel = this.seriesCategory === 'ALL' ? 'All series' : this.seriesCategory === '__FAV__' ? 'Favorites' : this.seriesCategory;
      leftHtml = `
        <div class="page-title">Series</div>
        <button class="page-crumb" data-focusable="true" data-action="open-cat-sheet" tabindex="0">‹ ${esc(catLabel)}</button>
        <span class="page-count">· ${this.getFilteredSeries().length} shows</span>
      `;
    } else if (this.route === 'epg') {
      leftHtml = `<div class="page-title">TV Guide</div><span class="page-count">· ${Object.keys(this.epg.byChannel).length} channels with EPG</span>`;
    } else if (this.route === 'sports') {
      leftHtml = `
        <div class="page-title">Sports</div>
        <div class="sports-tabs">
          <button class="tool-btn ${this.sportsTab === 'scores' ? 'btn-primary' : ''}" data-focusable="true" data-sports-tab="scores" tabindex="0">☰ Scores</button>
          <button class="tool-btn ${this.sportsTab === 'leagues' ? 'btn-primary' : ''}" data-focusable="true" data-sports-tab="leagues" tabindex="0">🏆 Leagues</button>
        </div>
      `;
    } else if (this.route === 'search') {
      leftHtml = `<div class="page-title">Search</div>`;
    } else if (this.route === 'more') {
      leftHtml = this.settingsPage
        ? `<button class="page-crumb" data-focusable="true" data-action="settings-back" tabindex="0">‹ Settings</button><div class="page-title" style="font-size:26px;">${esc(SETTINGS_TILES.find((t) => t.id === this.settingsPage)?.title || '')}</div>`
        : `<div class="page-title"></div>`;
    }

    return `
      <header class="topbar">
        <div class="topbar-left">${leftHtml}</div>
        <div class="topbar-right">
          ${lastWatched ? `
            <button class="top-pill" data-focusable="true" data-action="resume-last" tabindex="0">
              <span class="play-tri">${lastWatched.kind === 'live' ? '📺' : '▶'}</span>
              <span style="color:var(--text-secondary);font-size:13px;">${lastWatched.kind === 'live' ? 'Last channel' : 'Resume'}</span>
              <span class="trunc">${esc(this.getDisplayName(lastWatched))}</span>
            </button>
          ` : ''}
          <button class="top-pill" data-focusable="true" data-action="open-source-picker" tabindex="0">
            <span style="color:var(--accent-bright);">📺</span>
            <span class="trunc">${esc(this.getActiveSourceLabel())}</span>
            <span style="opacity:0.6;">▾</span>
          </button>
          ${this.settings.showClock !== false ? `
            <div class="clock-box">
              <div class="clock-time" id="topbar-clock-time">--:--</div>
              <div class="clock-date" id="topbar-clock-date">---</div>
            </div>
          ` : ''}
        </div>
      </header>
    `;
  }

  renderCurrentView() {
    switch (this.route) {
      case 'home': return this.renderHome();
      case 'live': return this.renderLive();
      case 'sports': return this.renderSports();
      case 'epg': return this.renderEpg();
      case 'movies': return this.renderMovies();
      case 'series': return this.activeSeriesDetail ? this.renderSeriesDetail() : this.renderSeries();
      case 'search': return this.renderSearch();
      case 'more': return this.renderMoreHub();
      default: return this.renderHome();
    }
  }

  renderHome() {
    if (!this.sources.length) {
      return `
        <div class="hero-stage" style="max-width:900px;">
          <div class="hero-eyebrow">● OWNTV FOR LG WEBOS <span class="hero-pill-tag">PLAYER ONLY</span></div>
          <h1 class="hero-title">Bring your own IPTV</h1>
          <p class="hero-desc">Add your M3U playlist or Xtream Codes account in Sources &amp; guide, or load open-source test streams to try hardware-accelerated playback right away.</p>
          <div class="hero-actions">
            <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="open-qr-remote" tabindex="0">📱 Add from Phone (QR)</button>
            <button class="btn" data-focusable="true" data-action="goto-add-source" tabindex="0">＋ Type on TV</button>
            <button class="btn" data-focusable="true" data-action="load-demo" tabindex="0">▶ Open-Source Test Streams</button>
          </div>
        </div>
      `;
    }

    const heroItems = this.getHeroItems();
    const hero = heroItems[this.heroIndex % Math.max(1, heroItems.length)] || null;
    const favLive = this.favorites.filter((f) => f.kind === 'live');
    const movieHistory = this.history.filter((h) => h.kind === 'movies');

    return `
      <div class="hero-stage">
        <div class="hero-eyebrow">
          ↗ #${(this.heroIndex % Math.max(1, heroItems.length)) + 1} in Your Library · ${esc(hero?.group || 'FEATURED')}
          <span class="hero-pill-tag">IN YOUR PLAYLIST</span>
        </div>
        <h1 class="hero-title">${esc(hero ? this.getDisplayName(hero) : 'OwnTV')}</h1>
        <div class="hero-meta">
          ${hero?.year ? `<span>${esc(hero.year)}</span>` : ''}
          ${hero?.rating ? `<span style="color:#d97706;">★ ${esc(hero.rating)}</span>` : ''}
          <span>${this.catalog.live.length} Live · ${this.catalog.movies.length} Movies · ${this.catalog.series.length} Series</span>
        </div>
        <p class="hero-desc">${esc(hero?.plot || 'Resume watching or explore Live TV, Sports, TV Guide, Movies, and Series from the left rail.')}</p>
        <div class="hero-actions">
          ${hero ? `<button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-play-hero="true" tabindex="0">${hero.kind === 'series' ? '▤ Open episodes' : '▶ Play'}</button>` : ''}
          ${hero ? `<button class="btn" data-focusable="true" data-action="fav-hero" tabindex="0">${this.isFavorite(hero) ? '♥ Favorited' : '♡ Favorite'}</button>` : ''}
          ${heroItems.length > 1 ? `<button class="btn" data-focusable="true" data-action="next-hero" tabindex="0">Next ›</button>` : ''}
        </div>
        ${heroItems.length > 1 ? `
          <div class="carousel-dots">
            ${heroItems.map((_, idx) => `<span class="carousel-dot ${idx === (this.heroIndex % heroItems.length) ? 'active' : ''}"></span>`).join('')}
          </div>
        ` : ''}
      </div>

      ${this.history.length && this.settings.showKeepWatching !== false ? `
        <div class="rail-section">
          <div class="section-header"><h2 class="section-title">Keep watching</h2><span class="section-meta">${this.history.length}</span></div>
          <div class="card-row">
            ${this.history.slice(0, 14).map((item, idx) => {
              const res = this.resumeMap[item.id];
              const pct = res && res.duration ? Math.min(100, Math.round((res.time / res.duration) * 100)) : 0;
              const leftMin = res && res.duration ? Math.max(1, Math.round((res.duration - res.time) / 60)) : 0;
              return `
                <button class="media-card" data-focusable="true" data-play-history="${idx}" tabindex="0">
                  <div class="media-thumb ${item.kind === 'live' ? 'logo-mode' : ''}">
                    ${item.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((item.name || '?')[0])}</span>`}
                    ${pct > 0 ? `<div class="progress-strip"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
                  </div>
                  <div class="media-info">
                    <div class="media-title">${esc(this.getDisplayName(item))}</div>
                    <div class="media-sub">${leftMin ? `${leftMin} min left` : esc(item.group || 'Recently watched')}</div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      ${movieHistory.length && this.settings.showKeepWatching !== false ? `
        <div class="rail-section">
          <div class="section-header"><h2 class="section-title">Continue watching movies</h2><span class="section-meta">${movieHistory.length}</span></div>
          <div class="card-row">
            ${movieHistory.slice(0, 12).map((m) => `
              <button class="poster-card" style="width:186px;flex-shrink:0;" data-focusable="true" data-play-movie="${esc(m.id)}" tabindex="0">
                <div class="poster-img">
                  ${m.logo ? `<img src="${esc(m.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((m.name || '?')[0])}</span>`}
                </div>
                <div class="poster-title">${esc(this.getDisplayName(m))}</div>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${favLive.length ? `
        <div class="rail-section">
          <div class="section-header"><h2 class="section-title">Favorite channels</h2><span class="section-meta">On now</span></div>
          <div class="card-row">
            ${favLive.slice(0, 14).map((ch, idx) => `
              <button class="media-card" data-focusable="true" data-play-fav="${idx}" tabindex="0">
                <div class="media-thumb logo-mode">
                  ${ch.logo ? `<img src="${esc(ch.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((ch.name || '?')[0])}</span>`}
                </div>
                <div class="media-info">
                  <div class="media-title">${esc(this.getDisplayName(ch))}</div>
                  <div class="media-sub">${esc(ch.group || 'Live TV')}</div>
                </div>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;
  }

  renderLive() {
    if (!this.catalog.live.length) {
      return `
        <div class="empty-state">
          <h3>No Live TV channels</h3>
          <p>Add an M3U playlist or Xtream Codes source in Settings → Sources &amp; guide.</p>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-add-source" tabindex="0">＋ Add Playlist</button>
        </div>
      `;
    }

    const filtered = this.getFilteredLive();
    const visible = filtered.slice(0, this.liveLimit);
    const active = this.selectedLiveChannel || visible[0];
    const epgInfo = getChannelEpg(this.epg, active, this.settings.epgOffsetHours);
    const nowPct = epgInfo.now ? Math.min(100, Math.max(0, Math.round(((Date.now() - epgInfo.now.start) / (epgInfo.now.stop - epgInfo.now.start)) * 100))) : 0;
    const minLeft = epgInfo.now ? Math.max(1, Math.round((epgInfo.now.stop - Date.now()) / 60000)) : 0;

    const separateCats = this.settings.liveLayout === 'separate' ? `
      <div class="panel">
        <div class="panel-list">
          ${this.getCategories(this.catalog.live, 'live').map((c) => `
            <button class="cat-item ${this.liveCategory === c.name ? 'active' : ''}" data-focusable="true" data-live-cat="${esc(c.name)}" tabindex="0">
              <span class="name">${esc(c.label)}</span><span class="count">${c.count}</span>
            </button>
          `).join('')}
        </div>
      </div>
    ` : '';

    return `
      <div class="${this.settings.liveLayout === 'separate' ? 'live-grid-3' : 'live-grid-2'}">
        ${separateCats}
        <div style="display:flex;flex-direction:column;min-height:0;">
          <div class="tool-row">
            <input class="tv-input" style="max-width:280px;padding:8px 14px;font-size:15px;" id="live-filter-input" placeholder="🔍 Search channels..." value="${esc(this.liveSearch)}" />
            <button class="tool-btn" data-focusable="true" data-action="cycle-live-sort" tabindex="0">⇅ ${esc(this.liveSort === 'provider' ? 'Provider' : this.liveSort === 'az' ? 'A–Z' : 'Favorites')}</button>
            <button class="tool-btn" data-focusable="true" data-nav="epg" tabindex="0">⊞ Guide view</button>
            <button class="tool-btn" data-focusable="true" data-action="open-cat-sheet" tabindex="0">☰ Categories</button>
          </div>
          <div class="panel-list" style="padding:2px 4px;">
            ${visible.map((ch, i) => {
              const info = getChannelEpg(this.epg, ch, this.settings.epgOffsetHours);
              const pct = info.now ? Math.min(100, Math.max(0, Math.round(((Date.now() - info.now.start) / (info.now.stop - info.now.start)) * 100))) : 0;
              const isAct = active && ch.id === active.id;
              return `
                <button class="channel-row ${isAct ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-live-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num">${esc(ch.number)}</span>
                  <span class="ch-logo">${ch.logo ? `<img src="${esc(ch.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : esc((ch.name || '?')[0])}</span>
                  <span class="ch-meta">
                    <div class="ch-name">${esc(this.getDisplayName(ch))}</div>
                    <div class="ch-epg">${esc(info.now ? `${info.now.title}` : ch.group)}</div>
                    ${pct > 0 ? `<div class="ch-prog-bar"><div class="ch-prog-fill" style="width:${pct}%"></div></div>` : ''}
                  </span>
                  <span class="ch-badges">
                    ${this.isFavorite(ch) ? '<span class="badge fav">♥</span>' : ''}
                    ${ch.catchup ? '<span class="badge">↺</span>' : ''}
                    <span class="badge">HD</span>
                  </span>
                </button>
              `;
            }).join('')}
            ${filtered.length > visible.length ? `<button class="btn btn-sm" data-focusable="true" data-action="live-load-more" tabindex="0">Show more (${filtered.length - visible.length})</button>` : ''}
          </div>
        </div>

        <div class="preview-col">
          <div class="preview-video-box">
            <video id="preview-video" playsinline autoplay></video>
            <div class="preview-overlay-top">
              <span class="live-pill"><span class="live-dot"></span> LIVE</span>
              <span class="live-pill">${esc(this.settings.engine.toUpperCase())}</span>
            </div>
            ${active ? `
              <div class="preview-overlay-bottom">
                <span style="font-size:14px;color:var(--text-secondary);">${esc(active.number)}</span>
                <strong style="font-size:16px;">${esc(this.getDisplayName(active))}</strong>
              </div>
            ` : ''}
          </div>
          <div class="preview-details">
            <div class="preview-prog-title">${esc(epgInfo.now ? epgInfo.now.title : this.getDisplayName(active))}</div>
            <div class="preview-prog-time">
              ${epgInfo.now ? `${fmtTime(epgInfo.now.start)} – ${fmtTime(epgInfo.now.stop)} · ${minLeft} min left` : esc(active?.group || '')}
            </div>
            ${nowPct > 0 ? `<div class="ch-prog-bar" style="height:4px;"><div class="ch-prog-fill" style="width:${nowPct}%"></div></div>` : ''}
            <p style="font-size:16px;color:var(--text-secondary);line-height:1.45;">
              ${esc(epgInfo.now?.desc || 'Press OK to watch fullscreen, or Hold OK for channel options (favorite, rename, hide).')}
            </p>
            ${epgInfo.next ? `<div class="preview-next-line"><span><strong>${fmtTime(epgInfo.next.start)}</strong> ${esc(epgInfo.next.title)}</span></div>` : ''}
            <div style="display:flex;gap:10px;margin-top:auto;padding-top:8px;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-action="watch-selected-live" tabindex="0">▶ Watch</button>
              <button class="btn btn-sm" data-focusable="true" data-action="options-selected-live" tabindex="0">⋯ Options</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderSports() {
    if (this.sportsTab === 'leagues') {
      return `
        <div class="settings-grid">
          ${SPORTS_LEAGUES.map((lg, i) => `
            <button class="settings-tile" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-sports-filter="${esc(lg.group)}" tabindex="0">
              <div class="settings-tile-top"><span>🏆 ${esc(lg.group)}</span></div>
              <div class="settings-tile-title">${esc(lg.name)}</div>
              <div class="settings-tile-sub">View live scores &amp; upcoming fixtures</div>
            </button>
          `).join('')}
        </div>
      `;
    }

    const myTeams = this.settings.myTeams || [];
    let list = this.sportsMatches;
    if (this.sportsFilter === 'MY_TEAMS') {
      list = list.filter((m) => myTeams.includes(m.home.name) || myTeams.includes(m.away.name));
    } else if (this.sportsFilter !== 'ALL') {
      list = list.filter((m) => m.group === this.sportsFilter);
    }

    const liveCount = list.filter((m) => m.state === 'in').length;
    return `
      <div style="font-size:15px;color:var(--text-secondary);margin-bottom:14px;">
        <strong style="color:var(--accent-bright);">Today</strong> · ${liveCount} live · ${list.length} matches · Scores: ESPN
      </div>
      <div class="tool-row">
        ${[
          { id: 'ALL', label: 'All' },
          { id: 'MY_TEAMS', label: `☆ My teams (${myTeams.length})` },
          { id: 'Football', label: '⚽ Football' },
          { id: 'Basketball', label: '🏀 Basketball' },
          { id: 'NFL', label: '🏈 NFL' }
        ].map((f, i) => `
          <button class="btn btn-sm ${this.sportsFilter === f.id ? 'btn-primary' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-sports-filter="${f.id}" tabindex="0">${f.label}</button>
        `).join('')}
        <button class="btn btn-sm" data-focusable="true" data-action="refresh-sports" tabindex="0">↻ Refresh</button>
      </div>

      ${this.sportsLoading ? '<div class="empty-state"><h3>Loading live scores from ESPN...</h3></div>' : !list.length ? `
        <div class="empty-state"><h3>No matches in this filter</h3><p>Try switching back to All or refreshing scores.</p></div>
      ` : `
        <div class="section-header"><h2 class="section-title">${liveCount ? 'Live &amp; Starting soon' : 'Starting soon / Recent'}</h2></div>
        <div class="sports-card-row">
          ${list.slice(0, 36).map((m) => `
            <button class="match-card" data-focusable="true" data-sports-match="${esc(m.home.name)}" tabindex="0">
              <div class="match-card-head">
                <span>${esc(m.league)}</span>
                <span style="${m.state === 'in' ? 'color:#ef4444;font-weight:800;' : ''}">${m.state === 'in' ? '● ' + esc(m.statusText) : fmtTime(new Date(m.date).getTime())}</span>
              </div>
              <div class="match-team-row">
                <div class="match-team-left">
                  ${m.home.logo ? `<img class="match-crest" src="${esc(m.home.logo)}" alt="" onerror="this.remove()" />` : ''}
                  <span class="match-team-name">${esc(m.home.name)}</span>
                </div>
                ${m.state !== 'pre' ? `<span class="match-score">${esc(m.home.score)}</span>` : ''}
              </div>
              <div class="match-team-row">
                <div class="match-team-left">
                  ${m.away.logo ? `<img class="match-crest" src="${esc(m.away.logo)}" alt="" onerror="this.remove()" />` : ''}
                  <span class="match-team-name">${esc(m.away.name)}</span>
                </div>
                ${m.state !== 'pre' ? `<span class="match-score">${esc(m.away.score)}</span>` : ''}
              </div>
              ${m.venue ? `<div class="match-venue">${esc(m.venue)}</div>` : ''}
            </button>
          `).join('')}
        </div>
      `}
    `;
  }

  renderEpg() {
    const channels = this.getFilteredLive().slice(0, 60);
    if (!channels.length) {
      return `<div class="empty-state"><h3>No channels for TV Guide</h3><button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-add-source" tabindex="0">Add Playlist</button></div>`;
    }
    const active = this.selectedLiveChannel || channels[0];
    const activeEpg = getChannelEpg(this.epg, active, this.settings.epgOffsetHours);
    const now = Date.now();
    const baseHour = new Date(now);
    baseHour.setMinutes(0, 0, 0);
    const startWindow = baseHour.getTime();
    const slots = Array.from({ length: 8 }, (_, i) => startWindow + i * 30 * 60 * 1000);
    const nowOffsetPx = 280 + Math.round(((now - startWindow) / (30 * 60 * 1000)) * 220);

    return `
      <div class="epg-layout">
        <div class="epg-top">
          <div class="preview-video-box" style="height:100%;aspect-ratio:auto;">
            <video id="preview-video" playsinline autoplay></video>
            <div class="preview-overlay-top"><span class="live-pill"><span class="live-dot"></span> LIVE</span></div>
          </div>
          <div class="preview-details">
            <div style="color:var(--accent-bright);font-size:15px;font-weight:700;">
              ● Live now ${activeEpg.now ? `· ${fmtTime(activeEpg.now.start)} – ${fmtTime(activeEpg.now.stop)}` : ''} · ${esc(this.getDisplayName(active))}
            </div>
            <div class="preview-prog-title">${esc(activeEpg.now?.title || this.getDisplayName(active))}</div>
            <p style="font-size:16px;color:var(--text-secondary);">${esc(activeEpg.now?.desc || 'Configure your XMLTV EPG URL in Settings → Sources & guide.')}</p>
            <div style="display:flex;gap:10px;margin-top:auto;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-action="watch-selected-live" tabindex="0">▶ Watch</button>
              <button class="btn btn-sm" data-focusable="true" data-action="goto-epg-settings" tabindex="0">⚙ EPG Sources</button>
            </div>
          </div>
        </div>

        <div class="epg-grid-wrap">
          <div class="epg-now-line" style="left:${nowOffsetPx}px;"></div>
          <div class="epg-time-header">
            <div class="epg-corner">Now · ${fmtTime(now)}</div>
            ${slots.map((t) => `<div class="epg-slot">${fmtTime(t)}</div>`).join('')}
          </div>
          ${channels.map((ch, idx) => {
            const info = getChannelEpg(this.epg, ch, this.settings.epgOffsetHours);
            const progs = info.list.filter((p) => p.stop > startWindow && p.start < startWindow + 4 * 3600 * 1000);
            return `
              <div class="epg-row">
                <button class="epg-ch-cell" data-focusable="true" ${idx === 0 ? 'data-autofocus="true"' : ''} data-live-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num" style="width:36px;">${esc(ch.number)}</span>
                  <span class="ch-name" style="font-size:15px;">${esc(this.getDisplayName(ch))}</span>
                </button>
                <div class="epg-programs">
                  ${progs.length ? progs.map((p) => {
                    const durMin = Math.max(20, (p.stop - p.start) / 60000);
                    const widthPx = Math.round((durMin / 30) * 220) - 6;
                    const isNow = p.start <= now && p.stop > now;
                    return `
                      <button class="epg-prog ${isNow ? 'now' : ''}" style="width:${widthPx}px" data-focusable="true" data-play-ch="${esc(ch.id)}" tabindex="0">
                        <div class="epg-prog-title">${esc(p.title)}</div>
                        <div class="epg-prog-time">${fmtTime(p.start)} – ${fmtTime(p.stop)}</div>
                      </button>
                    `;
                  }).join('') : `
                    <button class="epg-prog" style="width:440px" data-focusable="true" data-play-ch="${esc(ch.id)}" tabindex="0">
                      <div class="epg-prog-title">${esc(this.getDisplayName(ch))} — press OK to watch</div>
                      <div class="epg-prog-time">${esc(ch.group)}</div>
                    </button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderMovies() {
    const list = this.getFilteredMovies();
    if (!this.catalog.movies.length) {
      return `<div class="empty-state"><h3>No Movies in active playlist</h3><p>Add an Xtream Codes account or M3U VOD playlist in Sources &amp; guide.</p><button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-add-source" tabindex="0">＋ Add Playlist</button></div>`;
    }
    const hero = this.focusedMovie || list[0];
    const visible = list.slice(0, this.movieLimit);

    return `
      <div class="movies-hero">
        <h1 class="hero-title" id="cinematic-title" style="font-size:48px;">${esc(hero ? this.getDisplayName(hero) : 'Movies')}</h1>
        <div class="hero-meta" id="cinematic-meta">
          ${[hero?.year, hero?.group, hero?.rating ? `★ ${hero.rating}` : ''].filter(Boolean).map((v) => `<span>${esc(v)}</span>`).join(' · ')}
        </div>
        <p class="hero-desc" id="cinematic-desc">${esc(hero?.plot || 'Press OK on any poster to start playback. Hold OK for options.')}</p>
      </div>

      <div class="tool-row">
        <input class="tv-input" style="max-width:300px;padding:8px 14px;font-size:15px;" id="movie-filter-input" placeholder="🔍 Search Movies..." value="${esc(this.movieSearch)}" />
        <button class="tool-btn" data-focusable="true" data-action="cycle-movie-sort" tabindex="0">⇅ Sort: ${esc(this.movieSort === 'provider' ? 'Provider order' : this.movieSort === 'az' ? 'A–Z' : 'Rating')}</button>
        <button class="tool-btn" data-focusable="true" data-action="open-cat-sheet" tabindex="0">☰ Categories</button>
        <div class="tool-hints"><span><span class="key-cap">OK</span>Play</span><span><span class="key-cap">Hold OK</span>Options</span></div>
      </div>

      <div class="poster-grid">
        ${visible.map((m, i) => `
          <button class="poster-card" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-play-movie="${esc(m.id)}" tabindex="0">
            <div class="poster-img">
              ${m.logo ? `<img src="${esc(m.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((m.name || '?')[0])}</span>`}
              ${m.rating ? `<span class="poster-rating">★ ${esc(m.rating)}</span>` : ''}
            </div>
            <div class="poster-title">${esc(this.getDisplayName(m))}</div>
          </button>
        `).join('')}
        ${list.length > visible.length ? `<button class="btn" data-focusable="true" data-action="movies-load-more" tabindex="0">Load more (${list.length - visible.length})</button>` : ''}
      </div>
    `;
  }

  renderSeries() {
    const list = this.getFilteredSeries();
    if (!this.catalog.series.length) {
      return `<div class="empty-state"><h3>No Series in active playlist</h3><p>Add an Xtream Codes account or M3U series playlist in Sources &amp; guide.</p><button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-add-source" tabindex="0">＋ Add Playlist</button></div>`;
    }
    const hero = this.focusedSeries || list[0];
    const visible = list.slice(0, this.seriesLimit);

    return `
      <div class="movies-hero">
        <h1 class="hero-title" id="cinematic-title" style="font-size:48px;">${esc(hero ? this.getDisplayName(hero) : 'Series')}</h1>
        <div class="hero-meta" id="cinematic-meta">
          ${[hero?.year, hero?.group, hero?.rating ? `★ ${hero.rating}` : ''].filter(Boolean).map((v) => `<span>${esc(v)}</span>`).join(' · ')}
        </div>
        <p class="hero-desc" id="cinematic-desc">${esc(hero?.plot || 'Press OK to browse seasons and episodes.')}</p>
      </div>

      <div class="tool-row">
        <input class="tv-input" style="max-width:300px;padding:8px 14px;font-size:15px;" id="series-filter-input" placeholder="🔍 Search Series..." value="${esc(this.seriesSearch)}" />
        <button class="tool-btn" data-focusable="true" data-action="cycle-series-sort" tabindex="0">⇅ Sort: ${esc(this.seriesSort === 'provider' ? 'Provider order' : this.seriesSort === 'az' ? 'A–Z' : 'Rating')}</button>
        <button class="tool-btn" data-focusable="true" data-action="open-cat-sheet" tabindex="0">☰ Categories</button>
      </div>

      <div class="poster-grid">
        ${visible.map((s, i) => `
          <button class="poster-card" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-open-series="${esc(s.id)}" tabindex="0">
            <div class="poster-img">
              ${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((s.name || '?')[0])}</span>`}
              ${s.rating ? `<span class="poster-rating">★ ${esc(s.rating)}</span>` : ''}
            </div>
            <div class="poster-title">${esc(this.getDisplayName(s))}</div>
          </button>
        `).join('')}
        ${list.length > visible.length ? `<button class="btn" data-focusable="true" data-action="series-load-more" tabindex="0">Load more (${list.length - visible.length})</button>` : ''}
      </div>
    `;
  }

  renderSeriesDetail() {
    const { series, info, seasons, selectedSeason, epSort } = this.activeSeriesDetail;
    const activeSeason = seasons.find((s) => s.season === selectedSeason) || seasons[0];
    const eps = activeSeason ? [...activeSeason.episodes] : [];
    if (epSort === 'desc') eps.reverse();
    const firstEp = eps[0];

    return `
      <div class="movies-hero" style="min-height:250px;">
        <h1 class="hero-title" style="font-size:48px;">${esc(this.getDisplayName(series))}</h1>
        <div class="hero-meta">
          ${[info.releaseDate || series.year, info.genre || series.group, `${seasons.length} seasons`, (info.rating || series.rating) ? `★ ${info.rating || series.rating}` : ''].filter(Boolean).join(' · ')}
        </div>
        <p class="hero-desc">${esc(info.plot || series.plot || '')}</p>
        <div class="hero-actions">
          ${firstEp ? `<button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-play-episode="0" tabindex="0">▶ Play S${esc(activeSeason.season)} · E${esc(firstEp.episodeNum)}</button>` : ''}
          <button class="btn" data-focusable="true" data-action="fav-active-series" tabindex="0">${this.isFavorite(series) ? '♥ Favorited' : '♡ Favorite'}</button>
          <button class="btn" data-focusable="true" data-action="toggle-ep-sort" tabindex="0">⇅ ${epSort === 'asc' ? 'Oldest first' : 'Newest first'}</button>
        </div>
      </div>

      <div class="season-tabs">
        ${seasons.map((s) => `
          <button class="season-tab ${s.season === activeSeason?.season ? 'active' : ''}" data-focusable="true" data-select-season="${esc(s.season)}" tabindex="0">
            Season ${esc(s.season)} <span style="opacity:0.55;font-size:14px;">${s.episodes.length}</span>
          </button>
        `).join('')}
      </div>

      <div class="episode-grid">
        ${eps.map((ep, idx) => `
          <button class="episode-card" data-focusable="true" data-play-episode="${idx}" tabindex="0">
            <div class="episode-thumb">
              ${ep.logo ? `<img src="${esc(ep.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : `<span class="fallback-glyph">E${esc(ep.episodeNum)}</span>`}
              <span class="ep-num-badge">${esc(ep.episodeNum)}</span>
            </div>
            <div class="poster-title">${esc(ep.title)}</div>
            ${ep.duration ? `<div style="font-size:13px;color:var(--text-secondary);padding:0 4px;">${esc(ep.duration)}</div>` : ''}
          </button>
        `).join('')}
      </div>
    `;
  }

  renderSearch() {
    const q = this.searchQuery.trim().toLowerCase();
    const liveMatches = q ? this.catalog.live.filter((c) => this.getDisplayName(c).toLowerCase().includes(q)).slice(0, 24) : [];
    const movieMatches = q ? this.catalog.movies.filter((m) => this.getDisplayName(m).toLowerCase().includes(q)).slice(0, 24) : [];
    const seriesMatches = q ? this.catalog.series.filter((s) => this.getDisplayName(s).toLowerCase().includes(q)).slice(0, 24) : [];

    return `
      <div class="tool-row">
        <input class="tv-input" id="global-search-input" placeholder="🔍 Search channels, movies, or series..." value="${esc(this.searchQuery)}" data-focusable="true" data-autofocus="true" />
      </div>
      ${!q ? `<div class="empty-state"><h3>Search your library</h3><p>${this.catalog.live.length} channels · ${this.catalog.movies.length} movies · ${this.catalog.series.length} series</p></div>` : `
        ${liveMatches.length ? `<div class="rail-section"><div class="section-header"><h2 class="section-title">Live TV (${liveMatches.length})</h2></div><div class="card-row">${liveMatches.map((ch) => `<button class="media-card" data-focusable="true" data-play-ch="${esc(ch.id)}" tabindex="0"><div class="media-thumb logo-mode">${ch.logo ? `<img src="${esc(ch.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(ch.name[0])}</span>`}</div><div class="media-info"><div class="media-title">${esc(this.getDisplayName(ch))}</div><div class="media-sub">${esc(ch.group)}</div></div></button>`).join('')}</div></div>` : ''}
        ${movieMatches.length ? `<div class="rail-section"><div class="section-header"><h2 class="section-title">Movies (${movieMatches.length})</h2></div><div class="card-row">${movieMatches.map((m) => `<button class="media-card" data-focusable="true" data-play-movie="${esc(m.id)}" tabindex="0"><div class="media-thumb">${m.logo ? `<img src="${esc(m.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(m.name[0])}</span>`}</div><div class="media-info"><div class="media-title">${esc(this.getDisplayName(m))}</div><div class="media-sub">${esc(m.group)}</div></div></button>`).join('')}</div></div>` : ''}
        ${seriesMatches.length ? `<div class="rail-section"><div class="section-header"><h2 class="section-title">Series (${seriesMatches.length})</h2></div><div class="card-row">${seriesMatches.map((s) => `<button class="media-card" data-focusable="true" data-open-series="${esc(s.id)}" tabindex="0"><div class="media-thumb">${s.logo ? `<img src="${esc(s.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(s.name[0])}</span>`}</div><div class="media-info"><div class="media-title">${esc(this.getDisplayName(s))}</div><div class="media-sub">${esc(s.group)}</div></div></button>`).join('')}</div></div>` : ''}
        ${!liveMatches.length && !movieMatches.length && !seriesMatches.length ? `<div class="empty-state"><h3>No results for "${esc(this.searchQuery)}"</h3></div>` : ''}
      `}
    `;
  }

  renderMoreHub() {
    const profile = this.getActiveProfile();
    const avatar = this.getAvatar(profile.avatarId);

    // If drilled into a Settings subpage (like Sources & guide or Profile), show full-width subpage like Playlist.png & Settings_Profiles.png!
    if (this.moreSection === 'settings' && this.settingsPage) {
      return this.renderSettingsSubpage();
    }

    let rightHtml = '';
    if (this.moreSection === 'settings') {
      const q = this.settingsSearch.trim().toLowerCase();
      const matchingRows = q
        ? SETTINGS_ROWS.filter((r) => r.title.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q) || (r.help || '').toLowerCase().includes(q))
        : [];
      const countFor = (id) => {
        if (id === 'quick') return (this.settings.pinnedQuick || []).length;
        if (id === 'profile') return this.profiles.length;
        if (id === 'sources') return this.sources.length + 2;
        return SETTINGS_ROWS.filter((r) => r.group === id).length;
      };
      rightHtml = `
        <div>
          <h1 style="font-size:34px;font-weight:800;margin-bottom:14px;">Settings</h1>
          <input class="tv-input" id="settings-search-input" placeholder="🔍 Search all settings" value="${esc(this.settingsSearch)}" />
          ${q ? `
            <div style="margin-top:16px;">
              ${matchingRows.map((r, i) => this.renderStageSettingRow(r, i === 0, true)).join('') || `<div class="empty-state"><h3>No settings matching "${esc(this.settingsSearch)}"</h3></div>`}
            </div>
          ` : `
            <div class="settings-grid">
              ${SETTINGS_TILES.map((t, i) => `
                <button class="settings-tile" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-open-settings="${t.id}" tabindex="0">
                  <div class="settings-tile-top"><span style="font-size:20px;">${t.icon}</span><span>${countFor(t.id)}</span></div>
                  <div class="settings-tile-title">${esc(t.title)}</div>
                  <div class="settings-tile-sub">${esc(t.sub)}</div>
                </button>
              `).join('')}
            </div>
          `}
        </div>
      `;
    } else if (this.moreSection === 'favorites') {
      rightHtml = `
        <div>
          <h1 style="font-size:32px;font-weight:800;margin-bottom:16px;">Favorites (${this.favorites.length})</h1>
          ${this.favorites.length ? `<div class="poster-grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr));">${this.favorites.map((item, idx) => `<button class="media-card" style="width:100%;" data-focusable="true" ${idx === 0 ? 'data-autofocus="true"' : ''} data-play-fav-any="${idx}" tabindex="0"><div class="media-thumb ${item.kind === 'live' ? 'logo-mode' : ''}">${item.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((item.name || '?')[0])}</span>`}</div><div class="media-info"><div class="media-title">${esc(this.getDisplayName(item))}</div><div class="media-sub">${esc(item.group || item.kind)}</div></div></button>`).join('')}</div>` : '<div class="empty-state"><h3>No favorites yet</h3><p>Hold OK on any channel, movie, or series to add it to Favorites.</p></div>'}
        </div>
      `;
    } else if (this.moreSection === 'history') {
      rightHtml = `
        <div>
          <h1 style="font-size:32px;font-weight:800;margin-bottom:16px;">History (${this.history.length})</h1>
          ${this.history.length && this.settings.showKeepWatching !== false ? `<div class="poster-grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr));">${this.history.map((item, idx) => `<button class="media-card" style="width:100%;" data-focusable="true" ${idx === 0 ? 'data-autofocus="true"' : ''} data-play-history="${idx}" tabindex="0"><div class="media-thumb ${item.kind === 'live' ? 'logo-mode' : ''}">${item.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((item.name || '?')[0])}</span>`}</div><div class="media-info"><div class="media-title">${esc(this.getDisplayName(item))}</div><div class="media-sub">${esc(item.group || item.kind)}</div></div></button>`).join('')}</div>` : '<div class="empty-state"><h3>No watch history yet</h3></div>'}
        </div>
      `;
    } else if (this.moreSection === 'backup') {
      rightHtml = `
        <div>
          <h1 style="font-size:32px;font-weight:800;margin-bottom:12px;">Backup &amp; Restore</h1>
          <p style="color:var(--text-secondary);margin-bottom:16px;">Copy or paste your OwnTV webOS JSON backup (profiles, playlists, favorites, history, settings).</p>
          <textarea class="tv-input" id="backup-textarea" rows="13" style="font-family:monospace;font-size:14px;">${esc(storage.exportBackup(profile.id))}</textarea>
          <div style="margin-top:14px;"><button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="import-backup" tabindex="0">Import JSON Above</button></div>
        </div>
      `;
    } else if (this.moreSection === 'errors') {
      rightHtml = `
        <div>
          <h1 style="font-size:32px;font-weight:800;margin-bottom:12px;">Error log (${this.playerEngine.errorLogs.length})</h1>
          <pre style="background:rgba(0,0,0,0.5);padding:18px;border-radius:14px;font-size:14px;color:#fca5a5;max-height:60vh;overflow:auto;">${esc(this.playerEngine.errorLogs.join('\n') || 'No playback errors logged in this session.')}</pre>
        </div>
      `;
    } else {
      rightHtml = `
        <div>
          <h1 style="font-size:32px;font-weight:800;margin-bottom:12px;">About OwnTV</h1>
          <p style="color:var(--text-secondary);line-height:1.7;font-size:17px;">
            <strong>OwnTV for LG webOS</strong> · Version <code>1.5.0</code> · App ID <code>tv.own.owntv</code><br />
            Open-source IPTV player inspired by OwnTV Android TV (GPLv3).<br />
            User Agent: <code>${esc(navigator.userAgent)}</code>
          </p>
        </div>
      `;
    }

    return `
      <div class="more-layout">
        <div class="more-sidebar">
          <div class="more-profile-head">
            <div class="more-avatar-sm" style="background:${avatar.bg}">${avatar.emoji}</div>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:800;font-size:17px;">${esc(profile.name)}</div>
              <div style="font-size:13px;color:var(--text-secondary);">${esc(this.getActiveSourceLabel())} · ${this.sources.length} playlist${this.sources.length === 1 ? '' : 's'}</div>
            </div>
            <button class="btn btn-sm" data-focusable="true" data-action="open-profile-picker" tabindex="0">Switch</button>
          </div>

          <button class="more-nav-btn ${this.moreSection === 'settings' ? 'active' : ''}" data-focusable="true" data-more-sec="settings" tabindex="0"><span>⚙ Settings</span></button>
          <div class="more-group-label">YOUR THINGS</div>
          <button class="more-nav-btn ${this.moreSection === 'favorites' ? 'active' : ''}" data-focusable="true" data-more-sec="favorites" tabindex="0"><span>♡ Favorites</span><span style="opacity:0.6;">${this.favorites.length}</span></button>
          <button class="more-nav-btn ${this.moreSection === 'history' ? 'active' : ''}" data-focusable="true" data-more-sec="history" tabindex="0"><span>↺ History</span><span style="opacity:0.6;">${this.history.length}</span></button>
          <div class="more-group-label">KEEP IT SAFE</div>
          <button class="more-nav-btn ${this.moreSection === 'backup' ? 'active' : ''}" data-focusable="true" data-more-sec="backup" tabindex="0"><span>💾 Backup &amp; Restore</span></button>
          <div class="more-group-label">APP</div>
          <button class="more-nav-btn ${this.moreSection === 'errors' ? 'active' : ''}" data-focusable="true" data-more-sec="errors" tabindex="0"><span>⚠ Error log</span><span style="opacity:0.6;">${this.playerEngine.errorLogs.length}</span></button>
          <button class="more-nav-btn ${this.moreSection === 'about' ? 'active' : ''}" data-focusable="true" data-more-sec="about" tabindex="0"><span>ⓘ About</span><span style="opacity:0.6;">1.5.0</span></button>
        </div>

        <div style="overflow-y:auto;padding-right:6px;">${rightHtml}</div>
      </div>
    `;
  }

  renderStageSettingRow(r, autofocus = false, showGroupPath = false) {
    const pinned = (this.settings.pinnedQuick || []).includes(r.key);
    const val = r.getValue(this);
    const valHtml = r.type === 'switch'
      ? `<span class="badge ${val ? 'fav' : ''}" style="font-size:14px;padding:5px 12px;">${val ? 'ON' : 'OFF'}</span>`
      : `<span style="color:var(--accent-bright);font-weight:700;font-size:16px;">${esc(val)} ${r.type === 'choice' ? '▾' : ''}</span>`;
    const groupLabel = showGroupPath ? (SETTINGS_TILES.find((t) => t.id === r.group)?.title || r.group) : '';

    return `
      <div style="display:flex;gap:8px;align-items:stretch;margin-bottom:10px;">
        <button class="list-card-row" style="margin-bottom:0;flex:1;" data-focusable="true" ${autofocus ? 'data-autofocus="true"' : ''} data-setting-row="${esc(r.key)}" tabindex="0">
          <div style="display:flex;align-items:center;gap:14px;min-width:0;">
            <span style="font-size:21px;width:28px;text-align:center;flex-shrink:0;">${r.icon}</span>
            <div style="min-width:0;">
              ${groupLabel ? `<div style="font-size:12px;font-weight:700;color:var(--text-muted);text-transform:uppercase;">${esc(groupLabel)}</div>` : ''}
              <div style="font-size:18px;font-weight:700;display:flex;align-items:center;gap:8px;">
                <span>${esc(r.title)}</span>
                ${pinned ? '<span style="width:7px;height:7px;border-radius:50%;background:var(--accent-bright);display:inline-block;"></span>' : ''}
              </div>
              <div style="font-size:14px;color:var(--text-secondary);">${esc(r.desc)}</div>
            </div>
          </div>
          <div style="flex-shrink:0;margin-left:12px;">${valHtml}</div>
        </button>
        <button class="btn btn-sm" style="border-radius:14px;padding:0 14px;" data-focusable="true" data-pin-setting="${esc(r.key)}" tabindex="0" title="${pinned ? 'Unpin from Quick' : 'Pin to Quick'}">${pinned ? '★' : '☆'}</button>
      </div>
    `;
  }

  renderSettingsSubpage() {
    const p = this.settingsPage;

    if (p === 'sources') {
      const selected = this.sources.find((s) => s.id === this.selectedPlaylistId) || this.sources[0] || null;
      return `
        <div class="master-detail">
          <div>
            <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-autofocus="true" data-action="open-qr-remote" tabindex="0">📱 Add from Phone (QR)</button>
              <button class="btn btn-sm" data-focusable="true" data-action="toggle-add-source" tabindex="0">${this.showAddSourceForm ? '✕ Close Form' : '＋ Type on TV'}</button>
              <button class="btn btn-sm" data-focusable="true" data-action="load-demo" tabindex="0">▶ Test Streams</button>
            </div>

            ${this.showAddSourceForm ? `
              <div class="detail-side-card" style="margin-bottom:18px;">
                <h3 style="font-size:20px;">Add M3U / M3U8 URL</h3>
                <div class="form-grid">
                  <div class="form-field"><label class="form-label">Name</label><input class="tv-input" id="m3u-name" placeholder="My IPTV" /></div>
                  <div class="form-field"><label class="form-label">M3U URL</label><input class="tv-input" id="m3u-url" placeholder="https://example.com/playlist.m3u8" /></div>
                </div>
                <button class="btn btn-primary btn-sm" style="align-self:flex-start;" data-focusable="true" data-action="submit-m3u" tabindex="0">Start M3U Import</button>
                <hr style="border:0;border-top:1px solid var(--border-subtle);margin:10px 0;" />
                <h3 style="font-size:20px;">Add Xtream Codes</h3>
                <div class="form-grid">
                  <div class="form-field"><label class="form-label">Name</label><input class="tv-input" id="xt-name" placeholder="IPTV_GOLD" /></div>
                  <div class="form-field"><label class="form-label">Server URL</label><input class="tv-input" id="xt-server" placeholder="http://provider.tld:8080" /></div>
                  <div class="form-field"><label class="form-label">Username</label><input class="tv-input" id="xt-user" placeholder="username" /></div>
                  <div class="form-field"><label class="form-label">Password</label><input class="tv-input" id="xt-pass" type="password" placeholder="password" /></div>
                </div>
                <button class="btn btn-primary btn-sm" style="align-self:flex-start;" data-focusable="true" data-action="submit-xtream" tabindex="0">Start Xtream Import</button>
              </div>
            ` : ''}

            ${this.sources.map((s) => `
              <button class="list-card-row ${selected?.id === s.id ? 'active' : ''}" data-focusable="true" data-select-playlist="${esc(s.id)}" tabindex="0">
                <div>
                  <div style="font-size:19px;font-weight:700;">${esc(s.name)}</div>
                  <div style="font-size:14px;color:var(--text-secondary);">
                    ${s.counts ? `${s.counts.live || 0} channels · ${s.counts.movies || 0} movies · ${s.counts.series || 0} series` : esc(s.type.toUpperCase())}
                  </div>
                </div>
                ${this.settings.activeSourceId === s.id ? '<span class="badge fav">DEFAULT</span>' : ''}
              </button>
            `).join('') || '<div class="empty-state"><h3>No playlists yet</h3><p>Click ＋ Add Source to add an M3U URL or Xtream Codes account.</p></div>'}

            <div class="detail-side-card" style="margin-top:18px;">
              <h3 style="font-size:19px;">TV Guide (XMLTV EPG)</h3>
              <div class="form-grid">
                <div class="form-field full"><label class="form-label">XMLTV URL (.xml or .xml.gz)</label><input class="tv-input" id="epg-url-input" value="${esc(this.settings.epgUrl)}" placeholder="https://example.com/epg.xml.gz" /></div>
                <div class="form-field"><label class="form-label">Time Offset (hours)</label><input class="tv-input" id="epg-offset-input" type="number" step="0.5" value="${esc(this.settings.epgOffsetHours)}" /></div>
              </div>
              <button class="btn btn-primary btn-sm" style="align-self:flex-start;" data-focusable="true" data-action="save-refresh-epg" tabindex="0">Save &amp; Refresh EPG</button>
            </div>
          </div>

          <div class="detail-side-card">
            ${selected ? `
              <div style="font-size:14px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.06em;">${esc(selected.name)}</div>
              <div style="font-size:15px;color:var(--text-secondary);margin-bottom:8px;">${esc(selected.type.toUpperCase())} ${selected.server ? '· ' + esc(selected.server) : selected.url ? '· ' + esc(selected.url) : ''}</div>
              <button class="more-nav-btn" data-focusable="true" data-src-activate="${esc(selected.id)}" tabindex="0"><span>✓ Set as active playlist</span></button>
              ${selected.type !== 'demo' ? `<button class="more-nav-btn" data-focusable="true" data-src-refresh="${esc(selected.id)}" tabindex="0"><span>↻ Re-sync now</span></button>` : ''}
              <button class="more-nav-btn" style="color:#fca5a5;" data-focusable="true" data-src-delete="${esc(selected.id)}" tabindex="0"><span>🗑 Delete</span></button>
            ` : '<p style="color:var(--text-secondary);">Select a playlist on the left to manage it.</p>'}
            <hr style="border:0;border-top:1px solid var(--border-subtle);margin:6px 0;" />
            <button class="more-nav-btn" data-focusable="true" data-action="toggle-clean-names" tabindex="0">
              <span>✨ Clean channel names</span>
              <span class="badge fav">${this.settings.cleanChannelNames ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      `;
    }

    if (p === 'profile') {
      return `
        <div class="master-detail">
          <div>
            ${this.profiles.map((pr, i) => `
              <button class="list-card-row ${pr.id === this.activeProfileId ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-pick-profile="${esc(pr.id)}" tabindex="0">
                <div style="display:flex;align-items:center;gap:14px;">
                  <div class="more-avatar-sm" style="background:${this.getAvatar(pr.avatarId).bg}">${this.getAvatar(pr.avatarId).emoji}</div>
                  <div>
                    <div style="font-size:19px;font-weight:700;">${esc(pr.name)}</div>
                    <div style="font-size:14px;color:var(--text-secondary);">${pr.id === this.activeProfileId ? 'In use' : 'Tap to switch'} · ${pr.kidsMode ? 'Kids mode' : 'Standard'}</div>
                  </div>
                </div>
                ${pr.id === this.activeProfileId ? '<span class="badge fav">IN USE</span>' : ''}
              </button>
            `).join('')}
            <button class="list-card-row" data-focusable="true" data-action="open-add-profile" tabindex="0">
              <div><div style="font-size:18px;font-weight:700;">＋ Add a profile</div><div style="font-size:14px;color:var(--text-secondary);">A viewer with their own favorites, history and resume points</div></div>
            </button>
          </div>
          <div class="detail-side-card">
            <div style="font-size:13px;color:var(--text-muted);font-weight:700;">PROFILES</div>
            <p style="font-size:15px;color:var(--text-secondary);line-height:1.5;">Each viewer keeps their own favorites, watch history, and resume points. Switch anytime from the bottom of the left rail.</p>
            <button class="more-nav-btn" data-focusable="true" data-action="toggle-ask-profile" tabindex="0">
              <span>Ask "Who's watching?" on start</span>
              <span class="badge fav">${this.settings.askProfileOnStart ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      `;
    }

    // Dedicated Stage Settings page for Quick + Appearance + Layout + Content + Player + Picture + Sound + Live TV + Watching + App
    const rows = p === 'quick'
      ? SETTINGS_ROWS.filter((r) => (this.settings.pinnedQuick || []).includes(r.key))
      : SETTINGS_ROWS.filter((r) => r.group === p);
    const firstRow = rows.find((r) => r.key === this.focusedSettingKey) || rows[0] || null;

    return `
      <div class="master-detail">
        <div>
          ${rows.length
            ? rows.map((r, i) => this.renderStageSettingRow(r, i === 0, p === 'quick')).join('')
            : '<div class="empty-state"><h3>No pinned Quick settings</h3><p>Click ☆ next to any row in Settings to pin it here for instant access.</p></div>'}
        </div>
        <div class="detail-side-card" id="settings-help-panel">
          ${firstRow ? `
            <div style="font-size:12px;font-weight:800;letter-spacing:0.12em;color:var(--text-muted);text-transform:uppercase;">${esc(firstRow.title)}</div>
            <p style="font-size:16px;color:var(--text-secondary);line-height:1.5;margin-top:6px;">${esc(firstRow.help || firstRow.desc)}</p>
            <div style="margin-top:16px;font-size:14px;color:var(--text-muted);"><span class="key-cap">OK</span>Change · Click ★ to Pin to Quick</div>
          ` : '<p style="color:var(--text-secondary);">Focus any setting on the left to see its details and choices.</p>'}
        </div>
      </div>
    `;
  }

  renderCategorySheet() {
    const kind = this.route === 'live' ? 'live' : this.route === 'movies' ? 'movies' : 'series';
    const items = this.route === 'live' ? this.catalog.live : this.route === 'movies' ? this.catalog.movies : this.catalog.series;
    const current = this.route === 'live' ? this.liveCategory : this.route === 'movies' ? this.movieCategory : this.seriesCategory;
    const cats = this.getCategories(items, kind);

    return `
      <div class="sheet-backdrop">
        <div class="sheet-drawer">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <h2 style="font-size:24px;font-weight:800;">Categories</h2>
            <button class="btn btn-sm" data-focusable="true" data-action="close-cat-sheet" tabindex="0">Close</button>
          </div>
          <div class="panel-list" style="padding:0;">
            ${cats.map((c, i) => `
              <button class="cat-item ${current === c.name ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-sheet-cat="${esc(c.name)}" tabindex="0">
                <span class="name">${esc(c.label)}</span>
                <span class="count">${c.count}</span>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  renderProfilePicker() {
    return `
      <div class="profile-picker-screen">
        <h1 class="profile-picker-title">Who's watching?</h1>
        <div class="profile-picker-grid">
          ${this.profiles.map((p, i) => {
            const av = this.getAvatar(p.avatarId);
            return `
              <button class="profile-tile" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-pick-profile="${esc(p.id)}" tabindex="0">
                <div class="profile-avatar-lg" style="background:${av.bg}">${av.emoji}</div>
                <div class="profile-tile-name">${esc(p.name)}</div>
              </button>
            `;
          }).join('')}
          <button class="profile-tile" data-focusable="true" data-action="open-add-profile" tabindex="0">
            <div class="profile-avatar-add">＋</div>
            <div class="profile-tile-name" style="color:var(--text-secondary);">Add profile</div>
          </button>
        </div>
      </div>
    `;
  }

  renderPlayerOverlay() {
    const item = this.playerState.item;
    const epgInfo = item?.kind === 'live' ? getChannelEpg(this.epg, item, this.settings.epgOffsetHours) : { now: null, next: null };

    return `
      <div class="player-overlay fit-${esc(this.settings.aspectRatio)}" id="player-overlay">
        <video id="fullscreen-video" playsinline autoplay></video>

        <div class="player-hud ${this.playerState.hudVisible ? '' : 'hidden'}" id="player-hud">
          <div class="hud-top">
            <div class="hud-channel">
              <div class="hud-logo">${item?.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : esc((item?.name || '?')[0])}</div>
              <div>
                <div class="hud-title">${esc(this.getDisplayName(item))}</div>
                <div class="hud-sub">
                  ${epgInfo.now ? `${fmtTime(epgInfo.now.start)}–${fmtTime(epgInfo.now.stop)} · ${esc(epgInfo.now.title)}` : esc(item?.group || '')}
                  ${epgInfo.next ? ` · Next: ${esc(epgInfo.next.title)}` : ''}
                </div>
              </div>
            </div>
            <div style="display:flex;gap:10px;align-items:center;">
              <span class="live-pill" id="hud-stream-stats">${esc(this.playerState.stats.engine.toUpperCase())}${this.playerState.stats.resolution ? ' · ' + esc(this.playerState.stats.resolution) : ''}</span>
              <span class="live-pill" id="hud-time-text">${item?.kind === 'live' ? 'LIVE' : '0:00'}</span>
            </div>
          </div>

          <div class="hud-bottom">
            <div class="hud-seekbar"><div class="hud-seek-fill" id="hud-seek-fill"></div></div>
            <div class="hud-controls">
              <div class="hud-btn-group">
                <button class="btn btn-primary btn-sm" data-focusable="true" data-autofocus="true" data-player-action="toggle-play" tabindex="0">${this.playerState.paused ? '▶ Play' : '⏸ Pause'}</button>
                ${item?.kind === 'live' ? `
                  <button class="btn btn-sm" data-focusable="true" data-player-action="prev-ch" tabindex="0">◀ Prev</button>
                  <button class="btn btn-sm" data-focusable="true" data-player-action="next-ch" tabindex="0">Next ▶</button>
                  <button class="btn btn-sm" data-focusable="true" data-player-action="drawer-channels" tabindex="0">☰ Channels</button>
                  <button class="btn btn-sm" data-focusable="true" data-player-action="drawer-recent" tabindex="0">↺ Recent</button>
                ` : `
                  <button class="btn btn-sm" data-focusable="true" data-player-action="seek-back" tabindex="0">↺ -${esc(this.settings.seekStep)}s</button>
                  <button class="btn btn-sm" data-focusable="true" data-player-action="seek-fwd" tabindex="0">+${esc(this.settings.seekStep)}s ↻</button>
                `}
              </div>
              <div class="hud-btn-group">
                <button class="btn btn-sm" data-focusable="true" data-player-action="fav" tabindex="0">${this.isFavorite(item) ? '♥ Favorited' : '♡ Favorite'}</button>
                <button class="btn btn-sm" data-focusable="true" data-player-action="engine" tabindex="0">⇄ ${esc(this.settings.engine.toUpperCase())}</button>
                <button class="btn btn-sm" data-focusable="true" data-player-action="aspect" tabindex="0">⛶ ${esc(this.settings.aspectRatio.toUpperCase())}</button>
                <button class="btn btn-danger btn-sm" data-focusable="true" data-player-action="close" tabindex="0">✕ Close</button>
              </div>
            </div>
          </div>
        </div>

        ${this.playerState.drawer === 'channels' ? `
          <div class="zapper-drawer">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:22px;">Channels</h3>
              <button class="btn btn-sm" data-focusable="true" data-player-action="close-drawer" tabindex="0">Close</button>
            </div>
            <div class="panel-list" style="padding:0;">
              ${this.getFilteredLive().slice(0, 120).map((ch, i) => `
                <button class="channel-row ${ch.id === item?.id ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-play-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num">${esc(ch.number)}</span>
                  <span class="ch-meta"><div class="ch-name">${esc(this.getDisplayName(ch))}</div></span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${this.playerState.drawer === 'recent' ? `
          <div class="zapper-drawer right">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:22px;">Recently watched</h3>
              <button class="btn btn-sm" data-focusable="true" data-player-action="close-drawer" tabindex="0">Close</button>
            </div>
            <div class="panel-list" style="padding:0;">
              ${this.history.filter((h) => h.kind === 'live').slice(0, 30).map((ch, i) => `
                <button class="channel-row" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-play-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-meta"><div class="ch-name">${esc(this.getDisplayName(ch))}</div><div class="ch-epg">${esc(ch.group)}</div></span>
                </button>
              `).join('') || '<p style="color:var(--text-secondary);">No recent channels yet.</p>'}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  renderModal() {
    if (this.modal.type === 'qrRemote') {
      const { session } = this.modal.data;
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:740px;">
            <div style="display:grid;grid-template-columns:280px 1fr;gap:28px;align-items:center;">
              <div style="background:#ffffff;padding:12px;border-radius:18px;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 30px rgba(0,0,0,0.2);">
                ${session.svg}
              </div>
              <div>
                <div style="font-size:13px;font-weight:800;letter-spacing:0.1em;color:var(--accent-bright);margin-bottom:6px;">ADD FROM PHONE</div>
                <h2 style="font-size:28px;margin-bottom:10px;">Scan with your phone</h2>
                <p style="color:var(--text-secondary);font-size:16px;line-height:1.5;margin-bottom:16px;">
                  Point your phone camera at the QR code, paste your Xtream Codes, M3U URL, or XMLTV EPG, and tap <strong>Send to LG TV</strong>.
                </p>
                <div style="display:inline-flex;align-items:center;gap:12px;padding:10px 18px;border-radius:14px;background:var(--accent-soft);margin-bottom:18px;">
                  <span style="font-size:14px;color:var(--text-secondary);font-weight:700;">SESSION PIN</span>
                  <span style="font-size:28px;font-weight:800;letter-spacing:0.12em;color:var(--accent-bright);">${esc(session.pin)}</span>
                </div>
                <div style="font-size:14px;color:var(--text-muted);margin-bottom:18px;">● Waiting for phone submission...</div>
                <button class="btn btn-sm" data-focusable="true" data-autofocus="true" data-modal-action="close" tabindex="0">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'exit') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:480px;text-align:center;">
            <h2 style="font-size:28px;margin-bottom:8px;">Exit OwnTV?</h2>
            <p style="color:var(--text-secondary);margin-bottom:22px;">Return to the LG webOS home screen.</p>
            <div style="display:flex;gap:12px;justify-content:center;">
              <button class="btn" data-focusable="true" data-autofocus="true" data-modal-action="close" tabindex="0">Cancel</button>
              <button class="btn btn-danger" data-focusable="true" data-modal-action="exit-app" tabindex="0">Exit App</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'sourcePicker') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:560px;">
            <h2 style="font-size:26px;margin-bottom:14px;">Switch Playlist</h2>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:18px;">
              ${this.sources.length > 1 ? `
                <button class="cat-item ${this.settings.activeSourceId === 'ALL' ? 'active' : ''}" data-focusable="true" data-autofocus="true" data-src-activate="ALL" tabindex="0">
                  <span class="name">All playlists</span><span class="count">${this.sources.length}</span>
                </button>
              ` : ''}
              ${this.sources.map((s, i) => `
                <button class="cat-item ${this.settings.activeSourceId === s.id ? 'active' : ''}" data-focusable="true" ${i === 0 && this.sources.length <= 1 ? 'data-autofocus="true"' : ''} data-src-activate="${esc(s.id)}" tabindex="0">
                  <span class="name">${esc(s.name)}</span>
                  <span class="count">${s.counts?.live || 0} ch</span>
                </button>
              `).join('') || '<p style="color:var(--text-secondary);">No playlists saved yet.</p>'}
            </div>
            <div style="display:flex;gap:10px;justify-content:flex-end;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-action="goto-add-source" tabindex="0">＋ Manage Playlists</button>
              <button class="btn btn-sm" data-focusable="true" data-modal-action="close" tabindex="0">Close</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'options') {
      const { item } = this.modal.data;
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:520px;">
            <h2 style="font-size:24px;margin-bottom:14px;">${esc(this.getDisplayName(item))}</h2>
            <div style="display:flex;flex-direction:column;gap:8px;">
              <button class="more-nav-btn" data-focusable="true" data-autofocus="true" data-opt-action="play" tabindex="0"><span>▶ Watch now</span></button>
              <button class="more-nav-btn" data-focusable="true" data-opt-action="fav" tabindex="0"><span>${this.isFavorite(item) ? '♥ Remove from Favorites' : '♡ Add to Favorites'}</span></button>
              <button class="more-nav-btn" data-focusable="true" data-opt-action="rename" tabindex="0"><span>✎ Rename</span></button>
              <button class="more-nav-btn" style="color:#fca5a5;" data-focusable="true" data-opt-action="hide" tabindex="0"><span>🙈 Hide item</span></button>
              <button class="more-nav-btn" data-focusable="true" data-modal-action="close" tabindex="0"><span>✕ Cancel</span></button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'rename') {
      const { item } = this.modal.data;
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:520px;">
            <h2 style="font-size:24px;margin-bottom:12px;">Rename</h2>
            <input class="tv-input" id="rename-input" value="${esc(this.getDisplayName(item))}" />
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-autofocus="true" data-modal-action="save-rename" tabindex="0">Save</button>
              <button class="btn btn-sm" data-focusable="true" data-modal-action="close" tabindex="0">Cancel</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'addProfile') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:560px;">
            <h2 style="font-size:26px;margin-bottom:14px;">Add Profile</h2>
            <div class="form-field"><label class="form-label">Profile Name</label><input class="tv-input" id="new-profile-name" placeholder="Family / Kids" /></div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin:16px 0;">
              ${AVATAR_PRESETS.map((a, i) => `
                <button class="more-avatar-sm" style="background:${a.bg};border:2px solid ${i === 0 ? 'var(--accent-bright)' : 'transparent'};" data-focusable="true" data-pick-avatar="${a.id}" tabindex="0">${a.emoji}</button>
              `).join('')}
            </div>
            <div style="display:flex;gap:10px;justify-content:flex-end;">
              <button class="btn btn-primary btn-sm" data-focusable="true" data-autofocus="true" data-modal-action="save-profile" tabindex="0">Create Profile</button>
              <button class="btn btn-sm" data-focusable="true" data-modal-action="close" tabindex="0">Cancel</button>
            </div>
          </div>
        </div>
      `;
    }

    return '';
  }

  bindDomHandlers() {
    this.root.querySelectorAll('[data-nav]').forEach((el) => {
      el.onclick = () => this.setRoute(el.getAttribute('data-nav'));
    });

    this.root.querySelectorAll('[data-action]').forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute('data-action');
        if (act === 'open-profile-picker') { this.showProfilePicker = true; this.render(); this.focusDefault(); }
        else if (act === 'open-qr-remote') { this.openQrRemote(); }
        else if (act === 'open-source-picker') { this.modal = { type: 'sourcePicker' }; this.render(); this.focusDefault(); }
        else if (act === 'resume-last' && this.history[0]) { this.openPlayer(this.history[0]); }
        else if (act === 'goto-add-source') { this.modal = null; this.route = 'more'; this.moreSection = 'settings'; this.settingsPage = 'sources'; this.showAddSourceForm = true; this.render(); this.focusDefault(); }
        else if (act === 'goto-epg-settings') { this.route = 'more'; this.moreSection = 'settings'; this.settingsPage = 'sources'; this.showAddSourceForm = false; this.render(); this.focusDefault(); }
        else if (act === 'settings-back') { this.settingsPage = null; this.showAddSourceForm = false; this.render(); this.focusDefault(); }
        else if (act === 'toggle-add-source') { this.showAddSourceForm = !this.showAddSourceForm; this.render(); }
        else if (act === 'open-cat-sheet') { this.categorySheetOpen = true; this.render(); this.focusDefault(); }
        else if (act === 'close-cat-sheet') { this.categorySheetOpen = false; this.render(); this.focusDefault(); }
        else if (act === 'close-series-detail') { this.activeSeriesDetail = null; this.render(); this.focusDefault(); }
        else if (act === 'load-demo') { this.addDemoSource(); }
        else if (act === 'live-load-more') { this.liveLimit += 120; this.render(); }
        else if (act === 'movies-load-more') { this.movieLimit += 90; this.render(); }
        else if (act === 'series-load-more') { this.seriesLimit += 90; this.render(); }
        else if (act === 'watch-selected-live' && this.selectedLiveChannel) { this.openPlayer(this.selectedLiveChannel); }
        else if (act === 'options-selected-live' && this.selectedLiveChannel) { this.openItemOptions(this.selectedLiveChannel); }
        else if (act === 'fav-hero') { const items = this.getHeroItems(); const h = items[this.heroIndex % Math.max(1, items.length)]; if (h) this.toggleFavorite(h); }
        else if (act === 'next-hero') { this.heroIndex++; this.render(); }
        else if (act === 'refresh-sports') { this.loadSports(); }
        else if (act === 'fav-active-series' && this.activeSeriesDetail) { this.toggleFavorite(this.activeSeriesDetail.series); }
        else if (act === 'toggle-ep-sort' && this.activeSeriesDetail) { this.activeSeriesDetail.epSort = this.activeSeriesDetail.epSort === 'asc' ? 'desc' : 'asc'; this.render(); }
        else if (act === 'cycle-live-sort') { const o = ['provider', 'az', 'favorites']; this.liveSort = o[(o.indexOf(this.liveSort) + 1) % o.length]; this.render(); }
        else if (act === 'cycle-movie-sort') { const o = ['provider', 'az', 'rating']; this.movieSort = o[(o.indexOf(this.movieSort) + 1) % o.length]; this.render(); }
        else if (act === 'cycle-series-sort') { const o = ['provider', 'az', 'rating']; this.seriesSort = o[(o.indexOf(this.seriesSort) + 1) % o.length]; this.render(); }
        else if (act === 'submit-m3u') { this.addM3uUrl(document.getElementById('m3u-name')?.value || '', document.getElementById('m3u-url')?.value || ''); }
        else if (act === 'submit-xtream') { this.addXtream(document.getElementById('xt-name')?.value || '', document.getElementById('xt-server')?.value || '', document.getElementById('xt-user')?.value || '', document.getElementById('xt-pass')?.value || ''); }
        else if (act === 'save-refresh-epg') {
          this.settings.epgOffsetHours = Number(document.getElementById('epg-offset-input')?.value || 0) || 0;
          storage.saveSettings(this.settings);
          this.refreshEpg(document.getElementById('epg-url-input')?.value || '');
        } else if (act === 'cycle-engine') { this.cycleEngine(); }
        else if (act === 'cycle-aspect') { this.cycleAspect(); }
        else if (act === 'toggle-live-layout') { this.settings.liveLayout = this.settings.liveLayout === 'sheet' ? 'separate' : 'sheet'; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'toggle-preview') { this.settings.livePreview = !this.settings.livePreview; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'toggle-ok-preview') { this.settings.okPreviewsFirst = !this.settings.okPreviewsFirst; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'toggle-clean-names') { this.settings.cleanChannelNames = !this.settings.cleanChannelNames; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'toggle-ask-profile') { this.settings.askProfileOnStart = !this.settings.askProfileOnStart; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'cycle-seek-step') { const o = [10, 15, 30]; this.settings.seekStep = o[(o.indexOf(this.settings.seekStep) + 1) % o.length]; storage.saveSettings(this.settings); this.render(); }
        else if (act === 'open-add-profile') { this.showProfilePicker = false; this.modal = { type: 'addProfile', data: { avatarId: 'gamepad' } }; this.render(); this.focusDefault(); }
        else if (act === 'import-backup') {
          try {
            storage.importBackup(document.getElementById('backup-textarea')?.value || '', this.getActiveProfile().id);
            this.settings = storage.getSettings();
            this.profiles = storage.getProfiles();
            this.sources = storage.getSources();
            this.custom = storage.getChannelCustomizations();
            this.loadProfileData();
            this.applyTheme();
            this.render();
            this.showToast('Backup restored');
          } catch (err) { this.showToast(`Invalid JSON: ${err.message}`, 4500); }
        }
      };
    });

    // Home hero / history / favorites
    const playHero = this.root.querySelector('[data-play-hero]');
    if (playHero) {
      playHero.onclick = () => {
        const items = this.getHeroItems();
        const h = items[this.heroIndex % Math.max(1, items.length)];
        if (!h) return;
        if (h.kind === 'series' && !h.url) this.openSeriesDetail(h);
        else this.openPlayer(h);
      };
    }

    // Sports Hub handlers
    this.root.querySelectorAll('[data-sports-tab]').forEach((el) => {
      el.onclick = () => { this.sportsTab = el.getAttribute('data-sports-tab'); this.render(); };
    });
    this.root.querySelectorAll('[data-sports-filter]').forEach((el) => {
      el.onclick = () => { this.sportsTab = 'scores'; this.sportsFilter = el.getAttribute('data-sports-filter'); this.render(); };
    });
    this.root.querySelectorAll('[data-sports-match]').forEach((el) => {
      el.onclick = () => {
        this.liveCategory = 'ALL';
        this.liveSearch = 'sport';
        this.setRoute('live');
        this.showToast(`Showing sports channels for ${el.getAttribute('data-sports-match')}`);
      };
    });

    this.root.querySelectorAll('[data-set-theme]').forEach((el) => {
      el.onclick = () => { this.settings.theme = el.getAttribute('data-set-theme'); storage.saveSettings(this.settings); this.applyTheme(); this.render(); };
    });
    this.root.querySelectorAll('[data-set-icon]').forEach((el) => {
      el.onclick = () => { this.settings.appIcon = el.getAttribute('data-set-icon'); storage.saveSettings(this.settings); this.render(); };
    });
    this.root.querySelectorAll('[data-play-history]').forEach((el) => {
      el.onclick = () => { const it = this.history[Number(el.getAttribute('data-play-history'))]; if (it) this.openPlayer(it); };
    });
    this.root.querySelectorAll('[data-play-fav]').forEach((el) => {
      el.onclick = () => { const it = this.favorites.filter((f) => f.kind === 'live')[Number(el.getAttribute('data-play-fav'))]; if (it) this.openPlayer(it); };
    });
    this.root.querySelectorAll('[data-play-fav-any]').forEach((el) => {
      el.onclick = () => {
        const it = this.favorites[Number(el.getAttribute('data-play-fav-any'))];
        if (!it) return;
        if (it.kind === 'series' && !it.url) this.openSeriesDetail(it);
        else this.openPlayer(it);
      };
    });

    // Category Sheet & Live/Movie/Series selections
    this.root.querySelectorAll('[data-sheet-cat]').forEach((el) => {
      el.onclick = () => {
        const c = el.getAttribute('data-sheet-cat');
        const kind = this.route === 'live' ? 'live' : this.route === 'movies' ? 'movies' : 'series';
        if (this.route === 'live') { this.liveCategory = c; this.liveLimit = 120; }
        else if (this.route === 'movies') { this.movieCategory = c; this.movieLimit = 90; }
        else if (this.route === 'series') { this.seriesCategory = c; this.seriesLimit = 90; }
        this.categorySheetOpen = false;
        this.render();
        this.focusDefault();
        this.ensureCategoryLoaded(kind, c);
      };
    });
    this.root.querySelectorAll('[data-live-cat]').forEach((el) => {
      el.onclick = () => {
        const c = el.getAttribute('data-live-cat');
        this.liveCategory = c;
        this.liveLimit = 120;
        this.render();
        this.ensureCategoryLoaded('live', c);
      };
    });
    this.root.querySelectorAll('[data-live-ch]').forEach((el) => {
      el.onclick = () => {
        const ch = this.catalog.live.find((c) => c.id === el.getAttribute('data-live-ch'));
        if (!ch) return;
        if (!this.settings.okPreviewsFirst || this.selectedLiveChannel?.id === ch.id) this.openPlayer(ch);
        else { this.selectedLiveChannel = ch; this.render(); this.startPreview(ch); }
      };
    });
    this.root.querySelectorAll('[data-play-ch]').forEach((el) => {
      el.onclick = () => { const ch = this.catalog.live.find((c) => c.id === el.getAttribute('data-play-ch')); if (ch) { this.selectedLiveChannel = ch; this.openPlayer(ch); } };
    });
    this.root.querySelectorAll('[data-play-movie]').forEach((el) => {
      el.onclick = () => { const m = this.catalog.movies.find((x) => x.id === el.getAttribute('data-play-movie')); if (m) this.openPlayer(m); };
    });
    this.root.querySelectorAll('[data-open-series]').forEach((el) => {
      el.onclick = () => { const s = this.catalog.series.find((x) => x.id === el.getAttribute('data-open-series')); if (s) this.openSeriesDetail(s); };
    });
    this.root.querySelectorAll('[data-select-season]').forEach((el) => {
      el.onclick = () => { if (this.activeSeriesDetail) { this.activeSeriesDetail.selectedSeason = Number(el.getAttribute('data-select-season')) || el.getAttribute('data-select-season'); this.render(); } };
    });
    this.root.querySelectorAll('[data-play-episode]').forEach((el) => {
      el.onclick = () => {
        if (!this.activeSeriesDetail) return;
        const { series, seasons, selectedSeason, epSort } = this.activeSeriesDetail;
        const s = seasons.find((x) => x.season === selectedSeason) || seasons[0];
        const eps = s ? (epSort === 'desc' ? [...s.episodes].reverse() : s.episodes) : [];
        const ep = eps[Number(el.getAttribute('data-play-episode'))];
        if (ep) this.openPlayer({ ...ep, name: `${this.getDisplayName(series)} · S${ep.seasonNum}E${ep.episodeNum}` });
      };
    });

    // More Hub & Settings
    this.root.querySelectorAll('[data-more-sec]').forEach((el) => {
      el.onclick = () => { this.moreSection = el.getAttribute('data-more-sec'); this.settingsPage = null; this.render(); this.focusDefault(); };
    });
    this.root.querySelectorAll('[data-open-settings]').forEach((el) => {
      el.onclick = () => { this.settingsPage = el.getAttribute('data-open-settings'); this.focusedSettingKey = null; this.render(); this.focusDefault(); };
    });
    this.root.querySelectorAll('[data-setting-row]').forEach((el) => {
      el.onclick = () => {
        const key = el.getAttribute('data-setting-row');
        const row = SETTINGS_ROWS.find((r) => r.key === key);
        if (row) {
          this.focusedSettingKey = key;
          row.trigger(this);
        }
      };
    });
    this.root.querySelectorAll('[data-pin-setting]').forEach((el) => {
      el.onclick = () => this.togglePinQuick(el.getAttribute('data-pin-setting'));
    });
    this.root.querySelectorAll('[data-select-playlist]').forEach((el) => {
      el.onclick = () => { this.selectedPlaylistId = el.getAttribute('data-select-playlist'); this.render(); };
    });
    this.root.querySelectorAll('[data-set-accent]').forEach((el) => {
      el.onclick = () => { this.settings.accent = el.getAttribute('data-set-accent'); storage.saveSettings(this.settings); this.applyTheme(); this.render(); };
    });
    this.root.querySelectorAll('[data-src-activate]').forEach((el) => {
      el.onclick = () => { this.modal = null; this.switchSource(el.getAttribute('data-src-activate')); };
    });
    this.root.querySelectorAll('[data-src-refresh]').forEach((el) => {
      el.onclick = () => this.refreshSource(this.sources.find((s) => s.id === el.getAttribute('data-src-refresh')));
    });
    this.root.querySelectorAll('[data-src-delete]').forEach((el) => {
      el.onclick = () => this.deleteSource(el.getAttribute('data-src-delete'));
    });
    this.root.querySelectorAll('[data-pick-profile]').forEach((el) => {
      el.onclick = () => this.selectProfile(el.getAttribute('data-pick-profile'));
    });

    // Search inputs
    const bindInput = (id, key) => {
      const inp = document.getElementById(id);
      if (!inp) return;
      inp.oninput = (e) => {
        this[key] = e.target.value;
        this.render();
        const next = document.getElementById(id);
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
      };
    };
    bindInput('live-filter-input', 'liveSearch');
    bindInput('movie-filter-input', 'movieSearch');
    bindInput('series-filter-input', 'seriesSearch');
    bindInput('global-search-input', 'searchQuery');
    bindInput('settings-search-input', 'settingsSearch');

    // Player HUD
    this.root.querySelectorAll('[data-player-action]').forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute('data-player-action');
        const v = document.getElementById('fullscreen-video');
        const step = Number(this.settings.seekStep) || 15;
        if (act === 'toggle-play' && v) {
          if (v.paused) { v.play().catch(() => {}); this.playerState.paused = false; }
          else { v.pause(); this.playerState.paused = true; }
          el.textContent = this.playerState.paused ? '▶ Play' : '⏸ Pause';
          this.bumpHudAutoHide();
        } else if (act === 'prev-ch') this.zapChannel(-1);
        else if (act === 'next-ch') this.zapChannel(1);
        else if (act === 'seek-back' && v && Number.isFinite(v.duration)) { v.currentTime = Math.max(0, v.currentTime - step); this.bumpHudAutoHide(); }
        else if (act === 'seek-fwd' && v && Number.isFinite(v.duration)) { v.currentTime = Math.min(v.duration, v.currentTime + step); this.bumpHudAutoHide(); }
        else if (act === 'drawer-channels') { this.playerState.drawer = 'channels'; this.render(); this.focusDefault(); }
        else if (act === 'drawer-recent') { this.playerState.drawer = 'recent'; this.render(); this.focusDefault(); }
        else if (act === 'close-drawer') { this.playerState.drawer = null; this.render(); this.bumpHudAutoHide(); }
        else if (act === 'fav') this.toggleFavorite(this.playerState.item);
        else if (act === 'engine') this.cycleEngine();
        else if (act === 'aspect') this.cycleAspect();
        else if (act === 'close') this.closePlayer();
      };
    });

    // Options & Modals
    this.root.querySelectorAll('[data-opt-action]').forEach((el) => {
      el.onclick = () => {
        const item = this.modal?.data?.item;
        const act = el.getAttribute('data-opt-action');
        if (!item) return;
        if (act === 'play') { this.modal = null; if (item.kind === 'series' && !item.url) this.openSeriesDetail(item); else this.openPlayer(item); }
        else if (act === 'fav') { this.modal = null; this.toggleFavorite(item); }
        else if (act === 'rename') { this.modal = { type: 'rename', data: { item } }; this.render(); this.focusDefault(); }
        else if (act === 'hide') {
          if (!this.custom.hidden.includes(item.id)) this.custom.hidden.push(item.id);
          storage.saveChannelCustomizations(this.custom);
          this.modal = null;
          this.render();
          this.showToast(`Hidden "${this.getDisplayName(item)}"`);
        }
      };
    });

    this.root.querySelectorAll('[data-pick-avatar]').forEach((el) => {
      el.onclick = () => {
        if (this.modal?.type === 'addProfile') {
          this.modal.data.avatarId = el.getAttribute('data-pick-avatar');
          this.root.querySelectorAll('[data-pick-avatar]').forEach((b) => { b.style.borderColor = b === el ? 'var(--accent-bright)' : 'transparent'; });
        }
      };
    });

    this.root.querySelectorAll('[data-modal-action]').forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute('data-modal-action');
        if (act === 'close') { this.closeQrPoll(); this.modal = null; this.render(); this.focusDefault(); }
        else if (act === 'exit-app') exitWebOSApp();
        else if (act === 'save-rename' && this.modal?.data?.item) {
          const val = (document.getElementById('rename-input')?.value || '').trim();
          if (val) {
            this.custom.renamed[this.modal.data.item.id] = val;
            storage.saveChannelCustomizations(this.custom);
          }
          this.modal = null;
          this.render();
          this.showToast('Renamed');
        } else if (act === 'save-profile') {
          const name = (document.getElementById('new-profile-name')?.value || '').trim();
          if (!name) return this.showToast('Enter a profile name');
          const np = { id: 'prof_' + Date.now(), name, avatarId: this.modal?.data?.avatarId || 'gamepad', kidsMode: false, pin: '' };
          this.profiles.push(np);
          storage.saveProfiles(this.profiles);
          this.modal = null;
          this.selectProfile(np.id);
        }
      };
    });
  }
}
