# OwnTV for LG webOS

A native-feeling **LG webOS TV** rewrite of **OwnTV**, built as a self-contained HTML5/JS webOS `.ipk` application with 10-foot D-pad & Magic Remote navigation, hardware-accelerated playback, and Homebrew Channel repository support.

> **Player only:** Just like the Android TV version, OwnTV for webOS ships with **no** channels, playlists, or streams. Bring your own M3U/M3U8 playlist, Xtream Codes login, or XMLTV EPG.

---

## Features

- **OwnTV 10-Foot UI (1920×1080)**: Dark olive-glass aesthetic, floating left navigation rail, 6 OwnTV accent palettes (Olive Lime, Cobalt, Petrol, Sunflower, Tomato, Eggshell), live clock & source switcher.
- **Sources**: M3U / M3U8 URLs, Xtream Codes (Live TV, VOD Movies, TV Series with Seasons & Episodes), multiple playlists, and optional open-source test streams (Blender / Mux) for verifying playback.
- **TV Guide (EPG)**: XMLTV (`.xml` and `.xml.gz`) parser with time-offset adjustment, Live TV preview pane, and multi-channel timeline grid.
- **Multi-Engine WebOS Player**:
  - **Auto / Native** (LG webOS Starfish hardware media pipeline via `<video>`)
  - **HLS.js** (adaptive HLS fallback)
  - **mpegts.js** (raw `.ts` live IPTV streams)
  - Automatic fallback, resume playback for VOD/Series, aspect-ratio switching, and error log viewer.
- **Full LG Remote + Magic Remote**: D-pad spatial focus, `OK`, `BACK` (with exit confirmation on root), `CH+`/`CH-`, `0-9` direct channel zapping, media transport keys (`Play`, `Pause`, `Stop`, `RW`, `FF`), color shortcuts (`Red`=Live, `Green`=EPG, `Yellow`=Favorites, `Blue`=Settings).

---

## Build & Package `.ipk`

```bash
cd webos
npm install
npm run package
```

This builds the Vite bundle into `webos/dist/` and packages `webos/out/tv.own.owntv_1.0.0_all.ipk` using `@webosose/ares-cli`.

---

## Install on Your LG TV

### Option 1: Homebrew Channel (Rooted LG TV)

1. Open **Homebrew Channel** on your LG TV.
2. Go to **Settings → Add Repository**.
3. Enter your repository URL:
   ```text
   https://raw.githubusercontent.com/Oxygen1616/OwnTV/main/homebrew-repo/apps.json
   ```
4. Return to the main Homebrew Channel list and install **OwnTV**.

### Option 2: Sideload via `ares-install` or webOS Dev Manager

```bash
npx ares-install --device <your-tv-name> webos/out/tv.own.owntv_1.0.0_all.ipk
npx ares-launch --device <your-tv-name> tv.own.owntv
```

---

## Updating the Homebrew Repository

After building a new `.ipk`, regenerate `homebrew-repo/apps.json`, `repo.json`, and `tv.own.owntv.manifest.json` (including the SHA-256 checksum and file size):

```bash
cd webos
npm run package
npm run repo:update
```

Or push a `webos-v*` tag to trigger `.github/workflows/webos-release.yml`, which automatically builds and publishes the `.ipk` to GitHub Releases.
