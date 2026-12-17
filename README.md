# FREEWAVE — free music, full songs, free forever

**Live: https://freewave-lol-7097.vercel.app**

A Spotify-style music app with full songs from real artists. No premium wall,
no skip limit, no account, no ads from FREEWAVE itself.

## How playback works (the honest part)

- Catalog songs play **full-length through the artists' official YouTube
  videos** in a visible player. That is the legal way to play real catalog
  music free. YouTube may occasionally show its own ad in that player;
  FREEWAVE itself has no ads and no paywall.
- Search: full songs first (catalog + Audius), then 30-second previews,
  clearly labelled.
- Paste any YouTube song link in Library to add + play it full-length.
- Optional: paste your own free YouTube Data API key in Search to unlock
  search across every song on YouTube. The key stays on your device.
- Your own MP3/audio files: drag, drop, play full-length. Files never leave
  the device.

## Features

- Playlists, Liked Songs, queue with shuffle/repeat, seek, volume,
  speed control (0.5–2×), sleep timer
- Synced lyrics, artist pages, Daylist, Blend, smart mixes, EQ, crossfade
- Islamic mode: lyrics scanned, warn/block, vocals-only nasheeds
- Your Wrapped stats, computed on-device only
- Encrypted local vault with optional PIN; your data stays on your phone
- Phone + desktop layouts, installable PWA, keyboard controls

## Tech

Plain HTML/CSS/JavaScript, no build step. `index.html` + `style.css` +
`app.js` and feature modules (`catalog.js`, `extras.js`, `design-*.js`, …).
Song catalog and synced-lyrics data live in `songs.json` / `lyrics-*.json`.
One small Vercel serverless function in `api/published.js`
(`@vercel/blob` is the only dependency, see `package.json`).
Hosted on Vercel (`vercel.json`).

## Run locally

Any static server works:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

The `api/` function only runs on Vercel; the app itself works without it.
