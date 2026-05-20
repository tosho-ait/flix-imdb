const BADGE_CLASS = 'flix-imdb-badge';
const PROCESSED_ATTR = 'data-flix-imdb';

function isNetflixPreview(card) {
  return card.classList?.contains('previewModal--container');
}

const netflixAdapter = {
  name: 'netflix',
  matches: () => location.hostname.endsWith('netflix.com'),
  findCards() {
    return document.querySelectorAll(
      '.title-card-container, .title-card, .slider-item .title-card, [data-uia="title-card-container"], .previewModal--container'
    );
  },
  extractTitle(card) {
    if (isNetflixPreview(card)) {
      const alt = card.querySelector('.previewModal--boxart[alt]')?.alt?.trim();
      if (alt) return { title: cleanTitle(alt) };
      return null;
    }
    const link = card.querySelector('a.slider-refocus[aria-label], a[aria-label]');
    if (link) {
      const label = link.getAttribute('aria-label');
      if (label) return { title: cleanTitle(label) };
    }
    const img = card.querySelector('img[alt]');
    if (img && img.alt) return { title: cleanTitle(img.alt) };
    const fallback = card.querySelector('.fallback-text, .fallback-text-container');
    if (fallback) return { title: cleanTitle(fallback.textContent) };
    return null;
  },
  badgeContainer(card) {
    if (isNetflixPreview(card)) {
      return card.querySelector('.videoMerchPlayer--boxart-wrapper') || card;
    }
    return (
      card.querySelector('.boxart-container, .title-card-container, .slider-refocus') || card
    );
  },
};

const disneyAdapter = {
  name: 'disney',
  matches: () => location.hostname.endsWith('disneyplus.com'),
  findCards() {
    return document.querySelectorAll(
      '[data-testid="set-item"], [data-testid="standard-card"], a[data-gv2elementkey="tile"]'
    );
  },
  extractTitle(card) {
    const imgAlt = card.querySelector('img[alt]')?.alt?.trim();
    if (imgAlt) return { title: cleanTitle(imgAlt) };
    return null;
  },
  badgeContainer(card) {
    return (
      card.querySelector('[data-testid="tile-media"]') ||
      card.querySelector('picture') ||
      card.querySelector('img')?.parentElement ||
      card
    );
  },
};

const adapters = [netflixAdapter, disneyAdapter];

function cleanTitle(raw) {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\((\d{4})\)\s*$/, '')
    .trim();
}

function getAdapter() {
  return adapters.find((a) => a.matches());
}

function lookupTitle(title, year) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: 'LOOKUP', title, year }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ error: 'RUNTIME', message: chrome.runtime.lastError.message });
        } else {
          resolve(response);
        }
      });
    } catch (e) {
      resolve({ error: 'SEND', message: String(e) });
    }
  });
}

function makeBadge(data) {
  const badge = document.createElement('a');
  badge.className = BADGE_CLASS;
  badge.target = '_blank';
  badge.rel = 'noopener noreferrer';

  if (data.found) {
    badge.href = `https://www.imdb.com/title/${data.imdbId}/`;
    if (data.rating) {
      badge.textContent = `★ ${data.rating}`;
      badge.title = `${data.title} (${data.year}) — IMDb ${data.rating}`;
    } else {
      badge.textContent = '★ —';
      badge.classList.add(`${BADGE_CLASS}--missing`);
      badge.title = `${data.title} (${data.year}) — no IMDb rating`;
    }
  } else {
    badge.textContent = '★ ?';
    badge.classList.add(`${BADGE_CLASS}--missing`);
    badge.title = 'No IMDb match';
  }

  badge.addEventListener('click', (e) => {
    e.stopPropagation();
    if (badge.href) {
      e.preventDefault();
      window.open(badge.href, '_blank', 'noopener,noreferrer');
    }
  });

  return badge;
}

async function processCard(card, adapter) {
  if (card.getAttribute(PROCESSED_ATTR)) return;
  const info = adapter.extractTitle(card);
  if (!info || !info.title) return;

  card.setAttribute(PROCESSED_ATTR, 'pending');

  const data = await lookupTitle(info.title, info.year);

  if (!data) {
    card.setAttribute(PROCESSED_ATTR, 'no-response');
    return;
  }
  if (data.error) {
    card.setAttribute(PROCESSED_ATTR, `error:${data.error}`);
    return;
  }

  const container = adapter.badgeContainer(card);
  if (window.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }
  container.appendChild(makeBadge(data));
  card.setAttribute(PROCESSED_ATTR, 'done');
}

function scan() {
  const adapter = getAdapter();
  if (!adapter) return;
  adapter.findCards().forEach((card) => {
    processCard(card, adapter);
  });
}

let scanScheduled = false;
function scheduleScan() {
  if (scanScheduled) return;
  scanScheduled = true;
  requestAnimationFrame(() => {
    scanScheduled = false;
    scan();
  });
}

const observer = new MutationObserver(scheduleScan);
observer.observe(document.body, { childList: true, subtree: true });
scheduleScan();
