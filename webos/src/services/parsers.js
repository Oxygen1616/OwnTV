/**
 * OwnTV webOS Parsers
 * - M3U / M3U8 playlist parser (Live TV, Movies, Series auto-classification)
 * - Xtream Codes API client (Live, VOD, Series, Series Info, XMLTV URL)
 * - XMLTV EPG parser (plain XML or .xml.gz via DecompressionStream)
 */

function parseAttr(line, attrName) {
  const re = new RegExp(`${attrName}="([^"]*)"`, 'i');
  const m = line.match(re);
  return m ? m[1].trim() : '';
}

function classifyM3uEntry(group, url, name) {
  const g = (group || '').toLowerCase();
  const u = (url || '').toLowerCase();
  const n = (name || '').toLowerCase();

  if (u.includes('/series/') || /\bs\d{1,2}\s*e\d{1,2}\b/i.test(n) || g.includes('series') || g.includes('tv show')) {
    return 'series';
  }
  if (
    u.includes('/movie/') ||
    /\.(mp4|mkv|avi|mov)(\?|$)/i.test(u) ||
    g.includes('movie') ||
    g.includes('vod') ||
    g.includes('film')
  ) {
    return 'movies';
  }
  return 'live';
}

export function parseM3U(text, sourceId) {
  const lines = text.split(/\r?\n/);
  const live = [];
  const movies = [];
  const series = [];

  let current = null;
  let num = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.lastIndexOf(',');
      const title = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'Untitled Channel';
      const tvgId = parseAttr(line, 'tvg-id');
      const tvgName = parseAttr(line, 'tvg-name') || title;
      const logo = parseAttr(line, 'tvg-logo');
      const group = parseAttr(line, 'group-title') || 'General';
      const catchup = parseAttr(line, 'catchup');
      current = { title, tvgId, tvgName, logo, group, catchup };
    } else if (!line.startsWith('#') && current) {
      const url = line;
      const kind = classifyM3uEntry(current.group, url, current.title);
      const id = `${sourceId}_${kind}_${num}`;
      const item = {
        id,
        sourceId,
        kind,
        number: num++,
        name: current.title,
        tvgId: current.tvgId,
        tvgName: current.tvgName,
        logo: current.logo,
        group: current.group,
        url,
        catchup: Boolean(current.catchup)
      };
      if (kind === 'live') live.push(item);
      else if (kind === 'movies') movies.push(item);
      else series.push(item);
      current = null;
    }
  }

  return { live, movies, series, updatedAt: Date.now() };
}

export async function fetchM3uSource(source) {
  const res = await fetch(source.url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching M3U playlist`);
  const text = await res.text();
  return parseM3U(text, source.id);
}

function cleanBaseUrl(server) {
  return server.trim().replace(/\/+$/, '');
}

async function xtreamJson(base, username, password, action, extra = '') {
  const url = `${base}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}${action ? `&action=${action}` : ''}${extra}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Xtream API HTTP ${res.status}`);
  return res.json();
}

/**
 * Lightweight Xtream connect (TV-memory-safe!):
 * Only fetches auth + category lists (~50 KB total instead of 60+ MB),
 * plus the first Live category so Live TV has channels immediately.
 */
export async function fetchXtreamSource(source) {
  const base = cleanBaseUrl(source.server);
  const { username, password } = source;

  const auth = await xtreamJson(base, username, password, '');
  if (auth?.user_info && String(auth.user_info.auth) === '0') {
    throw new Error('Xtream authentication failed (check username/password)');
  }

  const [liveCatsRaw, vodCatsRaw, seriesCatsRaw] = await Promise.all([
    xtreamJson(base, username, password, 'get_live_categories').catch(() => []),
    xtreamJson(base, username, password, 'get_vod_categories').catch(() => []),
    xtreamJson(base, username, password, 'get_series_categories').catch(() => [])
  ]);

  const normCats = (arr) => Array.isArray(arr)
    ? arr.map((c) => ({ id: String(c.category_id), name: c.category_name || 'Uncategorized' }))
    : [];

  const liveCategories = normCats(liveCatsRaw);
  const vodCategories = normCats(vodCatsRaw);
  const seriesCategories = normCats(seriesCatsRaw);

  // Preload first category of Live, Movies, and Series so screens are populated immediately
  const [firstLive, firstMovies, firstSeries] = await Promise.all([
    liveCategories[0] ? fetchXtreamCategoryItems(source, 'live', liveCategories[0]).catch(() => []) : [],
    vodCategories[0] ? fetchXtreamCategoryItems(source, 'movies', vodCategories[0]).catch(() => []) : [],
    seriesCategories[0] ? fetchXtreamCategoryItems(source, 'series', seriesCategories[0]).catch(() => []) : []
  ]);

  return {
    onDemand: true,
    liveCategories,
    vodCategories,
    seriesCategories,
    live: firstLive,
    movies: firstMovies,
    series: firstSeries,
    userInfo: auth?.user_info || {},
    epgUrl: `${base}/xmltv.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
    updatedAt: Date.now()
  };
}

/**
 * Fetch a single Xtream category on demand (50 KB - 500 KB, never OOMs LG TV!)
 */
export async function fetchXtreamCategoryItems(source, kind, category) {
  const base = cleanBaseUrl(source.server);
  const { username, password } = source;
  const catId = category.id;
  const catName = category.name;

  if (kind === 'live') {
    const rows = await xtreamJson(base, username, password, 'get_live_streams', `&category_id=${encodeURIComponent(catId)}`);
    return Array.isArray(rows) ? rows.map((s, idx) => ({
      id: `${source.id}_live_${s.stream_id}`,
      sourceId: source.id,
      kind: 'live',
      streamId: s.stream_id,
      number: Number(s.num) || idx + 1,
      name: s.name || `Channel ${idx + 1}`,
      tvgId: s.epg_channel_id || '',
      tvgName: s.name || '',
      logo: s.stream_icon || '',
      group: catName,
      categoryId: catId,
      url: `${base}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${s.stream_id}.m3u8`,
      fallbackTsUrl: `${base}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${s.stream_id}.ts`,
      catchup: Boolean(Number(s.tv_archive))
    })) : [];
  }

  if (kind === 'movies') {
    const rows = await xtreamJson(base, username, password, 'get_vod_streams', `&category_id=${encodeURIComponent(catId)}`);
    return Array.isArray(rows) ? rows.map((m, idx) => {
      const ext = m.container_extension || 'mp4';
      return {
        id: `${source.id}_movie_${m.stream_id}`,
        sourceId: source.id,
        kind: 'movies',
        streamId: m.stream_id,
        number: idx + 1,
        name: m.name || `Movie ${idx + 1}`,
        logo: m.stream_icon || '',
        rating: m.rating || '',
        year: m.year || '',
        group: catName,
        categoryId: catId,
        url: `${base}/movie/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${m.stream_id}.${ext}`
      };
    }) : [];
  }

  if (kind === 'series') {
    const rows = await xtreamJson(base, username, password, 'get_series', `&category_id=${encodeURIComponent(catId)}`);
    return Array.isArray(rows) ? rows.map((s, idx) => ({
      id: `${source.id}_series_${s.series_id}`,
      sourceId: source.id,
      kind: 'series',
      seriesId: s.series_id,
      number: idx + 1,
      name: s.name || `Series ${idx + 1}`,
      logo: s.cover || '',
      plot: s.plot || '',
      rating: s.rating || '',
      year: s.releaseDate || '',
      group: catName,
      categoryId: catId
    })) : [];
  }

  return [];
}

export async function fetchXtreamSeriesEpisodes(source, seriesId) {
  const base = cleanBaseUrl(source.server);
  const { username, password } = source;
  const info = await xtreamJson(base, username, password, 'get_series_info', `&series_id=${encodeURIComponent(seriesId)}`);
  const seasons = [];
  if (info?.episodes && typeof info.episodes === 'object') {
    for (const [seasonNum, eps] of Object.entries(info.episodes)) {
      if (!Array.isArray(eps)) continue;
      seasons.push({
        season: Number(seasonNum) || seasonNum,
        episodes: eps.map((ep) => {
          const ext = ep.container_extension || 'mp4';
          return {
            id: `${source.id}_ep_${ep.id}`,
            sourceId: source.id,
            kind: 'episode',
            title: ep.title || `Episode ${ep.episode_num}`,
            episodeNum: ep.episode_num,
            seasonNum,
            plot: ep.info?.plot || '',
            duration: ep.info?.duration || '',
            logo: ep.info?.movie_image || info.info?.cover || '',
            url: `${base}/series/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${ep.id}.${ext}`
          };
        })
      });
    }
  }
  return {
    info: info?.info || {},
    seasons
  };
}

/**
 * Parse XMLTV timestamp like "20261230143000 +0200" -> epoch ms
 */
function parseXmltvDate(str) {
  if (!str) return 0;
  const m = str.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return 0;
  const [, y, mo, d, h, mi, s, sign, oh, om] = m;
  let ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (sign) {
    const offsetMs = (Number(oh) * 60 + Number(om)) * 60 * 1000;
    ms += sign === '+' ? -offsetMs : offsetMs;
  }
  return ms;
}

export async function fetchAndParseXmltv(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching XMLTV EPG`);

  let xmlText = '';
  const isGz = url.toLowerCase().endsWith('.gz') || (res.headers.get('content-type') || '').includes('gzip');
  if (isGz && typeof DecompressionStream !== 'undefined' && res.body) {
    const ds = new DecompressionStream('gzip');
    const decompressed = res.body.pipeThrough(ds);
    xmlText = await new Response(decompressed).text();
  } else {
    xmlText = await res.text();
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const now = Date.now();
  const minWindow = now - 6 * 3600 * 1000;
  const maxWindow = now + 24 * 3600 * 1000;

  const byChannel = {};
  const progs = doc.getElementsByTagName('programme');
  for (let i = 0; i < progs.length; i++) {
    const p = progs[i];
    const ch = (p.getAttribute('channel') || '').trim().toLowerCase();
    if (!ch) continue;
    const start = parseXmltvDate(p.getAttribute('start'));
    const stop = parseXmltvDate(p.getAttribute('stop'));
    if (!start || !stop || stop < minWindow || start > maxWindow) continue;
    const titleEl = p.getElementsByTagName('title')[0];
    const descEl = p.getElementsByTagName('desc')[0];
    if (!byChannel[ch]) byChannel[ch] = [];
    byChannel[ch].push({
      start,
      stop,
      title: titleEl ? titleEl.textContent.trim() : 'Program',
      desc: descEl ? descEl.textContent.trim() : ''
    });
  }

  for (const key of Object.keys(byChannel)) {
    byChannel[key].sort((a, b) => a.start - b.start);
  }

  return { byChannel, updatedAt: Date.now() };
}

export function getChannelEpg(epgData, channel, offsetHours = 0) {
  if (!epgData?.byChannel || !channel) return { now: null, next: null, list: [] };
  const keys = [
    (channel.tvgId || '').toLowerCase(),
    (channel.tvgName || '').toLowerCase(),
    (channel.name || '').toLowerCase()
  ].filter(Boolean);

  let list = null;
  for (const k of keys) {
    if (epgData.byChannel[k]) {
      list = epgData.byChannel[k];
      break;
    }
  }
  if (!list || !list.length) return { now: null, next: null, list: [] };

  const shift = (Number(offsetHours) || 0) * 3600 * 1000;
  const nowMs = Date.now() - shift;
  let current = null;
  let next = null;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.start <= nowMs && p.stop > nowMs) {
      current = { ...p, start: p.start + shift, stop: p.stop + shift };
      if (list[i + 1]) {
        next = { ...list[i + 1], start: list[i + 1].start + shift, stop: list[i + 1].stop + shift };
      }
      break;
    }
  }
  return { now: current, next, list };
}

/**
 * Optional open-source test streams (Blender Foundation / Apple HLS)
 * Only loaded if the user explicitly clicks "Load Open-Source Test Streams".
 */
export function buildDemoCatalog(sourceId) {
  return {
    live: [
      {
        id: `${sourceId}_live_1`,
        sourceId,
        kind: 'live',
        number: 1,
        name: 'Tears of Steel (HLS 1080p)',
        tvgId: 'demo.tos',
        tvgName: 'Tears of Steel',
        logo: './icon.png',
        group: 'Open-Source Test Streams',
        url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8'
      },
      {
        id: `${sourceId}_live_2`,
        sourceId,
        kind: 'live',
        number: 2,
        name: 'Big Buck Bunny (HLS)',
        tvgId: 'demo.bbb',
        tvgName: 'Big Buck Bunny',
        logo: './icon.png',
        group: 'Open-Source Test Streams',
        url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
      }
    ],
    movies: [
      {
        id: `${sourceId}_movie_1`,
        sourceId,
        kind: 'movies',
        number: 1,
        name: 'Sintel (Open Movie)',
        logo: './icon-hd.png',
        rating: '8.5',
        year: '2010',
        group: 'Blender Open Movies',
        url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8'
      }
    ],
    series: [],
    updatedAt: Date.now()
  };
}
