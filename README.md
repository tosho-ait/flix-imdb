# Flix IMDb

A small Chrome extension that overlays IMDb ratings (and a click-through to the IMDb page) on top of streaming-service title cards. Currently supports **Netflix** and **Disney+**.

Zero setup — no API keys, no signups. Ratings come from IMDb's own search backend and a public metadata endpoint.

## Install

1. Download this repo (clone it, or use **Code → Download ZIP** and unzip).
2. In Chrome (or any Chromium browser — Edge, Brave, Arc), open `chrome://extensions`.
3. Turn on **Developer mode** (toggle, top-right).
4. Click **Load unpacked** and pick the project folder (the one containing `manifest.json`).
5. Open <https://www.netflix.com/browse> or <https://www.disneyplus.com/home>. Yellow IMDb badges should appear on title cards within a second or two. Click one to open the IMDb page.

To uninstall: same page, click **Remove** on the extension card.

## What you should see

A small yellow `★ 8.2`-style badge in the corner of each Netflix title card. Hover for the matched title + year; click to open IMDb in a new tab.

Cards Netflix shows with localised names (e.g. *Money Heist* / *La Casa de Papel*) are matched via IMDb's own search, so hit rate is high. The occasional card may show `★ ?` (no IMDb match) or `★ —` (matched but no rating yet on IMDb).

## Known limitations

- **Netflix and Disney+** supported. Other services (Prime Video, Max, …) can be added — see `CLAUDE.md` for the adapter contract.
- **No year on Netflix cards**, so matches for ambiguous titles fall back to IMDb's popularity rank. Usually right, occasionally picks the wrong remake.
- **DOM changes break selectors.** Netflix rewrites its markup periodically; if badges stop appearing, the selectors in `src/content.js` likely need a refresh.
- **Third-party endpoints.** Uses `v3.sg.media-imdb.com` (IMDb's search backend) and `v3-cinemeta.strem.io` (Stremio's public metadata addon). Either could change or disappear without notice — see `CLAUDE.md` for fallback options.

## Updating

Pull the latest changes, then on `chrome://extensions` click the circular **reload** icon on the Flix IMDb card. Refresh the Netflix tab.

## How it works (one paragraph)

The content script scans Netflix's DOM for title cards, extracts each title, and asks the extension's service worker for the rating. The worker hits the IMDb suggest endpoint to resolve the title to an IMDb ID, then Cinemeta for the actual `imdbRating`. Results are cached in `chrome.storage.local` (7 days for hits, 1 day for misses), so subsequent browses make no network calls for cards you've already seen.

More detail on architecture, adapter contract, and data-source trade-offs is in `CLAUDE.md`.
