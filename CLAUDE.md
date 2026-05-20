# Flix IMDb

A Chrome extension (Manifest V3) that overlays IMDb ratings and deep-links on title cards across streaming services. Currently ships with Netflix and Disney+ adapters; designed so additional adapters (Prime Video, Max, etc.) can be added without changing core logic.

**Distribution: public GitHub repo, self-install via "Load unpacked".** Not targeted at the Chrome Web Store. This shapes most data-source decisions below — see "Constraints & decisions".

## Architecture

```
manifest.json         MV3 manifest, host permissions, content script registration
src/background.js     Service worker. Owns all network I/O (IMDb suggest +
                      Cinemeta) and the chrome.storage.local cache. Content
                      scripts never call third-party APIs directly — they
                      message the worker, which centralises caching/rate-limiting.
src/content.js        Runs in the page. Picks the adapter for location.hostname,
                      scans the DOM, extracts titles, requests ratings via
                      chrome.runtime.sendMessage, and injects badge anchors.
                      Uses a debounced MutationObserver for lazy/infinite scroll.
src/styles.css        Badge styling. Injected via content_scripts.css.
```

No API key, no options page, no user setup — both data sources are public endpoints.

### Data sources — two-step lookup

1. **IMDb suggest endpoint** (`https://v3.sg.media-imdb.com/suggestion/<first-char>/<query>.json`) — IMDb's own search-box backend. Resolves a Netflix title string to a canonical IMDb ID. Returns ranked matches with `id` (tt-prefixed), `l` (title), `y` (year), `qid` (movie/tvSeries/etc). We pick by score: exact title (+100), prefix/substring overlap (+20–40), year match (+50 when the adapter supplies one), tie-broken by IMDb's popularity rank. Filters out games, podcasts, individual episodes via the `qid` allow-list. Handles localised titles, season suffixes, and accents that OMDb's `?t=` exact-match cannot.
2. **Cinemeta** (`https://v3-cinemeta.strem.io/meta/{movie|series}/<imdbId>.json`) — Stremio's public metadata addon. Returns `imdbRating` and other fields. No key; production-grade availability since it serves all Stremio addons. Cached re-renders make zero requests.

### Data flow per card

1. MutationObserver fires → `scheduleScan()` debounces to one `scan()` per frame.
2. `scan()` asks the active adapter for cards, calls `processCard()` on each.
3. `processCard()` marks the card with `data-flix-imdb="pending"` to avoid re-processing, extracts a title (`aria-label` → `img.alt` → fallback text), then `sendMessage({ type: 'LOOKUP', title, year })`.
4. Background worker checks `chrome.storage.local` cache (7d positive, 1d negative TTL, keyed `lookup:<title>|<year>`). On miss: suggest → pick best → Cinemeta → write through.
5. Content script renders an `<a>` badge inside the adapter-selected container (forced to `position: relative` if static).

### Adapter contract

Adding a streaming service means adding one object to the `adapters` array in `src/content.js`:

```js
{
  name: 'disney',
  matches: () => location.hostname.endsWith('disneyplus.com'),
  findCards()       { /* return NodeList of card elements */ },
  extractTitle(card) { /* return { title, year? } or null */ },
  badgeContainer(card) { /* return the element to position the badge inside */ },
}
```

Then add the host to `host_permissions` and `content_scripts.matches` in `manifest.json`.

## Constraints & decisions

- **MV3 service worker** rather than MV2 background page: only path for new extensions. The worker can be torn down between messages — keep state in `chrome.storage`, not module-level variables.
- **IMDb-suggest + Cinemeta over OMDb / TMDB**: the distribution model is self-install from GitHub, so the OMDb advantages (clear ToS, BYO-key story) don't buy us anything — we'd just be adding signup friction for users who'll never hit a Chrome Web Store reviewer. The no-key combo also gives the best hit rate on Netflix's catalogue (IMDb's own search handles localised titles; OMDb's exact-match doesn't). Trade-offs accepted: undocumented IMDb suggest endpoint can change without notice, and Cinemeta is third-party infrastructure — if either disappears, swap is isolated to `src/background.js`.
- **Title-only matching** for Netflix: cards don't expose a year, so matches are fuzzy and lean on IMDb-suggest's popularity rank. The lookup message contract already accepts `year` — adapters that *can* surface a year (e.g., by reading the hover preview modal) should pass it through.
- **No build step.** Plain JS / CSS / HTML so the unpacked folder loads as-is. If we ever need bundling, introduce esbuild — don't reach for a framework.
- **Selectors are fragile.** Netflix obfuscates classes and rewrites markup. Expect adapter breakage; keep the selector list broad and add a quick smoke check before claiming a fix works (see "Verifying changes").

## Verifying changes

There are no automated tests yet — the surface is DOM-against-a-third-party-site, which doesn't unit-test well. Manual loop:

1. Reload the unpacked extension at `chrome://extensions` after every edit (reload button on the extension card). Content-script edits do **not** hot-reload — you must also refresh the Netflix tab.
2. Open Netflix's browse page. Badges should appear on rows within ~1 second of cards rendering.
3. Open DevTools on the Netflix tab to see content-script logs/errors. Open the service-worker DevTools from `chrome://extensions` → "Inspect views: service worker" to watch suggest + Cinemeta network calls.
4. Inspect a card to confirm `data-flix-imdb="done"`. Other values (`pending`, `error:SUGGEST`, `no-response`) reveal where it stopped.

When debugging selector drift, log `adapter.findCards().length` and a sample card's outerHTML from the page console — Netflix's DOM is the moving target, not our code.

## What not to do

- Don't call the suggest or Cinemeta endpoints from the content script — keep network I/O in the worker so caching stays centralised and Netflix's page CSP can't block fetches.
- Don't widen `host_permissions` to `<all_urls>`; users will reject the install. Add hosts only as adapters land.
- Don't scrape IMDb HTML pages directly. We already use IMDb's own search backend; if it ever breaks, swap in TMDB `/search` as the resolver, don't parse imdb.com.
- Don't add per-card `setTimeout` polling. The `MutationObserver` plus the `data-flix-imdb` guard already cover lazy-loaded content; polling burns CPU on long browse sessions.
- Don't reintroduce an API key (OMDb or otherwise) unless the distribution model changes. The whole point of the current combo is zero user setup.
