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

## Discovery and listening

- Open **Flow** on Home for swipeable suggestions, a daily mix, and deep cuts.
  Picks use local likes, listening time, early skips, and passes during the session.
  A preview requests a 30-second segment from the embedded YouTube player.
- Open **Now Playing** and select **Focus** for a minimal view. Select
  **Visualizer** to cycle through Orbit, Bloom, and off. Uploaded audio uses
  a live spectrum. Other sources use ambient animation.
- Crossfade works with consecutive direct audio tracks when shuffle is off.
  YouTube embeds do not support this audio processing.
- In Lyrics, word positions are estimated from synced line timestamps.
  On-device translation depends on browser language support. You can also
  paste translated lines.
- Artist rankings reflect local plays and likes. Discographies show available
  catalog tracks. Monthly Wrapped can show listening time for older months.
  Detailed monthly rankings start when this version records plays.
- Customize supports local photos and shareable setup links. Links exclude
  uploaded wallpaper images and listening data. Recipients choose whether
  to apply a shared setup.

## Tech

Plain HTML/CSS/JavaScript, no build step. `index.html` + `style.css` +
`app.js` and feature modules (`catalog.js`, `extras.js`, `design-*.js`, …).
The bundled catalog lives in `catalog.js` and synced lyrics in `lyrics-*.json`.
The Vercel function `api/published.js` uses `@vercel/blob` for public playlists.
The optional `api/releases.js` function reads public YouTube artist feeds.
Freewave checks on launch and every six hours while visible and online,
skipping requests in data saver mode. Only recognized official releases are
added to the current session. The bundled catalog works without the feed.
Hosted on Vercel (`vercel.json`).

## Run locally

Any static server works:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Run `node --test` for catalog and feed checks. Use Vercel for the optional API routes.
