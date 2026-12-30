/**
 * OwnTV webOS Settings Schema — All 12 Settings Cards
 * Powers:
 *  - Dedicated Stage Settings pages (left rows + right live Context Help panel)
 *  - Pin-to-Quick (any row can be pinned/unpinned into the Quick card)
 *  - Live "Search all settings" across all rows
 */

import { storage, DEFAULT_SETTINGS } from './storage.js';

export const SETTINGS_ROWS = [
  // ---- Appearance ----
  {
    key: 'theme',
    group: 'appearance',
    icon: '☀',
    title: 'Theme',
    desc: 'Frosted Light or Dark across the whole app',
    help: 'Switch between OwnTV Light (frosted glass, bright daytime legibility) and Dark (deep olive-charcoal for dark rooms).',
    type: 'choice',
    options: ['light', 'dark'],
    labels: { light: 'Light', dark: 'Dark' },
    recommended: 'light',
    getValue: (app) => (app.settings.theme === 'dark' ? 'Dark' : 'Light'),
    trigger: (app) => {
      app.settings.theme = app.settings.theme === 'dark' ? 'light' : 'dark';
      storage.saveSettings(app.settings);
      app.applyTheme();
      app.render();
    }
  },
  {
    key: 'accent',
    group: 'appearance',
    icon: '🎨',
    title: 'Accent color',
    desc: 'Focus highlight, active pills, and clock accent',
    help: 'Choose your signature OwnTV accent color for focus rings, active navigation pills, progress bars, and tags.',
    type: 'choice',
    options: ['olive', 'cobalt', 'petrol', 'sunflower', 'tomato', 'eggshell'],
    labels: { olive: 'Olive Lime', cobalt: 'Cobalt', petrol: 'Petrol', sunflower: 'Sunflower', tomato: 'Tomato', eggshell: 'Eggshell' },
    recommended: 'olive',
    getValue: (app) => ({ olive: 'Olive Lime', cobalt: 'Cobalt', petrol: 'Petrol', sunflower: 'Sunflower', tomato: 'Tomato', eggshell: 'Eggshell' }[app.settings.accent] || 'Olive Lime'),
    trigger: (app) => {
      const o = ['olive', 'cobalt', 'petrol', 'sunflower', 'tomato', 'eggshell'];
      app.settings.accent = o[(o.indexOf(app.settings.accent) + 1) % o.length];
      storage.saveSettings(app.settings);
      app.applyTheme();
      app.render();
    }
  },
  {
    key: 'appIcon',
    group: 'appearance',
    icon: '🌻',
    title: 'App icon',
    desc: 'Icon shown at the top of the navigation rail',
    help: 'Pick the OwnTV brand icon displayed at the top of the left rail.',
    type: 'choice',
    options: ['sunflower', 'olive'],
    labels: { sunflower: 'Sunflower', olive: 'Olive' },
    recommended: 'sunflower',
    getValue: (app) => (app.settings.appIcon === 'olive' ? 'Olive' : 'Sunflower'),
    trigger: (app) => {
      app.settings.appIcon = app.settings.appIcon === 'olive' ? 'sunflower' : 'olive';
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'uiScale',
    group: 'appearance',
    icon: '🔍',
    title: 'UI Zoom & font size',
    desc: 'Scale text and cards for your viewing distance',
    help: 'Adjust interface scale between 90%, 100%, and 110% so labels stay easy to read from your sofa.',
    type: 'choice',
    options: [90, 100, 110],
    labels: { 90: '90%', 100: '100%', 110: '110%' },
    recommended: 100,
    getValue: (app) => `${app.settings.uiScale || 100}%`,
    trigger: (app) => {
      const o = [90, 100, 110];
      app.settings.uiScale = o[(o.indexOf(app.settings.uiScale || 100) + 1) % o.length];
      storage.saveSettings(app.settings);
      app.applyTheme();
      app.render();
    }
  },
  {
    key: 'showClock',
    group: 'appearance',
    icon: '🕒',
    title: 'Date & time in top-right',
    desc: 'Display the live clock and date beside the playlist pill',
    help: 'Show or hide the clock and date in the upper-right corner of browsing screens.',
    type: 'switch',
    recommended: true,
    getValue: (app) => Boolean(app.settings.showClock !== false),
    trigger: (app) => {
      app.settings.showClock = app.settings.showClock === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },

  // ---- Layout ----
  {
    key: 'liveLayout',
    group: 'layout',
    icon: '⊞',
    title: 'Live TV layout',
    desc: 'Slide-in Categories sheet (2-panel) or Separate 3-column',
    help: 'Sheet keeps channels and live preview spacious and slides Categories in on demand. Separate pins Categories permanently as a left column.',
    type: 'choice',
    options: ['sheet', 'separate'],
    labels: { sheet: 'Sheet (2-panel)', separate: 'Separate (3-col)' },
    recommended: 'sheet',
    getValue: (app) => (app.settings.liveLayout === 'separate' ? 'Separate (3-col)' : 'Sheet (2-panel)'),
    trigger: (app) => {
      app.settings.liveLayout = app.settings.liveLayout === 'separate' ? 'sheet' : 'separate';
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'liveStartsIn',
    group: 'layout',
    icon: '📺',
    title: 'Live TV opens in',
    desc: 'Start Live TV in List view or TV Guide grid',
    help: 'Choose whether clicking Live TV in the left rail opens the channel list with preview or jumps straight into the TV Guide timeline.',
    type: 'choice',
    options: ['list', 'guide'],
    labels: { list: 'List view', guide: 'Guide view' },
    recommended: 'list',
    getValue: (app) => (app.settings.liveStartsIn === 'guide' ? 'Guide view' : 'List view'),
    trigger: (app) => {
      app.settings.liveStartsIn = app.settings.liveStartsIn === 'guide' ? 'list' : 'guide';
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'showSportsTab',
    group: 'layout',
    icon: '🏆',
    title: 'Sports tab in rail',
    desc: 'Show the live ESPN Sports Hub in the left navigation rail',
    help: 'Toggle the Sports trophy icon in the navigation rail.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.showSportsTab !== false,
    trigger: (app) => {
      app.settings.showSportsTab = app.settings.showSportsTab === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'showKeepWatching',
    group: 'layout',
    icon: '▶',
    title: 'Keep watching rows on Home',
    desc: 'Show Keep watching & Continue watching movies on Home',
    help: 'Display your recently watched channels, movies, and resume progress on the Home screen.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.showKeepWatching !== false,
    trigger: (app) => {
      app.settings.showKeepWatching = app.settings.showKeepWatching === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'showHints',
    group: 'layout',
    icon: '🎛',
    title: 'Remote key hints',
    desc: 'Show OK / Hold OK / Categories key badges on screens',
    help: 'Display subtle remote-control shortcut hints along the toolbars.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.showHints !== false,
    trigger: (app) => {
      app.settings.showHints = app.settings.showHints === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },

  // ---- Content & metadata ----
  {
    key: 'cleanChannelNames',
    group: 'content',
    icon: '✨',
    title: 'Clean channel names',
    desc: 'Strip country prefixes (UK|, [US]) and quality tags (HD, 4K)',
    help: 'Automatically cleans clutter from provider channel names while keeping EPG matching intact. Custom renames always take priority.',
    type: 'switch',
    recommended: false,
    getValue: (app) => Boolean(app.settings.cleanChannelNames),
    trigger: (app) => {
      app.settings.cleanChannelNames = !app.settings.cleanChannelNames;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'unhideAll',
    group: 'content',
    icon: '👁',
    title: 'Hidden items',
    desc: 'Restore channels, movies, or series hidden from Options',
    help: 'Items hidden via Hold OK → Hide are kept out of browse lists. Press OK to unhide all of them.',
    type: 'action',
    getValue: (app) => `${app.custom.hidden?.length || 0} hidden · Reset`,
    trigger: (app) => {
      app.custom.hidden = [];
      storage.saveChannelCustomizations(app.custom);
      app.render();
      app.showToast('All hidden items restored');
    }
  },
  {
    key: 'resetRenames',
    group: 'content',
    icon: '✎',
    title: 'Custom renames',
    desc: 'Restore original provider names for renamed items',
    help: 'Clears all manual renames made from Hold OK → Rename.',
    type: 'action',
    getValue: (app) => `${Object.keys(app.custom.renamed || {}).length} saved · Reset`,
    trigger: (app) => {
      app.custom.renamed = {};
      storage.saveChannelCustomizations(app.custom);
      app.render();
      app.showToast('Custom renames cleared');
    }
  },

  // ---- Player ----
  {
    key: 'engine',
    group: 'player',
    icon: '▶',
    title: 'Live TV playback engine',
    desc: 'Starfish Native (LG hardware), HLS.js, or MPEG-TS',
    help: 'Auto uses LG webOS native Starfish hardware decoding for HLS/MP4 and mpegts.js for raw .ts streams. Switch manually if a provider stutters.',
    type: 'choice',
    options: ['auto', 'native', 'hls', 'mpegts'],
    labels: { auto: 'Auto (Recommended)', native: 'Native webOS', hls: 'HLS.js', mpegts: 'MPEG-TS' },
    recommended: 'auto',
    getValue: (app) => (app.settings.engine || 'auto').toUpperCase(),
    trigger: (app) => app.cycleEngine()
  },
  {
    key: 'vodEngine',
    group: 'player',
    icon: '🎬',
    title: 'Movies & Series engine',
    desc: 'Playback engine used for VOD films and episodes',
    help: 'Native webOS Starfish is recommended for 4K/HDR MP4 and MKV VOD streams on LG TVs.',
    type: 'choice',
    options: ['auto', 'native', 'hls'],
    labels: { auto: 'Auto', native: 'Native webOS', hls: 'HLS.js' },
    recommended: 'auto',
    getValue: (app) => (app.settings.vodEngine || 'auto').toUpperCase(),
    trigger: (app) => {
      const o = ['auto', 'native', 'hls'];
      app.settings.vodEngine = o[(o.indexOf(app.settings.vodEngine || 'auto') + 1) % o.length];
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'autoFallback',
    group: 'player',
    icon: '⇄',
    title: 'Automatic engine fallback',
    desc: 'Try alternate engine automatically if a stream fails to open',
    help: 'When enabled, OwnTV automatically hands a failing stream to the fallback engine (e.g. Native → HLS.js → MPEG-TS) before showing an error.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.autoFallback !== false,
    trigger: (app) => {
      app.settings.autoFallback = app.settings.autoFallback === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },

  // ---- Picture ----
  {
    key: 'aspectRatio',
    group: 'picture',
    icon: '⛶',
    title: 'Aspect ratio / Video fit',
    desc: 'Contain (original), Cover (zoom crop), or Fill (stretch)',
    help: 'Controls how video fills your 16:9 LG TV screen in fullscreen playback. You can also toggle this inside the player HUD.',
    type: 'choice',
    options: ['contain', 'cover', 'fill'],
    labels: { contain: 'Contain (Fit)', cover: 'Cover (Zoom)', fill: 'Fill (Stretch)' },
    recommended: 'contain',
    getValue: (app) => (app.settings.aspectRatio || 'contain').toUpperCase(),
    trigger: (app) => app.cycleAspect()
  },

  // ---- Sound & subtitles ----
  {
    key: 'defaultAudioLang',
    group: 'sound',
    icon: '🎧',
    title: 'Preferred audio language',
    desc: 'Preferred track when streams carry multiple audio languages',
    help: 'Selects the matching audio track automatically when exposed by HLS/webOS streams.',
    type: 'choice',
    options: ['System', 'English', 'Spanish', 'German', 'French', 'Arabic'],
    labels: { System: 'System', English: 'English', Spanish: 'Spanish', German: 'German', French: 'French', Arabic: 'Arabic' },
    recommended: 'System',
    getValue: (app) => app.settings.defaultAudioLang || 'System',
    trigger: (app) => {
      const o = ['System', 'English', 'Spanish', 'German', 'French', 'Arabic'];
      app.settings.defaultAudioLang = o[(o.indexOf(app.settings.defaultAudioLang || 'System') + 1) % o.length];
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'subtitlesDefault',
    group: 'sound',
    icon: '💬',
    title: 'Subtitles on by default',
    desc: 'Automatically enable subtitles when a stream includes them',
    help: 'Turns on the first matching subtitle track when available.',
    type: 'switch',
    recommended: false,
    getValue: (app) => Boolean(app.settings.subtitlesDefault),
    trigger: (app) => {
      app.settings.subtitlesDefault = !app.settings.subtitlesDefault;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'subtitleSize',
    group: 'sound',
    icon: 'Aa',
    title: 'Subtitle text size',
    desc: 'Size of rendered caption text',
    help: 'Adjust caption legibility for your TV size.',
    type: 'choice',
    options: ['Small', 'Medium', 'Large'],
    labels: { Small: 'Small', Medium: 'Medium', Large: 'Large' },
    recommended: 'Medium',
    getValue: (app) => app.settings.subtitleSize || 'Medium',
    trigger: (app) => {
      const o = ['Small', 'Medium', 'Large'];
      app.settings.subtitleSize = o[(o.indexOf(app.settings.subtitleSize || 'Medium') + 1) % o.length];
      storage.saveSettings(app.settings);
      app.render();
    }
  },

  // ---- Live TV ----
  {
    key: 'livePreview',
    group: 'live_settings',
    icon: '📺',
    title: 'Live TV preview pane',
    desc: 'Play the highlighted channel inside the Live TV & Guide preview',
    help: 'Turn off if you prefer instant fullscreen without starting a small preview stream first.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.livePreview !== false,
    trigger: (app) => {
      app.settings.livePreview = app.settings.livePreview === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'okPreviewsFirst',
    group: 'live_settings',
    icon: '🆗',
    title: 'OK previews first',
    desc: 'First OK plays in preview; second OK opens fullscreen',
    help: 'When on, browsing the list does not interrupt the current preview until you press OK once, then OK again for fullscreen.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.okPreviewsFirst !== false,
    trigger: (app) => {
      app.settings.okPreviewsFirst = app.settings.okPreviewsFirst === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'numberKeysTune',
    group: 'live_settings',
    icon: '🔢',
    title: 'Number keys tune channels',
    desc: 'Press 0–9 on your LG remote to jump directly to a channel number',
    help: 'Displays the channel number HUD and tunes automatically after 1 second.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.numberKeysTune !== false,
    trigger: (app) => {
      app.settings.numberKeysTune = app.settings.numberKeysTune === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'swapChKeys',
    group: 'live_settings',
    icon: '⇅',
    title: 'Swap CH+ / CH− direction',
    desc: 'Reverse whether CH+ moves up or down the channel list',
    help: 'Match your preferred cable-box channel zapping direction.',
    type: 'switch',
    recommended: false,
    getValue: (app) => Boolean(app.settings.swapChKeys),
    trigger: (app) => {
      app.settings.swapChKeys = !app.settings.swapChKeys;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'playerUpDown',
    group: 'live_settings',
    icon: '▲',
    title: 'D-pad Up/Down in live player',
    desc: 'Action when controls are hidden in fullscreen Live TV',
    help: 'Choose whether pressing Up/Down changes channels, shows player controls, or does nothing (CH+/CH− always change channel).',
    type: 'choice',
    options: ['channel', 'controls', 'off'],
    labels: { channel: 'Change channel', controls: 'Show controls', off: 'Off' },
    recommended: 'channel',
    getValue: (app) => ({ channel: 'Change channel', controls: 'Show controls', off: 'Off' }[app.settings.playerUpDown || 'channel']),
    trigger: (app) => {
      const o = ['channel', 'controls', 'off'];
      app.settings.playerUpDown = o[(o.indexOf(app.settings.playerUpDown || 'channel') + 1) % o.length];
      storage.saveSettings(app.settings);
      app.render();
    }
  },

  // ---- Watching & recording ----
  {
    key: 'seekStep',
    group: 'watching',
    icon: '↺',
    title: 'Seek step',
    desc: 'Seconds skipped on Left / Right / Rewind / Fast-Forward',
    help: 'Applies to Movies and Series episodes.',
    type: 'choice',
    options: [10, 15, 30, 60],
    labels: { 10: '10s', 15: '15s', 30: '30s', 60: '60s' },
    recommended: 15,
    getValue: (app) => `${app.settings.seekStep || 15}s`,
    trigger: (app) => {
      const o = [10, 15, 30, 60];
      app.settings.seekStep = o[(o.indexOf(app.settings.seekStep || 15) + 1) % o.length];
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'resumeEnabled',
    group: 'watching',
    icon: '⏯',
    title: 'Resume movies & episodes',
    desc: 'Remember playback position for Keep watching',
    help: 'Automatically saves your timestamp every second during VOD playback and resumes where you left off.',
    type: 'switch',
    recommended: true,
    getValue: (app) => app.settings.resumeEnabled !== false,
    trigger: (app) => {
      app.settings.resumeEnabled = app.settings.resumeEnabled === false;
      storage.saveSettings(app.settings);
      app.render();
    }
  },
  {
    key: 'clearHistory',
    group: 'watching',
    icon: '🗑',
    title: 'Clear watch history',
    desc: 'Remove all Keep watching entries for the active profile',
    help: 'Clears your recent channel and VOD history without touching favorites or playlists.',
    type: 'action',
    getValue: (app) => `${app.history.length} items · Clear`,
    trigger: (app) => {
      app.history = [];
      storage.saveHistory(app.getActiveProfile().id, []);
      app.render();
      app.showToast('Watch history cleared');
    }
  },

  // ---- App ----
  {
    key: 'openErrors',
    group: 'app_info',
    icon: '⚠',
    title: 'Playback error log',
    desc: 'Inspect diagnostic events from stream playback',
    help: 'View recent HLS, MPEG-TS, and native webOS playback errors.',
    type: 'action',
    getValue: (app) => `${app.playerEngine.errorLogs.length} events ›`,
    trigger: (app) => {
      app.settingsPage = null;
      app.moreSection = 'errors';
      app.render();
    }
  },
  {
    key: 'clearEpg',
    group: 'app_info',
    icon: '🗓',
    title: 'Clear cached TV Guide (EPG)',
    desc: 'Free local IndexedDB EPG cache',
    help: 'Removes cached XMLTV programme data; you can re-download it anytime from Sources & guide.',
    type: 'action',
    getValue: (app) => `${Object.keys(app.epg.byChannel || {}).length} ch · Clear`,
    trigger: async (app) => {
      app.epg = { byChannel: {}, updatedAt: 0 };
      await storage.saveEpg(app.epg);
      app.render();
      app.showToast('EPG cache cleared');
    }
  },
  {
    key: 'openBackup',
    group: 'app_info',
    icon: '💾',
    title: 'Backup & Restore',
    desc: 'Export or import your full OwnTV JSON configuration',
    help: 'Opens the Backup & Restore screen in the More hub.',
    type: 'action',
    getValue: () => 'Open ›',
    trigger: (app) => {
      app.settingsPage = null;
      app.moreSection = 'backup';
      app.render();
    }
  },
  {
    key: 'resetSettings',
    group: 'app_info',
    icon: '↺',
    title: 'Reset settings to defaults',
    desc: 'Restore appearance, layout, and player defaults (keeps playlists)',
    help: 'Resets all preferences back to OwnTV defaults while preserving your playlists, profiles, and favorites.',
    type: 'action',
    getValue: () => 'Reset',
    trigger: (app) => {
      const keepActive = app.settings.activeSourceId;
      const keepEpg = app.settings.epgUrl;
      app.settings = { ...DEFAULT_SETTINGS, activeSourceId: keepActive, epgUrl: keepEpg };
      storage.saveSettings(app.settings);
      app.applyTheme();
      app.render();
      app.showToast('Settings reset to defaults');
    }
  }
];
