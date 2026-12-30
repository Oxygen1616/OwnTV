import { storage } from './services/storage.js';
import {
  parseM3U,
  fetchM3uSource,
  fetchXtreamSource,
  fetchXtreamSeriesEpisodes,
  fetchAndParseXmltv,
  getChannelEpg,
  buildDemoCatalog
} from './services/parsers.js';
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

const NAV_ITEMS = [
  { id: 'search', label: 'Search', icon: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>' },
  { id: 'home', label: 'Home', icon: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>' },
  { id: 'live', label: 'Live TV', icon: '<rect x="2" y="6" width="20" height="13" rx="2"/><path d="M8 21h8"/><path d="M9 3l3 3 3-3"/>' },
  { id: 'epg', label: 'TV Guide', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M9 4v16"/>' },
  { id: 'movies', label: 'Movies', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 12h18"/>' },
  { id: 'series', label: 'Series', icon: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M7 3h10"/>' },
  { id: 'favorites', label: 'Favorites', icon: '<path d="M12 20.5l-1.45-1.32C5.4 14.36 2 11.28 2 7.5 2 4.42 4.42 2 7.5 2c1.74 0 3.41.81 4.5 2.09C13.09 2.81 14.76 2 16.5 2 19.58 2 22 4.42 22 7.5c0 3.78-3.4 6.86-8.55 11.68L12 20.5z"/>' },
  { id: 'settings', label: 'Settings', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' }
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

export class OwnTVApp {
  constructor(root) {
    this.root = root;
    this.settings = storage.getSettings();
    this.sources = storage.getSources();
    this.favorites = storage.getFavorites();
    this.history = storage.getHistory();
    this.resumeMap = storage.getResumeMap();

    this.catalog = { live: [], movies: [], series: [], updatedAt: 0 };
    this.epg = { byChannel: {}, updatedAt: 0 };

    this.route = 'home';
    this.settingsTab = 'sources';
    this.liveCategory = 'ALL';
    this.liveSearch = '';
    this.liveLimit = 120;
    this.movieCategory = 'ALL';
    this.movieLimit = 90;
    this.seriesCategory = 'ALL';
    this.seriesLimit = 90;
    this.searchQuery = '';

    this.selectedLiveChannel = null;
    this.previewEngine = new VideoEngineController();
    this.playerEngine = new VideoEngineController();

    this.playerState = {
      open: false,
      item: null,
      hudVisible: true,
      zapperOpen: false,
      stats: { engine: 'native', resolution: '', isLive: true },
      paused: false
    };

    this.modal = null; // { type: 'exit' | 'series' | 'backup' | 'errors' | 'sourcePicker', data }
    this.toastMsg = '';
    this.toastTimer = null;
    this.hudTimer = null;
    this.numBuffer = '';
    this.numTimer = null;
    this.clockTimer = null;
    this.resumeTimer = null;
  }

  async init() {
    this.applyTheme();
    this.bindGlobalEvents();
    this.epg = await storage.getEpg();

    if (this.sources.length) {
      const activeId = this.settings.activeSourceId && this.sources.some((s) => s.id === this.settings.activeSourceId)
        ? this.settings.activeSourceId
        : this.sources[0].id;
      this.settings.activeSourceId = activeId;
      this.catalog = await storage.getCatalog(activeId);
      if (this.catalog.live.length) {
        this.selectedLiveChannel = this.catalog.live[0];
      }
    }

    this.render();
    this.startClock();
    this.focusDefault();
  }

  applyTheme() {
    document.body.setAttribute('data-accent', this.settings.accent || 'olive');
  }

  showToast(msg, ms = 3200) {
    this.toastMsg = msg;
    const existing = document.getElementById('owntv-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'owntv-toast';
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.remove();
      this.toastMsg = '';
    }, ms);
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

  getActiveSource() {
    return this.sources.find((s) => s.id === this.settings.activeSourceId) || null;
  }

  isFavorite(item) {
    return this.favorites.some((f) => f.id === item.id);
  }

  toggleFavorite(item) {
    if (!item) return;
    const idx = this.favorites.findIndex((f) => f.id === item.id);
    if (idx >= 0) {
      this.favorites.splice(idx, 1);
      this.showToast(`Removed "${item.name}" from Favorites`);
    } else {
      this.favorites.unshift({
        id: item.id,
        kind: item.kind,
        name: item.name,
        logo: item.logo,
        group: item.group,
        url: item.url,
        fallbackTsUrl: item.fallbackTsUrl || '',
        tvgId: item.tvgId || '',
        tvgName: item.tvgName || '',
        seriesId: item.seriesId || '',
        sourceId: item.sourceId || ''
      });
      this.showToast(`Added "${item.name}" to Favorites`);
    }
    storage.saveFavorites(this.favorites);
    this.render();
  }

  recordHistory(item) {
    if (!item) return;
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
    storage.saveHistory(this.history);
  }

  getCategories(items) {
    const counts = new Map();
    for (const it of items) {
      const g = it.group || 'General';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return [
      { name: 'ALL', label: 'All', count: items.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, label: name, count }))
    ];
  }

  getFilteredLive() {
    let list = this.catalog.live;
    if (this.liveCategory !== 'ALL') {
      list = list.filter((c) => (c.group || 'General') === this.liveCategory);
    }
    if (this.liveSearch.trim()) {
      const q = this.liveSearch.trim().toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(q) || (c.group || '').toLowerCase().includes(q));
    }
    return list;
  }

  setRoute(nextRoute) {
    if (this.route !== nextRoute) {
      this.previewEngine.destroy();
    }
    this.route = nextRoute;
    this.render();
    this.focusDefault();
    if ((nextRoute === 'live' || nextRoute === 'epg') && this.settings.livePreview && this.selectedLiveChannel) {
      this.startPreview(this.selectedLiveChannel);
    }
  }

  focusDefault() {
    setTimeout(() => {
      const scope = this.modal
        ? document.querySelector('.modal-box')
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
      zapperOpen: false,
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
        if (badge) {
          badge.textContent = `${stats.engine.toUpperCase()}${stats.resolution ? ' · ' + stats.resolution : ''}`;
        }
      };
      this.playerEngine.onError = (msg) => {
        this.showToast(`Stream error: ${msg}`, 4000);
      };

      const savedSec = item.kind !== 'live' ? (this.resumeMap[item.id]?.time || 0) : 0;
      this.playerEngine.load(item.url, {
        preferredEngine: this.settings.engine,
        startTime: savedSec,
        muted: false,
        fallbackUrl: item.fallbackTsUrl || ''
      });

      clearInterval(this.resumeTimer);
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
            storage.saveResumeMap(this.resumeMap);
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
    this.playerState.zapperOpen = false;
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
    if (!this.playerState.zapperOpen && !this.playerState.paused) {
      this.hudTimer = setTimeout(() => {
        this.playerState.hudVisible = false;
        const h = document.getElementById('player-hud');
        if (h) h.classList.add('hidden');
      }, 5500);
    }
  }

  zapChannel(delta) {
    if (!this.catalog.live.length) return;
    const curId = this.playerState.open ? this.playerState.item?.id : this.selectedLiveChannel?.id;
    let idx = this.catalog.live.findIndex((c) => c.id === curId);
    if (idx < 0) idx = 0;
    const nextIdx = (idx + delta + this.catalog.live.length) % this.catalog.live.length;
    const next = this.catalog.live[nextIdx];
    this.selectedLiveChannel = next;
    if (this.playerState.open) {
      this.openPlayer(next);
    } else {
      this.render();
      this.startPreview(next);
    }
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
      if (ch) {
        this.selectedLiveChannel = ch;
        this.openPlayer(ch);
      } else {
        this.showToast(`Channel #${targetNum} not found`);
      }
    }, 1100);
  }

  cycleEngine() {
    const order = ['auto', 'native', 'hls', 'mpegts'];
    const idx = order.indexOf(this.settings.engine);
    this.settings.engine = order[(idx + 1) % order.length];
    storage.saveSettings(this.settings);
    this.showToast(`Playback engine: ${this.settings.engine.toUpperCase()}`);
    if (this.playerState.open && this.playerState.item) {
      this.openPlayer(this.playerState.item);
    } else {
      this.render();
    }
  }

  cycleAspect() {
    const order = ['contain', 'cover', 'fill'];
    const idx = order.indexOf(this.settings.aspectRatio);
    this.settings.aspectRatio = order[(idx + 1) % order.length];
    storage.saveSettings(this.settings);
    this.showToast(`Aspect ratio: ${this.settings.aspectRatio.toUpperCase()}`);
    this.render();
  }

  bindGlobalEvents() {
    // Sync Magic Remote mouse hover with focus ring
    document.addEventListener('mouseover', (e) => {
      const target = e.target.closest?.('[data-focusable="true"]');
      if (target) {
        document.querySelectorAll('.is-focused').forEach((n) => n.classList.remove('is-focused'));
        target.classList.add('is-focused');
      }
    });

    document.addEventListener('keydown', (e) => {
      const code = e.keyCode || e.which;
      const typing = isTypingTarget(document.activeElement);

      // LG Back key (461) or Escape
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

      // Digits 0-9 for direct channel zapping
      if (code >= 48 && code <= 57) {
        e.preventDefault();
        this.handleNumberKey(String(code - 48));
        return;
      }

      // Channel Up / Down
      if (code === LG_KEYS.CH_UP || code === LG_KEYS.PAGE_UP) {
        e.preventDefault();
        this.zapChannel(-1);
        return;
      }
      if (code === LG_KEYS.CH_DOWN || code === LG_KEYS.PAGE_DOWN) {
        e.preventDefault();
        this.zapChannel(1);
        return;
      }

      // Color keys shortcuts
      if (code === LG_KEYS.RED) { e.preventDefault(); this.setRoute('live'); return; }
      if (code === LG_KEYS.GREEN) { e.preventDefault(); this.setRoute('epg'); return; }
      if (code === LG_KEYS.YELLOW) { e.preventDefault(); this.setRoute('favorites'); return; }
      if (code === LG_KEYS.BLUE) { e.preventDefault(); this.setRoute('settings'); return; }

      // Player-specific keys
      if (this.playerState.open && !this.modal) {
        const video = document.getElementById('fullscreen-video');
        if (code === LG_KEYS.PLAY) {
          e.preventDefault();
          video?.play().catch(() => {});
          this.playerState.paused = false;
          this.bumpHudAutoHide();
          return;
        }
        if (code === LG_KEYS.PAUSE) {
          e.preventDefault();
          video?.pause();
          this.playerState.paused = true;
          this.bumpHudAutoHide();
          return;
        }
        if (code === LG_KEYS.STOP) {
          e.preventDefault();
          this.closePlayer();
          return;
        }
        if (code === LG_KEYS.REWIND && video && Number.isFinite(video.duration)) {
          e.preventDefault();
          video.currentTime = Math.max(0, video.currentTime - 15);
          this.bumpHudAutoHide();
          return;
        }
        if (code === LG_KEYS.FAST_FORWARD && video && Number.isFinite(video.duration)) {
          e.preventDefault();
          video.currentTime = Math.min(video.duration, video.currentTime + 15);
          this.bumpHudAutoHide();
          return;
        }
        if (!this.playerState.hudVisible && (code === LG_KEYS.OK || code === LG_KEYS.UP || code === LG_KEYS.DOWN || code === LG_KEYS.LEFT || code === LG_KEYS.RIGHT)) {
          e.preventDefault();
          this.bumpHudAutoHide();
          this.focusDefault();
          return;
        }
        this.bumpHudAutoHide();
      }

      // Spatial D-pad navigation
      const scope = this.modal
        ? document.querySelector('.modal-box')
        : this.playerState.open
          ? document.querySelector('.player-overlay')
          : document;

      if (code === LG_KEYS.LEFT) { e.preventDefault(); moveSpatialFocus('left', scope); }
      else if (code === LG_KEYS.RIGHT) { e.preventDefault(); moveSpatialFocus('right', scope); }
      else if (code === LG_KEYS.UP) { e.preventDefault(); moveSpatialFocus('up', scope); }
      else if (code === LG_KEYS.DOWN) { e.preventDefault(); moveSpatialFocus('down', scope); }
      else if (code === LG_KEYS.OK) {
        const focused = document.querySelector('.is-focused') || document.activeElement;
        if (focused && focused.getAttribute('data-focusable') === 'true') {
          e.preventDefault();
          focused.click();
        }
      }
    });
  }

  handleBack() {
    if (this.modal) {
      this.modal = null;
      this.render();
      this.focusDefault();
      return;
    }
    if (this.playerState.open) {
      if (this.playerState.zapperOpen) {
        this.playerState.zapperOpen = false;
        this.render();
        this.bumpHudAutoHide();
        return;
      }
      this.closePlayer();
      return;
    }
    if (this.route !== 'home') {
      this.setRoute('home');
      return;
    }
    // Root screen Back -> confirm exit (LG webOS QA best practice)
    this.modal = { type: 'exit' };
    this.render();
    this.focusDefault();
  }

  /* ---- Source Management Actions ---- */
  async addM3uUrl(name, url) {
    if (!url.trim()) return this.showToast('Please enter an M3U playlist URL');
    this.showToast('Loading M3U playlist...');
    try {
      const id = 'src_' + Date.now();
      const source = { id, type: 'm3u', name: name.trim() || 'M3U Playlist', url: url.trim() };
      const catalog = await fetchM3uSource(source);
      await storage.saveCatalog(id, catalog);
      this.sources.push(source);
      storage.saveSources(this.sources);
      await this.switchSource(id);
      this.showToast(`Loaded ${catalog.live.length} live, ${catalog.movies.length} movies, ${catalog.series.length} series`);
    } catch (err) {
      this.showToast(`M3U load failed: ${err.message}`, 5000);
    }
  }

  async addM3uText(name, rawText) {
    if (!rawText.trim()) return this.showToast('Paste M3U content first');
    const id = 'src_' + Date.now();
    const source = { id, type: 'm3u_inline', name: name.trim() || 'Pasted M3U' };
    const catalog = parseM3U(rawText, id);
    await storage.saveCatalog(id, catalog);
    this.sources.push(source);
    storage.saveSources(this.sources);
    await this.switchSource(id);
    this.showToast(`Imported ${catalog.live.length} live, ${catalog.movies.length} movies`);
  }

  async addXtream(name, server, username, password) {
    if (!server.trim() || !username.trim() || !password.trim()) {
      return this.showToast('Enter server URL, username, and password');
    }
    this.showToast('Connecting to Xtream Codes server...');
    try {
      const id = 'src_' + Date.now();
      const source = {
        id,
        type: 'xtream',
        name: name.trim() || 'Xtream IPTV',
        server: server.trim(),
        username: username.trim(),
        password: password.trim()
      };
      const catalog = await fetchXtreamSource(source);
      await storage.saveCatalog(id, catalog);
      this.sources.push(source);
      storage.saveSources(this.sources);
      if (catalog.epgUrl && !this.settings.epgUrl) {
        this.settings.epgUrl = catalog.epgUrl;
        storage.saveSettings(this.settings);
      }
      await this.switchSource(id);
      this.showToast(`Connected! ${catalog.live.length} live, ${catalog.movies.length} movies, ${catalog.series.length} series`);
    } catch (err) {
      this.showToast(`Xtream error: ${err.message}`, 5000);
    }
  }

  async addDemoSource() {
    const id = 'src_demo_' + Date.now();
    const source = { id, type: 'demo', name: 'Open-Source Test Streams' };
    const catalog = buildDemoCatalog(id);
    await storage.saveCatalog(id, catalog);
    this.sources.push(source);
    storage.saveSources(this.sources);
    await this.switchSource(id);
    this.showToast('Loaded open-source test streams (Blender / Mux)');
  }

  async switchSource(sourceId) {
    this.settings.activeSourceId = sourceId;
    storage.saveSettings(this.settings);
    this.catalog = await storage.getCatalog(sourceId);
    this.liveCategory = 'ALL';
    this.movieCategory = 'ALL';
    this.seriesCategory = 'ALL';
    this.selectedLiveChannel = this.catalog.live[0] || null;
    this.render();
  }

  async refreshSource(source) {
    if (!source) return;
    if (source.type === 'm3u') {
      this.showToast(`Refreshing ${source.name}...`);
      try {
        const catalog = await fetchM3uSource(source);
        await storage.saveCatalog(source.id, catalog);
        if (this.settings.activeSourceId === source.id) this.catalog = catalog;
        this.render();
        this.showToast(`Refreshed ${source.name} (${catalog.live.length} channels)`);
      } catch (err) {
        this.showToast(`Refresh failed: ${err.message}`, 5000);
      }
    } else if (source.type === 'xtream') {
      this.showToast(`Refreshing ${source.name}...`);
      try {
        const catalog = await fetchXtreamSource(source);
        await storage.saveCatalog(source.id, catalog);
        if (this.settings.activeSourceId === source.id) this.catalog = catalog;
        this.render();
        this.showToast(`Refreshed ${source.name} (${catalog.live.length} channels)`);
      } catch (err) {
        this.showToast(`Refresh failed: ${err.message}`, 5000);
      }
    }
  }

  async deleteSource(sourceId) {
    this.sources = this.sources.filter((s) => s.id !== sourceId);
    storage.saveSources(this.sources);
    await storage.deleteCatalog(sourceId);
    if (this.settings.activeSourceId === sourceId) {
      if (this.sources.length) {
        await this.switchSource(this.sources[0].id);
      } else {
        this.settings.activeSourceId = '';
        storage.saveSettings(this.settings);
        this.catalog = { live: [], movies: [], series: [], updatedAt: 0 };
        this.selectedLiveChannel = null;
      }
    }
    this.render();
    this.showToast('Source removed');
  }

  async refreshEpg(url) {
    const target = (url || this.settings.epgUrl || '').trim();
    if (!target) return this.showToast('Enter an XMLTV EPG URL first');
    this.settings.epgUrl = target;
    storage.saveSettings(this.settings);
    this.showToast('Downloading & parsing XMLTV EPG...');
    try {
      this.epg = await fetchAndParseXmltv(target);
      await storage.saveEpg(this.epg);
      const count = Object.keys(this.epg.byChannel).length;
      this.render();
      this.showToast(`EPG updated for ${count} channels`);
    } catch (err) {
      this.showToast(`EPG error: ${err.message}`, 5000);
    }
  }

  async openSeriesModal(seriesItem) {
    const source = this.sources.find((s) => s.id === seriesItem.sourceId) || this.getActiveSource();
    if (seriesItem.url) {
      this.openPlayer(seriesItem);
      return;
    }
    if (!source || source.type !== 'xtream' || !seriesItem.seriesId) {
      return this.showToast('No episodes available for this series');
    }
    this.showToast(`Loading episodes for ${seriesItem.name}...`);
    try {
      const data = await fetchXtreamSeriesEpisodes(source, seriesItem.seriesId);
      this.modal = { type: 'series', data: { series: seriesItem, ...data, selectedSeason: data.seasons[0]?.season ?? null } };
      this.render();
      this.focusDefault();
    } catch (err) {
      this.showToast(`Failed to load episodes: ${err.message}`, 4500);
    }
  }

  /* ---- Rendering ---- */
  render() {
    const activeSrc = this.getActiveSource();
    const pageMeta = {
      home: { title: 'Home', sub: activeSrc ? `${this.catalog.live.length} channels · ${this.catalog.movies.length} movies · ${this.catalog.series.length} series` : 'Bring your own M3U or Xtream source' },
      live: { title: 'Live TV', sub: `${this.getFilteredLive().length} channels` },
      epg: { title: 'TV Guide', sub: Object.keys(this.epg.byChannel).length ? `${Object.keys(this.epg.byChannel).length} channels with EPG` : 'Add an XMLTV URL in Settings' },
      movies: { title: 'Movies', sub: `${this.catalog.movies.length} titles` },
      series: { title: 'Series', sub: `${this.catalog.series.length} shows` },
      search: { title: 'Search', sub: 'Live TV · Movies · Series' },
      favorites: { title: 'Favorites', sub: `${this.favorites.length} saved` },
      settings: { title: 'Settings', sub: 'Sources · EPG · Appearance · Player' }
    }[this.route] || { title: 'OwnTV', sub: '' };

    this.root.innerHTML = `
      <div class="shell">
        <aside class="nav-rail-wrap">
          <nav class="nav-rail" aria-label="Main navigation">
            <div class="nav-brand"><img src="./icon.png" alt="OwnTV" /></div>
            ${NAV_ITEMS.map((n) => `
              <button class="nav-item ${this.route === n.id ? 'active' : ''}" data-focusable="true" data-nav="${n.id}" tabindex="0" aria-label="${n.label}">
                <svg viewBox="0 0 24 24">${n.icon}</svg>
                <span class="nav-tooltip">${n.label}</span>
              </button>
            `).join('')}
          </nav>
        </aside>

        <main class="main-stage">
          <header class="topbar">
            <div class="topbar-left">
              <div class="page-title">${esc(pageMeta.title)}</div>
              <div class="page-subtitle">${esc(pageMeta.sub)}</div>
            </div>
            <div class="topbar-right">
              <button class="source-pill" data-focusable="true" data-action="open-source-picker" tabindex="0">
                <span class="source-dot"></span>
                <span>${esc(activeSrc ? activeSrc.name : 'Add Playlist')}</span>
              </button>
              <div class="clock-box">
                <div class="clock-time" id="topbar-clock-time">--:--</div>
                <div class="clock-date" id="topbar-clock-date">---</div>
              </div>
            </div>
          </header>

          <section class="view-body">
            ${this.renderCurrentView()}
          </section>

          <footer class="remote-bar">
            <span class="key-hint"><span class="key-cap">OK</span> Select / Watch</span>
            <span class="key-hint"><span class="key-cap">CH ±</span> Zap Channels</span>
            <span class="key-hint"><span class="key-cap">0-9</span> Channel #</span>
            <span class="key-hint"><span class="key-cap">BACK</span> Return</span>
          </footer>
        </main>
      </div>

      ${this.playerState.open ? this.renderPlayerOverlay() : ''}
      ${this.modal ? this.renderModal() : ''}
    `;

    this.bindDomHandlers();
    this.startClock();
  }

  renderCurrentView() {
    switch (this.route) {
      case 'home': return this.renderHome();
      case 'live': return this.renderLive();
      case 'epg': return this.renderEpg();
      case 'movies': return this.renderMovies();
      case 'series': return this.renderSeries();
      case 'search': return this.renderSearch();
      case 'favorites': return this.renderFavorites();
      case 'settings': return this.renderSettings();
      default: return this.renderHome();
    }
  }

  renderHome() {
    const heroItem = this.history[0] || this.favorites[0] || this.catalog.movies[0] || this.catalog.live[0];
    if (!this.sources.length) {
      return `
        <div class="hero-banner">
          <div class="hero-scrim"></div>
          <div class="hero-content">
            <div class="hero-badge">● OwnTV for LG webOS</div>
            <h1 class="hero-title">Your own IPTV player, built for LG TV</h1>
            <p class="hero-desc">Bring your own M3U playlist or Xtream Codes login. OwnTV ships with no channels or streams — add a source or load open-source test streams to try playback.</p>
            <div class="hero-actions">
              <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-settings-sources" tabindex="0">＋ Add Playlist (M3U / Xtream)</button>
              <button class="btn btn-secondary" data-focusable="true" data-action="load-demo" tabindex="0">▶ Load Open-Source Test Streams</button>
            </div>
          </div>
        </div>
      `;
    }

    const favChannels = this.favorites.filter((f) => f.kind === 'live');
    return `
      <div class="hero-banner">
        ${heroItem?.logo ? `<img class="hero-bg-img" src="${esc(heroItem.logo)}" alt="" onerror="this.style.display='none'" />` : ''}
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <div class="hero-badge">● ${heroItem ? esc(heroItem.group || heroItem.kind.toUpperCase()) : 'READY'}</div>
          <h1 class="hero-title">${esc(heroItem ? heroItem.name : 'Welcome to OwnTV')}</h1>
          <p class="hero-desc">${heroItem ? 'Press OK to launch full-screen hardware-accelerated playback on LG webOS.' : 'Select a section from the left rail to start watching.'}</p>
          <div class="hero-actions">
            ${heroItem ? `<button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-play-hero="true" tabindex="0">▶ Play Now</button>` : ''}
            <button class="btn btn-secondary" data-focusable="true" data-nav="live" tabindex="0">Live TV (${this.catalog.live.length})</button>
            <button class="btn btn-secondary" data-focusable="true" data-nav="epg" tabindex="0">TV Guide</button>
          </div>
        </div>
      </div>

      ${this.history.length ? `
        <div class="rail-section">
          <div class="section-header">
            <h2 class="section-title">Keep watching</h2>
            <span class="section-meta">${this.history.length} recent</span>
          </div>
          <div class="card-row">
            ${this.history.slice(0, 14).map((item, idx) => {
              const res = this.resumeMap[item.id];
              const pct = res && res.duration ? Math.min(100, Math.round((res.time / res.duration) * 100)) : 0;
              return `
                <button class="media-card" data-focusable="true" data-play-history="${idx}" tabindex="0">
                  <div class="media-thumb ${item.kind === 'live' ? 'logo-mode' : ''}">
                    ${item.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((item.name || '?')[0])}</span>`}
                    ${pct > 0 ? `<div class="progress-strip"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
                  </div>
                  <div class="media-info">
                    <div class="media-title">${esc(item.name)}</div>
                    <div class="media-sub">${esc(item.group || item.kind)}</div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      ${favChannels.length ? `
        <div class="rail-section">
          <div class="section-header">
            <h2 class="section-title">Favorite channels</h2>
            <span class="section-meta">On now</span>
          </div>
          <div class="card-row">
            ${favChannels.slice(0, 14).map((ch, idx) => `
              <button class="media-card" data-focusable="true" data-play-fav="${idx}" tabindex="0">
                <div class="media-thumb logo-mode">
                  ${ch.logo ? `<img src="${esc(ch.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((ch.name || '?')[0])}</span>`}
                </div>
                <div class="media-info">
                  <div class="media-title">${esc(ch.name)}</div>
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
          <h3>No Live TV channels yet</h3>
          <p>Add an M3U playlist or Xtream Codes account in Settings, or load the open-source test streams to test playback.</p>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-settings-sources" tabindex="0">Go to Sources</button>
        </div>
      `;
    }

    const cats = this.getCategories(this.catalog.live);
    const filtered = this.getFilteredLive();
    const visible = filtered.slice(0, this.liveLimit);
    const active = this.selectedLiveChannel || visible[0] || this.catalog.live[0];
    const epgInfo = getChannelEpg(this.epg, active, this.settings.epgOffsetHours);

    return `
      <div class="live-layout">
        <div class="panel">
          <div class="panel-header"><span class="panel-title">Categories</span></div>
          <div class="panel-list">
            ${cats.map((c) => `
              <button class="cat-item ${this.liveCategory === c.name ? 'active' : ''}" data-focusable="true" data-live-cat="${esc(c.name)}" tabindex="0">
                <span class="name">${esc(c.label)}</span>
                <span class="count">${c.count}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <input class="tv-input" id="live-filter-input" type="text" placeholder="Filter channels..." value="${esc(this.liveSearch)}" />
          </div>
          <div class="panel-list">
            ${visible.map((ch, i) => {
              const info = getChannelEpg(this.epg, ch, this.settings.epgOffsetHours);
              const isAct = active && ch.id === active.id;
              return `
                <button class="channel-row ${isAct ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-live-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num">${esc(ch.number)}</span>
                  <span class="ch-logo">${ch.logo ? `<img src="${esc(ch.logo)}" alt="" onerror="this.remove()" />` : esc((ch.name || '?')[0])}</span>
                  <span class="ch-meta">
                    <div class="ch-name">${esc(ch.name)}</div>
                    <div class="ch-epg">${esc(info.now ? `${fmtTime(info.now.start)} ${info.now.title}` : ch.group)}</div>
                  </span>
                  <span class="ch-badges">
                    ${this.isFavorite(ch) ? '<span class="badge fav">★</span>' : ''}
                    <span class="badge live">LIVE</span>
                  </span>
                </button>
              `;
            }).join('')}
            ${filtered.length > visible.length ? `
              <button class="btn btn-secondary" data-focusable="true" data-action="live-load-more" tabindex="0">
                Show more (${filtered.length - visible.length} remaining)
              </button>
            ` : ''}
          </div>
        </div>

        <div class="preview-panel">
          <div class="preview-video-box">
            <video id="preview-video" playsinline autoplay></video>
            <div class="preview-overlay-top">
              <span class="live-pill"><span class="live-dot"></span> LIVE PREVIEW</span>
              <span class="live-pill">${esc(this.settings.engine.toUpperCase())}</span>
            </div>
          </div>
          <div class="preview-info-card">
            <div class="preview-ch-title">${esc(active?.name || 'Select a channel')}</div>
            <div class="preview-epg-time">
              ${epgInfo.now ? `${fmtTime(epgInfo.now.start)} – ${fmtTime(epgInfo.now.stop)} · ${esc(epgInfo.now.title)}` : esc(active?.group || '')}
            </div>
            <div class="preview-epg-desc">
              ${esc(epgInfo.now?.desc || (epgInfo.next ? `Up next at ${fmtTime(epgInfo.next.start)}: ${epgInfo.next.title}` : 'Press OK on a focused channel or click Watch Fullscreen to start playback.'))}
            </div>
            <div class="preview-actions">
              <button class="btn btn-primary" data-focusable="true" data-action="watch-selected-live" tabindex="0">▶ Watch Fullscreen</button>
              <button class="btn btn-secondary" data-focusable="true" data-action="fav-selected-live" tabindex="0">${active && this.isFavorite(active) ? '★ Favorited' : '☆ Favorite'}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  renderEpg() {
    const channels = this.catalog.live.slice(0, 60);
    if (!channels.length) {
      return `
        <div class="empty-state">
          <h3>No channels for TV Guide</h3>
          <p>Add a playlist in Settings first, then configure an XMLTV EPG URL.</p>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-settings-sources" tabindex="0">Open Settings</button>
        </div>
      `;
    }

    const active = this.selectedLiveChannel || channels[0];
    const activeEpg = getChannelEpg(this.epg, active, this.settings.epgOffsetHours);
    const now = Date.now();
    const baseHour = new Date(now);
    baseHour.setMinutes(0, 0, 0);
    const startWindow = baseHour.getTime();
    const slots = Array.from({ length: 8 }, (_, i) => startWindow + i * 30 * 60 * 1000);

    return `
      <div class="epg-layout">
        <div class="epg-top">
          <div class="preview-video-box" style="height:100%;aspect-ratio:auto;">
            <video id="preview-video" playsinline autoplay></video>
            <div class="preview-overlay-top"><span class="live-pill"><span class="live-dot"></span> LIVE</span></div>
          </div>
          <div class="preview-info-card">
            <div class="preview-ch-title">${esc(active?.name || '')}</div>
            <div class="preview-epg-time">${activeEpg.now ? `${fmtTime(activeEpg.now.start)} – ${fmtTime(activeEpg.now.stop)} · ${esc(activeEpg.now.title)}` : 'No EPG match for this channel'}</div>
            <div class="preview-epg-desc">${esc(activeEpg.now?.desc || 'Configure your XMLTV EPG URL in Settings → EPG to populate schedules.')}</div>
            <div class="preview-actions">
              <button class="btn btn-primary" data-focusable="true" data-action="watch-selected-live" tabindex="0">▶ Watch Channel</button>
              <button class="btn btn-secondary" data-focusable="true" data-action="goto-settings-epg" tabindex="0">⚙ EPG Settings</button>
            </div>
          </div>
        </div>

        <div class="epg-grid-wrap">
          <div class="epg-time-header">
            <div class="epg-corner">Channel (${channels.length})</div>
            ${slots.map((t) => `<div class="epg-slot">${fmtTime(t)}</div>`).join('')}
          </div>
          ${channels.map((ch, idx) => {
            const info = getChannelEpg(this.epg, ch, this.settings.epgOffsetHours);
            const progs = info.list.filter((p) => p.stop > startWindow && p.start < startWindow + 4 * 3600 * 1000);
            return `
              <div class="epg-row">
                <button class="epg-ch-cell" data-focusable="true" ${idx === 0 ? 'data-autofocus="true"' : ''} data-live-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num" style="width:34px;">${esc(ch.number)}</span>
                  <span class="ch-name" style="font-size:16px;">${esc(ch.name)}</span>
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
                      <div class="epg-prog-title">No EPG data — press OK to watch</div>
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
    if (!this.catalog.movies.length) {
      return `
        <div class="empty-state">
          <h3>No Movies in active playlist</h3>
          <p>Xtream Codes VOD libraries and M3U movie links appear here automatically.</p>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-settings-sources" tabindex="0">Manage Sources</button>
        </div>
      `;
    }
    const cats = this.getCategories(this.catalog.movies);
    const list = this.movieCategory === 'ALL'
      ? this.catalog.movies
      : this.catalog.movies.filter((m) => (m.group || 'Movies') === this.movieCategory);
    const visible = list.slice(0, this.movieLimit);

    return `
      <div class="vod-layout">
        <div class="panel">
          <div class="panel-header"><span class="panel-title">Categories</span></div>
          <div class="panel-list">
            ${cats.map((c) => `
              <button class="cat-item ${this.movieCategory === c.name ? 'active' : ''}" data-focusable="true" data-movie-cat="${esc(c.name)}" tabindex="0">
                <span class="name">${esc(c.label)}</span>
                <span class="count">${c.count}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="poster-grid">
          ${visible.map((m, i) => `
            <button class="poster-card" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-play-movie="${esc(m.id)}" tabindex="0">
              <div class="poster-img">
                ${m.logo ? `<img src="${esc(m.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((m.name || '?')[0])}</span>`}
                ${m.rating ? `<span class="poster-rating">★ ${esc(m.rating)}</span>` : ''}
              </div>
              <div class="poster-meta">
                <div class="poster-title">${esc(m.name)}</div>
                <div class="poster-sub">${esc(m.year || m.group)}</div>
              </div>
            </button>
          `).join('')}
          ${list.length > visible.length ? `
            <button class="btn btn-secondary" data-focusable="true" data-action="movies-load-more" tabindex="0">Load more (${list.length - visible.length})</button>
          ` : ''}
        </div>
      </div>
    `;
  }

  renderSeries() {
    if (!this.catalog.series.length) {
      return `
        <div class="empty-state">
          <h3>No Series in active playlist</h3>
          <p>Xtream Codes TV series and M3U series entries appear here automatically.</p>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="goto-settings-sources" tabindex="0">Manage Sources</button>
        </div>
      `;
    }
    const cats = this.getCategories(this.catalog.series);
    const list = this.seriesCategory === 'ALL'
      ? this.catalog.series
      : this.catalog.series.filter((s) => (s.group || 'Series') === this.seriesCategory);
    const visible = list.slice(0, this.seriesLimit);

    return `
      <div class="vod-layout">
        <div class="panel">
          <div class="panel-header"><span class="panel-title">Categories</span></div>
          <div class="panel-list">
            ${cats.map((c) => `
              <button class="cat-item ${this.seriesCategory === c.name ? 'active' : ''}" data-focusable="true" data-series-cat="${esc(c.name)}" tabindex="0">
                <span class="name">${esc(c.label)}</span>
                <span class="count">${c.count}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="poster-grid">
          ${visible.map((s, i) => `
            <button class="poster-card" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-open-series="${esc(s.id)}" tabindex="0">
              <div class="poster-img">
                ${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((s.name || '?')[0])}</span>`}
                ${s.rating ? `<span class="poster-rating">★ ${esc(s.rating)}</span>` : ''}
              </div>
              <div class="poster-meta">
                <div class="poster-title">${esc(s.name)}</div>
                <div class="poster-sub">${esc(s.year || s.group)}</div>
              </div>
            </button>
          `).join('')}
          ${list.length > visible.length ? `
            <button class="btn btn-secondary" data-focusable="true" data-action="series-load-more" tabindex="0">Load more (${list.length - visible.length})</button>
          ` : ''}
        </div>
      </div>
    `;
  }

  renderSearch() {
    const q = this.searchQuery.trim().toLowerCase();
    const liveMatches = q ? this.catalog.live.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 24) : [];
    const movieMatches = q ? this.catalog.movies.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 24) : [];
    const seriesMatches = q ? this.catalog.series.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 24) : [];

    return `
      <div class="search-bar-wrap">
        <input class="tv-input" id="global-search-input" type="text" placeholder="Search channels, movies, or series..." value="${esc(this.searchQuery)}" data-focusable="true" data-autofocus="true" />
      </div>
      ${!q ? `
        <div class="empty-state">
          <h3>Type to search your library</h3>
          <p>Instant search across ${this.catalog.live.length} live channels, ${this.catalog.movies.length} movies, and ${this.catalog.series.length} series.</p>
        </div>
      ` : `
        ${liveMatches.length ? `
          <div class="rail-section">
            <div class="section-header"><h2 class="section-title">Live TV (${liveMatches.length})</h2></div>
            <div class="card-row">
              ${liveMatches.map((ch) => `
                <button class="media-card" data-focusable="true" data-play-ch="${esc(ch.id)}" tabindex="0">
                  <div class="media-thumb logo-mode">${ch.logo ? `<img src="${esc(ch.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(ch.name[0])}</span>`}</div>
                  <div class="media-info"><div class="media-title">${esc(ch.name)}</div><div class="media-sub">${esc(ch.group)}</div></div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
        ${movieMatches.length ? `
          <div class="rail-section">
            <div class="section-header"><h2 class="section-title">Movies (${movieMatches.length})</h2></div>
            <div class="card-row">
              ${movieMatches.map((m) => `
                <button class="media-card" data-focusable="true" data-play-movie="${esc(m.id)}" tabindex="0">
                  <div class="media-thumb">${m.logo ? `<img src="${esc(m.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(m.name[0])}</span>`}</div>
                  <div class="media-info"><div class="media-title">${esc(m.name)}</div><div class="media-sub">${esc(m.group)}</div></div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
        ${seriesMatches.length ? `
          <div class="rail-section">
            <div class="section-header"><h2 class="section-title">Series (${seriesMatches.length})</h2></div>
            <div class="card-row">
              ${seriesMatches.map((s) => `
                <button class="media-card" data-focusable="true" data-open-series="${esc(s.id)}" tabindex="0">
                  <div class="media-thumb">${s.logo ? `<img src="${esc(s.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc(s.name[0])}</span>`}</div>
                  <div class="media-info"><div class="media-title">${esc(s.name)}</div><div class="media-sub">${esc(s.group)}</div></div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
        ${!liveMatches.length && !movieMatches.length && !seriesMatches.length ? `<div class="empty-state"><h3>No matches for "${esc(this.searchQuery)}"</h3></div>` : ''}
      `}
    `;
  }

  renderFavorites() {
    if (!this.favorites.length) {
      return `
        <div class="empty-state">
          <h3>No Favorites yet</h3>
          <p>Press Favorite while browsing Live TV or inside the player to pin your top channels and titles here.</p>
        </div>
      `;
    }
    return `
      <div class="poster-grid" style="grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));">
        ${this.favorites.map((item, idx) => `
          <button class="media-card" style="width:100%;" data-focusable="true" ${idx === 0 ? 'data-autofocus="true"' : ''} data-play-fav-any="${idx}" tabindex="0">
            <div class="media-thumb ${item.kind === 'live' ? 'logo-mode' : ''}">
              ${item.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : `<span class="fallback-glyph">${esc((item.name || '?')[0])}</span>`}
            </div>
            <div class="media-info">
              <div class="media-title">${esc(item.name)}</div>
              <div class="media-sub">${esc(item.group || item.kind)}</div>
            </div>
          </button>
        `).join('')}
      </div>
    `;
  }

  renderSettings() {
    const tabs = [
      { id: 'sources', label: 'Playlists & Sources' },
      { id: 'epg', label: 'TV Guide (EPG)' },
      { id: 'appearance', label: 'Appearance & Theme' },
      { id: 'player', label: 'Playback & Engine' },
      { id: 'backup', label: 'Backup & About' }
    ];

    let body = '';
    if (this.settingsTab === 'sources') {
      body = `
        <h2 style="font-size:24px;margin-bottom:14px;">Saved Playlists (${this.sources.length})</h2>
        ${this.sources.length ? this.sources.map((s) => `
          <div class="setting-row">
            <div>
              <div style="font-weight:700;font-size:18px;">${esc(s.name)} ${this.settings.activeSourceId === s.id ? '<span class="badge fav">ACTIVE</span>' : ''}</div>
              <div style="font-size:14px;color:var(--text-secondary);">${esc(s.type.toUpperCase())} ${s.url ? '· ' + esc(s.url) : s.server ? '· ' + esc(s.server) : ''}</div>
            </div>
            <div style="display:flex;gap:10px;">
              <button class="btn btn-secondary" data-focusable="true" data-src-activate="${esc(s.id)}" tabindex="0">Use</button>
              ${s.type === 'm3u' || s.type === 'xtream' ? `<button class="btn btn-secondary" data-focusable="true" data-src-refresh="${esc(s.id)}" tabindex="0">Refresh</button>` : ''}
              <button class="btn btn-danger" data-focusable="true" data-src-delete="${esc(s.id)}" tabindex="0">Delete</button>
            </div>
          </div>
        `).join('') : '<p style="color:var(--text-secondary);margin-bottom:18px;">No sources added yet.</p>'}

        <hr style="border:0;border-top:1px solid var(--border-subtle);margin:20px 0;" />
        <h3 style="font-size:20px;margin-bottom:10px;">Add M3U / M3U8 URL</h3>
        <div class="form-grid">
          <div class="form-field"><label class="form-label">Name</label><input class="tv-input" id="m3u-name" placeholder="My IPTV" /></div>
          <div class="form-field"><label class="form-label">M3U URL</label><input class="tv-input" id="m3u-url" placeholder="https://example.com/playlist.m3u8" /></div>
        </div>
        <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="submit-m3u" tabindex="0">＋ Add M3U Playlist</button>

        <hr style="border:0;border-top:1px solid var(--border-subtle);margin:22px 0;" />
        <h3 style="font-size:20px;margin-bottom:10px;">Add Xtream Codes Account</h3>
        <div class="form-grid">
          <div class="form-field"><label class="form-label">Name</label><input class="tv-input" id="xt-name" placeholder="Xtream Provider" /></div>
          <div class="form-field"><label class="form-label">Server URL</label><input class="tv-input" id="xt-server" placeholder="http://provider.tld:8080" /></div>
          <div class="form-field"><label class="form-label">Username</label><input class="tv-input" id="xt-user" placeholder="username" /></div>
          <div class="form-field"><label class="form-label">Password</label><input class="tv-input" id="xt-pass" type="password" placeholder="password" /></div>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <button class="btn btn-primary" data-focusable="true" data-action="submit-xtream" tabindex="0">＋ Connect Xtream</button>
          <button class="btn btn-secondary" data-focusable="true" data-action="load-demo" tabindex="0">▶ Load Open-Source Test Streams</button>
        </div>
      `;
    } else if (this.settingsTab === 'epg') {
      body = `
        <h2 style="font-size:24px;margin-bottom:14px;">XMLTV TV Guide (EPG)</h2>
        <div class="form-grid">
          <div class="form-field full">
            <label class="form-label">XMLTV URL (.xml or .xml.gz)</label>
            <input class="tv-input" id="epg-url-input" value="${esc(this.settings.epgUrl)}" placeholder="https://example.com/epg.xml.gz" />
          </div>
          <div class="form-field">
            <label class="form-label">Time Offset (hours, e.g. -1, 0, +2)</label>
            <input class="tv-input" id="epg-offset-input" type="number" step="0.5" value="${esc(this.settings.epgOffsetHours)}" />
          </div>
        </div>
        <div style="display:flex;gap:12px;margin-top:12px;">
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="save-refresh-epg" tabindex="0">Save & Refresh EPG</button>
        </div>
        <p style="margin-top:16px;color:var(--text-secondary);font-size:15px;">
          Currently cached: ${Object.keys(this.epg.byChannel).length} channels${this.epg.updatedAt ? ` (updated ${new Date(this.epg.updatedAt).toLocaleString()})` : ''}.
        </p>
      `;
    } else if (this.settingsTab === 'appearance') {
      body = `
        <h2 style="font-size:24px;margin-bottom:14px;">Accent Theme</h2>
        <p style="color:var(--text-secondary);margin-bottom:16px;">Choose an OwnTV signature accent palette for focus highlights, active pills, and clock.</p>
        <div class="accent-swatches">
          ${ACCENTS.map((a, i) => `
            <button class="swatch ${this.settings.accent === a.id ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-set-accent="${a.id}" tabindex="0">
              <span class="swatch-dot" style="background:${a.color}"></span>
              ${esc(a.name)}
            </button>
          `).join('')}
        </div>
      `;
    } else if (this.settingsTab === 'player') {
      body = `
        <h2 style="font-size:24px;margin-bottom:14px;">Playback Engine (LG webOS)</h2>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Default Engine</div>
            <div style="font-size:14px;color:var(--text-secondary);">Auto uses LG webOS Starfish native pipeline for HLS/MP4 and mpegts.js for raw .ts streams.</div>
          </div>
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="cycle-engine" tabindex="0">${esc(this.settings.engine.toUpperCase())}</button>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Live TV Preview Pane</div>
            <div style="font-size:14px;color:var(--text-secondary);">Play focused channel in the right-side preview window before going fullscreen.</div>
          </div>
          <button class="btn btn-secondary" data-focusable="true" data-action="toggle-preview" tabindex="0">${this.settings.livePreview ? 'ON' : 'OFF'}</button>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Aspect Ratio</div>
            <div style="font-size:14px;color:var(--text-secondary);">Video scaling mode in fullscreen player.</div>
          </div>
          <button class="btn btn-secondary" data-focusable="true" data-action="cycle-aspect" tabindex="0">${esc(this.settings.aspectRatio.toUpperCase())}</button>
        </div>
        <div class="setting-row">
          <div>
            <div style="font-weight:700;">Playback Error Log</div>
            <div style="font-size:14px;color:var(--text-secondary);">${this.playerEngine.errorLogs.length} recorded diagnostic events</div>
          </div>
          <button class="btn btn-secondary" data-focusable="true" data-action="open-error-log" tabindex="0">View Logs</button>
        </div>
      `;
    } else {
      body = `
        <h2 style="font-size:24px;margin-bottom:14px;">Backup & Restore</h2>
        <p style="color:var(--text-secondary);margin-bottom:14px;">Export or import your OwnTV webOS playlists, favorites, and settings as JSON.</p>
        <div style="display:flex;gap:12px;margin-bottom:24px;">
          <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-action="open-backup-modal" tabindex="0">Export / Import JSON</button>
        </div>
        <h2 style="font-size:24px;margin-bottom:10px;">About OwnTV for LG webOS</h2>
        <p style="color:var(--text-secondary);font-size:16px;line-height:1.6;">
          App ID: <code>tv.own.owntv</code> · Version: <code>1.0.0</code><br />
          License: GNU GPLv3 · Built as the LG webOS companion to <a href="https://github.com/ahXN00/OwnTV" style="color:var(--accent-bright);">OwnTV</a>.<br />
          Runtime: ${esc(navigator.userAgent)}
        </p>
      `;
    }

    return `
      <div class="settings-layout">
        <div class="panel">
          <div class="panel-header"><span class="panel-title">Settings</span></div>
          <div class="panel-list">
            ${tabs.map((t) => `
              <button class="cat-item ${this.settingsTab === t.id ? 'active' : ''}" data-focusable="true" data-settings-tab="${t.id}" tabindex="0">
                <span class="name">${esc(t.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="settings-card">${body}</div>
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
              <div class="hud-logo">
                ${item?.logo ? `<img src="${esc(item.logo)}" alt="" onerror="this.remove()" />` : esc((item?.name || '?')[0])}
              </div>
              <div>
                <div class="hud-title">${esc(item?.name || item?.title || '')}</div>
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
                <button class="btn btn-primary" data-focusable="true" data-autofocus="true" data-player-action="toggle-play" tabindex="0">${this.playerState.paused ? '▶ Play' : '⏸ Pause'}</button>
                ${item?.kind === 'live' ? `
                  <button class="btn btn-secondary" data-focusable="true" data-player-action="prev-ch" tabindex="0">◀ Prev CH</button>
                  <button class="btn btn-secondary" data-focusable="true" data-player-action="next-ch" tabindex="0">Next CH ▶</button>
                  <button class="btn btn-secondary" data-focusable="true" data-player-action="toggle-zapper" tabindex="0">☰ Channels</button>
                ` : `
                  <button class="btn btn-secondary" data-focusable="true" data-player-action="seek-back" tabindex="0">↺ -15s</button>
                  <button class="btn btn-secondary" data-focusable="true" data-player-action="seek-fwd" tabindex="0">+15s ↻</button>
                `}
              </div>
              <div class="hud-btn-group">
                <button class="btn btn-secondary" data-focusable="true" data-player-action="fav" tabindex="0">${this.isFavorite(item) ? '★ Favorited' : '☆ Favorite'}</button>
                <button class="btn btn-secondary" data-focusable="true" data-player-action="engine" tabindex="0">Engine: ${esc(this.settings.engine.toUpperCase())}</button>
                <button class="btn btn-secondary" data-focusable="true" data-player-action="aspect" tabindex="0">Fit: ${esc(this.settings.aspectRatio.toUpperCase())}</button>
                <button class="btn btn-danger" data-focusable="true" data-player-action="close" tabindex="0">✕ Close</button>
              </div>
            </div>
          </div>
        </div>

        ${this.playerState.zapperOpen ? `
          <div class="zapper-drawer">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="font-size:22px;">Quick Channels</h3>
              <button class="btn btn-secondary" style="padding:6px 14px;font-size:15px;" data-focusable="true" data-player-action="toggle-zapper" tabindex="0">Close</button>
            </div>
            <div class="panel-list" style="padding:0;">
              ${this.catalog.live.slice(0, 120).map((ch) => `
                <button class="channel-row ${ch.id === item?.id ? 'active' : ''}" data-focusable="true" data-play-ch="${esc(ch.id)}" tabindex="0">
                  <span class="ch-num">${esc(ch.number)}</span>
                  <span class="ch-meta"><div class="ch-name">${esc(ch.name)}</div></span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  renderModal() {
    if (this.modal.type === 'exit') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:520px;text-align:center;">
            <h2 style="font-size:28px;margin-bottom:10px;">Exit OwnTV?</h2>
            <p style="color:var(--text-secondary);margin-bottom:24px;">Return to the LG webOS home screen.</p>
            <div style="display:flex;gap:14px;justify-content:center;">
              <button class="btn btn-secondary" data-focusable="true" data-autofocus="true" data-modal-action="close" tabindex="0">Cancel</button>
              <button class="btn btn-danger" data-focusable="true" data-modal-action="exit-app" tabindex="0">Exit App</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'sourcePicker') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box" style="max-width:600px;">
            <h2 style="font-size:26px;margin-bottom:16px;">Switch Playlist</h2>
            <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:20px;">
              ${this.sources.map((s, i) => `
                <button class="cat-item ${this.settings.activeSourceId === s.id ? 'active' : ''}" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-src-activate="${esc(s.id)}" tabindex="0">
                  <span class="name">${esc(s.name)}</span>
                  <span class="count">${esc(s.type.toUpperCase())}</span>
                </button>
              `).join('') || '<p style="color:var(--text-secondary);">No playlists saved yet.</p>'}
            </div>
            <div style="display:flex;gap:12px;justify-content:flex-end;">
              <button class="btn btn-primary" data-focusable="true" data-action="goto-settings-sources" tabindex="0">＋ Manage Sources</button>
              <button class="btn btn-secondary" data-focusable="true" data-modal-action="close" tabindex="0">Close</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'series') {
      const { series, seasons, selectedSeason } = this.modal.data;
      const activeSeason = seasons.find((s) => s.season === selectedSeason) || seasons[0];
      return `
        <div class="modal-backdrop">
          <div class="modal-box">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
              <h2 style="font-size:28px;">${esc(series.name)}</h2>
              <button class="btn btn-secondary" data-focusable="true" data-modal-action="close" tabindex="0">Close</button>
            </div>
            ${series.plot ? `<p style="color:var(--text-secondary);margin-bottom:16px;font-size:16px;">${esc(series.plot)}</p>` : ''}
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
              ${seasons.map((s) => `
                <button class="btn ${s.season === activeSeason?.season ? 'btn-primary' : 'btn-secondary'}" style="padding:8px 18px;font-size:16px;" data-focusable="true" data-select-season="${esc(s.season)}" tabindex="0">Season ${esc(s.season)}</button>
              `).join('')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${(activeSeason?.episodes || []).map((ep, i) => `
                <button class="channel-row" data-focusable="true" ${i === 0 ? 'data-autofocus="true"' : ''} data-play-episode="${i}" tabindex="0">
                  <span class="ch-num">E${esc(ep.episodeNum)}</span>
                  <span class="ch-meta">
                    <div class="ch-name">${esc(ep.title)}</div>
                    <div class="ch-epg">${esc(ep.duration || ep.plot || '')}</div>
                  </span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'backup') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box">
            <h2 style="font-size:26px;margin-bottom:12px;">Backup / Restore JSON</h2>
            <textarea class="tv-input" id="backup-textarea" rows="12" style="font-family:monospace;font-size:14px;">${esc(storage.exportBackup())}</textarea>
            <div style="display:flex;gap:12px;justify-content:flex-end;margin-top:16px;">
              <button class="btn btn-primary" data-focusable="true" data-modal-action="import-backup" tabindex="0">Import JSON Above</button>
              <button class="btn btn-secondary" data-focusable="true" data-autofocus="true" data-modal-action="close" tabindex="0">Close</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.modal.type === 'errors') {
      return `
        <div class="modal-backdrop">
          <div class="modal-box">
            <h2 style="font-size:26px;margin-bottom:12px;">Playback Error Log</h2>
            <pre style="background:rgba(0,0,0,0.5);padding:16px;border-radius:12px;font-size:14px;max-height:50vh;overflow:auto;color:#fca5a5;">${esc(this.playerEngine.errorLogs.join('\n') || 'No errors logged in this session.')}</pre>
            <div style="display:flex;justify-content:flex-end;margin-top:16px;">
              <button class="btn btn-secondary" data-focusable="true" data-autofocus="true" data-modal-action="close" tabindex="0">Close</button>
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
        if (act === 'open-source-picker') { this.modal = { type: 'sourcePicker' }; this.render(); this.focusDefault(); }
        else if (act === 'goto-settings-sources') { this.modal = null; this.settingsTab = 'sources'; this.setRoute('settings'); }
        else if (act === 'goto-settings-epg') { this.modal = null; this.settingsTab = 'epg'; this.setRoute('settings'); }
        else if (act === 'load-demo') { this.addDemoSource(); }
        else if (act === 'live-load-more') { this.liveLimit += 120; this.render(); }
        else if (act === 'movies-load-more') { this.movieLimit += 90; this.render(); }
        else if (act === 'series-load-more') { this.seriesLimit += 90; this.render(); }
        else if (act === 'watch-selected-live' && this.selectedLiveChannel) { this.openPlayer(this.selectedLiveChannel); }
        else if (act === 'fav-selected-live' && this.selectedLiveChannel) { this.toggleFavorite(this.selectedLiveChannel); }
        else if (act === 'submit-m3u') {
          const name = document.getElementById('m3u-name')?.value || '';
          const url = document.getElementById('m3u-url')?.value || '';
          this.addM3uUrl(name, url);
        } else if (act === 'submit-xtream') {
          this.addXtream(
            document.getElementById('xt-name')?.value || '',
            document.getElementById('xt-server')?.value || '',
            document.getElementById('xt-user')?.value || '',
            document.getElementById('xt-pass')?.value || ''
          );
        } else if (act === 'save-refresh-epg') {
          const url = document.getElementById('epg-url-input')?.value || '';
          const off = Number(document.getElementById('epg-offset-input')?.value || 0);
          this.settings.epgOffsetHours = Number.isFinite(off) ? off : 0;
          storage.saveSettings(this.settings);
          this.refreshEpg(url);
        } else if (act === 'cycle-engine') { this.cycleEngine(); }
        else if (act === 'cycle-aspect') { this.cycleAspect(); }
        else if (act === 'toggle-preview') {
          this.settings.livePreview = !this.settings.livePreview;
          storage.saveSettings(this.settings);
          this.render();
        } else if (act === 'open-backup-modal') { this.modal = { type: 'backup' }; this.render(); this.focusDefault(); }
        else if (act === 'open-error-log') { this.modal = { type: 'errors' }; this.render(); this.focusDefault(); }
      };
    });

    // Home hero & rows
    const playHero = this.root.querySelector('[data-play-hero]');
    if (playHero) {
      playHero.onclick = () => {
        const heroItem = this.history[0] || this.favorites[0] || this.catalog.movies[0] || this.catalog.live[0];
        if (heroItem) this.openPlayer(heroItem);
      };
    }

    this.root.querySelectorAll('[data-play-history]').forEach((el) => {
      el.onclick = () => {
        const item = this.history[Number(el.getAttribute('data-play-history'))];
        if (item) this.openPlayer(item);
      };
    });

    this.root.querySelectorAll('[data-play-fav]').forEach((el) => {
      el.onclick = () => {
        const favs = this.favorites.filter((f) => f.kind === 'live');
        const item = favs[Number(el.getAttribute('data-play-fav'))];
        if (item) this.openPlayer(item);
      };
    });

    this.root.querySelectorAll('[data-play-fav-any]').forEach((el) => {
      el.onclick = () => {
        const item = this.favorites[Number(el.getAttribute('data-play-fav-any'))];
        if (!item) return;
        if (item.kind === 'series' && !item.url) this.openSeriesModal(item);
        else this.openPlayer(item);
      };
    });

    // Live TV categories & channel rows
    this.root.querySelectorAll('[data-live-cat]').forEach((el) => {
      el.onclick = () => {
        this.liveCategory = el.getAttribute('data-live-cat');
        this.liveLimit = 120;
        this.render();
      };
    });

    this.root.querySelectorAll('[data-live-ch]').forEach((el) => {
      el.onclick = () => {
        const id = el.getAttribute('data-live-ch');
        const ch = this.catalog.live.find((c) => c.id === id);
        if (!ch) return;
        if (this.selectedLiveChannel?.id === ch.id) {
          this.openPlayer(ch);
        } else {
          this.selectedLiveChannel = ch;
          this.render();
          this.startPreview(ch);
        }
      };
    });

    this.root.querySelectorAll('[data-play-ch]').forEach((el) => {
      el.onclick = () => {
        const id = el.getAttribute('data-play-ch');
        const ch = this.catalog.live.find((c) => c.id === id);
        if (ch) {
          this.selectedLiveChannel = ch;
          this.openPlayer(ch);
        }
      };
    });

    // Movies & Series
    this.root.querySelectorAll('[data-movie-cat]').forEach((el) => {
      el.onclick = () => { this.movieCategory = el.getAttribute('data-movie-cat'); this.movieLimit = 90; this.render(); };
    });
    this.root.querySelectorAll('[data-play-movie]').forEach((el) => {
      el.onclick = () => {
        const m = this.catalog.movies.find((x) => x.id === el.getAttribute('data-play-movie'));
        if (m) this.openPlayer(m);
      };
    });
    this.root.querySelectorAll('[data-series-cat]').forEach((el) => {
      el.onclick = () => { this.seriesCategory = el.getAttribute('data-series-cat'); this.seriesLimit = 90; this.render(); };
    });
    this.root.querySelectorAll('[data-open-series]').forEach((el) => {
      el.onclick = () => {
        const s = this.catalog.series.find((x) => x.id === el.getAttribute('data-open-series'));
        if (s) this.openSeriesModal(s);
      };
    });

    // Inputs
    const liveFilter = document.getElementById('live-filter-input');
    if (liveFilter) {
      liveFilter.oninput = (e) => {
        this.liveSearch = e.target.value;
        this.render();
        const next = document.getElementById('live-filter-input');
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
      };
    }

    const searchInput = document.getElementById('global-search-input');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.searchQuery = e.target.value;
        this.render();
        const next = document.getElementById('global-search-input');
        if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
      };
    }

    // Settings tabs & source actions
    this.root.querySelectorAll('[data-settings-tab]').forEach((el) => {
      el.onclick = () => { this.settingsTab = el.getAttribute('data-settings-tab'); this.render(); this.focusDefault(); };
    });
    this.root.querySelectorAll('[data-set-accent]').forEach((el) => {
      el.onclick = () => {
        this.settings.accent = el.getAttribute('data-set-accent');
        storage.saveSettings(this.settings);
        this.applyTheme();
        this.render();
      };
    });
    this.root.querySelectorAll('[data-src-activate]').forEach((el) => {
      el.onclick = () => {
        this.modal = null;
        this.switchSource(el.getAttribute('data-src-activate'));
      };
    });
    this.root.querySelectorAll('[data-src-refresh]').forEach((el) => {
      el.onclick = () => {
        const src = this.sources.find((s) => s.id === el.getAttribute('data-src-refresh'));
        this.refreshSource(src);
      };
    });
    this.root.querySelectorAll('[data-src-delete]').forEach((el) => {
      el.onclick = () => this.deleteSource(el.getAttribute('data-src-delete'));
    });

    // Player HUD actions
    this.root.querySelectorAll('[data-player-action]').forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute('data-player-action');
        const v = document.getElementById('fullscreen-video');
        if (act === 'toggle-play' && v) {
          if (v.paused) { v.play().catch(() => {}); this.playerState.paused = false; }
          else { v.pause(); this.playerState.paused = true; }
          el.textContent = this.playerState.paused ? '▶ Play' : '⏸ Pause';
          this.bumpHudAutoHide();
        } else if (act === 'prev-ch') { this.zapChannel(-1); }
        else if (act === 'next-ch') { this.zapChannel(1); }
        else if (act === 'seek-back' && v && Number.isFinite(v.duration)) { v.currentTime = Math.max(0, v.currentTime - 15); this.bumpHudAutoHide(); }
        else if (act === 'seek-fwd' && v && Number.isFinite(v.duration)) { v.currentTime = Math.min(v.duration, v.currentTime + 15); this.bumpHudAutoHide(); }
        else if (act === 'toggle-zapper') { this.playerState.zapperOpen = !this.playerState.zapperOpen; this.render(); this.bumpHudAutoHide(); }
        else if (act === 'fav') { this.toggleFavorite(this.playerState.item); }
        else if (act === 'engine') { this.cycleEngine(); }
        else if (act === 'aspect') { this.cycleAspect(); }
        else if (act === 'close') { this.closePlayer(); }
      };
    });

    // Modals
    this.root.querySelectorAll('[data-modal-action]').forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute('data-modal-action');
        if (act === 'close') { this.modal = null; this.render(); this.focusDefault(); }
        else if (act === 'exit-app') { exitWebOSApp(); }
        else if (act === 'import-backup') {
          try {
            const raw = document.getElementById('backup-textarea')?.value || '';
            storage.importBackup(raw);
            this.settings = storage.getSettings();
            this.sources = storage.getSources();
            this.favorites = storage.getFavorites();
            this.history = storage.getHistory();
            this.resumeMap = storage.getResumeMap();
            this.applyTheme();
            this.modal = null;
            this.render();
            this.showToast('Backup imported successfully');
          } catch (err) {
            this.showToast(`Invalid JSON: ${err.message}`, 4500);
          }
        }
      };
    });

    this.root.querySelectorAll('[data-select-season]').forEach((el) => {
      el.onclick = () => {
        if (this.modal?.type === 'series') {
          this.modal.data.selectedSeason = Number(el.getAttribute('data-select-season')) || el.getAttribute('data-select-season');
          this.render();
        }
      };
    });

    this.root.querySelectorAll('[data-play-episode]').forEach((el) => {
      el.onclick = () => {
        if (this.modal?.type !== 'series') return;
        const { seasons, selectedSeason } = this.modal.data;
        const activeSeason = seasons.find((s) => s.season === selectedSeason) || seasons[0];
        const ep = activeSeason?.episodes?.[Number(el.getAttribute('data-play-episode'))];
        if (ep) {
          this.modal = null;
          this.openPlayer({ ...ep, name: `${this.modal.data.series.name} · S${ep.seasonNum}E${ep.episodeNum}` });
        }
      };
    });
  }
}
