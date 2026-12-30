/**
 * OwnTV webOS Multi-Engine Player Controller
 * Supports:
 *  - native (LG webOS Starfish hardware media pipeline via HTML5 <video>)
 *  - hls    (hls.js for adaptive HLS streams)
 *  - mpegts (mpegts.js for raw MPEG-TS .ts live IPTV streams)
 *  - auto   (intelligently selects best engine and falls back on error)
 */

import Hls from 'hls.js';
import mpegts from 'mpegts.js';

export class VideoEngineController {
  constructor() {
    this.video = null;
    this.hls = null;
    this.mpegtsPlayer = null;
    this.activeEngine = 'native';
    this.errorLogs = [];
    this.onStats = null;
    this.onError = null;
  }

  attach(videoEl) {
    this.destroy();
    this.video = videoEl;
  }

  destroy() {
    if (this.hls) {
      try { this.hls.destroy(); } catch {}
      this.hls = null;
    }
    if (this.mpegtsPlayer) {
      try {
        this.mpegtsPlayer.pause();
        this.mpegtsPlayer.unload();
        this.mpegtsPlayer.detachMediaElement();
        this.mpegtsPlayer.destroy();
      } catch {}
      this.mpegtsPlayer = null;
    }
    if (this.video) {
      try {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
      } catch {}
    }
  }

  logError(msg) {
    const entry = `[${new Date().toLocaleTimeString()}] ${msg}`;
    this.errorLogs.unshift(entry);
    if (this.errorLogs.length > 40) this.errorLogs.pop();
    if (this.onError) this.onError(msg);
  }

  pickEngine(url, preferred = 'auto') {
    const lower = (url || '').toLowerCase();
    const isWebOS = typeof window !== 'undefined' && (window.webOS || /web0s|webos/i.test(navigator.userAgent));

    if (preferred !== 'auto') return preferred;

    if (lower.includes('.ts') && !lower.includes('.m3u8')) {
      return mpegts.isSupported() ? 'mpegts' : 'native';
    }
    if (lower.includes('.m3u8')) {
      // On LG webOS TVs, native Starfish handles HLS with full hardware HDR/Dolby support;
      // on desktop Chrome/Firefox, use hls.js.
      if (isWebOS && this.video?.canPlayType('application/vnd.apple.mpegurl')) {
        return 'native';
      }
      return Hls.isSupported() ? 'hls' : 'native';
    }
    return 'native';
  }

  load(url, { preferredEngine = 'auto', startTime = 0, muted = false, fallbackUrl = '' } = {}) {
    if (!this.video || !url) return;
    this.destroy();

    const engine = this.pickEngine(url, preferredEngine);
    this.activeEngine = engine;
    this.video.muted = muted;

    const emitStats = () => {
      if (!this.video || !this.onStats) return;
      const w = this.video.videoWidth || 0;
      const h = this.video.videoHeight || 0;
      this.onStats({
        engine: this.activeEngine,
        resolution: w && h ? `${w}×${h}` : '',
        isLive: !Number.isFinite(this.video.duration) || this.video.duration === Infinity
      });
    };

    this.video.onloadedmetadata = () => {
      if (startTime > 3 && Number.isFinite(this.video.duration) && startTime < this.video.duration - 10) {
        try { this.video.currentTime = startTime; } catch {}
      }
      emitStats();
    };
    this.video.onplaying = emitStats;
    this.video.onresize = emitStats;

    if (engine === 'hls' && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30
      });
      this.hls = hls;
      hls.loadSource(url);
      hls.attachMedia(this.video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        this.video?.play().catch(() => {});
        emitStats();
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          this.logError(`HLS fatal (${data.type}): ${data.details}`);
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && fallbackUrl) {
            this.load(fallbackUrl, { preferredEngine: 'mpegts', muted });
          } else if (preferredEngine === 'auto') {
            this.load(url, { preferredEngine: 'native', startTime, muted });
          }
        }
      });
      return;
    }

    if (engine === 'mpegts' && mpegts.isSupported()) {
      const player = mpegts.createPlayer({
        type: 'mpegts',
        isLive: true,
        url
      }, {
        enableWorker: true,
        liveBufferLatencyChasing: true
      });
      this.mpegtsPlayer = player;
      player.attachMediaElement(this.video);
      player.load();
      player.play()?.catch(() => {});
      player.on(mpegts.Events.ERROR, (type, detail) => {
        this.logError(`MPEG-TS error (${type}): ${detail}`);
      });
      return;
    }

    // Native HTML5 / LG webOS Starfish pipeline
    this.video.src = url;
    this.video.onerror = () => {
      const code = this.video?.error?.code || 0;
      this.logError(`Native playback error (code ${code}) on ${url}`);
      if (preferredEngine === 'auto' && url.toLowerCase().includes('.m3u8') && Hls.isSupported()) {
        this.load(url, { preferredEngine: 'hls', startTime, muted });
      } else if (fallbackUrl && fallbackUrl !== url) {
        this.load(fallbackUrl, { preferredEngine: 'mpegts', muted });
      }
    };
    this.video.play().catch(() => {});
  }

  getAudioTracks() {
    if (this.hls && this.hls.audioTracks?.length) {
      return this.hls.audioTracks.map((t, i) => ({
        index: i,
        label: t.name || t.lang || `Audio ${i + 1}`,
        active: i === this.hls.audioTrack
      }));
    }
    if (this.video?.audioTracks?.length) {
      return Array.from(this.video.audioTracks).map((t, i) => ({
        index: i,
        label: t.label || t.language || `Audio ${i + 1}`,
        active: t.enabled
      }));
    }
    return [];
  }

  selectAudioTrack(index) {
    if (this.hls) {
      this.hls.audioTrack = index;
    } else if (this.video?.audioTracks) {
      Array.from(this.video.audioTracks).forEach((t, i) => {
        t.enabled = i === index;
      });
    }
  }

  getSubtitleTracks() {
    if (this.hls && this.hls.subtitleTracks?.length) {
      return [
        { index: -1, label: 'Off', active: this.hls.subtitleTrack === -1 },
        ...this.hls.subtitleTracks.map((t, i) => ({
          index: i,
          label: t.name || t.lang || `Subtitle ${i + 1}`,
          active: i === this.hls.subtitleTrack
        }))
      ];
    }
    return [];
  }

  selectSubtitleTrack(index) {
    if (this.hls) {
      this.hls.subtitleTrack = index;
    }
  }
}
