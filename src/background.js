const POSITIVE_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const NEGATIVE_TTL_MS = 1000 * 60 * 60 * 24;

const SUGGEST_HOST = 'https://v3.sg.media-imdb.com';
const CINEMETA_HOST = 'https://v3-cinemeta.strem.io';

const WATCHABLE_QIDS = new Set([
  'movie',
  'tvSeries',
  'tvMiniSeries',
  'tvMovie',
  'tvSpecial',
  'short',
]);

function cacheKey(title, year) {
  return `lookup:${title.toLowerCase().trim()}|${year || ''}`;
}

async function readCache(key) {
  const result = await chrome.storage.local.get(key);
  const entry = result[key];
  if (!entry) return null;
  const ttl = entry.data?.found ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS;
  if (Date.now() - entry.ts > ttl) return null;
  return entry.data;
}

async function writeCache(key, data) {
  await chrome.storage.local.set({ [key]: { ts: Date.now(), data } });
}

function suggestionUrl(title) {
  const stripped = title.replace(/[^a-z0-9]/gi, '');
  const firstChar = (stripped[0] || 'x').toLowerCase();
  return `${SUGGEST_HOST}/suggestion/${firstChar}/${encodeURIComponent(
    title.toLowerCase()
  )}.json?includeVideos=0`;
}

function pickBestMatch(candidates, queryTitle, queryYear) {
  const norm = queryTitle.toLowerCase().trim();
  let best = null;
  let bestScore = -Infinity;
  for (const c of candidates) {
    const cTitle = (c.l || '').toLowerCase();
    let score = 0;
    if (cTitle === norm) score += 100;
    else if (cTitle.startsWith(norm) || norm.startsWith(cTitle)) score += 40;
    else if (cTitle.includes(norm) || norm.includes(cTitle)) score += 20;
    if (queryYear && c.y && String(c.y) === String(queryYear)) score += 50;
    if (typeof c.rank === 'number') score -= c.rank / 10000;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

async function resolveImdbId(title, year) {
  const res = await fetch(suggestionUrl(title));
  if (!res.ok) throw new Error(`suggest_http_${res.status}`);
  const json = await res.json();
  const candidates = (json.d || []).filter(
    (d) => typeof d.id === 'string' && d.id.startsWith('tt') && WATCHABLE_QIDS.has(d.qid)
  );
  if (candidates.length === 0) return null;
  const best = pickBestMatch(candidates, title, year) || candidates[0];
  const isSeries = best.qid === 'tvSeries' || best.qid === 'tvMiniSeries';
  return {
    imdbId: best.id,
    cinemetaType: isSeries ? 'series' : 'movie',
    title: best.l,
    year: best.y,
  };
}

async function fetchCinemeta(imdbId, type) {
  const res = await fetch(`${CINEMETA_HOST}/meta/${type}/${imdbId}.json`);
  if (!res.ok) return null;
  const json = await res.json();
  return json?.meta || null;
}

async function lookup(title, year) {
  const key = cacheKey(title, year);
  const cached = await readCache(key);
  if (cached) return cached;

  let match;
  try {
    match = await resolveImdbId(title, year);
  } catch (e) {
    return { error: 'SUGGEST', message: String(e) };
  }
  if (!match) {
    const miss = { found: false };
    await writeCache(key, miss);
    return miss;
  }

  let meta = null;
  try {
    meta = await fetchCinemeta(match.imdbId, match.cinemetaType);
  } catch (_) {
    // Tolerate Cinemeta failure — still surface the IMDb id/title without a rating.
  }

  const rating = meta?.imdbRating && meta.imdbRating !== 'N/A' ? meta.imdbRating : null;

  const data = {
    found: true,
    imdbId: match.imdbId,
    rating,
    title: meta?.name || match.title,
    year: meta?.year || match.year,
    type: match.cinemetaType,
  };
  await writeCache(key, data);
  return data;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'LOOKUP' && msg.title) {
    lookup(msg.title, msg.year)
      .then(sendResponse)
      .catch((e) => sendResponse({ error: 'INTERNAL', message: String(e) }));
    return true;
  }
});
