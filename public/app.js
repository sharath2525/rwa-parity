'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));

const known = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

const money = (value) =>
  known(value)
    ? new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        notation: Math.abs(value) >= 100000 ? 'compact' : 'standard',
        maximumFractionDigits: Math.abs(value) < 0.01 ? 6 : 2
      }).format(value)
    : '—';

const num = (value, decimals = 0) =>
  known(value) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: decimals }) : '—';

const pct = (value, decimals = 2) => (known(value) ? `${Number(value).toFixed(decimals)}%` : '—');
const share = (value) => (known(value) ? pct(value * 100, 1) : '—');

const claimObserved = (metric, value) => {
  if (!known(value)) return 'not available';
  if (metric === 'cross_token_spread_pct') return pct(value, 3);
  if (metric === 'total_volume_24h') return money(value);
  if (metric === 'largest_issuer_share') return `${num(value, 3)} (${share(value)})`;
  return num(value);
};

const time = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    : 'Not supplied';

const age = (value) =>
  !known(value)
    ? 'Not supplied'
    : value < 60
      ? `${Math.round(value)}s`
      : value < 3600
        ? `${Math.round(value / 60)}m`
        : `${(value / 3600).toFixed(1)}h`;

const labels = {
  ALIGNED: 'Aligned',
  WATCH: 'Watch',
  PARITY_ALERT: 'Spread alert',
  STALE: 'Stale quotes',
  INSUFFICIENT_DATA: 'Insufficient data',
  UNIT_UNVERIFIED: 'Review units',
  PARTIAL: 'Partial evidence',
  COMPLETE: 'Complete',
  IDENTITY_MISSING: 'Missing asset ID',
  NOT_CHECKED: 'Not scanned',
  PASS: 'Pass',
  FAIL: 'Missing',
  DERIVATIVE_SYNTHETIC: 'Derivative',
  SCALE_OUTLIER: 'Unit outlier'
};

const TYPE_SHORT = {
  commodity: 'CMDTY',
  stock: 'EQTY',
  etf: 'ETF',
  government_security: 'TREAS',
  currency: 'FX',
  real_estate: 'RE'
};

const SECTORS = [
  { key: 'commodity', label: 'Commodities', liveNote: '4 CMC v5' },
  { key: 'stock', label: 'Equities', liveNote: '4,812 CMC v5' },
  { key: 'etf', label: 'ETFs / Funds', liveNote: '3,126 CMC v5' },
  { key: 'government_security', label: 'Treasuries', liveNote: '0 direct · TLT in ETF' },
  { key: 'currency', label: 'Fiat FX', liveNote: '0 direct CMC v5' },
  { key: 'real_estate', label: 'Real Estate', liveNote: '0 direct CMC v5' }
];

function shortIssuer(name) {
  return String(name || 'Unknown')
    .replace(/\s*(Assets|Holdings|Investments|Derivatives)\s*/gi, '')
    .replace(/[()]/g, '')
    .trim()
    .slice(0, 12);
}

function wrapperLabel(row, allRows = []) {
  const sameSymCount = allRows.filter((r) => r.symbol === row.symbol).length;
  if (row.symbol_missing) {
    return `Unlabeled (${shortIssuer(row.issuer_name)})`;
  }
  return sameSymCount > 1 ? `${row.symbol} (${shortIssuer(row.issuer_name)})` : row.symbol;
}

function outlierHint(row) {
  if (!known(row.raw_deviation_pct) || row.cluster_role !== 'SCALE_OUTLIER') return '';
  const sign = row.raw_deviation_pct >= 0 ? '+' : '';
  return `${sign}${row.raw_deviation_pct.toFixed(1)}% vs cluster median`;
}

const PRIORITY_RANK = {
  PARITY_ALERT: 0,
  WATCH: 1,
  UNIT_UNVERIFIED: 2,
  STALE: 3,
  ALIGNED: 4,
  INSUFFICIENT_DATA: 5,
  NOT_CHECKED: 6,
  IDENTITY_MISSING: 7
};

const badge = (status) => `<span class="badge ${esc(status)}">${esc(labels[status] || status || 'Not scanned')}</span>`;
const safeUrl = (value) => (/^https:\/\//i.test(String(value || '')) ? esc(value) : '#');

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    toast('Browser storage is unavailable; changes last only for this session.');
  }
}

const state = {
  mode: 'demo',
  view: 'explore',
  groups: [],
  meta: {},
  macro: null,
  benchmarks: null,
  analysis: null,
  history: null,
  enrichment: null,
  tab: 'overview',
  heatMode: 'perf',
  heatView: 'treemap',
  heatGroup: false,
  heatFull: false,
  logosByCryptoId: new Map(),
  logosByRwaId: new Map(),
  issuersCache: {},
  issuerQuery: '',
  issuerSort: 'tokens',
  benchEpoch: 0,
  compareEpoch: 0,
  issuerEpoch: 0,
  chartMode: 'candles',
  tradeUsd: 10000,
  allStocksLoaded: false,
  watch: new Set(),
  compare: new Set(),
  compareWeights: {},
  compareMode: 'assets',
  wrapperTargetId: null,
  portfolio: [],
  benchWin: 14,
  screenerLens: 'ALL',
  screenerQuery: '',
  screenerSort: 'metric',
  priceAlerts: {},
  watchRules: {},
  results: new Map(),
  prevTicks: new Map(),
  flashes: new Map(),
  events: [],
  ack: new Set(),
  rules: {},
  prefs: read('parity.v22.preferences', {
    theme: 'light',
    density: 'comfortable',
    watch: 0.5,
    alert: 1,
    auto: false
  }),
  status: null,
  quota: null,
  sort: 'cap',
  sortDir: -1,
  selected: null,
  loadEpoch: 0,
  detailEpoch: 0,
  scanning: false,
  pollLeft: 90
};

let toastTimer;
let refreshTimer;

function signedPct(value, decimals = 2, asChip = false) {
  if (!known(value)) return '<span class="muted">—</span>';
  const n = Number(value);
  const sign = n > 0 ? '+' : '';
  const arrow = n > 0 ? '▲ ' : n < 0 ? '▼ ' : '';
  if (asChip) {
    const dir = n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
    return `<span class="delta-chip ${dir}">${arrow}${sign}${n.toFixed(decimals)}%</span>`;
  }
  const cls = n > 0 ? 'positive' : n < 0 ? 'red-text' : 'muted';
  return `<span class="${cls}">${arrow}${sign}${n.toFixed(decimals)}%</span>`;
}

function logoBadge(url, symbol, large = false, opts = {}) {
  const safe = /^https:\/\//i.test(String(url || '')) ? url : null;
  const initials = String(symbol || 'RWA').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'RWA';
  const sizePx = opts?.size ? `style="width:${Number(opts.size)}px;height:${Number(opts.size)}px${opts.size <= 18 ? ';font-size:8px' : ''}"` : '';
  const cls = large ? 'asset-logo asset-logo-lg' : 'asset-logo';
  const mCls = large ? 'monogram monogram-lg' : 'monogram';
  const sec = opts?.sector ? ` data-sector="${esc(opts.sector)}"` : '';
  const eager = opts?.eager ? 'eager' : 'lazy';
  if (safe) {
    return `<img class="${cls}" src="${esc(safe)}" alt="${esc(symbol)} logo" loading="${eager}" decoding="async" data-fallback="${esc(initials)}" data-large="${large ? '1' : '0'}"${sec} ${sizePx}>`;
  }
  return `<span class="${mCls}" aria-hidden="true"${sec} ${sizePx}>${esc(initials)}</span>`;
}

function resolveGroupLogo(g) {
  if (!g) return null;
  const raw = g.logo || state.logosByRwaId.get(String(g.rwa_id));
  if (raw) return raw;
  for (const r of g.representations || []) {
    const hit = state.logosByCryptoId.get(String(r.crypto_id));
    if (hit) return hit;
  }
  return null;
}

function effectiveSpread(g) {
  if (known(g?.cross_token_spread_pct)) return Number(g.cross_token_spread_pct);
  if (known(g?.unverified_cluster_spread_pct)) return Number(g.unverified_cluster_spread_pct);
  return null;
}

function recordTicks(incomingGroups) {
  const now = Date.now();
  for (const [k, f] of state.flashes) {
    if (now - f.ts > 1500) state.flashes.delete(k);
  }
  for (const g of incomingGroups) {
    if (g.rwa_id == null) continue;
    const id = String(g.rwa_id);
    const price = known(g.average_tokenized_price) ? Number(g.average_tokenized_price) : known(g.reference_price) ? Number(g.reference_price) : null;
    const pct24 = known(g.percent_change_24h) ? Number(g.percent_change_24h) : null;
    const sp = effectiveSpread(g);
    const prev = state.prevTicks.get(id);
    if (prev) {
      let priceDir = null;
      let spreadDir = null;
      if (price !== null && prev.price !== null && Math.abs(price - prev.price) > 1e-8) {
        priceDir = price > prev.price ? 'up' : 'down';
      } else if (pct24 !== null && prev.pct24 !== null && Math.abs(pct24 - prev.pct24) > 1e-4) {
        priceDir = pct24 > prev.pct24 ? 'up' : 'down';
      }
      if (sp !== null && prev.sp !== null && Math.abs(sp - prev.sp) > 1e-5) {
        spreadDir = sp < prev.sp ? 'up' : 'down';
      }
      if (priceDir || spreadDir) {
        state.flashes.set(id, { priceDir, spreadDir, ts: now });
      }
    }
    state.prevTicks.set(id, { price, pct24, sp });
  }
}

function flashClass(rwaId, field = 'price') {
  const hit = state.flashes.get(String(rwaId));
  if (!hit || Date.now() - hit.ts > 1300) return '';
  const dir = field === 'spread' ? hit.spreadDir : hit.priceDir;
  return dir === 'up' ? 'flash-up' : dir === 'down' ? 'flash-down' : '';
}

document.addEventListener(
  'error',
  (event) => {
    const img = event.target;
    if (!img?.matches?.('img[data-fallback]')) return;
    const span = document.createElement('span');
    span.className = img.dataset.large === '1' ? 'monogram monogram-lg' : 'monogram';
    span.setAttribute('aria-hidden', 'true');
    if (img.dataset.sector) span.dataset.sector = img.dataset.sector;
    if (img.style.width) {
      span.style.width = img.style.width;
      span.style.height = img.style.height;
      span.style.fontSize = parseInt(img.style.width, 10) <= 18 ? '8px' : '10px';
    }
    span.textContent = img.dataset.fallback || 'RWA';
    img.replaceWith(span);
  },
  true
);

function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4500);
}

function error(message) {
  const el = $('#errorBanner');
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

function empty(title, text, action = 'explore', button = 'Return to RWA Monitor') {
  return `<div class="panel empty">
    <div aria-hidden="true" style="margin-bottom:8px;color:var(--blue)">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
    </div>
    <h2 style="margin:4px 0;font-size:15px;color:var(--text)">${esc(title)}</h2>
    <p class="fine" style="margin:6px auto 12px;max-width:420px">${esc(text)}</p>
    ${action ? `<button type="button" class="btn primary" data-view="${esc(action)}">${esc(button)} →</button>` : ''}
  </div>`;
}

function loading(text = 'Reading the evidence…') {
  return `<div class="loading" role="status">${esc(text)}</div>`;
}

function kpiCard(label, value, note, tag = '') {
  return `<div class="kpi-card">
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-val"><strong>${value}</strong>${tag}</div>
    <div class="kpi-note">${esc(note)}</div>
  </div>`;
}

function localKey(name) {
  return `parity.v2.${state.mode}.${name}`;
}

function restoreSource() {
  state.watch = new Set(read(localKey('watch'), []));
  state.compare = new Set(read(localKey('compare'), []).slice(0, 4));
  state.compareWeights = read(localKey('weights'), {});
  state.portfolio = read(localKey('portfolio'), []);
  state.priceAlerts = read(localKey('priceAlerts'), {});
  state.watchRules = read(localKey('watchRules'), {});
  // Migrate simple priceAlerts into watchRules if above isn't set yet
  for (const [id, ceil] of Object.entries(state.priceAlerts)) {
    if (!state.watchRules[id]) state.watchRules[id] = { above: ceil, below: null, minVol: null, cooldownMin: 15, lastAlertAt: 0 };
  }
  state.rules = read(localKey('rules'), {});
  state.ack = new Set(read(localKey('ack'), []));
  state.results = new Map();
  state.prevTicks = new Map();
  state.flashes = new Map();
  state.benchmarks = null;
  state.allStocksLoaded = false;
  state.wrapperTargetId = null;
  state.events = [];
  updateCounts();
}

function policy(id) {
  return state.rules[id] || { watch: state.prefs.watch, alert: state.prefs.alert };
}

function query(extra = {}, id) {
  const t = policy(id);
  return new URLSearchParams({
    mode: state.mode,
    watch_threshold: t.watch,
    alert_threshold: t.alert,
    ...extra
  }).toString();
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('The server returned an unreadable response.');
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function post(path, data) {
  return api(path, { method: 'POST', body: JSON.stringify(data) });
}

function sourceNotice() {
  const chip = $('#headerStatusChip');
  const notice = $('#sourceNotice');
  if (chip) chip.className = `header-status ${state.mode}`;
  if (notice) {
    notice.textContent =
      state.mode === 'demo'
        ? 'DEMO · ILLUSTRATIVE FIXTURES (NOT LIVE)'
        : state.mode === 'replay'
          ? 'REPLAY · RECORDED CMC CAPTURES'
          : 'LIVE · CMC PRO API · 3M CACHE · UNIT-QUALIFIED';
  }
  if ($('#sourceSelect')) $('#sourceSelect').value = state.mode;
  if ($('#tickerBadge')) {
    $('#tickerBadge').textContent =
      state.mode === 'live' ? 'CMC LIVE' : state.mode === 'replay' ? 'CMC REPLAY' : 'DEMO FEED';
  }
}

function updateCounts() {
  if ($('#watchCount')) $('#watchCount').textContent = state.watch.size;
  if ($('#compareCount')) $('#compareCount').textContent = state.compare.size;
  if ($('#portfolioCount')) $('#portfolioCount').textContent = state.portfolio.length;
}

function theme() {
  const chosen = state.prefs.theme || 'light';
  const resolved =
    chosen === 'system'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : chosen;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.density = state.prefs.density || 'comfortable';

  const meta = $('meta[name="color-scheme"]');
  if (meta) {
    meta.content = chosen === 'system' ? 'light dark' : resolved;
  }
  if ($('#themeLabel')) {
    $('#themeLabel').textContent = chosen === 'system' ? 'SYS' : resolved === 'light' ? 'WARM' : 'DARK';
  }
  if ($('#densityLabel')) {
    $('#densityLabel').textContent = state.prefs.density === 'compact' ? 'CMP' : 'STD';
  }
}

function updatePollChip() {
  const chip = $('#pollCountdown');
  if (!chip) return;
  if (!state.prefs.auto) {
    chip.textContent = 'MANUAL';
    chip.className = 'badge outline';
    return;
  }
  if (document.visibilityState !== 'visible') {
    chip.textContent = 'PAUSED (HIDDEN)';
    chip.className = 'badge WATCH';
    return;
  }
  if (state.mode !== 'live') {
    chip.textContent = state.mode.toUpperCase();
    chip.className = 'badge outline';
    return;
  }
  chip.textContent = `TICK IN ${state.pollLeft}s`;
  chip.className = 'badge primary';
}

let lastDrawerTrigger = null;

function openPassportDrawer(triggerEl = null) {
  const drawer = $('#passportDrawer');
  const backdrop = $('#drawerBackdrop');
  if (!drawer) return;
  if (triggerEl instanceof HTMLElement) lastDrawerTrigger = triggerEl;
  else if (document.activeElement instanceof HTMLElement) lastDrawerTrigger = document.activeElement;
  drawer.hidden = false;
  if (backdrop) backdrop.hidden = false;
  if ($('#openDrawerBtn')) $('#openDrawerBtn').hidden = false;
  requestAnimationFrame(() => $('#closeDrawerBtn')?.focus());
}

function closePassportDrawer() {
  const drawer = $('#passportDrawer');
  const backdrop = $('#drawerBackdrop');
  if (!drawer || drawer.hidden) return;
  drawer.hidden = true;
  if (backdrop) backdrop.hidden = true;
  if (lastDrawerTrigger instanceof HTMLElement && document.contains(lastDrawerTrigger)) {
    lastDrawerTrigger.focus();
  } else {
    $('#openDrawerBtn')?.focus();
  }
}

function setRefresh() {
  clearInterval(refreshTimer);
  state.pollLeft = 180;
  updatePollChip();
  if (state.prefs.auto) {
    refreshTimer = setInterval(() => {
      if (document.visibilityState !== 'visible' || state.mode !== 'live') {
        updatePollChip();
        return;
      }
      state.pollLeft -= 1;
      if (state.pollLeft <= 0) {
        state.pollLeft = 180;
        refresh(false);
      }
      updatePollChip();
    }, 1000);
  }
}

document.addEventListener('visibilitychange', updatePollChip);

async function view(name) {
  if (!['explore', 'benchmarks', 'monitor', 'compare', 'portfolio', 'issuers', 'system'].includes(name)) {
    name = 'explore';
  }
  closePassportDrawer();
  state.view = name;
  for (const section of $$('.workspace')) {
    section.hidden = section.id !== `view-${name}`;
  }
  for (const button of $$('.nav-tabs [data-view]')) {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  history.replaceState(null, '', `#${name}`);
  error('');

  if (name === 'benchmarks') await renderBenchmarks();
  if (name === 'compare') await renderCompare();
  if (name === 'portfolio') renderPortfolio();
  if (name === 'monitor') renderMonitor();
  if (name === 'issuers') await loadIssuers();
  if (name === 'system') await renderSystem(true);
}

function renderTicker() {
  const track = $('#tickerContent');
  if (!track) return;
  const items = [];
  const m = state.macro;
  if (m && m.available) {
    items.push(
      `<span class="ticker-item">BTC DOM <b>${pct(m.btc_dominance, 2)}</b></span>`,
      `<span class="ticker-item">GLOBAL CAP <b>${money(m.total_market_cap_usd)}</b></span>`,
      `<span class="ticker-item">CMC F&amp;G <b class="${Number(m.fear_greed_value) < 35 ? 'amber-text' : 'positive'}">${num(m.fear_greed_value)} (${esc(m.fear_greed_label || '—')})</b></span>`
    );
  }

  for (const g of state.groups.filter((row) => row.rwa_id != null).slice(0, 8)) {
    const priceTxt = known(g.average_tokenized_price ?? g.reference_price)
      ? money(g.average_tokenized_price ?? g.reference_price)
      : null;
    const momTxt = known(g.percent_change_24h) ? signedPct(g.percent_change_24h, 2) : null;
    const sp = effectiveSpread(g);
    const spTxt = sp !== null ? (known(g.cross_token_spread_pct) ? pct(sp, 2) : `~${pct(sp, 2)}`) : '';
    const fCls = flashClass(g.rwa_id, 'price');
    items.push(
      `<button type="button" class="ticker-item ${fCls}" data-open="${esc(g.rwa_id)}"><b>${esc(g.symbol)}</b>${priceTxt ? ` <span class="mono">${esc(priceTxt)}</span>` : ''}${momTxt ? ` ${momTxt}` : spTxt ? ` <span class="muted">${esc(spTxt)}</span>` : ''}</button>`
    );
  }

  track.innerHTML = items.length
    ? items.join('')
    : '<span class="ticker-item muted">Awaiting CoinMarketCap telemetry…</span>';
}

function renderMacro() {
  const panel = $('#macroPanel');
  const badgeEl = $('#macroModeBadge');
  if (!panel) return;
  const m = state.macro;
  if (badgeEl) {
    badgeEl.textContent = !m || !m.available ? 'OFFLINE' : m.illustrative ? 'DEMO' : 'CMC LIVE';
    badgeEl.className = `badge ${!m || !m.available ? 'amber' : 'primary'}`;
  }
  if (!m || !m.available) {
    panel.innerHTML = `<p class="fine" style="margin:0">Macro regime context unavailable (${esc(m?.reason || 'not loaded')}).</p>`;
    renderTicker();
    return;
  }

  panel.innerHTML = `<div class="macro-grid">
      <div class="macro-cell"><span>BTC Dominance</span><strong>${pct(m.btc_dominance, 2)}</strong></div>
      <div class="macro-cell"><span>Total Market Cap</span><strong>${money(m.total_market_cap_usd)}</strong></div>
      <div class="macro-cell"><span>24h Volume</span><strong>${money(m.total_volume_24h_usd)}</strong></div>
      <div class="macro-cell"><span>CMC Fear &amp; Greed</span><strong>${num(m.fear_greed_value)} · ${esc(m.fear_greed_label || '—')}</strong></div>
    </div>
    <p class="fine" style="margin:8px 0 0">${m.updated_at ? `Observed ${time(m.updated_at)}` : 'Macro liquidity backdrop for tokenized flows'}</p>`;
  renderTicker();
}

async function loadMacro() {
  const mode = state.mode;
  try {
    const data = await api(`/api/macro?mode=${encodeURIComponent(mode)}`);
    if (mode !== state.mode) return;
    state.macro = data;
  } catch {
    state.macro = { available: false, reason: 'Macro endpoints restricted or offline' };
  }
  renderMacro();
}

function perfBucket(p) {
  if (!known(p)) return 'na';
  const n = Number(p);
  if (n <= -5) return 'neg-3';
  if (n <= -1) return 'neg-2';
  if (n < -0.1) return 'neg-1';
  if (n <= 0.1) return 'flat';
  if (n < 1) return 'pos-1';
  if (n < 5) return 'pos-2';
  return 'pos-3';
}

function perfColorHex(p) {
  const b = perfBucket(p);
  return (
    {
      'neg-3': '#A51D2D',
      'neg-2': '#DC3545',
      'neg-1': '#F27880',
      flat: '#A4A6AB',
      'pos-1': '#45B980',
      'pos-2': '#159650',
      'pos-3': '#057A3F',
      na: '#71717A'
    }[b] || '#71717A'
  );
}

function perfInkHex(p) {
  const b = perfBucket(p);
  return b === 'neg-1' || b === 'flat' || b === 'pos-1' ? '#18181B' : '#FFFFFF';
}

function liqBucket(vol) {
  if (!known(vol)) return 'na';
  const v = Number(vol);
  if (v >= 10000000) return 'deep';
  if (v >= 1000000) return 'mid';
  return 'thin';
}

// Bruls-Huizing-van Wijk recursive squarified treemap layout (returns percentage rects 0..100)
function squarifyLayout(rawItems, x = 0, y = 0, w = 100, h = 100) {
  const items = rawItems
    .map((item) => ({ ...item, area: Math.max(0.01, Number(item._weight) || 0.01) }))
    .sort((a, b) => b.area - a.area);
  const total = items.reduce((s, d) => s + d.area, 0);
  if (!items.length || !(total > 0)) return [];

  const areaScale = (w * h) / total;
  const scaled = items.map((d) => ({ ...d, sArea: d.area * areaScale }));
  const placed = [];

  const worst = (row, shortSide) => {
    if (!row.length || shortSide <= 0) return Infinity;
    const sum = row.reduce((s, r) => s + r.sArea, 0);
    const maxA = Math.max(...row.map((r) => r.sArea));
    const minA = Math.max(1e-6, Math.min(...row.map((r) => r.sArea)));
    const s2 = shortSide * shortSide;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
  };

  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;
  let idx = 0;

  while (idx < scaled.length) {
    const horizontal = rw >= rh;
    const side = horizontal ? rh : rw;
    const row = [scaled[idx++]];
    while (idx < scaled.length) {
      const next = scaled[idx];
      if (worst([...row, next], side) <= worst(row, side)) {
        row.push(next);
        idx++;
      } else {
        break;
      }
    }
    const rowSum = row.reduce((s, r) => s + r.sArea, 0);
    const thickness = side > 0 ? rowSum / side : 0;
    let cursor = 0;
    for (const item of row) {
      const span = thickness > 0 ? item.sArea / thickness : side / row.length;
      if (horizontal) {
        placed.push({ item, x: rx, y: ry + cursor, w: thickness, h: span });
      } else {
        placed.push({ item, x: rx + cursor, y: ry, w: span, h: thickness });
      }
      cursor += span;
    }
    if (horizontal) {
      rx += thickness;
      rw = Math.max(0, rw - thickness);
    } else {
      ry += thickness;
      rh = Math.max(0, rh - thickness);
    }
  }
  return placed;
}

function heatTileHtml(g, rect) {
  const status = g.rwa_id == null ? 'IDENTITY_MISSING' : g.parity_status || 'NOT_CHECKED';
  const isSelected = state.selected && String(g.rwa_id) === String(state.selected);
  const p24 = known(g.percent_change_24h) ? Number(g.percent_change_24h) : null;
  const vol24 = known(g.tokenized_volume_24h) ? Number(g.tokenized_volume_24h) : null;
  const capKnown = known(g.tokenized_market_cap) && Number(g.tokenized_market_cap) > 0;
  const sp = effectiveSpread(g);

  const metric =
    state.heatMode === 'perf'
      ? (p24 !== null ? `${p24 > 0 ? '+' : ''}${p24.toFixed(2)}%` : '24h n/a')
      : state.heatMode === 'liquidity'
        ? (vol24 !== null ? `${money(vol24)}` : 'Vol n/a')
        : known(g.cross_token_spread_pct)
          ? `${pct(g.cross_token_spread_pct, 2)} qual`
          : known(g.unverified_cluster_spread_pct)
            ? `~${pct(g.unverified_cluster_spread_pct, 2)} clus`
            : capKnown
              ? money(g.tokenized_market_cap)
              : 'Cap n/a';

  let extraAttr = `data-status="${esc(status)}"`;
  if (state.heatMode === 'perf') {
    extraAttr = `data-perf="${perfBucket(p24)}"`;
  } else if (state.heatMode === 'spread') {
    extraAttr =
      sp === null
        ? 'data-status="INSUFFICIENT_DATA"'
        : sp >= state.prefs.alert
          ? 'data-status="PARITY_ALERT"'
          : sp >= state.prefs.watch
            ? 'data-status="WATCH"'
            : 'data-status="ALIGNED"';
  } else if (state.heatMode === 'liquidity') {
    extraAttr = `data-liq="${liqBucket(vol24)}"`;
  }

  const fCls = flashClass(g.rwa_id, 'price');
  const px = known(g.average_tokenized_price ?? g.reference_price)
    ? money(g.average_tokenized_price ?? g.reference_price)
    : '—';
  const largeCls = rect.w >= 14 && rect.h >= 22 ? 'is-large' : '';
  const compactCls = rect.w < 11 || rect.h < 15 ? 'is-compact' : '';
  const tinyCls = rect.w < 6 || rect.h < 9 ? 'is-tiny' : '';
  const stylePos = `left:${rect.x.toFixed(3)}%;top:${rect.y.toFixed(3)}%;width:${rect.w.toFixed(3)}%;height:${rect.h.toFixed(3)}%`;

  const tip = [
    `${g.symbol} · ${g.name}`,
    `Price: ${px} (${p24 !== null ? `${p24 >= 0 ? '+' : ''}${p24.toFixed(2)}% 24h` : '24h n/a'})`,
    `Cap: ${capKnown ? money(g.tokenized_market_cap) : 'Cap n/a'} · Vol: ${vol24 !== null ? money(vol24) : 'Vol n/a'}`,
    `Spread: ${sp !== null ? pct(sp, 3) : '—'} · ${labels[status] || status}`,
    g.tradfi_market ? `Venue: ${g.tradfi_market}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  const imgUrl = resolveGroupLogo(g);
  const logoSize = largeCls ? 28 : 17;
  const showLogo = rect.w >= 7 && rect.h >= 12;
  const aria = `${g.symbol} ${TYPE_SHORT[g.asset_type] || 'RWA'}, ${metric}, ${labels[status] || status}`;
  const subLabel = state.heatMode === 'perf' ? px : state.heatMode === 'liquidity' ? `${num(g.num_market_pairs) || '—'} mkts` : labels[status] || status;
  return `<button type="button" class="treemap-tile ${largeCls} ${compactCls} ${tinyCls} ${isSelected ? 'selected' : ''} ${fCls}" data-open="${esc(g.rwa_id)}" aria-label="${esc(aria)}" ${extraAttr} data-tip="${esc(tip)}" style="${stylePos}" ${g.rwa_id == null ? 'disabled title="Missing CMC asset ID"' : ''}>
    ${showLogo ? `<div class="tile-logo-wrap">${logoBadge(imgUrl, g.symbol, false, { sector: g.asset_type, eager: true, size: logoSize })}</div>` : ''}
    <strong>${esc(g.symbol)}</strong>
    <span class="tile-metric">${esc(metric)}</span>
    ${largeCls ? `<span class="tile-sub">${esc(subLabel)}</span>` : ''}
  </button>`;
}

function renderBubbleChart(rows) {
  const container = $('#universeTreemap');
  if (!container) return;
  const pts = rows
    .filter((g) => g.rwa_id != null && known(g.tokenized_market_cap) && Number(g.tokenized_market_cap) > 0)
    .slice(0, 40);
  const uncapped = rows.filter((g) => !(known(g.tokenized_market_cap) && Number(g.tokenized_market_cap) > 0));
  const uwHost = $('#treemapUnweighted');
  if (uwHost) uwHost.innerHTML = '';

  if (pts.length < 2) {
    container.innerHTML = `<div class="empty"><p style="margin:0 0 6px;font-weight:700">Insufficient capitalized assets for Bubble Map</p><p class="fine" style="margin:0">At least two RWA groups with valid market capitalization match the current filter.</p></div>`;
    if ($('#treemapNote')) $('#treemapNote').textContent = `${pts.length} capitalized group(s)`;
    return;
  }

  const width = 940;
  const height = 440;
  const padL = 62;
  const padR = 30;
  const padT = 28;
  const padB = 46;

  const vols = pts.map((g) => (known(g.tokenized_volume_24h) && Number(g.tokenized_volume_24h) > 0 ? Math.log10(Number(g.tokenized_volume_24h)) : null));
  const validVols = vols.filter((v) => v !== null);
  const minLogV = validVols.length ? Math.min(...validVols) - 0.25 : 4;
  const maxLogV = validVols.length ? Math.max(...validVols, minLogV + 1.5) + 0.25 : 9;

  const perfs = pts.map((g) => (known(g.percent_change_24h) ? Number(g.percent_change_24h) : null));
  const validPerfs = perfs.filter((p) => p !== null);
  const rawMaxAbs = validPerfs.length ? Math.max(2.5, ...validPerfs.map((p) => Math.min(12, Math.abs(p)))) : 4;
  const maxYAbs = Math.ceil(rawMaxAbs * 1.15);

  const maxCap = Math.max(1, ...pts.map((g) => Number(g.tokenized_market_cap) || 0));
  const minCap = Math.min(...pts.map((g) => Number(g.tokenized_market_cap) || maxCap));
  const rad = (cap) => {
    const s = Math.sqrt(Math.max(1, Number(cap) || 0));
    const sMin = Math.sqrt(Math.max(1, minCap));
    const sMax = Math.sqrt(Math.max(1, maxCap));
    const t = sMax > sMin ? (s - sMin) / (sMax - sMin) : 0.5;
    return 12 + t * 26;
  };

  const xPos = (vLog) =>
    vLog === null
      ? padL + 14
      : padL + 24 + ((vLog - minLogV) / Math.max(0.5, maxLogV - minLogV)) * (width - padL - padR - 24);
  const yPos = (p) => {
    const clamped = p === null ? 0 : Math.max(-maxYAbs, Math.min(maxYAbs, p));
    return padT + ((maxYAbs - clamped) / (2 * maxYAbs)) * (height - padT - padB);
  };

  const placed = pts.map((g, i) => {
    const cap = Number(g.tokenized_market_cap);
    const vol = known(g.tokenized_volume_24h) && Number(g.tokenized_volume_24h) > 0 ? Number(g.tokenized_volume_24h) : null;
    const p24 = perfs[i];
    const r = rad(cap);
    return {
      g,
      r,
      p24,
      vol,
      cap,
      sp: effectiveSpread(g),
      cx: xPos(vols[i]),
      cy: yPos(p24)
    };
  });

  // Light geometric collision relaxation so clustered labels stay readable inside SVG bounds
  for (let pass = 0; pass < 18; pass++) {
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const dist = Math.hypot(dx, dy) || 0.1;
        const minDist = a.r + b.r + 3;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.25;
          const ux = dx / dist;
          const uy = dy / dist;
          a.cx = Math.max(padL + a.r, Math.min(width - padR - a.r, a.cx - ux * push));
          a.cy = Math.max(padT + a.r, Math.min(height - padB - a.r, a.cy - uy * push));
          b.cx = Math.max(padL + b.r, Math.min(width - padR - b.r, b.cx + ux * push));
          b.cy = Math.max(padT + b.r, Math.min(height - padB - b.r, b.cy + uy * push));
        }
      }
    }
  }

  const bubbles = placed
    .map(({ g, r, p24, vol, cap, sp, cx, cy }) => {
      const fill = perfColorHex(p24);
      const ink = perfInkHex(p24);
      const isSelected = state.selected && String(g.rwa_id) === String(state.selected);
      const strokeCol = isSelected ? 'var(--accent)' : p24 === null ? 'var(--border)' : '#F4F4F5';
      const dash = p24 === null ? 'stroke-dasharray="3 2"' : '';
      const perfStr = p24 !== null ? `${p24 >= 0 ? '+' : ''}${p24.toFixed(1)}%` : 'n/a';
      const tip = [
        `${g.symbol} · ${g.name}`,
        `24h Perf: ${p24 !== null ? `${p24 >= 0 ? '+' : ''}${p24.toFixed(2)}%` : 'n/a'}`,
        `24h Volume: ${vol !== null ? money(vol) : 'n/a'} · Market Cap: ${money(cap)}`,
        `Spread: ${sp !== null ? pct(sp, 3) : '—'} · ${labels[g.parity_status] || g.parity_status || 'Not scanned'}`
      ].join('\n');

      const lblHtml =
        r >= 20
          ? `<text x="${cx.toFixed(1)}" y="${(cy - 2).toFixed(1)}" text-anchor="middle" fill="${ink}" font-size="${r >= 28 ? 11.5 : 10}" font-weight="800" font-family="ui-monospace,monospace">${esc(g.symbol)}</text>
             <text x="${cx.toFixed(1)}" y="${(cy + 11).toFixed(1)}" text-anchor="middle" fill="${ink}" font-size="${r >= 28 ? 10 : 9}" font-weight="700" font-family="ui-monospace,monospace">${esc(perfStr)}</text>`
          : r >= 14
            ? `<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" fill="${ink}" font-size="9" font-weight="800" font-family="ui-monospace,monospace">${esc(g.symbol)}</text>`
            : '';

      return `<g class="bubble-node" tabindex="0" role="button" data-open="${esc(g.rwa_id)}" data-tip="${esc(tip)}" aria-label="${esc(g.symbol)} 24h ${perfStr}">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="${p24 === null ? '0.45' : '0.92'}" stroke="${strokeCol}" stroke-width="${isSelected ? '3' : '1.6'}" ${dash} />
        ${lblHtml}
      </g>`;
    })
    .join('');

  const yTicks = [-maxYAbs, -Math.round(maxYAbs / 2), 0, Math.round(maxYAbs / 2), maxYAbs];
  const zeroY = yPos(0);
  const vCols = [0.2, 0.5, 0.8];

  container.innerHTML = `<svg class="bubble-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="RWA Market Bubble Map: Trading volume vs 24h performance sized by market cap">
    ${yTicks
      .map((val) => {
        const yy = yPos(val);
        const isZero = val === 0;
        return `<line x1="${padL}" x2="${width - padR}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="${isZero ? 'var(--text-muted)' : 'var(--border-subtle)'}" stroke-width="${isZero ? '1.6' : '1'}" stroke-dasharray="${isZero ? '6 5' : '2 3'}"/>
        <text x="${padL - 8}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="10" font-family="ui-monospace,monospace">${val > 0 ? `+${val}%` : `${val}%`}</text>`;
      })
      .join('')}
    ${vCols
      .map((f) => {
        const xx = padL + 24 + f * (width - padL - padR - 24);
        const approxUsd = 10 ** (minLogV + f * (maxLogV - minLogV));
        return `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${padT}" y2="${height - padB}" stroke="var(--border-subtle)" stroke-dasharray="2 3"/>
        <text x="${xx.toFixed(1)}" y="${height - padB + 15}" text-anchor="middle" fill="var(--text-muted)" font-size="9.5" font-family="ui-monospace,monospace">${esc(money(approxUsd))}</text>`;
      })
      .join('')}
    <line x1="${padL}" x2="${width - padR}" y1="${height - padB}" y2="${height - padB}" stroke="var(--border)" stroke-width="1.2"/>
    <text x="${padL}" y="16" fill="var(--text-muted)" font-size="10.5" font-weight="700" font-family="ui-monospace,monospace">24h performance</text>
    <text x="${width - padR}" y="16" text-anchor="end" fill="var(--text-muted)" font-size="9.5" font-family="ui-monospace,monospace">Dashed 0% baseline · Size = Market Cap</text>
    <text x="${width / 2}" y="${height - 10}" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="700" font-family="ui-monospace,monospace">Trading volume (24h Log Scale) →</text>
    ${bubbles}
  </svg>`;
  if ($('#treemapNote')) {
    $('#treemapNote').textContent = `${pts.length} capitalized groups · ${uncapped.length ? `${uncapped.length} uncapped excluded` : 'X: 24h Vol · Y: 24h % · Area: Cap'}`;
  }
}

function renderTreemap(rows) {
  const container = $('#universeTreemap');
  if (!container) return;
  for (const btn of $$('.seg-btn[data-heatview]')) {
    btn.classList.toggle('active', btn.dataset.heatview === (state.heatView || 'treemap'));
  }
  for (const btn of $$('.seg-btn[data-heatmode]')) {
    btn.classList.toggle('active', btn.dataset.heatmode === state.heatMode);
  }
  if ($('#heatGroupBtn')) $('#heatGroupBtn').classList.toggle('active', state.heatGroup);
  if ($('#heatFullBtn')) {
    $('#heatFullBtn').classList.toggle('active', state.heatFull);
    $('#heatFullBtn').textContent = state.heatFull ? 'Exit Full ✕' : 'Expand ⤢';
  }
  if ($('#treemapPanel')) $('#treemapPanel').classList.toggle('is-fullscreen', state.heatFull);

  let uwHost = $('#treemapUnweighted');
  if (!uwHost && container.parentElement) {
    uwHost = document.createElement('div');
    uwHost.id = 'treemapUnweighted';
    container.insertAdjacentElement('afterend', uwHost);
  }

  if (state.heatView === 'bubble') {
    container.classList.remove('is-grouped');
    if ($('#treemapSub')) {
      $('#treemapSub').textContent = 'BUBBLE MAP: 24H VOLUME (X) × 24H PERFORMANCE (Y) × MARKET CAP (BUBBLE AREA)';
    }
    if ($('#treemapLegend')) {
      $('#treemapLegend').innerHTML = `<span class="legend-item"><i class="leg-aligned"></i>Gainers (&gt; 0%)</span><span class="legend-item"><i class="leg-alert"></i>Losers (&lt; 0%)</span><span class="legend-item"><i style="background:#A4A6AB"></i>Neutral (0%)</span><span class="legend-item"><i class="leg-insufficient" style="border-style:dashed"></i>24h % n/a</span><span class="legend-right" id="treemapNote"></span>`;
    }
    return renderBubbleChart(rows);
  }

  if ($('#treemapSub')) {
    $('#treemapSub').textContent =
      state.heatMode === 'perf'
        ? 'AREA: TOKENIZED MARKET CAP • COLOR: 24H PERFORMANCE (%) • ARROW KEYS + ENTER'
        : state.heatMode === 'spread'
          ? 'AREA: TOKENIZED MARKET CAP • COLOR: PARITY DISLOCATION MAGNITUDE'
          : state.heatMode === 'liquidity'
            ? 'AREA: TOKENIZED MARKET CAP • COLOR: 24H VOLUME & LIQUIDITY TIER'
            : 'AREA: TOKENIZED MARKET CAP • COLOR: PARITY & UNIT QUALIFICATION';
  }
  if ($('#treemapLegend')) {
    $('#treemapLegend').innerHTML =
      state.heatMode === 'perf'
        ? `<div class="perf-scale-bar">
             <span class="perf-stop"><i style="background:#A51D2D"></i>≤-5%</span>
             <span class="perf-stop"><i style="background:#DC3545"></i>-5%</span>
             <span class="perf-stop"><i style="background:#F27880"></i>-1%</span>
             <span class="perf-stop"><i style="background:#A4A6AB"></i>0%</span>
             <span class="perf-stop"><i style="background:#45B980"></i>+1%</span>
             <span class="perf-stop"><i style="background:#159650"></i>+5%</span>
             <span class="perf-stop"><i style="background:#057A3F"></i>≥+5%</span>
             <span class="legend-item"><i class="leg-insufficient"></i>24h % n/a</span>
           </div>
           <span class="legend-right" id="treemapNote"></span>`
        : state.heatMode === 'liquidity'
          ? `<span class="legend-item"><i class="leg-aligned"></i>Deep ≥ $10M</span>
             <span class="legend-item"><i style="background:color-mix(in srgb, var(--accent) 45%, var(--panel))"></i>Active ≥ $1M</span>
             <span class="legend-item"><i class="leg-watch"></i>Thin &lt; $1M</span>
             <span class="legend-item"><i class="leg-insufficient"></i>Vol n/a</span>
             <span class="legend-right" id="treemapNote"></span>`
          : `<span class="legend-item"><i class="leg-aligned"></i>Aligned</span>
             <span class="legend-item"><i class="leg-watch"></i>Watch / Unit Review</span>
             <span class="legend-item"><i class="leg-alert"></i>Spread Alert</span>
             <span class="legend-item"><i class="leg-insufficient"></i>Insufficient / Unscanned</span>
             <span class="legend-right" id="treemapNote"></span>`;
  }

  container.classList.toggle('is-grouped', state.heatGroup);
  if (!rows.length) {
    container.innerHTML = '<p class="fine" style="margin:12px auto;padding:14px">No assets match the current filter criteria.</p>';
    if (uwHost) uwHost.innerHTML = '';
    if ($('#treemapNote')) $('#treemapNote').textContent = '0 groups matched';
    return;
  }

  const cappedRows = rows.filter((r) => known(r.tokenized_market_cap) && Number(r.tokenized_market_cap) > 0);
  const uncappedRows = rows.filter((r) => !(known(r.tokenized_market_cap) && Number(r.tokenized_market_cap) > 0));
  const subset = cappedRows.slice(0, 42);
  const weighted = subset.map((r) => ({ ...r, _weight: Number(r.tokenized_market_cap) }));

  if (!weighted.length) {
    container.innerHTML = '<p class="fine" style="margin:12px auto;padding:14px">No filtered groups report valid market capitalization for area sizing; see Unweighted section below.</p>';
  } else if (state.heatGroup) {
    const byType = new Map();
    for (const g of weighted) {
      const k = g.asset_type || 'unknown';
      if (!byType.has(k)) byType.set(k, []);
      byType.get(k).push(g);
    }
    const groups = [...byType.entries()].sort(
      (a, b) => b[1].reduce((s, x) => s + x._weight, 0) - a[1].reduce((s, x) => s + x._weight, 0)
    );
    const totalWeight = groups.reduce((s, [, items]) => s + items.reduce((ss, x) => ss + x._weight, 0), 0) || 1;
    container.innerHTML = groups
      .map(([tKey, items]) => {
        const capSum = items.reduce((s, x) => s + Number(x.tokenized_market_cap), 0);
        const wSum = items.reduce((s, x) => s + x._weight, 0);
        const hPx = Math.max(106, Math.round((wSum / totalWeight) * 390));
        const moms = items.map((x) => x.percent_change_24h).filter((v) => known(v)).map(Number);
        const avgMom = moms.length ? moms.reduce((a, b) => a + b, 0) / moms.length : null;
        const rects = squarifyLayout(items, 0, 0, 100, 100);
        return `<div class="treemap-sector-group">
          <div class="treemap-group-head">
            <span>${esc(TYPE_SHORT[tKey] || tKey.toUpperCase())} (${items.length}) · ${money(capSum)}</span>
            <span>${avgMom !== null ? signedPct(avgMom, 2) : ''}</span>
          </div>
          <div class="treemap-sector-canvas" style="height:${hPx}px">
            ${rects.map(({ item, x, y, w, h }) => heatTileHtml(item, { x, y, w, h })).join('')}
          </div>
        </div>`;
      })
      .join('');
  } else {
    const rects = squarifyLayout(weighted, 0, 0, 100, 100);
    container.innerHTML = rects.map(({ item, x, y, w, h }) => heatTileHtml(item, { x, y, w, h })).join('');
  }

  if (uwHost) {
    uwHost.innerHTML = uncappedRows.length
      ? `<div class="treemap-unweighted">
          <div class="treemap-unweighted-head">
            <span>UNWEIGHTED / UNAVAILABLE MARKET CAP (${uncappedRows.length}) — NOT ASSIGNED PROPORTIONAL AREA</span>
            <span>Click to inspect passport</span>
          </div>
          <div class="treemap-unweighted-list">
            ${uncappedRows
              .slice(0, 18)
              .map((g) => {
                const p24 = known(g.percent_change_24h) ? signedPct(g.percent_change_24h, 2) : '<span class="muted">n/a</span>';
                return `<button type="button" class="unweighted-chip" data-open="${esc(g.rwa_id)}" ${g.rwa_id == null ? 'disabled' : ''}>
                  ${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type, size: 16 })}
                  <span>${esc(g.symbol)}</span>
                  ${p24}
                </button>`;
              })
              .join('')}
            ${uncappedRows.length > 18 ? `<span class="fine" style="align-self:center">+${uncappedRows.length - 18} more in table</span>` : ''}
          </div>
        </div>`
      : '';
  }

  if ($('#treemapNote')) {
    $('#treemapNote').textContent = `${subset.length} weighted of ${rows.length} groups · ${state.mode.toUpperCase()} (${state.meta.total_count ?? rows.length} total)`;
  }
}

function renderPriorityQueue(rows) {
  const listEl = $('#assetList');
  if (!listEl) return;
  if (!rows.length) {
    listEl.innerHTML = '<div class="panel-body"><p class="fine" style="margin:0">No RWA groups match the active filter.</p></div>';
    if ($('#queueFootNote')) $('#queueFootNote').textContent = 'Showing 0 groups';
    return;
  }

  const prioritized = [...rows].sort((a, b) => {
    const sa = a.rwa_id == null ? 'IDENTITY_MISSING' : a.parity_status || 'NOT_CHECKED';
    const sb = b.rwa_id == null ? 'IDENTITY_MISSING' : b.parity_status || 'NOT_CHECKED';
    const ra = PRIORITY_RANK[sa] ?? 9;
    const rb = PRIORITY_RANK[sb] ?? 9;
    if (ra !== rb) return ra - rb;
    return (Number(b.tokenized_market_cap) || 0) - (Number(a.tokenized_market_cap) || 0);
  });

  listEl.innerHTML = prioritized
    .slice(0, 40)
    .map((g) => {
      const status = g.rwa_id == null ? 'IDENTITY_MISSING' : g.parity_status || 'NOT_CHECKED';
      const isSelected = state.selected && String(g.rwa_id) === String(state.selected);
      const val = known(g.cross_token_spread_pct)
        ? pct(g.cross_token_spread_pct, 3)
        : known(g.unverified_cluster_spread_pct)
          ? `~${pct(g.unverified_cluster_spread_pct, 2)}`
          : money(g.tokenized_market_cap);
      const px = known(g.average_tokenized_price ?? g.reference_price)
        ? money(g.average_tokenized_price ?? g.reference_price)
        : null;
      const mom = known(g.percent_change_24h) ? signedPct(g.percent_change_24h, 2) : '';
      const fCls = flashClass(g.rwa_id, 'price');

      return `<button type="button" class="priority-row ${isSelected ? 'selected' : ''} ${fCls}" data-open="${esc(g.rwa_id)}" data-status="${esc(status)}" ${g.rwa_id == null ? 'disabled title="Provider did not supply an RWA ID"' : ''}>
        <div class="asset-cell-wrap">
          ${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type, eager: true })}
          <div class="priority-left">
            <strong>${esc(g.symbol)}</strong>
            <small>${esc(g.name)}${px ? ` · ${px}` : ''}</small>
          </div>
        </div>
        <div class="priority-right">
          <span class="price">${esc(val)}</span>
          ${mom ? `<div class="fine">${mom}</div>` : badge(status)}
        </div>
      </button>`;
    })
    .join('');

  if ($('#queueSortLabel')) $('#queueSortLabel').textContent = 'SORT: PRIORITY';
  if ($('#queueFootNote')) {
    $('#queueFootNote').textContent = `Showing ${Math.min(40, prioritized.length)} of ${rows.length} groups`;
  }
}

function renderMovers(rows) {
  const el = $('#moversBody');
  if (!el) return;
  const withMom = rows.filter((g) => g.rwa_id != null && known(g.percent_change_24h));
  const withTurnover = rows
    .filter((g) => g.rwa_id != null && known(g.tokenized_volume_24h) && Number(g.tokenized_market_cap) > 0)
    .map((g) => ({ ...g, turnover: (Number(g.tokenized_volume_24h) / Number(g.tokenized_market_cap)) * 100 }))
    .sort((a, b) => b.turnover - a.turnover);

  if (!withMom.length && !withTurnover.length) {
    el.innerHTML = '<p class="fine" style="margin:0">Run Live or Demo scan to rank 24h gainers, losers, and active turnover.</p>';
    return;
  }

  const gainers = [...withMom].sort((a, b) => b.percent_change_24h - a.percent_change_24h).slice(0, 3);
  const losers = [...withMom].sort((a, b) => a.percent_change_24h - b.percent_change_24h).slice(0, 3);
  const active = withTurnover.slice(0, 3);

  const rowHtml = (g, metricHtml) =>
    `<div class="lead-row">
      <button type="button" class="text-button" data-open="${esc(g.rwa_id)}">${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type, eager: true })} ${esc(g.symbol)} →</button>
      <span class="mono">${metricHtml}</span>
    </div>`;

  el.innerHTML = `
    ${gainers.length ? `<div class="kpi-label" style="margin-bottom:4px">Top Gainers (24h)</div>${gainers.map((g) => rowHtml(g, signedPct(g.percent_change_24h, 2))).join('')}` : ''}
    ${losers.length ? `<div class="kpi-label" style="margin:8px 0 4px">Top Losers (24h)</div>${losers.map((g) => rowHtml(g, signedPct(g.percent_change_24h, 2))).join('')}` : ''}
    ${active.length ? `<div class="kpi-label" style="margin:8px 0 4px">Highest 24h Turnover</div>${active.map((g) => rowHtml(g, `${num(g.turnover, 1)}% vol/cap`)).join('')}` : ''}
  `;
}

function syncStatusPills(baseRows, activeStatus) {
  const counts = {
    '': baseRows.length,
    PARITY_ALERT: baseRows.filter((g) => g.parity_status === 'PARITY_ALERT').length,
    WATCH: baseRows.filter((g) => g.parity_status === 'WATCH').length,
    ALIGNED: baseRows.filter((g) => g.parity_status === 'ALIGNED').length,
    UNIT_UNVERIFIED: baseRows.filter((g) => g.parity_status === 'UNIT_UNVERIFIED').length
  };
  if ($('#pillAllCount')) $('#pillAllCount').textContent = counts[''];
  if ($('#pillAlertCount')) $('#pillAlertCount').textContent = counts.PARITY_ALERT;
  if ($('#pillWatchCount')) $('#pillWatchCount').textContent = counts.WATCH;
  if ($('#pillAlignedCount')) $('#pillAlignedCount').textContent = counts.ALIGNED;
  if ($('#pillUnitCount')) $('#pillUnitCount').textContent = counts.UNIT_UNVERIFIED;

  for (const pill of $$('.status-pill[data-status-pill]')) {
    pill.classList.toggle('active', pill.dataset.statusPill === activeStatus);
  }
}

function renderSectorMatrix(activeType) {
  const el = $('#sectorMatrix');
  if (!el) return;
  el.innerHTML = SECTORS.map((sec) => {
    const items = state.groups.filter((g) => g.asset_type === sec.key);
    const cap = items.reduce((sum, g) => sum + (Number(g.tokenized_market_cap) || 0), 0);
    const moms = items.map((g) => g.percent_change_24h).filter((v) => known(v)).map(Number);
    const avgMom = moms.length ? moms.reduce((a, b) => a + b, 0) / moms.length : null;
    const isActive = activeType === sec.key;
    const countBadge = items.length ? `${items.length} grp` : state.mode === 'live' ? '0 CMC' : '0 grp';
    const meta = items.length
      ? `${money(cap)}${avgMom !== null ? ` · ${avgMom >= 0 ? '+' : ''}${avgMom.toFixed(2)}%` : ''}`
      : state.mode === 'live'
        ? sec.liveNote
        : 'Switch filter';
    const barW = avgMom !== null ? Math.min(100, Math.max(12, Math.abs(avgMom) * 18)) : items.length ? 25 : 0;
    const barCls = avgMom === null ? 'flat' : avgMom > 0 ? 'up' : avgMom < 0 ? 'down' : 'flat';
    const titleTip = `${sec.label}: ${items.length} loaded group(s), ${money(cap)} cap${avgMom !== null ? `, equally-weighted mean 24h ${avgMom >= 0 ? '+' : ''}${avgMom.toFixed(2)}% across ${moms.length} quoted groups` : ''}`;

    return `<button type="button" class="sector-chip ${isActive ? 'active' : ''}" data-sector-filter="${esc(isActive ? '' : sec.key)}" title="${esc(titleTip)}">
      <div class="sector-chip-top">
        <span>${esc(sec.label)}</span>
        <span class="badge ${items.length ? 'outline' : 'amber'}">${esc(countBadge)}</span>
      </div>
      <div class="sector-chip-meta">${esc(meta)}</div>
      <div class="sector-perf-track" aria-hidden="true"><div class="sector-perf-fill ${barCls}" style="width:${barW.toFixed(0)}%"></div></div>
    </button>`;
  }).join('');
}

function emptySectorCard(type) {
  const isEmptyLive =
    state.mode === 'live' && ['government_security', 'currency', 'real_estate'].includes(type);
  if (isEmptyLive) {
    return `<div class="empty">
      <h2 style="margin:4px 0;font-size:15px;color:var(--text)">0 direct groups indexed under <code>${esc(type)}</code> on CMC v5</h2>
      <p class="fine" style="margin:6px auto 12px;max-width:460px">CoinMarketCap's live RWA endpoint currently classifies 4 Commodities, 4,812 Equities, and 3,126 ETFs (where Treasury &amp; bond ETFs such as <strong>TLT</strong> reside). Illustrative Treasury &amp; Real Estate fixtures remain available in Demo mode.</p>
      <div class="passport-actions" style="justify-content:center">
        <button type="button" class="btn primary small" data-action="inspect-tlt">Search Treasury ETF (TLT) →</button>
        <button type="button" class="btn small" data-action="switch-demo">Preview Demo Sector Fixtures</button>
      </div>
    </div>`;
  }
  return '<div class="empty">No matching RWA groups. Clear filters or search the CMC index.</div>';
}

function applyRangeFilters(list) {
  const capRule = $('#capFilter')?.value || '';
  const perfRule = $('#perfFilter')?.value || '';
  const issRule = $('#issuerFilter')?.value || '';
  return list.filter((g) => {
    const cap = Number(g.tokenized_market_cap);
    if (capRule === 'mega' && !(cap >= 100000000)) return false;
    if (capRule === 'mid' && !(cap >= 25000000 && cap < 100000000)) return false;
    if (capRule === 'gem' && !(cap > 0 && cap < 25000000)) return false;
    const p24 = known(g.percent_change_24h) ? Number(g.percent_change_24h) : null;
    if (perfRule === 'up' && !(p24 !== null && p24 > 0)) return false;
    if (perfRule === 'strong_up' && !(p24 !== null && p24 >= 2)) return false;
    if (perfRule === 'down' && !(p24 !== null && p24 < 0)) return false;
    if (perfRule === 'strong_down' && !(p24 !== null && p24 <= -2)) return false;
    if (issRule === 'multi' && !(Number(g.representation_count) >= 2)) return false;
    if (issRule === 'tradfi' && !g.tradfi_market && !(g.tradfi_markets?.length > 0)) return false;
    return true;
  });
}

function visibleCatalog() {
  const filter = ($('#searchInput')?.value || '').trim().toLowerCase();
  const type = $('#typeFilter')?.value || '';
  const status = $('#statusFilter')?.value || '';
  const textAndType = state.groups.filter(
    (g) =>
      (!filter || [g.symbol, g.name, g.slug].some((val) => String(val || '').toLowerCase().includes(filter))) &&
      (!type || g.asset_type === type)
  );
  const baseRows = applyRangeFilters(textAndType);
  const rows = baseRows.filter((g) => !status || g.parity_status === status);
  const sortKey =
    state.sort === 'spread'
      ? 'cross_token_spread_pct'
      : state.sort === 'name'
        ? 'name'
        : state.sort === 'perf'
          ? 'percent_change_24h'
          : state.sort === 'price'
            ? 'average_tokenized_price'
            : 'tokenized_market_cap';

  rows.sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return state.sortDir * (typeof av === 'string' ? av.localeCompare(bv) : av - bv);
  });
  return rows;
}

function renderCatalog() {
  const filter = ($('#searchInput')?.value || '').trim().toLowerCase();
  const type = $('#typeFilter')?.value || '';
  const status = $('#statusFilter')?.value || '';

  const textAndType = state.groups.filter(
    (g) =>
      (!filter || [g.symbol, g.name, g.slug].some((val) => String(val || '').toLowerCase().includes(filter))) &&
      (!type || g.asset_type === type)
  );
  const baseRows = applyRangeFilters(textAndType);
  syncStatusPills(baseRows, status);

  const rows = visibleCatalog();

  const analyzed = state.groups.filter((g) => g.parity_status);
  const eligible = analyzed.filter((g) => known(g.cross_token_spread_pct));
  const alerts = analyzed.filter((g) => g.parity_status === 'PARITY_ALERT');
  const watchAndUnits = analyzed.filter(
    (g) => g.parity_status === 'WATCH' || g.parity_status === 'UNIT_UNVERIFIED'
  );
  const totalCap = state.groups.reduce((sum, g) => sum + (Number(g.tokenized_market_cap) || 0), 0);
  const totalVol = state.groups.reduce((sum, g) => sum + (Number(g.tokenized_volume_24h) || 0), 0);
  const momRows = state.groups.filter((g) => known(g.percent_change_24h));
  const posCount = momRows.filter((g) => Number(g.percent_change_24h) > 0).length;
  const negCount = momRows.filter((g) => Number(g.percent_change_24h) < 0).length;
  const flatCount = momRows.length - posCount - negCount;
  const unavailCount = Math.max(0, state.groups.length - momRows.length);
  const posPct = momRows.length ? Math.round((posCount / momRows.length) * 100) : 0;

function breadthGaugeSvg(pctVal) {
  const pctClamped = Math.max(0, Math.min(100, Number(pctVal) || 0));
  const arcLen = Math.PI * 30;
  const greenLen = (pctClamped / 100) * arcLen;
  const strokeCol = pctClamped >= 50 ? 'var(--green)' : 'var(--red)';
  return `<svg width="68" height="36" viewBox="0 0 76 42" role="img" aria-label="Market breadth ${pctClamped}% positive (${posCount} up, ${negCount} down, ${flatCount} flat of ${momRows.length} quoted)" style="flex-shrink:0">
    <path d="M 8 38 A 30 30 0 0 1 68 38" fill="none" stroke="var(--red-soft)" stroke-width="6" stroke-linecap="round"/>
    <path d="M 8 38 A 30 30 0 0 1 68 38" fill="none" stroke="${strokeCol}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${greenLen.toFixed(1)} ${arcLen.toFixed(1)}"/>
  </svg>`;
}

  if ($('#catalogStats')) {
    const breadthCard = `<div class="kpi-card">
      <div class="kpi-label">Market breadth (24h)</div>
      <div class="kpi-val"><strong>${momRows.length ? `${posPct}%` : num(eligible.length)}</strong>${momRows.length ? breadthGaugeSvg(posPct) : `<span class="badge PASS">${eligible.length} qual</span>`}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:3px;flex-wrap:wrap">
        <span class="kpi-note" style="margin:0">${momRows.length}/${state.groups.length} quoted · ${unavailCount} n/a</span>
        ${momRows.length ? `<span class="badge ${posPct >= 50 ? 'PASS' : 'WATCH'}" title="${posCount} up, ${negCount} down, ${flatCount} unchanged, ${unavailCount} unavailable">${posCount}↑ ${negCount}↓ ${flatCount}→</span>` : ''}
      </div>
    </div>`;

    $('#catalogStats').innerHTML =
      kpiCard('Loaded universe', num(state.groups.length), `${num(state.meta.total_count)} in this catalog scope`) +
      breadthCard +
      kpiCard(
        'Spread alerts',
        num(alerts.length),
        `Alert ≥ ${state.prefs.alert}% (unit-verified)`,
        alerts.length ? '<span class="badge red">ACTION</span>' : '<span class="badge primary">CLEAR</span>'
      ) +
      kpiCard(
        'Watch & unit review',
        num(watchAndUnits.length),
        `${analyzed.filter((g) => g.parity_status === 'UNIT_UNVERIFIED').length} need unit check`
      ) +
      kpiCard('Tokenized RWA cap', money(totalCap), `24h Vol: ${money(totalVol)}`);
  }

  if ($('#assetCount')) $('#assetCount').textContent = rows.length;
  if ($('#coverageText')) {
    $('#coverageText').textContent =
      `${state.groups.length} loaded · ${analyzed.length} analyzed · ${num(state.meta.directory_total || state.meta.total_count)} total` +
      `${state.meta.search_complete === false ? ' · search partial' : ''}`;
  }

  if ($('#allStocksBtn')) {
    $('#allStocksBtn').hidden = state.mode !== 'live' || state.allStocksLoaded;
  }

  const leads = analyzed
    .filter(
      (g) =>
        g.rwa_id != null &&
        g.representation_count >= 2 &&
        known(g.hhi) &&
        g.volume_coverage_pct >= 0.75 &&
        g.total_volume_24h > 0
    )
    .sort((a, b) => b.hhi - a.hhi)
    .slice(0, 6);

  if ($('#researchLeads')) {
    $('#researchLeads').innerHTML = leads.length
      ? leads
          .map(
            (g) =>
              `<div class="lead-row">
                <button type="button" class="text-button" data-open="${esc(g.rwa_id)}">${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type })} ${esc(g.symbol)} · ${esc(TYPE_SHORT[g.asset_type] || 'RWA')} →</button>
                <span class="mono">${num(g.hhi, 3)}</span>
              </div>`
          )
          .join('')
      : '<p class="fine" style="margin:0">Scan loaded assets to rank HHI concentration across ≥75% volume groups.</p>';
  }

  if ($('#loadMoreBtn')) $('#loadMoreBtn').hidden = !state.meta.has_more;
  if ($('#scanBtn')) {
    $('#scanBtn').disabled = state.scanning || state.mode === 'replay' || !state.groups.length;
    $('#scanBtn').textContent = state.scanning ? 'Scanning…' : 'Scan Catalog ↗';
  }

  renderSectorMatrix(type);
  renderPriorityQueue(rows);
  renderMovers(baseRows);
  renderTreemap(rows);
  renderTicker();

  if (!rows.length) {
    $('#assetTable').innerHTML = emptySectorCard(type);
    return;
  }

  $('#assetTable').innerHTML = `<table>
    <caption class="sr-only">CMC asset catalog with logos, prices, 24h momentum, spread parity, and diagnostic cluster triage</caption>
    <thead>
      <tr>
        <th scope="col"><button type="button" data-sort="name">Asset ${state.sort === 'name' ? (state.sortDir > 0 ? '↑' : '↓') : ''}</button></th>
        <th scope="col" class="numeric"><button type="button" data-sort="price">Price ${state.sort === 'price' ? (state.sortDir > 0 ? '↑' : '↓') : ''}</button></th>
        <th scope="col" class="numeric"><button type="button" data-sort="perf">24h % ${state.sort === 'perf' ? (state.sortDir > 0 ? '↑' : '↓') : ''}</button></th>
        <th scope="col" class="numeric"><button type="button" data-sort="cap">Market cap ${state.sort === 'cap' ? (state.sortDir > 0 ? '↑' : '↓') : ''}</button></th>
        <th scope="col" class="numeric"><button type="button" data-sort="spread">Spread ${state.sort === 'spread' ? (state.sortDir > 0 ? '↑' : '↓') : ''}</button></th>
        <th scope="col">Evidence status</th>
        <th scope="col" class="numeric">Wrappers</th>
        <th scope="col"><span class="sr-only">Watch</span></th>
      </tr>
    </thead>
    <tbody>
      ${rows
        .map((g) => {
          const hasCluster = known(g.unverified_cluster_spread_pct);
          const outliers = g.diagnostics?.scale_outlier_count || 0;
          const isSelected = state.selected && String(g.rwa_id) === String(state.selected);
          const pxVal = g.average_tokenized_price ?? g.reference_price;
          const pCls = flashClass(g.rwa_id, 'price');
          const sCls = flashClass(g.rwa_id, 'spread');
          return `<tr ${isSelected ? 'class="row-selected"' : ''}>
            <td>
              <div class="asset-cell-wrap">
                ${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type })}
                <button type="button" class="asset-name" data-open="${esc(g.rwa_id)}" ${g.rwa_id == null ? 'disabled title="Provider did not supply an asset ID"' : ''}>
                  ${esc(g.symbol)}<small>${esc(g.name)}</small>
                </button>
              </div>
            </td>
            <td class="numeric ${pCls}">${money(pxVal)}</td>
            <td class="numeric ${pCls}">${signedPct(g.percent_change_24h, 2, true)}</td>
            <td class="numeric">${money(g.tokenized_market_cap)}</td>
            <td class="numeric ${g.parity_status === 'ALIGNED' ? 'positive' : g.parity_status === 'PARITY_ALERT' ? 'red-text' : ''} ${sCls}">
              ${pct(g.cross_token_spread_pct, 3)}
              ${!known(g.cross_token_spread_pct) && hasCluster ? `<span class="sub-metric">~${pct(g.unverified_cluster_spread_pct, 2)} clus${outliers ? ` · ${outliers} out` : ''}</span>` : ''}
            </td>
            <td>${badge(g.rwa_id == null ? 'IDENTITY_MISSING' : g.parity_status || 'NOT_CHECKED')}</td>
            <td class="numeric">${known(g.eligible_representation_count) ? `${g.eligible_representation_count} / ${g.representation_count}` : known(g.representation_count) ? `0 / ${g.representation_count}` : '—'}${known(g.num_market_pairs) ? `<span class="sub-metric">${num(g.num_market_pairs)} mkts</span>` : ''}</td>
            <td>
              <button type="button" class="icon-button" data-pin="${esc(g.rwa_id)}" ${g.rwa_id == null ? 'disabled' : ''} aria-label="${state.watch.has(String(g.rwa_id)) ? 'Unpin' : 'Pin'} ${esc(g.symbol)}" aria-pressed="${state.watch.has(String(g.rwa_id))}">
                ${state.watch.has(String(g.rwa_id)) ? '★' : '☆'}
              </button>
            </td>
          </tr>`;
        })
        .join('')}
    </tbody>
  </table>`;
}

function pickInitialAsset() {
  const preferredId = state.mode === 'demo' ? '1002' : '1';
  const match =
    state.groups.find((g) => String(g.rwa_id) === preferredId) ||
    state.groups.find((g) => g.rwa_id != null && g.parity_status === 'PARITY_ALERT') ||
    state.groups.find((g) => g.rwa_id != null);
  return match ? match.rwa_id : null;
}

function mergeGroupRow(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  const out = { ...prev, ...next };
  for (const k of ['logo', 'percent_change_1h', 'percent_change_24h', 'percent_change_7d', 'num_market_pairs']) {
    if ((next[k] === null || next[k] === undefined) && prev[k] !== null && prev[k] !== undefined) {
      out[k] = prev[k];
    }
  }
  return out;
}

async function loadCatalog(append = false, { autoSelect = true, force = false, allStocks = false } = {}) {
  const epoch = ++state.loadEpoch;
  const mode = state.mode;
  error('');
  if ($('#refreshBtn')) $('#refreshBtn').disabled = true;
  if (!append && !state.groups.length && $('#assetTable')) {
    $('#assetTable').innerHTML = `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(5)}</div>`;
  }

  try {
    const search = ($('#searchInput')?.value || '').trim();
    const q = query({
      limit: 250,
      start: append ? state.meta.next_start || 1 : 1,
      ...(force ? { force: '1' } : {}),
      ...(allStocks ? { all_stocks: '1' } : {}),
      ...(search ? { q: search } : {}),
      ...($('#typeFilter')?.value ? { asset_type: $('#typeFilter').value } : {})
    });
    const data = await api(`/api/rwa/list?${q}`);
    if (epoch !== state.loadEpoch || mode !== state.mode) return;

    const old = new Map(state.groups.map((g) => [String(g.rwa_id), g]));
    const nextList = append
      ? state.groups.concat(data.groups.filter((g) => !old.has(String(g.rwa_id))))
      : data.groups;
    const merged = nextList.map((g) => mergeGroupRow(old.get(String(g.rwa_id)), g));
    if (allStocks) state.allStocksLoaded = true;
    else if (!append) state.allStocksLoaded = false;

    recordTicks(merged);
    state.groups = merged;
    state.meta = data.meta || {};
    renderCatalog();

    const tasks = [];
    if (mode !== 'replay' && state.groups.length && !allStocks) {
      tasks.push(scan({ force }));
    }
    if (autoSelect && !state.selected && state.groups.length) {
      const initialId = pickInitialAsset();
      if (initialId != null) {
        tasks.push(selectAsset(initialId, undefined, { keepView: true, openDrawer: false }));
      }
    }
    await Promise.all(tasks);
    if (epoch !== state.loadEpoch || mode !== state.mode) return;
  } catch (e) {
    if (epoch === state.loadEpoch) {
      error(`${e.message} Last loaded data, if any, has been retained.`);
      if (!state.groups.length && $('#assetTable')) {
        $('#assetTable').innerHTML = empty('Catalog unavailable', 'Use Refresh to retry, or switch to Demo / Replay.', '', '');
      }
    }
  } finally {
    if (epoch === state.loadEpoch && $('#refreshBtn')) $('#refreshBtn').disabled = false;
  }
}

async function scan({ force = false } = {}) {
  if (state.scanning || !state.groups.length || state.mode === 'replay') return;
  const mode = state.mode;
  const epoch = state.loadEpoch;
  const ids = state.groups
    .map((g) => g.rwa_id)
    .filter((id) => /^\d+$/.test(String(id)))
    .slice(0, 250);
  if (!ids.length) return;
  state.scanning = true;
  renderCatalog();

  // Scan top 50 weighted RWAs first so Heatmap colors + CMC logos light up immediately
  const chunks = [ids.slice(0, 50)];
  for (let i = 50; i < ids.length; i += 100) {
    chunks.push(ids.slice(i, i + 100));
  }

  try {
    for (const chunk of chunks) {
      if (!chunk.length) continue;
      const d = await api(
        `/api/scan?${query({ ids: chunk.join(','), include_momentum: '1', ...(force ? { force: '1' } : {}) })}`
      );
      if (mode !== state.mode || epoch !== state.loadEpoch) return;
      for (const s of d.summaries || []) {
        if (s.logo) {
          state.logosByRwaId.set(String(s.rwa_id), s.logo);
          if (s.primary_crypto_id) state.logosByCryptoId.set(String(s.primary_crypto_id), s.logo);
        }
      }
      const map = new Map((d.summaries || []).map((s) => [String(s.rwa_id), s]));
      const updated = state.groups.map((g) => mergeGroupRow(g, map.get(String(g.rwa_id))));
      recordTicks(updated);
      state.groups = updated;
      renderCatalog();
    }
  } catch (e) {
    if (mode === state.mode) error(`Scan incomplete: ${e.message}`);
  } finally {
    state.scanning = false;
    renderCatalog();
  }
}

async function selectAsset(id, captureId, { keepView = false, openDrawer = true } = {}) {
  const epoch = ++state.detailEpoch;
  const mode = state.mode;
  state.selected = String(id);
  state.analysis = null;
  state.history = null;
  state.enrichment = null;
  state.tab = 'overview';

  if (!keepView && state.view !== 'explore') {
    await view('explore');
  }
  renderCatalog();
  if ($('#openDrawerBtn')) $('#openDrawerBtn').hidden = false;
  if (openDrawer) openPassportDrawer();
  if ($('#assetDetail')) {
    $('#assetDetail').innerHTML = loading('Resolving wrappers, chains, DEX depth, and SHA-256 passport…');
  }
  renderCenterChart();
  if (!keepView) error('');

  try {
    const extra = { rwa_id: id, ...(captureId ? { capture_id: captureId } : {}) };
    const result = await api(`/api/analyze?${query(extra, id)}`);
    if (epoch !== state.detailEpoch || mode !== state.mode) return;
    state.analysis = result.analysis;
    state.results.set(String(id), result.analysis);
    state.groups = state.groups.map((g) =>
      String(g.rwa_id) === String(id)
        ? {
            ...g,
            parity_status: result.analysis.status,
            ...result.analysis.metrics,
            diagnostics: result.analysis.diagnostics
          }
        : g
    );
    renderCatalog();
    renderDetail();
    renderCenterChart();

    api(`/api/snapshots?${query({ ...extra, include_ohlcv: mode !== 'replay' ? '1' : '0' }, id)}`)
      .then((h) => {
        if (epoch !== state.detailEpoch || mode !== state.mode) return;
        state.history = h;
        if (h.ohlcv_series?.traces?.length && state.analysis) {
          state.analysis.extra_traces = [...(state.analysis.extra_traces || []), ...h.ohlcv_series.traces];
        }
        renderCenterChart();
        if (state.tab === 'history' || state.tab === 'trace') renderDetail();
      })
      .catch((e) => {
        if (epoch === state.detailEpoch) toast(`History unavailable: ${e.message}`);
      });

    api(`/api/enrichment?${query({ rwa_id: id }, id)}`)
      .then((enr) => {
        if (epoch !== state.detailEpoch || mode !== state.mode) return;
        state.enrichment = enr;
        for (const w of enr.wrappers || []) {
          if (w.logo && w.crypto_id != null) state.logosByCryptoId.set(String(w.crypto_id), w.logo);
        }
        const firstLogo = enr.wrappers?.find((w) => w.logo)?.logo;
        if (firstLogo && !state.logosByRwaId.has(String(id))) {
          state.logosByRwaId.set(String(id), firstLogo);
          renderCatalog();
        }
        if (enr.traces?.length && state.analysis) {
          state.analysis.extra_traces = [...(state.analysis.extra_traces || []), ...enr.traces];
        }
        if (state.tab === 'overview' || state.tab === 'trace') renderDetail();
      })
      .catch(() => {
        if (epoch === state.detailEpoch) {
          state.enrichment = { available: false, note: 'On-chain/DEX enrichment unavailable.' };
          if (state.tab === 'overview') renderDetail();
        }
      });
  } catch (e) {
    if (epoch === state.detailEpoch && $('#assetDetail')) {
      $('#assetDetail').innerHTML = empty('Could not inspect this asset', e.message, '', '');
      error(e.message);
    }
  }
}

function chart(rows, threshold) {
  const recent = rows.filter((r) => known(r.spread_pct)).slice(-24);
  if (recent.length < 2) {
    return '<p class="fine" style="margin:6px 0">At least two comparable retained snapshots are required for a local spread time-series.</p>';
  }
  const width = 740;
  const height = 165;
  const padL = 46;
  const padR = 16;
  const padY = 24;
  const max = Math.max(threshold * 1.2, ...recent.map((r) => r.spread_pct * 1.18), 0.1);
  const x = (idx) => padL + (idx / Math.max(1, recent.length - 1)) * (width - padL - padR);
  const y = (v) => height - padY - (v / max) * (height - padY * 2);

  const pts = recent.map((r, idx) => `${x(idx).toFixed(1)},${y(r.spread_pct).toFixed(1)}`).join(' ');
  const dots = recent
    .map((r, idx) => `<circle cx="${x(idx).toFixed(1)}" cy="${y(r.spread_pct).toFixed(1)}" r="3" fill="var(--blue)" stroke="var(--surface)" stroke-width="1" />`)
    .join('');

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Observed comparable spread across last ${recent.length} captures">
      ${[0, 0.5, 1]
        .map(
          (f) =>
            `<line class="grid" x1="${padL}" x2="${width - padR}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="4" y="${y(max * f) + 3}">${pct(max * f)}</text>`
        )
        .join('')}
      <line class="threshold" x1="${padL}" x2="${width - padR}" y1="${y(threshold)}" y2="${y(threshold)}"/>
      <polyline class="trace" points="${pts}"/>
      ${dots}
    </svg>
    <div class="chart-legend"><span>${time(recent[0].observed_at)}</span><span>Last ${recent.length} captures · Alert ≥ ${threshold}%</span><span>${time(recent.at(-1).observed_at)}</span></div>`;
}

function ohlcvPanel(ohlcv, compact = false) {
  if (!ohlcv) return '';
  if (!ohlcv.available) {
    return `<div class="sub-card" style="margin-top:8px"><h3>14-Day CMC wrapper OHLCV reconstruction</h3><p class="fine" style="margin:0">${esc(ohlcv.reason || 'Unavailable')}</p></div>`;
  }
  const days = (ohlcv.daily || []).filter((d) => known(d.spread_pct));
  if (days.length < 2) {
    return `<div class="sub-card" style="margin-top:8px"><h3>14-Day CMC wrapper OHLCV reconstruction</h3><p class="fine" style="margin:0">Insufficient overlapping daily closes across wrappers.</p></div>`;
  }
  const width = 740;
  const height = compact ? 155 : 180;
  const padL = 46;
  const padR = 16;
  const padY = 24;
  const max = Math.max(...days.map((d) => d.spread_pct * 1.15), 0.1);
  const x = (idx) => padL + (idx / Math.max(1, days.length - 1)) * (width - padL - padR);
  const y = (v) => height - padY - (v / max) * (height - padY * 2);
  const pts = days.map((d, idx) => `${x(idx).toFixed(1)},${y(d.spread_pct).toFixed(1)}`).join(' ');
  const dots = days
    .map((d, idx) => `<circle cx="${x(idx).toFixed(1)}" cy="${y(d.spread_pct).toFixed(1)}" r="3" fill="var(--blue)" stroke="var(--surface)" stroke-width="1" />`)
    .join('');

  return `<div class="sub-card">
    <h3>14-Day daily wrapper spread (${esc(ohlcv.source_endpoint)})</h3>
    <p class="fine" style="margin:0 0 6px">${esc(ohlcv.note)} · ${ohlcv.qualified_units ? 'Unit-verified wrapper closes' : 'Diagnostic spot-cluster daily closes (unreviewed units)'}</p>
    <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="14-day daily wrapper spread reconstruction">
      ${[0, 0.5, 1]
        .map(
          (f) =>
            `<line class="grid" x1="${padL}" x2="${width - padR}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="4" y="${y(max * f) + 3}">${pct(max * f)}</text>`
        )
        .join('')}
      <line class="axis" x1="${padL}" x2="${width - padR}" y1="${height - padY}" y2="${height - padY}"/>
      <polyline class="trace" points="${pts}" />
      ${dots}
    </svg>
    <div class="chart-legend"><span>${esc(days[0].date)}</span><span>${(ohlcv.tokens || []).map((t) => esc(t.symbol)).join(' vs ')}</span><span>${esc(days.at(-1).date)}</span></div>
  </div>`;
}

function candlestickChart(candles, volPct, sym = 'Wrapper') {
  if (!Array.isArray(candles) || candles.length < 2) return '';
  const width = 740;
  const height = 188;
  const padL = 56;
  const padR = 16;
  const padY = 18;
  const volBand = 28;
  const lows = candles.map((c) => Number(c.low)).filter(Number.isFinite);
  const highs = candles.map((c) => Number(c.high)).filter(Number.isFinite);
  if (!lows.length || !highs.length) return '';
  const minP = Math.min(...lows);
  const maxP = Math.max(...highs);
  const range = Math.max(maxP - minP, maxP * 0.002, 0.0001);
  const maxVol = Math.max(1, ...candles.map((c) => Number(c.volume) || 0));
  const plotH = height - padY * 2 - volBand;
  const plotW = width - padL - padR;
  const step = plotW / candles.length;
  const bodyW = Math.max(5, Math.min(18, step * 0.56));
  const yP = (p) => padY + (1 - (p - minP) / range) * plotH;

  return `<div class="sub-card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
      <h3 style="margin:0">14-Day OHLC Candlesticks · ${esc(sym)}</h3>
      ${known(volPct) ? `<span class="badge outline">14d Daily Vol: ${num(volPct, 2)}%</span>` : ''}
    </div>
    <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="14-day OHLC candlestick and volume chart for ${esc(sym)}">
      ${[0, 0.5, 1]
        .map((f) => {
          const val = minP + f * range;
          const yy = yP(val);
          return `<line class="grid" x1="${padL}" x2="${width - padR}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}"/><text x="4" y="${(yy + 3).toFixed(1)}">${esc(money(val))}</text>`;
        })
        .join('')}
      ${candles
        .map((c, idx) => {
          const cx = padL + idx * step + step / 2;
          const openY = yP(c.open);
          const closeY = yP(c.close);
          const highY = yP(c.high);
          const lowY = yP(c.low);
          const up = c.close >= c.open;
          const col = up ? 'var(--success)' : 'var(--danger)';
          const top = Math.min(openY, closeY);
          const h = Math.max(2, Math.abs(closeY - openY));
          const vh = ((Number(c.volume) || 0) / maxVol) * (volBand - 6);
          const vy = height - 4 - vh;
          return `<g>
            <line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${highY.toFixed(1)}" y2="${lowY.toFixed(1)}" stroke="${col}" stroke-width="1.6" />
            <rect x="${(cx - bodyW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" rx="1.5" />
            <rect x="${(cx - bodyW / 2).toFixed(1)}" y="${vy.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${Math.max(1, vh).toFixed(1)}" fill="${col}" opacity="0.32" />
          </g>`;
        })
        .join('')}
    </svg>
    <div class="chart-legend"><span>${esc(candles[0].date)}</span><span>Low ${esc(money(minP))} · High ${esc(money(maxP))}</span><span>${esc(candles.at(-1).date)}</span></div>
  </div>`;
}

function renderCenterChart() {
  const body = $('#centerChartBody');
  const sub = $('#centerChartSub');
  const rule = $('#centerChartRule');
  if (!body) return;

  for (const btn of $$('.seg-btn[data-chartmode]')) {
    btn.classList.toggle('active', btn.dataset.chartmode === state.chartMode);
  }

  const a = state.analysis;
  if (!a) {
    if (sub) sub.textContent = 'Select any RWA group to plot 14-day OHLC candlesticks & parity spread trajectory';
    if (rule) rule.textContent = `ALERT: ≥ ${state.prefs.alert}%`;
    body.innerHTML = '<p class="fine" style="margin:8px 0">Select an asset from the Priority Queue, Heatmap, or Table.</p>';
    return;
  }

  if (sub) {
    sub.textContent = `${a.identity.symbol} · ${a.identity.name} · ${a.mode.toUpperCase()} (${a.status_label})`;
  }
  if (rule) {
    rule.textContent = `ALERT: ≥ ${a.thresholds.alert_pct}%`;
    rule.className = `badge ${a.status === 'PARITY_ALERT' ? 'red' : a.status === 'WATCH' ? 'amber' : 'outline'}`;
  }

  const h = state.history;
  if (!h) {
    body.innerHTML = `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(4)}</div>`;
    return;
  }

  const parts = [];
  if (state.chartMode === 'candles' && h.ohlcv_series?.candles?.length >= 2) {
    const primarySym = h.ohlcv_series.tokens?.[0]?.symbol || a.identity.symbol;
    parts.push(candlestickChart(h.ohlcv_series.candles, h.ohlcv_series.volatility_14d_pct, primarySym));
  } else if (h.ohlcv_series?.available) {
    parts.push(ohlcvPanel(h.ohlcv_series, true));
  }
  if (h.snapshots?.filter((r) => known(r.spread_pct)).length >= 2) {
    parts.push(`<div class="sub-card" style="margin-top:8px"><h3>Retained local spread (${h.snapshots.length} total captures)</h3>${chart(h.snapshots, a.thresholds.alert_pct)}</div>`);
  }
  if (!parts.length) {
    parts.push(
      `<p class="fine" style="margin:4px 0">${
        state.mode === 'demo'
          ? 'Demo fixture contains single-point scenarios for this asset.'
          : `${h.snapshots?.length || 0} retained local capture(s) so far; additional snapshots accumulate every 15 minutes in Live worker mode.`
      }</p>`
    );
    if (h.ohlcv_series && !h.ohlcv_series.available) {
      parts.push(`<p class="fine" style="margin:4px 0 0">OHLCV 14-day trajectory: ${esc(h.ohlcv_series.reason || 'Requires priced wrapper IDs in Live mode')}</p>`);
    }
  }
  body.innerHTML = parts.join('');
}

function dumbbellChart(a) {
  const rows = (a.group.representations || []).filter((r) => known(r.price));
  if (rows.length < 2) return '';
  const useQualified = known(a.metrics.cross_token_spread_pct);
  const center = useQualified ? a.metrics.reference_price : a.diagnostics?.cluster_median_price;
  if (!center) return '';

  const points = rows.map((r) => {
    const dev = useQualified && known(r.deviation_pct) ? r.deviation_pct : r.raw_deviation_pct ?? 0;
    return { ...r, dev };
  });
  const maxAbs = Math.max(1, ...points.map((p) => Math.min(25, Math.abs(p.dev))));
  const width = 460;
  const rowH = 30;
  const padL = 128;
  const padR = 66;
  const height = points.length * rowH + 30;
  const x = (dev) => {
    const clamped = Math.max(-maxAbs, Math.min(maxAbs, dev));
    return padL + ((clamped + maxAbs) / (2 * maxAbs)) * (width - padL - padR);
  };
  const zeroX = x(0);

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Wrapper deviation from ${useQualified ? 'eligible mean' : 'diagnostic spot median'}">
    <line class="grid" x1="${zeroX}" x2="${zeroX}" y1="16" y2="${height - 10}" />
    <text x="${zeroX}" y="11" text-anchor="middle">0% (${useQualified ? 'Qualified Mean' : 'Spot Median'})</text>
    ${points
      .map((p, i) => {
        const y = 28 + i * rowH;
        const px = x(p.dev);
        const color = p.eligible
          ? 'var(--success)'
          : p.cluster_role === 'SCALE_OUTLIER' || p.cluster_role === 'DERIVATIVE_SYNTHETIC'
            ? 'var(--danger)'
            : 'var(--warning-ink)';
        const truncated = Math.abs(p.dev) > maxAbs;
        const lbl = wrapperLabel(p, rows).slice(0, 19);
        return `<g>
          <text x="4" y="${y + 4}">${esc(lbl)}</text>
          <line x1="${zeroX}" x2="${px}" y1="${y}" y2="${y}" stroke="${color}" stroke-width="2" ${!p.eligible ? 'stroke-dasharray="3 3"' : ''} />
          <circle cx="${px}" cy="${y}" r="4.5" fill="${color}" />
          <text x="${width - 4}" y="${y + 4}" text-anchor="end">${p.dev >= 0 ? '+' : ''}${p.dev.toFixed(2)}%${truncated ? '!' : ''}</text>
        </g>`;
      })
      .join('')}
  </svg>`;
}

function issuerDonut(issuers) {
  const knownIssuers = issuers.filter((i) => known(i.volume_share) && i.volume_share > 0);
  if (!knownIssuers.length) return '';
  const palette = ['var(--blue)', 'var(--success)', 'var(--warning-ink)', 'var(--danger)', '#7C3AED'];
  const r = 30;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const slices = knownIssuers.slice(0, 5).map((i, idx) => {
    const len = i.volume_share * circ;
    const el = `<circle cx="38" cy="38" r="${r}" fill="none" stroke="${palette[idx % palette.length]}" stroke-width="10" stroke-dasharray="${len.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" transform="rotate(-90 38 38)" />`;
    offset += len;
    return el;
  });

  return `<svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label="Issuer volume share ring">
    <circle cx="38" cy="38" r="${r}" fill="none" stroke="var(--border)" stroke-width="10" />
    ${slices.join('')}
    <text x="38" y="42" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="700" font-family="ui-monospace,monospace">${Math.round(knownIssuers[0].volume_share * 100)}%</text>
  </svg>`;
}

function enrichmentPanel() {
  const e = state.enrichment;
  if (!e) {
    return `<div class="sub-card"><h3>On-chain contracts &amp; DEX depth</h3>${loading('Resolving contracts & DEX pools…')}</div>`;
  }
  if (!e.available) {
    return `<div class="sub-card"><h3>On-chain contracts &amp; DEX depth</h3><p class="fine" style="margin:0">${esc(e.note || 'Unavailable.')}</p></div>`;
  }
  return `<div class="sub-card">
    <h3>On-chain contracts &amp; DEX depth</h3>
    <p class="fine" style="margin:0 0 8px">${esc(e.note || 'Resolved via /v2/cryptocurrency/info + /v4/dex/spot-pairs/latest')}</p>
    <div class="dex-grid">
      ${e.wrappers
        .slice(0, 6)
        .map(
          (w) => `<article class="dex-card">
            <div class="dex-card-head">
              <div class="asset-cell-wrap">
                ${logoBadge(w.logo, w.symbol)}
                <strong>${esc(w.symbol)} · ${esc(w.platform)}</strong>
              </div>
              ${w.thin_liquidity ? '<span class="badge THIN_DEX">Thin DEX Pool</span>' : w.dex_pools?.length ? '<span class="badge PASS">DEX Verified</span>' : '<span class="badge">No DEX match</span>'}
            </div>
            ${w.contract_address ? `<div class="contract-chip">${esc(w.contract_address)}</div>` : '<div class="fine">Contract not listed</div>'}
            ${
              w.dex_pools?.length
                ? w.dex_pools
                    .slice(0, 2)
                    .map(
                      (p) =>
                        `<div class="fine" style="margin-top:5px"><code>${esc(p.pair)}</code> (${esc(p.dex)}) · Liq: <strong>${money(p.liquidity_usd)}</strong> · Vol: <strong>${money(p.volume_24h)}</strong></div>`
                    )
                    .join('')
                : '<div class="fine" style="margin-top:5px">No matching verified pool returned for this contract/DEX.</div>'
            }
          </article>`
        )
        .join('')}
    </div>
  </div>`;
}

function replayComparison(a) {
  const c = a.replay_comparison;
  if (!c) {
    return '<div class="notice">First retained capture for this asset; no earlier snapshot exists to diff against.</div>';
  }
  return `<div class="sub-card replay-compare">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
      <div>
        <h3 style="margin:0">Since previous capture</h3>
        <span class="fine">${time(c.previous_at)}</span>
      </div>
      <button type="button" class="btn small" data-replay="${esc(c.previous_capture_id)}" data-rwa="${esc(a.identity.rwa_id)}">Open earlier ↗</button>
    </div>
    <div class="macro-grid">
      <div class="macro-cell"><span>Previous spread</span><strong>${pct(c.previous_spread_pct, 3)}</strong></div>
      <div class="macro-cell"><span>Current spread</span><strong>${pct(a.metrics.cross_token_spread_pct, 3)}</strong></div>
      <div class="macro-cell"><span>Change (pp)</span><strong>${known(c.spread_change_pp) ? `${c.spread_change_pp >= 0 ? '+' : ''}${num(c.spread_change_pp, 3)} pp` : '—'}</strong></div>
      <div class="macro-cell"><span>Prev largest issuer</span><strong>${share(c.previous_largest_issuer_share)}</strong></div>
    </div>
    <p class="fine" style="margin:6px 0 0">${esc(c.source)}</p>
  </div>`;
}

function executionCalculator(a) {
  const spotRows = (a.group?.representations || []).filter(
    (r) => known(r.price) && r.price > 0 && r.wrapper_kind === 'SPOT_WRAPPER' && r.cluster_role === 'IN_CLUSTER'
  );
  if (spotRows.length < 2) return '';
  const sorted = [...spotRows].sort((x, y) => x.price - y.price);
  const cheap = sorted[0];
  const high = sorted.at(-1);
  const pctGap = cheap.price > 0 ? ((high.price - cheap.price) / cheap.price) * 100 : 0;
  const notional = Math.max(100, Number(state.tradeUsd) || 10000);
  const savingsUsd = (notional * pctGap) / 100;
  const dexMatch = state.enrichment?.wrappers?.find((w) => String(w.crypto_id) === String(cheap.crypto_id));
  const liqTxt = dexMatch?.total_dex_liquidity_usd
    ? `DEX pool liquidity: ${money(dexMatch.total_dex_liquidity_usd)}${dexMatch.thin_liquidity ? ' (Thin Pool caution!)' : ' (Healthy depth)'}`
    : 'Verify CEX/DEX orderbook depth before routing.';

  return `<div class="sub-card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
      <h3 style="margin:0">Execution Route &amp; Slippage Calculator</h3>
      <label class="fine" style="display:flex;align-items:center;gap:4px">
        Size $
        <input id="tradeSizeInput" type="number" min="100" max="10000000" step="500" value="${esc(notional)}" style="width:82px;padding:3px 6px;border:1px solid var(--border-strong);border-radius:4px;background:var(--bg);font-family:ui-monospace,monospace;font-size:11px">
      </label>
    </div>
    <div class="macro-grid">
      <div class="macro-cell"><span>Lowest spot wrapper</span><strong class="positive">${esc(wrapperLabel(cheap, a.group.representations))} (${money(cheap.price)})</strong></div>
      <div class="macro-cell"><span>Highest spot wrapper</span><strong>${esc(wrapperLabel(high, a.group.representations))} (${money(high.price)})</strong></div>
      <div class="macro-cell"><span>Gross route delta</span><strong class="${pctGap >= 1 ? 'red-text' : ''}">+${num(pctGap, 3)}% (+${money(savingsUsd)})</strong></div>
      <div class="macro-cell"><span>Execution check</span><strong>${esc(cheap.issuer_name)} vs ${esc(high.issuer_name)}</strong></div>
    </div>
    <p class="fine" style="margin:6px 0 0">${esc(liqTxt)} Excludes gas, bridging, and issuer redemption fees.</p>
  </div>`;
}

function relatedAssetsStrip(a) {
  const related = state.groups
    .filter((g) => g.rwa_id != null && String(g.rwa_id) !== String(a.identity.rwa_id) && g.asset_type === a.identity.asset_type)
    .slice(0, 4);
  if (!related.length) return '';
  return `<div class="sub-card">
    <h3>Related ${esc(TYPE_SHORT[a.identity.asset_type] || a.identity.asset_type)} assets</h3>
    <div class="passport-actions">
      ${related.map((g) => `<button type="button" class="btn small" data-open="${esc(g.rwa_id)}">${logoBadge(resolveGroupLogo(g), g.symbol, false, { sector: g.asset_type })} ${esc(g.symbol)} →</button>`).join('')}
    </div>
  </div>`;
}

function sessionFundamentalsCard(a) {
  const g = a.group || {};
  const s = a.session_context;
  const cikClean = typeof g.cik === 'string' ? g.cik.replace(/\D/g, '') : '';
  const venueLinks = (g.tradfi_markets || [])
    .slice(0, 3)
    .map((m) =>
      m.market_url
        ? `<a href="${safeUrl(m.market_url)}" target="_blank" rel="noopener noreferrer">${esc(m.exchange || m.ticker || 'Venue')} ↗</a>`
        : esc(m.exchange || m.ticker || '')
    )
    .filter(Boolean)
    .join(' · ');
  const sessionBadge =
    s?.state === 'OPEN'
      ? 'PASS'
      : s?.state === 'WEEKEND' || s?.state === 'CLOSED'
        ? 'AMBER'
        : 'outline';
  return `<div class="sub-card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
      <h3 style="margin:0">Market Session Gap &amp; Fundamentals</h3>
      ${s ? `<span class="badge ${sessionBadge === 'AMBER' ? 'WATCH' : sessionBadge}">${esc(s.state.replaceAll('_', ' '))} · ${esc(s.local_time)} ${esc(s.timezone === 'America/New_York' ? 'ET' : 'UTC')}</span>` : ''}
    </div>
    <div class="macro-grid">
      <div class="macro-cell"><span>Primary venue</span><strong>${esc(g.tradfi_market || 'Continuously traded / OTC')}</strong></div>
      <div class="macro-cell"><span>CMC RWA Rank</span><strong>${known(g.rwa_rank) ? `#${num(g.rwa_rank)}` : '—'}</strong></div>
      <div class="macro-cell"><span>Sector / Industry</span><strong>${esc(g.industry || TYPE_SHORT[g.asset_type] || g.asset_type)}</strong></div>
      <div class="macro-cell"><span>SEC CIK / Venues</span><strong>${cikClean ? `<a href="https://www.sec.gov/edgar/browse/?CIK=${esc(cikClean)}" target="_blank" rel="noopener noreferrer">${esc(cikClean)} ↗</a>` : g.website ? `<a href="${safeUrl(g.website)}" target="_blank" rel="noopener noreferrer">Official site ↗</a>` : '—'}${venueLinks ? ` · ${venueLinks}` : ''}</strong></div>
    </div>
    ${s ? `<p class="fine" style="margin:6px 0 0">${esc(s.label)}: ${esc(s.note)}</p>` : ''}
    ${g.description ? `<details style="margin-top:6px"><summary>Underlying asset profile (CMC /info)</summary><p class="fine" style="margin:6px 0 0">${esc(g.description.replace(/^#+\s*/gm, '').slice(0, 520))}${g.description.length > 520 ? '…' : ''}</p></details>` : ''}
  </div>`;
}

function overview(a) {
  const m = a.metrics;
  const d = a.diagnostics || {};
  const t = policy(a.identity.rwa_id);
  const dumbbell = dumbbellChart(a);

  return `${a.mode === 'replay' ? replayComparison(a) : ''}
    ${sessionFundamentalsCard(a)}
    ${executionCalculator(a)}
    ${
      dumbbell
        ? `<div class="sub-card">
            <h3>Wrapper price divergence</h3>
            <p class="fine" style="margin:0 0 6px">Solid green: unit-verified wrappers. Dashed: unreviewed, derivative, or outlier tokens.</p>
            ${dumbbell}
          </div>`
        : ''
    }
    <div class="sub-card">
      <h3>Linked representations (${a.group.representations.length})</h3>
      <div class="table-scroll" style="max-height:290px">
        <table>
          <caption class="sr-only">Wrapper quotes, unit sources, roles, and exclusion reasons</caption>
          <thead>
            <tr>
              <th scope="col">Wrapper / issuer</th>
              <th scope="col" class="numeric">Price · USD</th>
              <th scope="col">Unit &amp; status</th>
            </tr>
          </thead>
          <tbody>
            ${a.group.representations
              .map((r) => {
                const hint = outlierHint(r);
                const wLogo = state.logosByCryptoId.get(String(r.crypto_id)) || state.enrichment?.wrappers?.find((w) => String(w.crypto_id) === String(r.crypto_id))?.logo;
                return `<tr>
                  <td>
                    <div class="asset-cell-wrap">
                      ${logoBadge(wLogo, r.symbol, false, { sector: a.identity.asset_type })}
                      <div>
                        <strong>${esc(wrapperLabel(r, a.group.representations))}</strong>
                        <span class="sub-metric">${esc(r.issuer_name)} · #${esc(r.crypto_id)}</span>
                      </div>
                    </div>
                  </td>
                  <td class="numeric">
                    ${money(r.price)}
                    <span class="sub-metric">${age(r.age_seconds)} · ${esc(r.timestamp_scope)}</span>
                  </td>
                  <td>
                    ${badge(r.eligible ? 'PASS' : 'PARTIAL')}
                    <span class="sub-metric">${esc(r.unit)}${r.unit_source?.startsWith('https:') ? ` (<a href="${safeUrl(r.unit_source)}" target="_blank" rel="noopener noreferrer">src↗</a>)` : ''}</span>
                    <span class="sub-metric">${esc(r.eligible ? 'In qualified spread' : hint || r.exclusion_reasons[0] || r.freshness)}${r.cluster_role && r.cluster_role !== 'IN_CLUSTER' ? ` · ${labels[r.cluster_role] || r.cluster_role}` : ''}</span>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    ${enrichmentPanel()}

    <div class="sub-card">
      <h3>Observed issuer concentration</h3>
      <div class="issuer-head">
        ${issuerDonut(a.issuers)}
        <p class="fine" style="margin:0">HHI <strong>${num(m.hhi, 3)}</strong><br>Vol coverage ${share(m.volume_coverage_pct)}<br>Activity ${pct(m.activity_proxy_pct, 2)}</p>
      </div>
      ${a.issuers
        .map(
          (i) => `<div class="issuer-bar">
            <div class="bar-label"><span>${esc(i.issuer_name)}</span><span class="mono">${share(i.volume_share)}</span></div>
            <div class="bar-track"><span style="width:${known(i.volume_share) ? Math.max(0, Math.min(100, i.volume_share * 100)) : 0}%"></span></div>
          </div>`
        )
        .join('')}
    </div>

    <div class="sub-card">
      <h3>Qualified vs diagnostic summary</h3>
      <div class="macro-grid">
        <div class="macro-cell"><span>Raw price dispersion</span><strong>${pct(m.raw_price_dispersion_pct, 3)}</strong></div>
        <div class="macro-cell"><span>Cluster spread (spot)</span><strong>${pct(m.unverified_cluster_spread_pct, 3)}</strong></div>
        <div class="macro-cell"><span>Eligible mean</span><strong>${money(m.reference_price)}</strong></div>
        <div class="macro-cell"><span>CMC aggregate</span><strong>${money(m.cmc_aggregate_price)}</strong></div>
      </div>
      <p class="fine" style="margin:8px 0 0">${d.in_cluster_count || 0} spot · ${d.scale_outlier_count || 0} outliers · ${d.derivative_count || 0} deriv. ${esc(m.reference_kind || '')}.</p>
    </div>

    <div class="sub-card">
      <form id="thresholdForm" class="rule-form">
        <h3>Local monitoring thresholds</h3>
        <div class="two-fields">
          <label for="ruleWatch">Watch (%)
            <input id="ruleWatch" name="watch" type="number" min="0.01" max="99.99" step="0.01" value="${esc(t.watch)}" required>
          </label>
          <label for="ruleAlert">Alert (%)
            <input id="ruleAlert" name="alert" type="number" min="0.02" max="100" step="0.01" value="${esc(t.alert)}" required>
          </label>
        </div>
        <button class="btn small" type="submit">Apply to captured observation</button>
      </form>
    </div>

    <div class="sub-card">
      <h3>Venue evidence (Growth+)</h3>
      <p class="fine" style="margin:0 0 8px">Optional <code>/v5/real-world-assets/market-pairs/list</code> check (requires Growth+ on CMC).</p>
      <button type="button" class="btn small" data-action="venues">Check venue coverage</button>
      <div id="venueResult" class="fine" style="margin-top:6px"></div>
    </div>

    ${relatedAssetsStrip(a)}

    <div class="notice" style="margin-bottom:0">${a.limitations.map((item) => esc(item)).join('<br>')}</div>`;
}

function eventList(events) {
  if (!events.length) return '<p class="fine" style="margin:8px 0">No qualifying transitions in this observation window.</p>';
  return `<ul class="events">
    ${events
      .map(
        (e) => `<li class="event ${state.ack.has(e.id) ? 'acknowledged' : ''}">
          <div>
            ${badge(e.type)}
            <p style="margin:4px 0 2px">${esc(e.symbol ? `${e.symbol} · ` : '')}${esc(e.message)}</p>
            <small class="muted">${time(e.observed_at)} · ${pct(e.spread_pct, 3)}</small>
          </div>
          <button type="button" class="btn small" data-ack="${esc(e.id)}">${state.ack.has(e.id) ? 'Acked' : 'Acknowledge'}</button>
        </li>`
      )
      .join('')}
  </ul>`;
}

function historyView() {
  const a = state.analysis;
  const h = state.history;
  if (!h) return loading('Loading observation history…');
  const rows = h.snapshots;

  return `<div class="notice">${state.mode === 'demo' ? 'Illustrative scenario fixtures.' : `Combining ${rows.length} local capture(s) with 14-day wrapper OHLCV reconstruction.`}</div>
    <div class="sub-card">
      <h3>What changed (${h.events.length} events)</h3>
      ${eventList(h.events)}
    </div>
    ${ohlcvPanel(h.ohlcv_series)}
    <details class="sub-card">
      <summary>Inspect captured snapshots (${rows.length})</summary>
      <div class="table-scroll" style="max-height:260px">
        <table>
          <thead><tr><th scope="col">Observed</th><th scope="col">Spread</th><th scope="col">MAD</th><th scope="col">Replay</th></tr></thead>
          <tbody>
            ${rows
              .slice(-24)
              .reverse()
              .map(
                (r) => `<tr>
                  <td>${time(r.observed_at)}</td>
                  <td class="mono">${pct(r.spread_pct, 3)}</td>
                  <td>${num(r.mad_score, 2)}</td>
                  <td>${r.capture_id ? `<button type="button" class="btn small" data-replay="${esc(r.capture_id)}" data-rwa="${esc(a.identity.rwa_id)}">Replay ↗</button>` : 'Demo'}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </details>`;
}

function evidenceView(a) {
  return `<div class="gates">
      ${a.evidence.gates.map((g) => `<div class="gate">${badge(g.state)}<p>${esc(g.label)}</p></div>`).join('')}
    </div>
    <div class="notice" style="margin:0">Completeness: ${a.evidence.score}/100 across five field gates (not a safety rating). Observation at ${time(a.computed_at)}.</div>
    <div class="sub-card">
      <h3>Deterministic Claim Verifier</h3>
      <p class="fine" style="margin:0 0 8px">One metric, one threshold check against this exact SHA-256 receipt.</p>
      <form id="claimForm" class="claim-form" toolname="verify-rwa-claim" tooldescription="Verify a numeric parity, volume, wrapper count, or issuer share threshold against the current RWA passport.">
        <label for="claimMetric">Observed metric
          <select id="claimMetric" name="metric">
            <option value="cross_token_spread_pct">Qualified spread (%)</option>
            <option value="total_volume_24h">Known 24h volume (USD)</option>
            <option value="representation_count">Wrapper count</option>
            <option value="largest_issuer_share">Largest issuer share (0–1)</option>
          </select>
        </label>
        <div class="two-fields">
          <label for="claimOp">Condition
            <select id="claimOp" name="operator">
              <option value="<">Less than</option>
              <option value="<=">At most</option>
              <option value=">">Greater than</option>
              <option value=">=">At least</option>
            </select>
          </label>
          <label for="claimVal">Value
            <input id="claimVal" type="number" name="value" min="0" step="any" value="1" required>
          </label>
        </div>
        <button class="btn primary small" type="submit">Check evidence →</button>
      </form>
      <div id="claimResult" class="fine" style="margin-top:8px"></div>
    </div>

    <div class="sub-card">
      <h3>Cross-runtime receipt verification (Node.js + Python 3.13)</h3>
      <p class="fine" style="margin:0 0 8px">Recomputes V8-canonical JSON + SHA-256 hashes identically in Node.js and Python.</p>
      <div class="passport-actions">
        <button type="button" class="btn primary small" data-action="export">JSON Receipt ↓</button>
        <button type="button" class="btn small" data-action="brief">Markdown Brief ↓</button>
        <button type="button" class="btn small" data-action="python-verify">Dual-check Node + Python ↻</button>
      </div>
      <p class="hash" style="margin:8px 0 4px">${esc(a.receipt_id)}</p>
      <div id="pythonVerifyResult" class="fine"></div>
    </div>

    <div class="sub-card">
      <label class="fine" for="verifyFile" style="display:grid;gap:6px">
        <span>Verify any exported passport JSON file:</span>
        <input id="verifyFile" type="file" accept="application/json,.json">
      </label>
      <div id="verifyResult" class="fine" style="margin-top:6px"></div>
    </div>`;
}

function traceView(a) {
  const allTraces = [...(a.traces || []), ...(a.extra_traces || [])];
  if (!allTraces.length) {
    return `<div class="notice">Demo mode uses local illustrative fixtures — no live CMC API call was made.</div>
      <div class="sub-card"><h3>Run a live verification</h3><p class="fine" style="margin:0">Switch top-right source to <strong>LIVE</strong> or <strong>REPLAY</strong> to inspect raw CoinMarketCap HTTP traces and SHA-256 hashes.</p></div>`;
  }
  return (
    allTraces
      .map(
        (tr) => `<article class="trace-card">
          <div class="trace-heading"><code>GET ${esc(tr.endpoint)}</code>${badge(tr.ok ? 'PASS' : 'FAIL')}</div>
          <div class="trace-meta">
            <span>HTTP ${esc(tr.status)}</span>
            <span>${known(tr.latency_ms) ? `${num(tr.latency_ms)} ms` : '—'}</span>
            <span>${time(tr.retrieved_at)}</span>
            <span>${tr.cache_hit ? 'Cached' : 'Live capture'}</span>
          </div>
          <p class="fine" style="margin:4px 0">Params: <code>${esc(JSON.stringify(tr.params))}</code></p>
          <p class="hash" style="margin:4px 0">SHA-256 · ${esc(tr.response_sha256)}</p>
          <details>
            <summary>Inspect raw response excerpt</summary>
            <pre>${esc(tr.response_excerpt)}</pre>
          </details>
        </article>`
      )
      .join('') +
    '<div class="notice" style="margin-bottom:0">API key never leaves the Node server. Hashes verify exact captured bytes.</div>'
  );
}

function renderDetail() {
  const container = $('#assetDetail');
  if (!container) return;
  const a = state.analysis;
  if (!a) {
    container.innerHTML = empty(
      'Select an RWA group',
      'Choose any asset from the Priority Queue, Heatmap, or Table to inspect its linked tokens, DEX depth, and evidence receipt.',
      '',
      ''
    );
    return;
  }

  const m = a.metrics;
  const id = String(a.identity.rwa_id);
  const t = a.thresholds;
  const hasQualified = known(m.cross_token_spread_pct);
  const primarySpread = hasQualified ? pct(m.cross_token_spread_pct, 3) : '—';
  const groupRow = state.groups.find((g) => String(g.rwa_id) === id);
  const groupLogo = groupRow?.logo || state.enrichment?.wrappers?.find((w) => w.logo)?.logo || a.group?.logo;
  const mom24 = groupRow?.percent_change_24h;

  container.innerHTML = `<div class="panel-head">
      <div>
        <span class="panel-kicker">LIVE ASSET PASSPORT</span>
        <p class="panel-sub">RWA #${esc(id)} · ${esc(state.mode.toUpperCase())} OBSERVATION</p>
      </div>
      <button type="button" class="btn small" data-action="export">Export JSON ↓</button>
    </div>
    <div class="passport-body">
      <div class="passport-head">
        <div class="asset-cell-wrap">
          ${logoBadge(groupLogo || resolveGroupLogo(groupRow), a.identity.symbol, true, { sector: a.identity.asset_type, eager: true })}
          <div>
            <h2 class="passport-symbol">${esc(a.identity.symbol)} <span class="count-tag">${esc(a.identity.asset_type.replaceAll('_', ' '))}</span>${known(mom24) ? ` <span class="count-tag">${signedPct(mom24, 2)}</span>` : ''}</h2>
            <p class="panel-sub">${esc(a.identity.name)}</p>
          </div>
        </div>
        <div class="passport-actions">
          <button type="button" class="btn small ${state.watch.has(id) ? 'selected' : ''}" data-pin="${esc(id)}">${state.watch.has(id) ? '★ Saved' : '☆ Save'}</button>
          <button type="button" class="btn small ${state.compare.has(id) ? 'selected' : ''}" data-compare="${esc(id)}">${state.compare.has(id) ? '✓ Compare' : '⇄ Compare'}</button>
        </div>
      </div>

      ${a.mode === 'replay' ? `<div class="notice" style="margin:0">Recorded capture · analyzed ${time(a.computed_at)}.</div>` : ''}

      <div class="spread-highlight">
        <div>
          <span class="kpi-label">QUALIFIED SPREAD ${badge(a.status)}</span>
          <div class="spread-value">${primarySpread}</div>
          <div class="fine">${m.eligible_representation_count} of ${m.representation_count} wrappers eligible · watch ${t.watch_pct}% · alert ${t.alert_pct}%</div>
          ${!hasQualified && known(m.unverified_cluster_spread_pct) ? `<div class="fine amber-text">Spot cluster diagnostic (unreviewed units): <strong>${pct(m.unverified_cluster_spread_pct, 3)}</strong></div>` : ''}
        </div>
        <div style="text-align:right">
          ${badge(a.evidence.state)}
          <div class="fine" style="margin-top:6px">Score ${a.evidence.score}/100</div>
          <div class="fine">${time(a.source_observed_at)}</div>
        </div>
      </div>

      <nav class="passport-subtabs" aria-label="Asset passport sections">
        ${['overview', 'history', 'evidence', 'trace']
          .map(
            (tab) =>
              `<button type="button" data-tab="${tab}" class="${state.tab === tab ? 'active' : ''}">${({
                overview: 'Overview',
                history: 'History',
                evidence: 'Evidence Lab',
                trace: 'API Trace'
              })[tab]}</button>`
          )
          .join('')}
      </nav>

      ${
        state.tab === 'overview'
          ? overview(a)
          : state.tab === 'history'
            ? historyView()
            : state.tab === 'evidence'
              ? evidenceView(a)
              : traceView(a)
      }
    </div>`;
}

function togglePin(id) {
  id = String(id);
  if (state.watch.has(id)) state.watch.delete(id);
  else {
    if (state.watch.size >= 20) return toast('This research watchlist supports up to 20 assets.');
    state.watch.add(id);
  }
  save(localKey('watch'), [...state.watch]);
  updateCounts();
  renderCatalog();
  if (state.selected === id) renderDetail();
  if (state.view === 'monitor') renderMonitor();
  toast(state.watch.has(id) ? 'Asset saved to Watchlist.' : 'Asset removed from Watchlist.');
}

function toggleCompare(id) {
  id = String(id);
  if (state.compare.has(id)) state.compare.delete(id);
  else {
    if (state.compare.size >= 4) return toast('Compare up to four asset passports at a time.');
    state.compare.add(id);
    if (!state.compareWeights[id]) state.compareWeights[id] = 10000;
  }
  save(localKey('compare'), [...state.compare]);
  save(localKey('weights'), state.compareWeights);
  updateCounts();
  if (state.selected === id) renderDetail();
  if (state.view === 'compare') renderCompare();
  toast(`${state.compare.size} asset(s) in comparison.`);
}

async function analysisFor(id) {
  const cached = state.results.get(String(id));
  if (cached) return cached;
  const mode = state.mode;
  const r = await api(`/api/analyze?${query({ rwa_id: id }, id)}`);
  if (mode !== state.mode) throw new Error('Source changed.');
  state.results.set(String(id), r.analysis);
  return r.analysis;
}

async function renderCompare() {
  const container = $('#compareContent');
  if (!container) return;
  const mode = state.mode;
  const epoch = ++state.compareEpoch;

  const switcher = `<div class="sub-toolbar" style="margin-bottom:14px;border:1.5px solid var(--border);border-radius:var(--radius-md)">
    <div class="seg-group" role="group" aria-label="Comparison workspace mode">
      <button type="button" class="seg-btn ${state.compareMode !== 'wrappers' ? 'active' : ''}" data-comparemode="assets">Underlying Assets (up to 4)</button>
      <button type="button" class="seg-btn ${state.compareMode === 'wrappers' ? 'active' : ''}" data-comparemode="wrappers">Same-Asset Wrapper Dissection</button>
    </div>
    <span class="fine">${state.compareMode === 'wrappers' ? 'Inspect every wrapper token within a single RWA group' : 'Compare distinct underlying RWA passports side-by-side'}</span>
  </div>`;

  if (state.compareMode === 'wrappers') {
    const multiGroups = state.groups.filter((g) => (g.representation_count || 0) >= 2 && g.rwa_id != null);
    const selectable = multiGroups.length ? multiGroups : state.groups.filter((g) => g.rwa_id != null);
    if (!state.wrapperTargetId && selectable.length) {
      state.wrapperTargetId = String(state.selected || selectable[0].rwa_id);
    }
    const targetId = state.wrapperTargetId || (selectable[0] ? String(selectable[0].rwa_id) : null);
    if (!targetId) {
      container.innerHTML = switcher + empty('No RWA groups loaded', 'Load a catalog first to dissect individual wrapper tokens.');
      return;
    }
    container.innerHTML = switcher + `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(5)}</div>`;
    try {
      const a = await analysisFor(targetId);
      if (epoch !== state.compareEpoch || mode !== state.mode || state.compareMode !== 'wrappers') return;
      const tokens = a.group?.representations || [];
      const selectorHtml = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <label for="wrapperTargetSelect" class="kpi-label">Select RWA Group</label>
          <select id="wrapperTargetSelect" class="select-filter">${selectable
            .slice(0, 80)
            .map((g) => `<option value="${esc(g.rwa_id)}" ${String(g.rwa_id) === String(targetId) ? 'selected' : ''}>${esc(g.symbol)} · ${esc(g.name)} (${g.representation_count || 1}w)</option>`)
            .join('')}</select>
        </div>
        <button type="button" class="btn small" data-open="${esc(targetId)}">Open ${esc(a.identity.symbol)} Passport ↗</button>
      </div>`;

      const hasQualified = known(a.metrics.cross_token_spread_pct) && a.metrics.eligible_representation_count >= 2;
      const gSelected = state.groups.find((x) => String(x.rwa_id) === String(targetId));
      const unitDesc = hasQualified ? (a.identity.symbol === 'GOLD' ? 'GOLD_UNITS verified' : 'Unit-verified spot set') : 'Unreviewed / manual check';
      container.innerHTML = `${switcher}${selectorHtml}
        <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));padding:0;margin-bottom:14px">
          ${kpiCard('Underlying RWA', `${a.identity.symbol}`, `${tokens.length} mapped CMC wrappers`)}
          ${kpiCard('Qualified spread', pct(a.metrics.cross_token_spread_pct, 3), `${a.metrics.eligible_representation_count}/${a.metrics.representation_count} eligible`)}
          ${kpiCard('Diagnostic spread', pct(a.metrics.unverified_cluster_spread_pct, 3), a.status_label)}
          ${kpiCard('Unit policy', unitDesc, `Basket vol ${money(a.metrics.total_volume_24h)}`)}
        </div>
        <div class="panel table-scroll">
          <table>
            <caption class="sr-only">Same-asset wrapper token comparison</caption>
            <thead>
              <tr>
                <th scope="col">Wrapper Token</th>
                <th scope="col">Issuer</th>
                <th scope="col">Unit / Parity Role</th>
                <th scope="col" class="numeric">Price ($)</th>
                <th scope="col" class="numeric">24h Volume ($)</th>
                <th scope="col" class="numeric">Vol Share</th>
                <th scope="col">Inclusion / Diagnostic Note</th>
              </tr>
            </thead>
            <tbody>
              ${tokens
                .map((r) => {
                  const sharePct = a.metrics.total_volume_24h > 0 && known(r.volume_24h) ? `${((r.volume_24h / a.metrics.total_volume_24h) * 100).toFixed(1)}%` : '—';
                  const note = r.eligible
                    ? 'Included in qualified parity spread'
                    : r.cluster_role === 'IN_CLUSTER'
                      ? 'Spot-cluster diagnostic only (unreviewed unit)'
                      : (r.exclusion_reasons || []).join('; ') || 'Excluded';
                  const wLogo = state.logosByCryptoId.get(String(r.crypto_id)) || state.enrichment?.wrappers?.find((w) => String(w.crypto_id) === String(r.crypto_id))?.logo;
                  return `<tr>
                    <td><div class="asset-cell-wrap">${logoBadge(wLogo, r.symbol, false, { sector: a.identity.asset_type })}<div><strong>${esc(r.symbol)}</strong>${r.contract_address ? `<span class="sub-metric">${esc(r.platform_name || '')} ${esc(String(r.contract_address).slice(0, 10))}…</span>` : ''}</div></div></td>
                    <td>${esc(r.issuer_name || 'Issuer n/a')}</td>
                    <td>${badge(r.eligible ? 'ALIGNED' : r.cluster_role || 'UNIT_UNVERIFIED')} <span class="sub-metric">${esc(r.unit || 'Unreviewed')}</span></td>
                    <td class="numeric">${money(r.price, 4)}</td>
                    <td class="numeric">${money(r.volume_24h)}</td>
                    <td class="numeric">${sharePct}</td>
                    <td style="white-space:normal;min-width:210px">${esc(note)}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`;
    } catch (e) {
      container.innerHTML = switcher + empty('Wrapper dissection unavailable', e.message);
    }
    return;
  }

  if (!state.compare.size) {
    container.innerHTML = switcher + empty('Make differences visible', 'Select any RWA Passport and click Compare (up to 4 assets), or switch to Same-Asset Wrapper Dissection above.');
    return;
  }
  container.innerHTML = switcher + `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(5)}</div>`;

  try {
    const rows = [];
    for (const id of state.compare) rows.push(await analysisFor(id));
    if (epoch !== state.compareEpoch || mode !== state.mode) return;

    const totalUsd = rows.reduce((s, a) => s + Math.max(0, Number(state.compareWeights[String(a.identity.rwa_id)] ?? 10000)), 0) || 1;
    const sectorBasket = new Map();
    const issuerBasket = new Map();
    let basketVolume = 0;

    for (const a of rows) {
      const alloc = Math.max(0, Number(state.compareWeights[String(a.identity.rwa_id)] ?? 10000));
      const secKey = TYPE_SHORT[a.identity.asset_type] || a.identity.asset_type;
      sectorBasket.set(secKey, (sectorBasket.get(secKey) || 0) + alloc);

      for (const iss of a.issuers || []) {
        const name = iss.issuer_name || 'Unknown';
        const prev = issuerBasket.get(name) || { name, volume: 0, assets: new Set() };
        prev.assets.add(a.identity.symbol);
        if (known(iss.volume_24h)) {
          prev.volume += Number(iss.volume_24h);
          basketVolume += Number(iss.volume_24h);
        }
        issuerBasket.set(name, prev);
      }
    }

    const basketEntries = [...issuerBasket.values()].sort((a, b) => b.volume - a.volume || b.assets.size - a.assets.size);
    const basketHhi = basketVolume > 0
      ? basketEntries.reduce((sum, entry) => sum + (entry.volume / basketVolume) ** 2, 0)
      : null;
    const overlappingIssuers = basketEntries.filter((e) => e.assets.size >= 2);
    const sectorBreakdown = [...sectorBasket.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${Math.round((v / totalUsd) * 100)}%`)
      .join(' · ');

    const fields = [
      ['Portfolio weight ($)', (a) => {
        const id = String(a.identity.rwa_id);
        const w = Number(state.compareWeights[id] ?? 10000);
        return `<input class="select-mini" type="number" min="0" step="500" data-weight="${esc(id)}" value="${esc(w)}" style="width:90px"> <span class="fine">(${Math.round((w / totalUsd) * 100)}%)</span>`;
      }],
      ['Tokenized price', (a) => money(a.metrics.cmc_aggregate_price ?? a.metrics.mean_price, 4)],
      ['24h performance', (a) => {
        const g = state.groups.find((x) => String(x.rwa_id) === String(a.identity.rwa_id));
        return signedPct(g?.percent_change_24h, 2);
      }],
      ['Verified unit status', (a) => (known(a.metrics.cross_token_spread_pct) && a.metrics.eligible_representation_count >= 2) ? 'Verified (`GOLD_UNITS`)' : 'Unreviewed (Diagnostic only)'],
      ['Qualified spread', (a) => pct(a.metrics.cross_token_spread_pct, 3)],
      ['Diagnostic cluster spread', (a) => pct(a.metrics.unverified_cluster_spread_pct, 3)],
      ['Session context', (a) => a.session_context ? `${a.session_context.state} (${a.session_context.local_time})` : '—'],
      ['Primary venue / pairs', (a) => {
        const g = state.groups.find((x) => String(x.rwa_id) === String(a.identity.rwa_id));
        return `${esc(a.group?.tradfi_market || 'OTC / Multi')}${known(g?.num_market_pairs) ? ` (${g.num_market_pairs} mkts)` : ''}`;
      }],
      ['Evidence status', (a) => badge(a.status)],
      ['Completeness score', (a) => `${a.monitoring_score?.score ?? '—'}/100`],
      ['Coverage', (a) => `${a.metrics.eligible_representation_count} / ${a.metrics.representation_count} wrappers`],
      ['Known wrapper market cap', (a) => money(a.metrics.total_market_cap)],
      ['Known 24h volume', (a) => money(a.metrics.total_volume_24h)],
      ['Issuer count & HHI', (a) => `${(a.issuers || []).length} issuers · ${num(a.metrics.hhi, 3)}`],
      ['Largest issuer share', (a) => share(a.metrics.largest_issuer_share)],
      ['Quote age / Freshness', (a) => `${age(a.metrics.stalest_age_seconds)} · ${time(a.source_observed_at)}`],
      ['Data source', (a) => esc(a.mode.toUpperCase())]
    ];

    const basketPanel =
      rows.length >= 2
        ? `<div class="panel" style="margin-bottom:14px">
            <div class="panel-head">
              <div>
                <span class="panel-kicker">BASKET SYSTEMIC ISSUER EXPOSURE</span>
                <p class="panel-sub">Weight total ${money(totalUsd)} (${esc(sectorBreakdown)}) · combined issuer trading flow across ${rows.length} assets</p>
              </div>
              <span class="badge ${basketHhi !== null && basketHhi >= 0.4 ? 'WATCH' : 'outline'}">Flow HHI: ${num(basketHhi, 3)}</span>
            </div>
            <div class="panel-body">
              <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));padding:0">
                ${kpiCard('Combined 24h volume', money(basketVolume), `${basketEntries.length} distinct issuers`)}
                ${kpiCard('Top shared issuer', esc(basketEntries[0]?.name || '—'), basketVolume > 0 ? `${share(basketEntries[0].volume / basketVolume)} of basket flow` : 'Volume not supplied')}
                ${kpiCard('Multi-asset overlap', num(overlappingIssuers.length), overlappingIssuers.length ? overlappingIssuers.slice(0, 3).map((e) => `${e.name} (${[...e.assets].join('/')})`).join(', ') : 'No shared issuers across selection')}
              </div>
            </div>
          </div>`
        : '';

    container.innerHTML = `${switcher}<div class="notice">Comparing ${rows.length} underlying assets side-by-side. Open the dedicated <strong>Portfolio</strong> tab for full allocation HHI and stress scenarios.</div>
      ${basketPanel}
      <div class="panel table-scroll">
        <table>
          <caption class="sr-only">Side-by-side asset passport comparison</caption>
          <thead>
            <tr>
              <th scope="col">Research metric</th>
              ${rows
                .map((a) => {
                  const g = state.groups.find((x) => String(x.rwa_id) === String(a.identity.rwa_id));
                  return `<th scope="col">
                    <div class="asset-cell-wrap">
                      ${logoBadge(resolveGroupLogo(g) || a.group?.logo, a.identity.symbol, false, { sector: a.identity.asset_type, eager: true })}
                      <div>
                        <button type="button" class="asset-name" data-open="${esc(a.identity.rwa_id)}">${esc(a.identity.symbol)}</button>
                        <small>${esc(a.identity.name)}</small>
                      </div>
                    </div>
                    <div style="margin-top:4px"><button type="button" class="text-button" data-compare="${esc(a.identity.rwa_id)}">Remove ×</button></div>
                  </th>`;
                })
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${fields
              .map(([label, fn]) => `<tr><th scope="row">${esc(label)}</th>${rows.map((a) => `<td>${fn(a)}</td>`).join('')}</tr>`)
              .join('')}
          </tbody>
        </table>
      </div>`;
  } catch (e) {
    container.innerHTML = switcher + empty('Comparison unavailable', e.message);
  }
}

function portfolioModel() {
  const byId = new Map(state.groups.map((g) => [String(g.rwa_id), g]));
  const items = [];
  let totalUsd = 0;

  for (const h of state.portfolio) {
    const g = byId.get(String(h.rwa_id));
    const px = known(g?.average_tokenized_price ?? g?.reference_price) ? Number(g.average_tokenized_price ?? g.reference_price) : null;
    const usdVal = h.basis === 'units' ? (px !== null ? Number(h.amount) * px : 0) : Number(h.amount) || 0;
    const unitsVal = h.basis === 'units' ? Number(h.amount) || 0 : (px && px > 0 ? usdVal / px : null);
    totalUsd += Math.max(0, usdVal);
    items.push({
      ...h,
      group: g || null,
      symbol: g?.symbol || h.symbol || `RWA#${h.rwa_id}`,
      name: g?.name || h.name || '',
      asset_type: g?.asset_type || h.asset_type || 'unknown',
      price: px,
      pct24: known(g?.percent_change_24h) ? Number(g.percent_change_24h) : null,
      usd: Math.max(0, usdVal),
      units: unitsVal
    });
  }

  const sectorUsd = new Map();
  const issuerUsd = new Map();
  let weightedPct = 0;
  let pctCoveredUsd = 0;

  for (const it of items) {
    const w = totalUsd > 0 ? it.usd / totalUsd : 0;
    const sec = TYPE_SHORT[it.asset_type] || String(it.asset_type).toUpperCase();
    sectorUsd.set(sec, (sectorUsd.get(sec) || 0) + it.usd);
    if (it.pct24 !== null) {
      weightedPct += it.usd * (it.pct24 / 100);
      pctCoveredUsd += it.usd;
    }
    const analysis = state.results.get(String(it.rwa_id));
    if (analysis?.issuers?.length && analysis.metrics?.total_volume_24h > 0) {
      for (const iss of analysis.issuers) {
        const shareRatio = (iss.volume_24h || 0) / analysis.metrics.total_volume_24h;
        issuerUsd.set(iss.issuer_name || 'Unknown', (issuerUsd.get(iss.issuer_name || 'Unknown') || 0) + it.usd * shareRatio);
      }
    } else {
      const reps = it.group?.representations || [];
      const primary = reps[0]?.issuer_name || `${it.symbol} mapped issuer(s)`;
      issuerUsd.set(primary, (issuerUsd.get(primary) || 0) + it.usd);
    }
    it.weight = w;
  }

  const allocationHhi = totalUsd > 0 ? items.reduce((s, it) => s + it.weight ** 2, 0) : null;
  const volWeightedEst24h = pctCoveredUsd > 0 ? (weightedPct / pctCoveredUsd) * 100 : null;

  // Deterministic sector-sensitivity stress shocks (illustrative scenario sensitivity, not custody advice)
  const sectorShock = (weightsByType) => {
    let pnl = 0;
    for (const it of items) pnl += it.usd * (weightsByType[it.asset_type] ?? 0);
    return pnl;
  };
  const scenarios = [
    { name: 'Global Equity Pullback (-10%)', deltaUsd: sectorShock({ stock: -0.10, etf: -0.075, commodity: 0.015, government_security: 0.01 }), note: 'Assumes equities -10%, ETFs -7.5%, Treasuries +1%, Gold +1.5%' },
    { name: 'Crypto Risk-Off (BTC -15%)', deltaUsd: sectorShock({ stock: -0.04, etf: -0.03, commodity: -0.015, government_security: 0 }), note: 'Assumes modest spillover to tokenized wrappers (-1.5% to -4%)' },
    { name: 'Safe-Haven Gold Bid (+5%)', deltaUsd: sectorShock({ commodity: 0.05, government_security: 0.012, stock: -0.01 }), note: 'Assumes spot commodities +5%, Treasuries +1.2%, equities -1%' },
    { name: 'Multi-Issuer Parity Stress (+1% gap)', deltaUsd: -totalUsd * 0.01, note: 'Illustrates 100 bps liquidity/redemption discount across holdings' }
  ];

  return { items, totalUsd, allocationHhi, volWeightedEst24h, sectorUsd, issuerUsd, scenarios };
}

function renderPortfolio() {
  const container = $('#portfolioContent');
  if (!container) return;
  const selectable = state.groups.filter((g) => g.rwa_id != null).slice(0, 120);
  const model = portfolioModel();

  const addPanel = `<div class="panel">
    <div class="panel-head">
      <div><span class="panel-kicker">ADD HOLDING TO PORTFOLIO</span><p class="panel-sub">Saved locally in this browser per source mode</p></div>
    </div>
    <div class="panel-body">
      <form id="portfolioAddForm" style="display:grid;gap:10px">
        <label>Asset group
          <select id="portAssetSelect" class="select-filter" style="width:100%">
            ${selectable.map((g) => `<option value="${esc(g.rwa_id)}">${esc(g.symbol)} · ${esc(g.name)} (${money(g.average_tokenized_price ?? g.reference_price)})</option>`).join('')}
          </select>
        </label>
        <div class="form-grid" style="margin:0">
          <label>Entry basis
            <select id="portBasisSelect" class="select-filter" style="width:100%">
              <option value="usd">USD ($)</option>
              <option value="units">Token Units</option>
            </select>
          </label>
          <label>Amount
            <input id="portAmountInput" type="number" min="0.0001" step="any" value="10000" required class="select-mini" style="width:100%;height:34px">
          </label>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="submit" class="btn primary" style="flex:1">Add / Update Position</button>
          <button type="button" class="btn small" id="portfolioPresetBtn">Load Balanced Preset</button>
        </div>
      </form>
      <p class="fine" style="margin:10px 0 0">Analytical exposure calculator only. No private keys, wallet connections, or order execution.</p>
    </div>
  </div>`;

  if (!model.items.length) {
    container.innerHTML = `<div class="portfolio-grid">${addPanel}<div class="panel panel-body">${empty('No positions added yet', 'Add an RWA holding on the left or load the Balanced RWA Preset to analyze sector, issuer, Allocation HHI, and stress sensitivity.', '', '')}</div></div>`;
    return;
  }

  const barRows = (map) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, val]) => {
        const wPct = model.totalUsd > 0 ? (val / model.totalUsd) * 100 : 0;
        return `<div class="exposure-row">
          <div class="exposure-head"><span>${esc(name)}</span><span class="mono">${money(val)} (${wPct.toFixed(1)}%)</span></div>
          <div class="exposure-track"><div class="exposure-fill" style="width:${Math.min(100, wPct).toFixed(1)}%"></div></div>
        </div>`;
      })
      .join('');

function renderPortfolioDonut(items, totalUsd) {
  if (!items.length || !(totalUsd > 0)) return '';
  const colors = ['var(--accent)', 'var(--green)', 'var(--amber)', 'var(--red)', '#14B8A6', '#A855F7'];
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const segs = items.map((it, idx) => {
    const shareVal = it.usd / totalUsd;
    const len = shareVal * c;
    const seg = `<circle cx="56" cy="56" r="${r}" fill="none" stroke="${colors[idx % colors.length]}" stroke-width="15" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 56 56)"><title>${esc(it.symbol)}: ${(shareVal * 100).toFixed(1)}% (${money(it.usd)})</title></circle>`;
    offset += len;
    return { seg, symbol: it.symbol, sharePct: (shareVal * 100).toFixed(1), color: colors[idx % colors.length], logo: resolveGroupLogo(it.group) };
  });

  return `<div class="panel">
    <div class="panel-head"><div><span class="panel-kicker">ASSET ALLOCATION DONUT</span><p class="panel-sub">Manual weight distribution across positions</p></div></div>
    <div class="panel-body">
      <div class="portfolio-donut-wrap">
        <svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="Portfolio asset allocation donut">
          <circle cx="56" cy="56" r="${r}" fill="none" stroke="var(--panel-2)" stroke-width="15"/>
          ${segs.map((s) => s.seg).join('')}
          <text x="56" y="53" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="800" font-family="ui-monospace,monospace">${money(totalUsd)}</text>
          <text x="56" y="66" text-anchor="middle" fill="var(--text-muted)" font-size="8.5" font-weight="700" font-family="ui-monospace,monospace">TOTAL USD</text>
        </svg>
        <div style="display:grid;gap:6px;flex:1;min-width:130px">
          ${segs
            .map(
              (s) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px">
                <span class="asset-cell-wrap" style="gap:6px"><i style="width:9px;height:9px;border-radius:2px;background:${s.color};display:inline-block"></i>${logoBadge(s.logo, s.symbol)}<strong>${esc(s.symbol)}</strong></span>
                <span class="mono">${s.sharePct}%</span>
              </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  </div>`;
}

  container.innerHTML = `<div class="portfolio-grid">
    <div style="display:grid;gap:14px">
      ${addPanel}
      ${renderPortfolioDonut(model.items, model.totalUsd)}
      <div class="panel">
        <div class="panel-head"><div><span class="panel-kicker">SECTOR EXPOSURE</span><p class="panel-sub">Share of portfolio USD value</p></div></div>
        <div class="panel-body">${barRows(model.sectorUsd)}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><div><span class="panel-kicker">ISSUER EXPOSURE</span><p class="panel-sub">Attributed across linked CMC token issuers</p></div></div>
        <div class="panel-body">${barRows(model.issuerUsd)}</div>
      </div>
    </div>
    <div style="display:grid;gap:14px">
      <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));padding:0">
        ${kpiCard('Portfolio value', money(model.totalUsd), `${model.items.length} positions (${state.mode.toUpperCase()})`)}
        ${kpiCard('Weighted 24h move', model.volWeightedEst24h !== null ? `${model.volWeightedEst24h >= 0 ? '+' : ''}${model.volWeightedEst24h.toFixed(2)}%` : '—', 'Spot weighted by allocation')}
        ${kpiCard('Allocation HHI', num(model.allocationHhi, 3), 'Position concentration (separate from CMC vol HHI)')}
        ${kpiCard('Positions count', num(model.items.length), 'Manual local portfolio')}
      </div>
      <div class="panel table-scroll">
        <table>
          <thead><tr><th>Asset</th><th>Sector</th><th class="numeric">Price ($)</th><th class="numeric">Units</th><th class="numeric">Value ($)</th><th class="numeric">Weight</th><th class="numeric">24h %</th><th>Action</th></tr></thead>
          <tbody>
            ${model.items
              .map(
                (it) => `<tr>
                  <td><div class="asset-cell-wrap">${logoBadge(resolveGroupLogo(it.group), it.symbol, false, { sector: it.asset_type })}<button type="button" class="asset-name" data-open="${esc(it.rwa_id)}">${esc(it.symbol)}</button></div></td>
                  <td>${esc(TYPE_SHORT[it.asset_type] || it.asset_type)}</td>
                  <td class="numeric">${money(it.price, 4)}</td>
                  <td class="numeric">${it.units !== null ? num(it.units, 4) : '—'}</td>
                  <td class="numeric">${money(it.usd)}</td>
                  <td class="numeric">${(it.weight * 100).toFixed(1)}%</td>
                  <td class="numeric">${signedPct(it.pct24, 2)}</td>
                  <td><button type="button" class="text-button" data-port-remove="${esc(it.rwa_id)}">Remove ×</button></td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div class="panel">
        <div class="panel-head"><div><span class="panel-kicker">HISTORICAL SENSITIVITY &amp; STRESS SCENARIOS</span><p class="panel-sub">Deterministic sector stress approximations on current portfolio weights</p></div></div>
        <div class="panel-body">
          <div class="scenario-grid">
            ${model.scenarios
              .map((sc) => {
                const pctImpact = model.totalUsd > 0 ? (sc.deltaUsd / model.totalUsd) * 100 : 0;
                return `<div class="sub-card">
                  <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
                    <strong style="font-size:12px">${esc(sc.name)}</strong>
                    <span class="mono ${sc.deltaUsd >= 0 ? 'positive' : 'red-text'}">${sc.deltaUsd >= 0 ? '+' : ''}${money(sc.deltaUsd)} (${pctImpact >= 0 ? '+' : ''}${pctImpact.toFixed(2)}%)</span>
                  </div>
                  <p class="fine" style="margin:6px 0 0">${esc(sc.note)}</p>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

function buildStructuredIntelligence() {
  const cards = [];
  const analyzed = state.groups.filter((g) => g.parity_status);
  const moms = state.groups.filter((g) => known(g.percent_change_24h));

  if (moms.length) {
    const pos = moms.filter((g) => Number(g.percent_change_24h) > 0).length;
    const sorted = [...moms].sort((a, b) => b.percent_change_24h - a.percent_change_24h);
    const top = sorted[0];
    const bot = sorted.at(-1);
    cards.push({
      category: 'BREADTH & MOMENTUM',
      observation: `${Math.round((pos / moms.length) * 100)}% positive 24h breadth across ${moms.length} quoted groups; ${top.symbol} leads at ${Number(top.percent_change_24h).toFixed(2)}% while ${bot.symbol} trails at ${Number(bot.percent_change_24h).toFixed(2)}%.`,
      significance: pos / moms.length >= 0.65 ? 'Broad risk-on appetite across tokenized wrappers reduces single-name drift.' : 'Divergent sector flows highlight dispersion between Equities and Defensive RWAs.',
      evidence: `${pos}↑ / ${moms.length - pos}↓ · Lead vol ${money(top.tokenized_volume_24h)}`,
      timestamp: top.last_updated,
      rwa_id: top.rwa_id,
      symbol: top.symbol
    });
  }

  const qual = [...analyzed]
    .filter((g) => known(g.cross_token_spread_pct))
    .sort((a, b) => b.cross_token_spread_pct - a.cross_token_spread_pct)[0];
  const clus = [...analyzed]
    .filter((g) => !known(g.cross_token_spread_pct) && known(g.unverified_cluster_spread_pct))
    .sort((a, b) => b.unverified_cluster_spread_pct - a.unverified_cluster_spread_pct)[0];
  const spreadLeader = qual || clus;
  if (spreadLeader) {
    const sp = qual ? qual.cross_token_spread_pct : clus.unverified_cluster_spread_pct;
    cards.push({
      category: qual ? 'QUALIFIED PARITY SPREAD' : 'UNVERIFIED DIAGNOSTIC CLUSTER',
      observation: `${spreadLeader.symbol} shows ${pct(sp, 3)} ${qual ? 'unit-verified' : 'spot-cluster diagnostic'} dispersion across ${spreadLeader.representation_count || 1} wrappers.`,
      significance: qual
        ? (spreadLeader.symbol === 'GOLD'
          ? 'All compared wrappers share audited unit denominators (GOLD_UNITS).'
          : 'All compared wrappers share reviewed comparable unit denominators.')
        : 'Diagnostic cluster only — unreviewed wrapper units may distort divergence.',
      evidence: `${spreadLeader.parity_status} · 24h Vol ${money(spreadLeader.tokenized_volume_24h)}`,
      timestamp: spreadLeader.last_updated,
      rwa_id: spreadLeader.rwa_id,
      symbol: spreadLeader.symbol
    });
  }

  const liq = [...state.groups]
    .filter((g) => known(g.tokenized_market_cap) && g.tokenized_market_cap > 0 && known(g.tokenized_volume_24h) && g.tokenized_volume_24h > 0)
    .map((g) => ({ ...g, turnover: (g.tokenized_volume_24h / g.tokenized_market_cap) * 100 }))
    .sort((a, b) => b.turnover - a.turnover)[0];
  if (liq) {
    cards.push({
      category: 'LIQUIDITY & TURNOVER ANOMALY',
      observation: `${liq.symbol} trades at ${num(liq.turnover, 1)}% 24h volume/cap turnover (${money(liq.tokenized_volume_24h)} volume on ${money(liq.tokenized_market_cap)} cap).`,
      significance: 'Elevated turnover relative to float signals active arbitrageur or retail routing.',
      evidence: `${known(liq.num_market_pairs) ? `${liq.num_market_pairs} pairs` : 'Multi-venue flow'} · Cap ${money(liq.tokenized_market_cap)}`,
      timestamp: liq.last_updated,
      rwa_id: liq.rwa_id,
      symbol: liq.symbol
    });
  }

  const concentrated = [...analyzed]
    .filter((g) => known(g.hhi) && g.representation_count >= 2 && g.volume_coverage_pct >= 0.5)
    .sort((a, b) => b.hhi - a.hhi)[0];
  if (concentrated) {
    cards.push({
      category: 'ISSUER CONCENTRATION (HHI)',
      observation: `${concentrated.symbol} volume concentrates at HHI ${num(concentrated.hhi, 3)} (${share(concentrated.largest_issuer_share)} top issuer share).`,
      significance: 'High issuer HHI concentrates liquidity and redemption dependence in a single custodian.',
      evidence: `${concentrated.representation_count} wrappers · coverage ${share(concentrated.volume_coverage_pct)}`,
      timestamp: concentrated.last_updated,
      rwa_id: concentrated.rwa_id,
      symbol: concentrated.symbol
    });
  }

  const bSeries = state.benchmarks?.series || [];
  if (bSeries.length >= 2) {
    const win = state.benchmarks?.window_days || 14;
    const btc = bSeries.find((s) => s.key === 'BTC');
    const gold = bSeries.find((s) => s.key === 'GOLD');
    const corrRows = state.benchmarks?.correlation?.rows || [];
    const goldRow = corrRows.find((r) => r.key === 'GOLD');
    const btcIdx = (state.benchmarks?.correlation?.keys || []).indexOf('BTC');
    const rho = goldRow && btcIdx >= 0 ? goldRow.values[btcIdx] : null;
    const cnt = goldRow && btcIdx >= 0 ? goldRow.counts?.[btcIdx] : null;
    if (btc && gold) {
      cards.push({
        category: `${win}D CRYPTO HEDGE REGIME`,
        observation: `BTC (${btc.return_window_pct >= 0 ? '+' : ''}${btc.return_window_pct ?? btc.return_14d_pct}%) vs GOLD (${gold.return_window_pct >= 0 ? '+' : ''}${gold.return_window_pct ?? gold.return_14d_pct}%) with daily return correlation ρ = ${rho !== null ? rho.toFixed(2) : 'n/a'}.`,
        significance: rho !== null && Math.abs(rho) < 0.3 ? 'Low BTC correlation confirms tokenized commodities diversify native crypto beta.' : 'Positive co-movement indicates shared macro/dollar liquidity drivers.',
        evidence: `${cnt ? `${cnt} overlapping return days` : `${win}d window`} · GOLD vol ${num(gold.volatility_window_pct ?? gold.volatility_14d_pct, 2)}%`,
        timestamp: btc.dates?.at(-1),
        rwa_id: gold.rwa_id,
        symbol: gold.key
      });
    }
  }

  const sectorPerf = SECTORS.map((sec) => {
    const items = state.groups.filter((g) => g.asset_type === sec.key);
    const cap = items.reduce((s, g) => s + (Number(g.tokenized_market_cap) || 0), 0);
    const secMoms = items.map((g) => g.percent_change_24h).filter((v) => known(v)).map(Number);
    const avg = secMoms.length ? secMoms.reduce((a, b) => a + b, 0) / secMoms.length : null;
    const leader = items[0] || null;
    return { ...sec, count: items.length, cap, avg, leader };
  }).filter((s) => s.count > 0 && s.avg !== null);

  if (sectorPerf.length >= 2) {
    const byPerf = [...sectorPerf].sort((a, b) => b.avg - a.avg);
    const best = byPerf[0];
    const worst = byPerf.at(-1);
    cards.push({
      category: 'SECTOR ROTATION & FLOW',
      observation: `${best.label} leads equal-weighted 24h performance (${best.avg >= 0 ? '+' : ''}${best.avg.toFixed(2)}% across ${best.count} groups) vs ${worst.label} (${worst.avg >= 0 ? '+' : ''}${worst.avg.toFixed(2)}%).`,
      significance: `Compares mean 24h returns across quoted RWA asset classes; ${best.label} captures ${money(best.cap)} tokenized cap.`,
      evidence: `${best.leader?.symbol || best.label} lead · ${sectorPerf.length} active sectors`,
      timestamp: best.leader?.last_updated,
      rwa_id: best.leader?.rwa_id,
      symbol: best.leader?.symbol
    });
  }

  return cards;
}

const SCREENER_LENSES = [
  { id: 'ALL', label: 'All 7 Lenses', rule: 'Combined screeners with explicit qualification tags; unverified units never labeled confirmed arbitrage.' },
  { id: 'QUAL_SPREAD', label: '1. Qualified Spread', rule: 'Unit-verified wraps only (GOLD_UNITS) sorted by qualified spread % descending.' },
  { id: 'UNVERIFIED_SPREAD', label: '2. Diagnostic Dispersion', rule: 'Unreviewed units sorted by spot-cluster spread % (Diagnostic only — NOT confirmed arbitrage).' },
  { id: 'MOMENTUM', label: '3. Momentum 24h', rule: 'Absolute & signed 24h CMC return extremes sorted by |24h %|.' },
  { id: 'LIQUIDITY', label: '4. Liquidity Leaders', rule: 'Deepest 24h tokenized trading flow and CEX/DEX pair counts.' },
  { id: 'ISSUER_HHI', label: '5. Issuer HHI Risk', rule: 'Multi-wrapper RWAs (>= 2 tokens, >= 50% volume coverage) sorted by issuer concentration HHI.' },
  { id: 'MAD_ANOMALY', label: '6. Historical MAD', rule: 'Inspected / multi-capture anomalies or local median deviations from baseline spread.' },
  { id: 'EMERGING_GEM', label: '7. Emerging Liquid', rule: 'Market cap under $50M with >= $25K 24h flow sorted by Vol/Cap turnover ratio.' }
];

function buildScreenerRows() {
  const rows = [];
  for (const g of state.groups) {
    if (g.rwa_id == null) continue;
    const cap = known(g.tokenized_market_cap) ? Number(g.tokenized_market_cap) : null;
    const vol = known(g.tokenized_volume_24h) ? Number(g.tokenized_volume_24h) : null;
    const mom = known(g.percent_change_24h) ? Number(g.percent_change_24h) : null;
    const turnover = cap > 0 && vol > 0 ? (vol / cap) * 100 : null;
    const analysis = state.results.get(String(g.rwa_id));
    const coverage = `${g.eligible_representation_count ?? 0}/${g.representation_count ?? 1}`;
    const gLogo = resolveGroupLogo(g);

    if (known(g.cross_token_spread_pct) && Number(g.cross_token_spread_pct) > 0) {
      const sp = Number(g.cross_token_spread_pct);
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'QUAL_SPREAD',
        lens_label: 'Qualified Spread',
        scoreVal: sp,
        metricDisplay: `${pct(sp, 3)} qual`,
        rationale: `Unit-verified ${g.symbol === 'GOLD' ? 'GOLD_UNITS' : 'comparable'} parity divergence across ${coverage} eligible wrappers`,
        coverage,
        updated_at: g.last_updated
      });
    }
    if (!known(g.cross_token_spread_pct) && known(g.unverified_cluster_spread_pct) && Number(g.unverified_cluster_spread_pct) >= 0.15) {
      const sp = Number(g.unverified_cluster_spread_pct);
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'UNVERIFIED_SPREAD',
        lens_label: 'Diagnostic Dispersion',
        scoreVal: sp,
        metricDisplay: `~${pct(sp, 3)} clus`,
        rationale: `Diagnostic spot-cluster variance only (NOT confirmed arbitrage; review unit terms)`,
        coverage,
        updated_at: g.last_updated
      });
    }
    if (mom !== null && Math.abs(mom) >= 1.0) {
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'MOMENTUM',
        lens_label: mom >= 0 ? 'Momentum Leader' : 'Momentum Laggard',
        scoreVal: Math.abs(mom),
        metricDisplay: `${mom >= 0 ? '+' : ''}${mom.toFixed(2)}% 24h`,
        rationale: `${mom >= 0 ? 'Outperforming' : 'Pulling back'} over 24h at ${money(g.average_tokenized_price ?? g.reference_price)}`,
        coverage,
        updated_at: g.last_updated
      });
    }
    if (vol !== null && vol >= 500000) {
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'LIQUIDITY',
        lens_label: 'Liquidity Leader',
        scoreVal: vol,
        metricDisplay: `${money(vol)}${known(g.num_market_pairs) ? ` · ${g.num_market_pairs}p` : ''}`,
        rationale: `Deep 24h tokenized order flow${known(g.num_market_pairs) ? ` across ${g.num_market_pairs} market pairs` : ''}`,
        coverage,
        updated_at: g.last_updated
      });
    }
    if (known(g.hhi) && (g.representation_count || 0) >= 2 && Number(g.volume_coverage_pct || 0) >= 0.5 && Number(g.hhi) >= 0.45) {
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'ISSUER_HHI',
        lens_label: 'Issuer HHI',
        scoreVal: Number(g.hhi),
        metricDisplay: `HHI ${Number(g.hhi).toFixed(3)}`,
        rationale: `${share(g.largest_issuer_share)} flow routed through top issuer across ${g.representation_count} tokens`,
        coverage,
        updated_at: g.last_updated
      });
    }
    const anomalyCount = analysis?.anomalies?.count ?? g.anomaly_count ?? 0;
    const spEff = effectiveSpread(g);
    if (anomalyCount > 0 || (spEff !== null && spEff >= state.prefs.alert)) {
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'MAD_ANOMALY',
        lens_label: 'MAD / Threshold Anomaly',
        scoreVal: anomalyCount || spEff || 0,
        metricDisplay: anomalyCount ? `${anomalyCount} MAD flags` : `${pct(spEff, 2)} ≥ ${state.prefs.alert}%`,
        rationale: anomalyCount ? `Rolling median & MAD breakout detected across captured snapshots` : `Observed dispersion meets ≥ ${state.prefs.alert}% alert threshold`,
        coverage,
        updated_at: g.last_updated
      });
    }
    if (cap !== null && cap > 0 && cap < 50000000 && vol !== null && vol >= 25000) {
      rows.push({
        rwa_id: g.rwa_id,
        symbol: g.symbol,
        name: g.name,
        logo: gLogo,
        asset_type: g.asset_type,
        lens: 'EMERGING_GEM',
        lens_label: 'Emerging Liquid',
        scoreVal: turnover || 0,
        metricDisplay: `${num(turnover, 1)}% turn · ${money(cap)}`,
        rationale: `Sub-\$50M cap with active ${num(turnover, 1)}% daily cap turnover (${money(vol)} vol)`,
        coverage,
        updated_at: g.last_updated
      });
    }
  }
  return rows;
}

function renderScreenerWorkspace() {
  const allRows = buildScreenerRows();
  const lensInfo = SCREENER_LENSES.find((l) => l.id === state.screenerLens) || SCREENER_LENSES[0];
  const q = (state.screenerQuery || '').trim().toLowerCase();
  const filtered = allRows.filter((r) => {
    if (state.screenerLens !== 'ALL' && r.lens !== state.screenerLens) return false;
    if (q && !`${r.symbol} ${r.name} ${r.lens_label} ${r.rationale}`.toLowerCase().includes(q)) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (state.screenerSort === 'symbol') return a.symbol.localeCompare(b.symbol);
    if (state.screenerSort === 'lens') return a.lens.localeCompare(b.lens);
    return (b.scoreVal || 0) - (a.scoreVal || 0);
  });

  return `<div class="panel" style="margin-top:14px">
    <div class="panel-head">
      <div>
        <span class="panel-kicker">7-LENS RESEARCH SCREENER</span>
        <p class="panel-sub">${esc(lensInfo.rule)}</p>
      </div>
      <div class="heatmap-controls">
        <input id="screenerQuery" type="search" class="select-mini" placeholder="Filter screener…" value="${esc(state.screenerQuery)}" style="width:160px">
        <select id="screenerSort" class="select-mini" aria-label="Sort screener">
          <option value="metric" ${state.screenerSort === 'metric' ? 'selected' : ''}>Sort: Signal Strength</option>
          <option value="symbol" ${state.screenerSort === 'symbol' ? 'selected' : ''}>Sort: Symbol (A-Z)</option>
          <option value="lens" ${state.screenerSort === 'lens' ? 'selected' : ''}>Sort: Category</option>
        </select>
      </div>
    </div>
    <div class="panel-body">
      <div class="lens-pills" role="group" aria-label="Screener categories">
        ${SCREENER_LENSES.map((l) => `<button type="button" class="status-pill ${state.screenerLens === l.id ? 'active' : ''}" data-screener-lens="${esc(l.id)}">${esc(l.label)}</button>`).join('')}
      </div>
      ${
        filtered.length
          ? `<div class="table-scroll">
              <table class="screener-table">
                <thead><tr><th>Asset</th><th>Lens / Signal</th><th class="numeric">Key Metric</th><th>Why it qualifies</th><th>Coverage</th><th>Freshness</th></tr></thead>
                <tbody>
                  ${filtered
                    .slice(0, 60)
                    .map(
                      (r) => `<tr>
                        <td><div class="asset-cell-wrap">${logoBadge(r.logo || resolveGroupLogo(r), r.symbol, false, { sector: r.asset_type })}<button type="button" class="asset-name" data-open="${esc(r.rwa_id)}">${esc(r.symbol)}<small>${esc(TYPE_SHORT[r.asset_type] || 'RWA')}</small></button></div></td>
                        <td><span class="badge ${r.lens === 'QUAL_SPREAD' ? 'PASS' : r.lens === 'UNVERIFIED_SPREAD' || r.lens === 'ISSUER_HHI' ? 'WATCH' : 'outline'}">${esc(r.lens_label)}</span></td>
                        <td class="numeric"><strong>${esc(r.metricDisplay)}</strong></td>
                        <td style="white-space:normal;min-width:220px">${esc(r.rationale)}</td>
                        <td class="mono">${esc(r.coverage)}</td>
                        <td>${time(r.updated_at)}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : '<p class="fine" style="margin:8px 0 0">No assets match the selected lens and filter in the loaded catalog slice.</p>'
      }
    </div>
  </div>`;
}

function benchmarkLinesChart(series, winDays = 14) {
  if (!series?.length || !series[0]?.dates?.length) return '';
  const width = 760;
  const height = 220;
  const padL = 48;
  const padR = 64;
  const padY = 20;
  const allVals = series.flatMap((s) => s.normalized || []);
  const minV = Math.min(...allVals, 95);
  const maxV = Math.max(...allVals, 105);
  const span = Math.max(maxV - minV, 1);
  const n = Math.max(...series.map((s) => (s.dates || []).length));
  const x = (i) => padL + (i / Math.max(1, n - 1)) * (width - padL - padR);
  const y = (v) => padY + (1 - (v - minV) / span) * (height - padY * 2);
  const palette = ['var(--amber)', 'var(--accent)', 'var(--green)', '#38BDF8', 'var(--red)', '#A855F7'];

  const endPoints = series.map((s, idx) => {
    const vals = s.normalized || [];
    return {
      idx,
      key: s.key,
      vals,
      lastX: x(Math.max(0, vals.length - 1)),
      rawY: y(vals.at(-1) ?? 100),
      labelY: y(vals.at(-1) ?? 100),
      col: palette[idx % palette.length]
    };
  });
  // De-overlap right-edge series labels cleanly
  const sortedEnd = [...endPoints].sort((a, b) => a.labelY - b.labelY);
  for (let i = 1; i < sortedEnd.length; i++) {
    if (sortedEnd[i].labelY - sortedEnd[i - 1].labelY < 11) {
      sortedEnd[i].labelY = Math.min(height - padY, sortedEnd[i - 1].labelY + 11);
    }
  }

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${winDays}-day normalized RWA versus BTC and ETH comparison chart">
    ${[minV, 100, maxV]
      .map((val) => {
        const isBase = val === 100;
        const yy = y(val).toFixed(1);
        return `<line class="grid" x1="${padL}" x2="${width - padR}" y1="${yy}" y2="${yy}" ${isBase ? 'stroke="var(--text-muted)" stroke-dasharray="5 4" stroke-width="1.2"' : ''}/><text x="4" y="${(Number(yy) + 3).toFixed(1)}">${val.toFixed(1)}</text>`;
      })
      .join('')}
    ${endPoints
      .map(({ vals, lastX, rawY, labelY, col, key }) => {
        const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        return `<g>
          <polyline fill="none" stroke="${col}" stroke-width="2.2" points="${pts}" />
          <circle cx="${lastX.toFixed(1)}" cy="${rawY.toFixed(1)}" r="3.2" fill="${col}" stroke="var(--panel)" stroke-width="1.2"/>
          <text x="${(lastX + 6).toFixed(1)}" y="${(labelY + 3).toFixed(1)}" fill="${col}" font-size="9.5" font-weight="800" font-family="ui-monospace,monospace">${esc(key)}</text>
        </g>`;
      })
      .join('')}
  </svg>
  <div class="treemap-legend" style="margin-top:8px">
    ${series
      .map(
        (s, idx) => `<span class="legend-item"><i style="background:${palette[idx % palette.length]}"></i><strong>${esc(s.key)}</strong> ${(s.return_window_pct ?? s.return_14d_pct) >= 0 ? '+' : ''}${s.return_window_pct ?? s.return_14d_pct}% (${s.days_available || winDays}d) · vol ${num(s.volatility_window_pct ?? s.volatility_14d_pct, 2)}%</span>`
      )
      .join('')}
  </div>`;
}

function corrCellBg(val) {
  if (val === null || val === undefined) return 'var(--bg)';
  const a = Math.min(0.42, Math.abs(val) * 0.42);
  return val >= 0
    ? `color-mix(in srgb, var(--success) ${Math.round(a * 100)}%, var(--surface))`
    : `color-mix(in srgb, var(--danger) ${Math.round(a * 100)}%, var(--surface))`;
}

async function renderBenchmarks(force = false) {
  const el = $('#benchmarksContent');
  if (!el) return;
  const mode = state.mode;
  const win = state.benchWin || 14;
  const epoch = ++state.benchEpoch;
  for (const bBtn of $$('[data-benchwin]')) {
    bBtn.classList.toggle('active', Number(bBtn.dataset.benchwin) === win);
  }
  if (!state.benchmarks || state.benchmarks.mode !== mode || Number(state.benchmarks.window_days || 14) !== win || force) {
    el.innerHTML = `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(6)}</div>`;
    try {
      const nextB = await api(`/api/benchmarks?mode=${encodeURIComponent(mode)}&window=${win}${force ? '&force=1' : ''}`);
      if (epoch !== state.benchEpoch || mode !== state.mode) return;
      state.benchmarks = nextB;
    } catch (e) {
      if (epoch !== state.benchEpoch || mode !== state.mode) return;
      state.benchmarks = { available: false, window_days: win, reason: e.message };
    }
  }

  const b = state.benchmarks;
  const cards = buildStructuredIntelligence();
  const briefHtml = `<div class="intel-grid">
    ${cards
      .map((c) => {
        const gMatch = c.rwa_id ? state.groups.find((x) => String(x.rwa_id) === String(c.rwa_id)) : null;
        const tone = c.category.includes('DISLOC') || c.category.includes('HHI') ? 'amber' : c.category.includes('PARITY') ? 'green' : 'accent';
        return `<article class="intel-card" data-tone="${tone}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span class="asset-cell-wrap">${c.symbol ? logoBadge(resolveGroupLogo(gMatch), c.symbol, false, { sector: gMatch?.asset_type }) : ''}<span class="panel-kicker">${esc(c.category)}</span></span>
            <span class="badge outline">EVIDENCE-BACKED</span>
          </div>
          <h3>${esc(c.observation)}</h3>
          <p>${esc(c.significance)}</p>
          <div class="intel-meta">
            <span>Evidence: ${esc(c.evidence)} · ${time(c.timestamp)}</span>
            ${c.rwa_id ? `<button type="button" class="text-button" data-open="${esc(c.rwa_id)}">Inspect ${esc(c.symbol)} ↗</button>` : ''}
          </div>
        </article>`;
      })
      .join('')}
  </div>`;

  const corr = b?.correlation;
  const benchPanel = b?.available
    ? `<div class="panel" style="margin-bottom:14px">
        <div class="panel-head">
          <div>
            <span class="panel-kicker">RWA VS CRYPTO (BTC / ETH) ${win}-DAY BENCHMARK</span>
            <p class="panel-sub">Base 100 normalized daily closes from CoinMarketCap /v2/cryptocurrency/ohlcv/historical (cached 90d slice · zero refetch on window change)</p>
          </div>
          <span class="badge outline">${b.illustrative ? 'DEMO FIXTURE' : 'CMC LIVE'}</span>
        </div>
        <div class="panel-body">${benchmarkLinesChart(b.series, win)}</div>
      </div>
      ${
        corr?.keys?.length
          ? `<div class="panel">
              <div class="panel-head">
                <div>
                  <span class="panel-kicker">${win}-DAY DATE-ALIGNED PEARSON CORRELATION MATRIX</span>
                  <p class="panel-sub">Strict overlapping-date daily returns · sample count shown per pair · pairs with &lt; ${corr.min_samples || 4} days report Insufficient history</p>
                </div>
              </div>
              <div class="table-scroll">
                <table class="corr-table">
                  <thead><tr><th>Asset</th>${corr.keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead>
                  <tbody>
                    ${corr.rows
                      .map(
                        (r) => `<tr><th scope="row">${esc(r.key)}</th>${r.values
                          .map((v, colIdx) => {
                            const cnt = r.counts?.[colIdx];
                            const colSym = corr.keys[colIdx];
                            const label = v !== null
                              ? `${r.key} vs ${colSym}: ρ = ${v.toFixed(3)} across ${cnt ?? win} overlapping return days`
                              : `${r.key} vs ${colSym}: Insufficient overlapping history (${cnt ?? 0} days)`;
                            return `<td class="corr-cell" tabindex="0" title="${esc(label)}" aria-label="${esc(label)}" style="background:${corrCellBg(v)}">${v !== null ? v.toFixed(2) : 'Insuff.'}<span>${cnt !== undefined ? `n=${cnt}d` : ''}</span></td>`;
                          })
                          .join('')}</tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : ''
      }`
    : `<div class="notice">${esc(b?.reason || `${win}-day BTC/ETH benchmark unavailable in Replay mode. Switch to Live or Demo.`)}</div>`;

  el.innerHTML = `${briefHtml}${benchPanel}${renderScreenerWorkspace()}`;
}

function evaluateWatchTriggers(id, analysis, group) {
  const r = state.watchRules[id] || {};
  const px = analysis?.metrics?.cmc_aggregate_price ?? group?.average_tokenized_price ?? group?.reference_price;
  const vol = analysis?.metrics?.total_volume_24h ?? group?.tokenized_volume_24h;
  const sp = analysis?.metrics?.cross_token_spread_pct ?? group?.cross_token_spread_pct;
  const triggers = [];

  if (known(r.above) && Number(r.above) > 0 && known(px) && Number(px) >= Number(r.above)) {
    triggers.push(`Price ${money(px, 2)} ≥ ${money(r.above, 2)} ceiling`);
  }
  if (known(r.below) && Number(r.below) > 0 && known(px) && Number(px) <= Number(r.below)) {
    triggers.push(`Price ${money(px, 2)} ≤ ${money(r.below, 2)} floor`);
  }
  if (known(r.minVol) && Number(r.minVol) > 0 && known(vol) && Number(vol) < Number(r.minVol)) {
    triggers.push(`24h Vol ${money(vol)} < ${money(r.minVol)} floor`);
  }
  if (known(sp) && Number(sp) >= policy(id).alert) {
    triggers.push(`Spread ${pct(sp, 3)} ≥ ${policy(id).alert}% threshold`);
  }
  return triggers;
}

function renderMonitor() {
  if (!state.watch.size) {
    $('#monitorContent').innerHTML = empty('Keep a closer eye on key assets', 'Star assets in the Universe Table or Asset Passport to track price ceilings/floors, volume floors, cooldowns, and threshold transitions.');
    return;
  }
  const rows = [...state.watch].map((id) => ({
    id,
    a: state.results.get(id),
    g: state.groups.find((g) => String(g.rwa_id) === id)
  }));

  $('#monitorContent').innerHTML = `<div class="notice"><strong>Browser-Tab Alert Scope:</strong> ${state.watch.size} saved asset(s) evaluate locally against shared CMC snapshots while this browser tab is open (respects cooldown windows; closed-tab continuous alerts require server capture jobs).</div>
    <div class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));padding:0;margin-bottom:12px">
      ${kpiCard('Saved assets', num(rows.length), 'Separated per source mode')}
      ${kpiCard('Active triggers', num(rows.filter((r) => evaluateWatchTriggers(r.id, r.a, r.g).length > 0).length), 'Current vs configured threshold')}
      ${kpiCard('Checked in session', num(rows.filter((r) => r.a).length), 'Current browser session')}
      ${kpiCard('Unacked events', num(state.events.filter((e) => !state.ack.has(e.id)).length), 'Evidence transition ledger')}
    </div>
    <div class="panel table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Asset</th>
            <th scope="col">Status · Current vs Threshold</th>
            <th scope="col">Price · Vol · Spread</th>
            <th scope="col">Price ≥ ($)</th>
            <th scope="col">Price ≤ ($)</th>
            <th scope="col">Vol Floor ($)</th>
            <th scope="col">Cooldown (m)</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(({ id, a, g }) => {
              const px = a?.metrics?.cmc_aggregate_price ?? g?.average_tokenized_price ?? g?.reference_price;
              const vol = a?.metrics?.total_volume_24h ?? g?.tokenized_volume_24h;
              const sp = a?.metrics?.cross_token_spread_pct ?? g?.cross_token_spread_pct;
              const wr = state.watchRules[id] || {};
              const triggers = evaluateWatchTriggers(id, a, g);
              return `<tr>
                <td><div class="asset-cell-wrap">${logoBadge(resolveGroupLogo(g), a?.identity.symbol || g?.symbol || `R${id}`, false, { sector: a?.identity.asset_type || g?.asset_type })}<button type="button" class="asset-name" data-open="${esc(id)}">${esc(a?.identity.symbol || g?.symbol || `RWA ${id}`)}</button></div></td>
                <td style="white-space:normal;min-width:190px">
                  ${badge(a?.status || g?.parity_status || 'NOT_CHECKED')}
                  ${triggers.length ? triggers.map((tr) => `<div class="sub-metric" style="color:var(--danger);font-weight:700">⚡ ${esc(tr)}</div>`).join('') : '<div class="sub-metric">No active rule trigger</div>'}
                </td>
                <td class="mono">${money(px)} · ${money(vol)}<span class="sub-metric">Spread: ${pct(sp, 3)} (${policy(id).watch}%/${policy(id).alert}%)</span></td>
                <td><input class="select-mini" type="number" step="0.01" min="0" placeholder="Above $" data-watch-rule="above" data-watch-id="${esc(id)}" value="${esc(wr.above ?? '')}" style="width:82px"></td>
                <td><input class="select-mini" type="number" step="0.01" min="0" placeholder="Below $" data-watch-rule="below" data-watch-id="${esc(id)}" value="${esc(wr.below ?? '')}" style="width:82px"></td>
                <td><input class="select-mini" type="number" step="1000" min="0" placeholder="Min Vol" data-watch-rule="minVol" data-watch-id="${esc(id)}" value="${esc(wr.minVol ?? '')}" style="width:90px"></td>
                <td><input class="select-mini" type="number" step="1" min="1" max="1440" data-watch-rule="cooldownMin" data-watch-id="${esc(id)}" value="${esc(wr.cooldownMin ?? 15)}" style="width:62px"></td>
                <td><button type="button" class="text-button" data-pin="${esc(id)}">Remove ×</button></td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="panel" style="margin-top:14px">
      <div class="panel-head">
        <div>
          <span class="panel-kicker">EVIDENCE &amp; RULE TRANSITIONS</span>
          <p class="panel-sub">Cooldown-gated alert triggers and deterministic server capture state changes.</p>
        </div>
        <button type="button" class="btn small" data-action="notifications">Enable notifications</button>
      </div>
      <div class="panel-body">${eventList(state.events)}</div>
    </div>`;
}

async function checkWatch() {
  if (!state.watch.size) return;
  const mode = state.mode;
  const button = $('#checkWatchBtn');
  if (button?.disabled) return;
  if (button) {
    button.disabled = true;
    button.textContent = 'Checking…';
  }
  const seen = new Set(read(localKey('seen'), []));
  const errors = [];
  const events = [];
  const ruleTriggers = [];
  const now = Date.now();

  try {
    for (const id of state.watch) {
      try {
        const d = await api(`/api/analyze?${query({ rwa_id: id }, id)}`);
        const h = await api(`/api/snapshots?${query({ rwa_id: id }, id)}`);
        if (mode !== state.mode) return;
        state.results.set(id, d.analysis);
        events.push(...h.events.map((e) => ({ ...e, symbol: d.analysis.identity.symbol })));
        const trigs = evaluateWatchTriggers(id, d.analysis, state.groups.find((g) => String(g.rwa_id) === id));
        if (trigs.length) {
          const wr = state.watchRules[id] || { cooldownMin: 15, lastAlertAt: 0 };
          const cdMs = (Number(wr.cooldownMin) || 15) * 60000;
          if (now - (wr.lastAlertAt || 0) >= cdMs) {
            ruleTriggers.push({ symbol: d.analysis.identity.symbol, rwa_id: id, reasons: trigs });
            state.watchRules[id] = { ...wr, lastAlertAt: now };
            save(localKey('watchRules'), state.watchRules);
            events.push({
              id: `rule-${mode}-${id}-${Math.floor(now / 60000)}`,
              type: 'ALERT_ENTERED',
              symbol: d.analysis.identity.symbol,
              observed_at: new Date(now).toISOString(),
              spread_pct: d.analysis.metrics?.cross_token_spread_pct ?? null,
              message: trigs.join('; '),
              summary: `${d.analysis.identity.symbol}: ${trigs.join('; ')}`
            });
          }
        }
      } catch (e) {
        errors.push(e.message);
      }
    }
    state.events = [...new Map(events.map((e) => [e.id, e])).values()].sort(
      (a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at)
    );
    const fresh = state.events.filter((e) => !seen.has(e.id) && e.type === 'ALERT_ENTERED');
    for (const e of state.events) seen.add(e.id);
    save(localKey('seen'), [...seen].slice(-1000));
    if ((fresh.length || ruleTriggers.length) && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('RWA Parity Alert Triggered', {
        body: ruleTriggers.length ? `${ruleTriggers[0].symbol}: ${ruleTriggers[0].reasons[0]}` : `${fresh.length} newly observed alert event(s).`
      });
    }
    renderMonitor();
    if (errors.length) error(`${errors.length} asset check(s) failed: ${errors[0]}`);
    else toast(ruleTriggers.length ? `Alert triggered: ${ruleTriggers.map((t) => t.symbol).join(', ')}` : 'Watchlist checked.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Check saved assets ↻';
    }
  }
}

function renderIssuersView() {
  const host = $('#issuerContent');
  if (!host) return;
  const cached = state.issuersCache[state.mode];
  if (!cached) return;
  const all = cached.issuers || [];
  const q = (state.issuerQuery || '').trim().toLowerCase();
  const sort = state.issuerSort || 'tokens';

  const filtered = all.filter((i) => {
    const name = String(i.name || i.issuer_name || '').toLowerCase();
    const idStr = String(i.issuer_id || i.id || '').toLowerCase();
    if (q && !name.includes(q) && !idStr.includes(q)) return false;
    if (sort === 'website' && !i.website) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (sort === 'name') {
      return String(a.name || a.issuer_name || '').localeCompare(String(b.name || b.issuer_name || ''));
    }
    return (Number(b.num_tokens ?? b.token_count) || 0) - (Number(a.num_tokens ?? a.token_count) || 0);
  });

  host.innerHTML = `<div class="notice">${all.length} issuer records cached for ${esc(state.mode.toUpperCase())}. Linked token counts reflect provider directory mappings, not custody audits.</div>
    <div class="issuer-toolbar">
      <label class="search-box" style="max-width:300px;height:30px">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <span class="sr-only">Filter issuers</span>
        <input id="issuerSearchInput" type="search" placeholder="Filter issuers by name or ID…" value="${esc(state.issuerQuery)}">
      </label>
      <div class="heatmap-controls">
        <span class="fine">${filtered.length} of ${all.length} issuers</span>
        <select id="issuerSortSelect" class="select-mini" aria-label="Sort issuers">
          <option value="tokens" ${sort === 'tokens' ? 'selected' : ''}>Sort: Token Count</option>
          <option value="name" ${sort === 'name' ? 'selected' : ''}>Sort: Name (A-Z)</option>
          <option value="website" ${sort === 'website' ? 'selected' : ''}>Filter: Official URL Only</option>
        </select>
      </div>
    </div>
    ${
      filtered.length
        ? `<div class="issuer-grid">
            ${filtered
              .map(
                (i) => `<article class="issuer-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px">
                    <div class="asset-cell-wrap">
                      ${logoBadge(i.logo, i.name || i.issuer_name)}
                      <strong style="font-size:14px">${esc(i.name || i.issuer_name)}</strong>
                    </div>
                    <span class="badge outline">${num(i.num_tokens ?? i.token_count)} tokens</span>
                  </div>
                  <p class="hash" style="margin:4px 0 6px">${esc(i.issuer_id || i.id)}</p>
                  ${i.website ? `<div><a class="issuer-link" href="${safeUrl(i.website)}" target="_blank" rel="noopener noreferrer">Official site ↗</a></div>` : ''}
                  <button type="button" class="text-button" data-issuer="${esc(i.issuer_id || i.id)}">Inspect issuer &amp; linked assets ↗</button>
                </article>`
              )
              .join('')}
          </div>`
        : '<div class="empty">No issuers match the active filter. Clear search or switch mode.</div>'
    }`;
}

async function loadIssuers(force = false) {
  const mode = state.mode;
  const epoch = ++state.issuerEpoch;
  if (!force && state.issuersCache[mode]) {
    renderIssuersView();
    return;
  }
  $('#issuerContent').innerHTML = `<div class="panel-body">${'<div class="skeleton-line"></div>'.repeat(5)}</div>`;
  try {
    const data = await api(`/api/issuers?${query(force ? { force: '1' } : {})}`);
    if (epoch !== state.issuerEpoch || mode !== state.mode) return;
    const issuers = Array.isArray(data.issuers) ? data.issuers : Object.values(data.issuers || {});
    state.issuersCache[mode] = { issuers, at: Date.now() };
    renderIssuersView();
  } catch (e) {
    if (epoch !== state.issuerEpoch || mode !== state.mode) return;
    $('#issuerContent').innerHTML = `<div class="empty">
      <p style="margin:0 0 8px;font-weight:700">Issuer directory unavailable</p>
      <p class="fine" style="margin:0 0 12px">${esc(e.message)}</p>
      <button type="button" class="btn small primary" data-action="retry-issuers">Retry Issuers ↻</button>
    </div>`;
  }
}

function dlRows(rows) {
  return `<dl class="data-list">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

async function renderSystem(check = false) {
  try {
    state.status = await api('/api/status');
    if (check && state.status.cmc_configured) {
      try {
        const data = await api('/api/account');
        state.quota = data.account;
        state.status.quota = data;
      } catch (e) {
        toast(e.message);
      }
    }
    const s = state.status;
    const q = state.quota || s.quota.account;
    const pctUsed = q?.effective_limit
      ? Math.max(0, Math.min(100, (1 - q.effective_credits_left / q.effective_limit) * 100))
      : 0;
    const pctLeft = q?.effective_limit ? Math.max(0, Math.min(100, 100 - pctUsed)) : null;
    const epEntries = Object.entries(s.quota.endpoints || {});

    $('#systemContent').innerHTML = `<div class="system-grid">
      <div class="panel system-card">
        <h3 style="margin:0 0 6px">Actual account allowance</h3>
        <p class="fine" style="margin:0 0 8px">Checked ${time(q?.checked_at)} via <code>/v1/key/info</code> (0 credits).</p>
        ${dlRows([
          ['Account monthly limit', num(q?.monthly_limit)],
          ['Account credits used', num(q?.monthly_used)],
          ['Subkey monthly cap', num(q?.key_limit)],
          ['Subkey credits used', num(q?.key_used)],
          ['Effective credits remaining', pctLeft !== null ? `${num(q?.effective_credits_left)} (${pctLeft.toFixed(1)}%)` : num(q?.effective_credits_left)],
          ['Provider reset', time(q?.reset_at)]
        ])}
        <div class="progress"><span style="width:${pctUsed}%"></span></div>
      </div>

      <div class="panel system-card">
        <h3 style="margin:0 0 6px">Application safeguards &amp; SWR</h3>
        ${dlRows([
          ['Daily app credit ceiling', num(s.quota.daily_budget)],
          ['Credits recorded today', num(s.quota.credits_today)],
          ['Upstream requests (process)', num(s.quota.session.requests)],
          ['Cache / SWR hits (process)', `${num(s.quota.session.cache_hits)} (${num(s.quota.session.stale_hits || 0)} SWR)`],
          ['Quotes / DEX / Macro TTL', '3m SWR 10m / 10m SWR 30m / 5m SWR 15m'],
          ['Catalog / Info / OHLCV TTL', '1h SWR 6h / 24h SWR 48h / 1-4h'],
          ['Manual refresh cooldown', `${Math.round((s.quota.force_cooldown_ms || 20000) / 1000)}s per key`],
          ['Snapshot worker', s.worker_enabled ? 'Every 15 minutes' : 'Disabled for this preview']
        ])}
        <p class="fine" style="margin:12px 0 0">Single-flight deduplicated with stale-while-revalidate. Live failures never substitute demo fixtures.</p>
      </div>

      <div class="panel system-card">
        <h3 style="margin:0 0 6px">Retained evidence</h3>
        ${dlRows([
          ['Retained captures', num(s.storage.capture_count)],
          ['Worker last success', time(s.storage.worker.last_success)],
          ['Worker error', s.storage.worker.error || 'None reported'],
          ['Storage error', s.storage.error || 'None reported']
        ])}
        <p class="fine" style="margin:12px 0">${esc(s.storage.retention)}. ${esc(s.storage.durability)}.</p>
        <button type="button" class="btn small" data-action="captures">Browse captured responses →</button>
      </div>

      <div class="panel system-card">
        <h3 style="margin:0 0 6px">Endpoint availability &amp; Python 3.13 CLI</h3>
        ${
          Object.entries(s.quota.capabilities).length
            ? dlRows(Object.entries(s.quota.capabilities).map(([ep, c]) => [ep.replace('/v5/real-world-assets/', 'RWA '), c.state]))
            : '<p class="fine">No live endpoint checked in this process yet.</p>'
        }
        <p class="fine" style="margin:12px 0">Receipts verify identically in Node.js and Python 3.13 (<code>python/cmc_research_cli.py</code>).</p>
        <button type="button" class="text-button" data-action="methodology">Read the methodology ↗</button>
      </div>
    </div>
    <div class="panel" style="margin-top:16px">
      <div class="panel-head">
        <div>
          <span class="panel-kicker">PER-ENDPOINT CREDIT &amp; CACHE TELEMETRY</span>
          <p class="panel-sub">Observed upstream CoinMarketCap calls, returned credit counts, SWR hits, and TTLs in this server process</p>
        </div>
      </div>
      ${
        epEntries.length
          ? `<div class="table-scroll"><table>
              <thead><tr><th>Endpoint</th><th>Calls</th><th>Credits</th><th>Cache</th><th>SWR</th><th>Fails</th><th>Last Credit</th><th>TTL</th><th>Last OK</th></tr></thead>
              <tbody>${epEntries
                .map(
                  ([ep, st]) => `<tr>
                    <td><code>${esc(ep)}</code></td>
                    <td class="num">${num(st.requests)}</td>
                    <td class="num">${num(st.credits)}</td>
                    <td class="num">${num(st.cache_hits)}</td>
                    <td class="num">${num(st.stale_hits)}</td>
                    <td class="num">${num(st.failures)}</td>
                    <td class="num">${num(st.last_credit_count)}</td>
                    <td class="num">${st.ttl_ms ? `${Math.round(st.ttl_ms / 1000)}s` : '—'}</td>
                    <td>${time(st.last_ok_at)}</td>
                  </tr>`
                )
                .join('')}</tbody>
            </table></div>`
          : '<div class="panel-body"><p class="fine" style="margin:0">Switch to Live mode to observe per-endpoint upstream CMC credit telemetry.</p></div>'
      }
    </div>`;
  } catch (e) {
    $('#systemContent').innerHTML = empty('Service status unavailable', e.message);
  }
}

function download(name, content, type) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportReceipt(brief = false) {
  const a = state.analysis;
  if (!a) return;
  try {
    const r = await api(`/api/receipt?receipt_id=${encodeURIComponent(a.receipt_id)}`);
    if (brief) {
      const lines = [
        `# ${a.identity.symbol} — RWA Parity research passport`,
        `Source: ${a.mode}`,
        `Observed: ${a.source_observed_at || 'not supplied'}`,
        `Analyzed: ${a.computed_at}`,
        `Status: ${a.status_label}`,
        `Qualified spread: ${pct(a.metrics.cross_token_spread_pct, 3)}`,
        `Diagnostic cluster spread: ${pct(a.metrics.unverified_cluster_spread_pct, 3)}`,
        `Eligible wrappers: ${a.metrics.eligible_representation_count}/${a.metrics.representation_count}`,
        `Thresholds: watch ${a.thresholds.watch_pct}% / alert ${a.thresholds.alert_pct}%`,
        '',
        ...a.evidence.reasons.map((x) => `- ${x}`),
        '',
        '## Sources',
        ...r.payload.sources.map((s) => `- GET ${s.endpoint} ${JSON.stringify(s.params)}; captured ${s.retrieved_at}; raw SHA-256 ${s.response_sha256}`),
        '',
        '## Limits',
        ...a.limitations.map((x) => `- ${x}`),
        '',
        `JSON receipt hash: ${r.receipt_hash}`,
        'Verify with: npm run verify-receipt -- <file> OR python python/cmc_research_cli.py verify-receipt <file>'
      ];
      download(`parity-${a.mode}-${a.identity.rwa_id}.md`, lines.join('\n'), 'text/markdown');
    } else {
      download(`parity-${a.mode}-${a.identity.rwa_id}.json`, JSON.stringify(r, null, 2), 'application/json');
    }
    toast('Exported exact displayed observation.');
  } catch (e) {
    error(e.message);
  }
}

function showHelp(title, html) {
  $('#helpHeading').textContent = title;
  $('#helpContent').innerHTML = html;
  $('#helpDialog').showModal();
}

function methodology() {
  showHelp(
    'Evidence Before Conclusions',
    `<p>RWA Parity groups tokens by CoinMarketCap RWA identity, qualifies unit comparability, checks DEX pool liquidity, and emits SHA-256 receipts.</p>
    <h3>1. Unit &amp; Role Separation</h3>
    <p>Qualified spreads include only formally verified denominators (Gold PAXG/XAUt/XAUM). Other RWA classes expose a separate diagnostic spot-cluster spread isolating derivatives and denomination outliers.</p>
    <h3>2. Time Alignment &amp; On-Chain Depth</h3>
    <p>Qualified comparisons require positive USD quotes, age ≤ 15 minutes, and inter-wrapper skew ≤ 5 minutes. Live mode resolves contracts via <code>/v2/cryptocurrency/info</code> and pool depth via <code>/v4/dex/spot-pairs/latest</code>.</p>
    <h3>3. Cross-Runtime Verification</h3>
    <p>Every JSON passport includes canonical V8-compatible SHA-256 hashes verifiable in both Node.js and Python 3.13.</p>`
  );
}

async function switchSource(mode, { autoSelect = true } = {}) {
  state.mode = mode;
  save('parity.v2.source', mode);
  state.loadEpoch++;
  state.detailEpoch++;
  state.groups = [];
  state.analysis = null;
  state.history = null;
  state.enrichment = null;
  state.meta = {};
  state.selected = null;
  state.scanning = false;
  restoreSource();
  sourceNotice();
  if ($('#searchInput')) $('#searchInput').value = '';
  if ($('#typeFilter')) $('#typeFilter').value = '';
  if ($('#statusFilter')) $('#statusFilter').value = '';
  renderDetail();
  renderCenterChart();
  await view('explore');
  loadMacro();
  await loadCatalog(false, { autoSelect });
}

async function refresh(force = false) {
  error('');
  if (state.view === 'benchmarks') await renderBenchmarks(force);
  else if (state.view === 'monitor') await checkWatch();
  else if (state.view === 'issuers') await loadIssuers();
  else if (state.view === 'system') await renderSystem(true);
  else {
    state.results.clear();
    const keepSelected = state.selected;
    loadMacro();
    await loadCatalog(false, { autoSelect: !keepSelected, force });
    if (keepSelected) await selectAsset(keepSelected, undefined, { keepView: true });
    if (state.view === 'compare') await renderCompare();
  }
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadUniverseCsv() {
  const headers = ['mode', 'generated_at', 'methodology', 'rwa_id', 'symbol', 'name', 'asset_type', 'price_usd', 'change_24h_pct', 'market_cap_usd', 'volume_24h_usd', 'qualified_spread_pct', 'cluster_spread_pct', 'parity_status', 'wrappers', 'venue'];
  const stamp = new Date().toISOString();
  const lines = [headers.join(',')];
  for (const g of state.groups) {
    lines.push(
      [
        state.mode,
        stamp,
        'UNIT_QUALIFIED_V2',
        g.rwa_id,
        g.symbol,
        g.name,
        g.asset_type,
        g.average_tokenized_price ?? g.reference_price ?? '',
        g.percent_change_24h ?? '',
        g.tokenized_market_cap ?? '',
        g.tokenized_volume_24h ?? '',
        g.cross_token_spread_pct ?? '',
        g.unverified_cluster_spread_pct ?? '',
        g.parity_status || 'NOT_CHECKED',
        g.representation_count ?? '',
        g.tradfi_market || ''
      ]
        .map(csvCell)
        .join(',')
    );
  }
  download(`rwa-parity-${state.mode}-${stamp.slice(0, 10)}.csv`, lines.join('\n'), 'text/csv');
  toast(`Exported ${state.groups.length} groups to CSV.`);
}

function downloadScreenerCsv() {
  const rows = buildScreenerRows();
  if (!rows.length) return toast('No screener matches to export.');
  const stamp = new Date().toISOString();
  const lines = [['mode', 'generated_at', 'rwa_id', 'symbol', 'sector', 'lens', 'metric', 'rationale', 'coverage', 'observed_at'].map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([state.mode, stamp, r.rwa_id, r.symbol, r.asset_type, r.lens_label, r.metricDisplay, r.rationale, r.coverage, r.updated_at || ''].map(csvCell).join(','));
  }
  download(`rwa-screener-${state.mode}-${stamp.slice(0, 10)}.csv`, lines.join('\n'), 'text/csv');
  toast(`Exported ${rows.length} screener signals.`);
}

async function downloadCompareCsv() {
  const stamp = new Date().toISOString();
  if (state.compareMode === 'wrappers' && state.wrapperTargetId) {
    const a = await analysisFor(state.wrapperTargetId);
    const lines = [['mode', 'generated_at', 'rwa_id', 'underlying', 'token_symbol', 'issuer', 'unit_role', 'price_usd', 'volume_24h_usd'].map(csvCell).join(',')];
    for (const r of a.group?.representations || []) {
      lines.push([state.mode, stamp, a.identity.rwa_id, a.identity.symbol, r.symbol, r.issuer_name, r.eligible ? 'QUALIFIED' : r.cluster_role || 'UNREVIEWED', r.price ?? '', r.volume_24h ?? ''].map(csvCell).join(','));
    }
    download(`rwa-wrappers-${a.identity.symbol}-${state.mode}.csv`, lines.join('\n'), 'text/csv');
    toast(`Exported ${a.identity.symbol} wrappers CSV.`);
    return;
  }
  if (!state.compare.size) return toast('Select assets to compare first.');
  const lines = [['mode', 'generated_at', 'rwa_id', 'symbol', 'price_usd', 'qualified_spread_pct', 'cluster_spread_pct', 'status', 'market_cap_usd', 'volume_24h_usd', 'issuer_hhi', 'completeness_score'].map(csvCell).join(',')];
  for (const id of state.compare) {
    const a = await analysisFor(id);
    lines.push([state.mode, stamp, a.identity.rwa_id, a.identity.symbol, a.metrics.cmc_aggregate_price ?? '', a.metrics.cross_token_spread_pct ?? '', a.metrics.unverified_cluster_spread_pct ?? '', a.status, a.metrics.total_market_cap ?? '', a.metrics.total_volume_24h ?? '', a.metrics.hhi ?? '', a.monitoring_score?.score ?? ''].map(csvCell).join(','));
  }
  download(`rwa-compare-${state.mode}.csv`, lines.join('\n'), 'text/csv');
  toast('Exported comparison CSV.');
}

function downloadPortfolioCsv() {
  const model = portfolioModel();
  if (!model.items.length) return toast('Add portfolio positions before exporting.');
  const stamp = new Date().toISOString();
  const lines = [['mode', 'generated_at', 'allocation_hhi', 'rwa_id', 'symbol', 'sector', 'basis', 'price_usd', 'units', 'value_usd', 'weight_pct', 'change_24h_pct'].map(csvCell).join(',')];
  for (const it of model.items) {
    lines.push([state.mode, stamp, model.allocationHhi?.toFixed(4) ?? '', it.rwa_id, it.symbol, it.asset_type, it.basis, it.price ?? '', it.units ?? '', it.usd.toFixed(2), (it.weight * 100).toFixed(2), it.pct24 ?? ''].map(csvCell).join(','));
  }
  download(`rwa-portfolio-${state.mode}-${stamp.slice(0, 10)}.csv`, lines.join('\n'), 'text/csv');
  toast('Exported portfolio exposure CSV.');
}

function downloadCorrelationCsv() {
  const corr = state.benchmarks?.correlation;
  if (!corr?.keys?.length) return toast('Load Screener & BTC Matrix first.');
  const stamp = new Date().toISOString();
  const win = state.benchmarks?.window_days || 14;
  const lines = [['Mode', 'WindowDays', 'Timestamp', 'Asset', ...corr.keys, ...corr.keys.map((k) => `${k}_n_days`)].map(csvCell).join(',')];
  for (const r of corr.rows) {
    lines.push([state.mode, win, stamp, r.key, ...r.values.map((v) => (v !== null ? v.toFixed(3) : '')), ...(r.counts || []).map((c) => c ?? '')].map(csvCell).join(','));
  }
  download(`rwa-btc-correlation-${win}d-${state.mode}.csv`, lines.join('\n'), 'text/csv');
  toast(`Exported ${win}d correlation matrix CSV.`);
}

// Accessible validation bridge (:user-invalid <-> aria-invalid)
function syncAriaInvalid(event) {
  const el = event.target;
  if (!el.matches?.('input, textarea, select')) return;
  if (el.matches(':user-invalid')) el.setAttribute('aria-invalid', 'true');
  else el.removeAttribute('aria-invalid');
}

document.addEventListener('blur', syncAriaInvalid, true);
document.addEventListener('focus', syncAriaInvalid, true);
document.addEventListener('input', (event) => {
  if (event.target.matches?.('input, textarea, select') && event.target.getAttribute('aria-invalid') === 'true') {
    syncAriaInvalid(event);
  }
});

// Fallback backdrop light-dismiss for browsers lacking <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  for (const dialog of [$('#settingsDialog'), $('#helpDialog')]) {
    dialog?.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }
}

document.addEventListener('click', async (event) => {
  const pill = event.target.closest('.status-pill[data-status-pill]');
  if (pill) {
    $('#statusFilter').value = pill.dataset.statusPill;
    renderCatalog();
    return;
  }

  const button = event.target.closest('button, a[data-view], .bubble-node[data-open]');
  if (!button || button.disabled) return;
  try {
    if (button.dataset.heatview) {
      state.heatView = button.dataset.heatview;
      renderTreemap(visibleCatalog());
      return;
    }
    if (button.dataset.heatmode) {
      state.heatMode = button.dataset.heatmode;
      renderCatalog();
      return;
    }
    if (button.id === 'heatGroupBtn') {
      state.heatGroup = !state.heatGroup;
      renderCatalog();
      return;
    }
    if (button.id === 'heatFullBtn') {
      state.heatFull = !state.heatFull;
      renderTreemap(visibleCatalog());
      return;
    }
    if (button.dataset.benchwin) {
      state.benchWin = Number(button.dataset.benchwin) || 14;
      await renderBenchmarks();
      return;
    }
    if (button.dataset.comparemode) {
      state.compareMode = button.dataset.comparemode;
      await renderCompare();
      return;
    }
    if (button.dataset.screenerLens) {
      state.screenerLens = button.dataset.screenerLens;
      await renderBenchmarks();
      return;
    }
    if (button.id === 'portfolioPresetBtn') {
      const picks = [];
      for (const g of state.groups.filter((x) => x.rwa_id != null)) {
        if (!picks.some((p) => p.asset_type === g.asset_type) && picks.length < 4) picks.push(g);
      }
      if (!picks.length) return toast('Load catalog assets first.');
      state.portfolio = picks.map((g, idx) => ({
        rwa_id: String(g.rwa_id),
        symbol: g.symbol,
        name: g.name,
        asset_type: g.asset_type,
        basis: 'usd',
        amount: idx === 0 ? 15000 : 10000
      }));
      save(localKey('portfolio'), state.portfolio);
      updateCounts();
      renderPortfolio();
      toast(`Loaded ${picks.length}-sector preset portfolio.`);
      return;
    }
    if (button.dataset.portRemove) {
      state.portfolio = state.portfolio.filter((p) => String(p.rwa_id) !== String(button.dataset.portRemove));
      save(localKey('portfolio'), state.portfolio);
      updateCounts();
      renderPortfolio();
      return;
    }
    if (button.dataset.action === 'print-report') {
      window.print();
      return;
    }
    if (button.dataset.chartmode) {
      state.chartMode = button.dataset.chartmode;
      renderCenterChart();
      return;
    }
    if (button.dataset.preset) {
      const p = button.dataset.preset;
      if (p === 'benchmarks') return await view('benchmarks');
      if (p === 'gold') return await selectAsset(state.mode === 'demo' ? '1002' : '1');
      if (p === 'nvda') return await selectAsset(state.mode === 'demo' ? '1001' : '2');
      if (p === 'qqq') {
        if (state.mode === 'demo') return await selectAsset('1004');
        if ($('#searchInput')) $('#searchInput').value = 'QQQ';
        return await loadCatalog(false, { autoSelect: true });
      }
    }
    if (button.dataset.sectorFilter !== undefined) {
      if ($('#typeFilter')) $('#typeFilter').value = button.dataset.sectorFilter;
      state.selected = null;
      return await loadCatalog(false, { autoSelect: true });
    }
    if (button.dataset.view) {
      if (button.tagName === 'A') event.preventDefault();
      return await view(button.dataset.view);
    }
    if (button.dataset.open) {
      if ($('#helpDialog')?.open) $('#helpDialog').close();
      return await selectAsset(button.dataset.open);
    }
    if (button.dataset.pin) return togglePin(button.dataset.pin);
    if (button.dataset.compare) return toggleCompare(button.dataset.compare);
    if (button.dataset.tab) {
      state.tab = button.dataset.tab;
      renderDetail();
      return;
    }
    if (button.dataset.sort) {
      state.sortDir = state.sort === button.dataset.sort ? -state.sortDir : button.dataset.sort === 'name' ? 1 : -1;
      state.sort = button.dataset.sort;
      renderCatalog();
      return;
    }
    if (button.dataset.ack) {
      state.ack.add(button.dataset.ack);
      save(localKey('ack'), [...state.ack].slice(-1000));
      if (state.view === 'monitor') renderMonitor();
      else renderDetail();
      return;
    }
    if (button.dataset.replay) {
      const id = button.dataset.rwa;
      const capture = button.dataset.replay;
      if ($('#helpDialog')?.open) $('#helpDialog').close();
      await switchSource('replay', { autoSelect: false });
      return await selectAsset(id, capture);
    }
    if (button.dataset.issuer) {
      const d = await api(`/api/issuers?${query({ issuer_id: button.dataset.issuer })}`);
      const details = d.details || d.issuers?.[0] || {};
      const linked = details.linked_assets || details.linked_assets_in_captures || [];
      const linkedHtml = linked.length
        ? `<h3>Linked RWA Groups (${linked.length})</h3><div class="table-scroll"><table><thead><tr><th>RWA</th><th>Token</th><th class="numeric">Price</th><th class="numeric">Vol Share</th></tr></thead><tbody>${linked
            .map(
              (l) =>
                `<tr><td><button type="button" class="text-button" data-open="${esc(l.rwa_id)}">${esc(l.rwa_symbol)} →</button></td><td>${esc(l.token_symbol)}</td><td class="numeric">${money(l.price)}</td><td class="numeric">${share(l.volume_share)}</td></tr>`
            )
            .join('')}</tbody></table></div>`
        : '';
      showHelp(
        `Issuer: ${details.name || details.issuer_name || button.dataset.issuer}`,
        `<p class="fine">Provider-reported metadata; not a custody or reserve verification.</p>${linkedHtml}<details><summary>Inspect JSON record</summary><pre>${esc(JSON.stringify(details, null, 2))}</pre></details>`
      );
      return;
    }

    if (button.dataset.action === 'retry-issuers') {
      await loadIssuers(true);
      return;
    }

    switch (button.dataset.action) {
      case 'settings':
        $('#themeInput').value = state.prefs.theme;
        $('#densityInput').value = state.prefs.density;
        $('#defaultWatch').value = state.prefs.watch;
        $('#defaultAlert').value = state.prefs.alert;
        $('#autoInput').checked = state.prefs.auto;
        $('#settingsError').textContent = '';
        $('#settingsDialog').showModal();
        break;
      case 'close-settings':
        $('#settingsDialog').close();
        break;
      case 'close-help':
        $('#helpDialog').close();
        break;
      case 'methodology':
        methodology();
        break;
      case 'inspect-tlt':
        if ($('#typeFilter')) $('#typeFilter').value = 'etf';
        if ($('#searchInput')) $('#searchInput').value = 'TLT';
        state.selected = null;
        await loadCatalog(false, { autoSelect: true });
        break;
      case 'switch-demo':
        await switchSource('demo');
        break;
      case 'export':
        await exportReceipt();
        break;
      case 'brief':
        await exportReceipt(true);
        break;
      case 'python-verify': {
        const a = state.analysis;
        if (!a) break;
        const target = $('#pythonVerifyResult');
        target.textContent = 'Running Node.js + Python 3.13 cross-verification…';
        const receipt = await api(`/api/receipt?receipt_id=${encodeURIComponent(a.receipt_id)}`);
        const check = await post('/api/python-verify', receipt);
        target.innerHTML = check.python?.available
          ? `${badge(check.node_valid && check.python.valid ? 'SUPPORTED' : 'CONTRADICTED')} Node.js: ${check.node_valid ? 'PASS' : 'FAIL'} · Python (${esc(check.python.verifier)}): ${check.python.valid ? 'PASS' : 'FAIL'}`
          : `${badge(check.node_valid ? 'SUPPORTED' : 'CONTRADICTED')} Node.js: ${check.node_valid ? 'PASS' : 'FAIL'} · Python unavailable (${esc(check.python?.reason || '')})`;
        break;
      }
      case 'notifications':
        if (!('Notification' in window)) toast('Browser notifications are not supported here.');
        else toast(`Notification permission: ${await Notification.requestPermission()}`);
        break;
      case 'venues': {
        button.disabled = true;
        const selected = state.selected;
        const d = await api(`/api/market-pairs?${query({ rwa_id: selected })}`);
        if (selected !== state.selected) break;
        const target = $('#venueResult');
        if (target) {
          target.innerHTML = d.available
            ? `<p>CMC returned venue data.</p><details><summary>Inspect response</summary><pre>${esc(JSON.stringify(d.body, null, 2))}</pre></details>`
            : `<p>${esc(d.reason)}</p>`;
        }
        button.disabled = false;
        break;
      }
      case 'captures': {
        const d = await api('/api/captures');
        showHelp(
          'Retained CMC captures',
          d.captures.length
            ? d.captures
                .slice(0, 20)
                .map(
                  (c) =>
                    `<div class="notice">${time(c.at)}<div class="passport-actions" style="margin-top:6px">${c.assets
                      .slice(0, 10)
                      .map(
                        (a) =>
                          `<button type="button" class="btn small" data-replay="${esc(c.id)}" data-rwa="${esc(a.rwa_id)}">${esc(a.symbol)} ↗</button>`
                      )
                      .join('')}</div></div>`
                )
                .join('')
            : '<p class="fine">No captured quote responses yet. Load Live mode first.</p>'
        );
        break;
      }
    }
  } catch (e) {
    error(e.message);
    button.disabled = false;
  }
});

document.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'searchForm') return loadCatalog();
  try {
    if (form.id === 'portfolioAddForm') {
      const rwaId = String($('#portAssetSelect')?.value || '');
      const basis = $('#portBasisSelect')?.value === 'units' ? 'units' : 'usd';
      const amount = Number($('#portAmountInput')?.value || 0);
      const g = state.groups.find((x) => String(x.rwa_id) === rwaId);
      if (!g || !(amount > 0)) throw new Error('Select a valid asset and positive amount.');
      const next = { rwa_id: rwaId, symbol: g.symbol, name: g.name, asset_type: g.asset_type, basis, amount };
      const idx = state.portfolio.findIndex((p) => String(p.rwa_id) === rwaId);
      if (idx >= 0) state.portfolio[idx] = next;
      else state.portfolio.push(next);
      save(localKey('portfolio'), state.portfolio);
      updateCounts();
      renderPortfolio();
      toast(`Updated ${g.symbol} portfolio holding.`);
    }
    if (form.id === 'thresholdForm') {
      const data = new FormData(form);
      const watch = Number(data.get('watch'));
      const alert = Number(data.get('alert'));
      if (!(watch > 0 && alert > watch && alert <= 100)) {
        throw new Error('Use 0 < watch < alert ≤ 100.');
      }
      const a = state.analysis;
      const id = String(a.identity.rwa_id);
      const result = await post('/api/recalculate', { receipt_id: a.receipt_id, thresholds: { watch, alert } });
      if (state.analysis?.receipt_id !== a.receipt_id) return;
      state.rules[id] = { watch, alert };
      save(localKey('rules'), state.rules);
      state.analysis = result.analysis;
      state.results.set(id, result.analysis);
      const h = await api(`/api/snapshots?${query({ rwa_id: id }, id)}`);
      if (state.analysis?.receipt_id !== result.analysis.receipt_id) return;
      state.history = h;
      state.groups = state.groups.map((g) =>
        String(g.rwa_id) === id ? { ...g, parity_status: result.analysis.status, ...result.analysis.metrics } : g
      );
      renderCatalog();
      renderDetail();
      renderCenterChart();
      toast('Rule applied to captured observation.');
    }
    if (form.id === 'claimForm') {
      const a = state.analysis;
      const values = Object.fromEntries(new FormData(form));
      values.value = Number(values.value);
      const result = await post('/api/claim-check', { receipt_id: a.receipt_id, claim: values });
      if (a.receipt_id !== state.analysis?.receipt_id || !$('#claimResult')) return;
      $('#claimResult').innerHTML = `${badge(result.verdict)}<p style="margin:6px 0"><code>${esc(result.rule)}</code><br>Observed: ${esc(
        claimObserved(values.metric, result.observed)
      )}</p><p class="fine" style="margin:0">${esc(result.qualification)}</p>`;
    }
    if (form.id === 'settingsForm') {
      const watch = Number($('#defaultWatch').value);
      const alert = Number($('#defaultAlert').value);
      if (!(watch > 0 && alert > watch && alert <= 100)) {
        $('#settingsError').textContent = 'Use 0 < watch < alert ≤ 100.';
        return;
      }
      state.prefs = {
        theme: $('#themeInput').value,
        density: $('#densityInput').value,
        watch,
        alert,
        auto: $('#autoInput').checked
      };
      save('parity.v22.preferences', state.prefs);
      theme();
      setRefresh();
      $('#settingsDialog').close();
      state.results.clear();
      toast('Preferences saved.');
      await refresh();
    }
  } catch (e) {
    error(e.message);
    toast(e.message);
  }
});

document.addEventListener('change', async (event) => {
  if (event.target.id !== 'verifyFile') return;
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('Choose a passport smaller than 1 MB.');
    const payload = JSON.parse(await file.text());
    const result = await post('/api/python-verify', payload);
    $('#verifyResult').innerHTML =
      badge(result.node_valid ? 'SUPPORTED' : 'CONTRADICTED') +
      `<p style="margin:6px 0">Node.js: ${result.node_valid ? 'MATCH' : 'MISMATCH'}${result.python?.available ? ` · Python 3.13: ${result.python.valid ? 'MATCH' : 'MISMATCH'}` : ''}</p>`;
  } catch (e) {
    $('#verifyResult').textContent = e.message;
  }
});

// Feature-detected browser WebMCP registration (read-only research tools)
function initWebMcp() {
  if (!('modelContext' in document) || typeof document.modelContext?.registerTool !== 'function') return;
  const controller = new AbortController();
  const { signal } = controller;

  try {
    document.modelContext.registerTool({
      name: 'list_rwa_catalog',
      description: 'List loaded CoinMarketCap RWA groups with qualified spreads, unit review status, and diagnostic cluster triage.',
      inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
      execute: async ({ limit = 20 } = {}) => ({
        mode: state.mode,
        count: state.groups.length,
        groups: state.groups.slice(0, Math.min(50, limit)).map((g) => ({
          rwa_id: g.rwa_id,
          symbol: g.symbol,
          asset_type: g.asset_type,
          parity_status: g.parity_status,
          cross_token_spread_pct: g.cross_token_spread_pct,
          unverified_cluster_spread_pct: g.unverified_cluster_spread_pct
        }))
      }),
      annotations: { readOnlyHint: true },
      signal
    });

    document.modelContext.registerTool({
      name: 'open_rwa_passport',
      description: 'Open and return a Parity Passport analysis for a given CMC rwa_id.',
      inputSchema: {
        type: 'object',
        properties: { rwa_id: { type: 'number' } },
        required: ['rwa_id']
      },
      execute: async ({ rwa_id }) => {
        await selectAsset(rwa_id);
        return state.analysis;
      },
      annotations: { readOnlyHint: true },
      signal
    });

    window.addEventListener('pagehide', () => controller.abort(), { once: true });
  } catch {}
}

$('#quickFindBtn')?.addEventListener('click', async () => {
  if (state.view !== 'explore') await view('explore');
  $('#searchInput')?.focus();
});

$('#themeToggle')?.addEventListener('click', () => {
  const order = ['light', 'dark', 'system'];
  const idx = order.indexOf(state.prefs.theme || 'light');
  state.prefs.theme = order[(idx + 1) % order.length];
  save('parity.v22.preferences', state.prefs);
  theme();
});

$('#densityToggle')?.addEventListener('click', () => {
  state.prefs.density = state.prefs.density === 'compact' ? 'comfortable' : 'compact';
  save('parity.v22.preferences', state.prefs);
  theme();
});

$('#searchInput')?.addEventListener('input', renderCatalog);
$('#typeFilter')?.addEventListener('change', () => loadCatalog());
$('#statusFilter')?.addEventListener('change', renderCatalog);
$('#capFilter')?.addEventListener('change', renderCatalog);
$('#perfFilter')?.addEventListener('change', renderCatalog);
$('#issuerFilter')?.addEventListener('change', renderCatalog);
$('#loadMoreBtn')?.addEventListener('click', () => loadCatalog(true));
$('#allStocksBtn')?.addEventListener('click', () => {
  if ($('#typeFilter')) $('#typeFilter').value = 'stock';
  loadCatalog(false, { autoSelect: true, allStocks: true });
});
$('#exportCsvBtn')?.addEventListener('click', downloadUniverseCsv);
$('#copyShareBtn')?.addEventListener('click', async () => {
  const url = new URL(location.href);
  url.searchParams.set('mode', state.mode);
  if (state.selected) url.searchParams.set('rwa_id', state.selected);
  url.searchParams.set('view', state.view);
  try {
    await navigator.clipboard.writeText(url.toString());
    toast('Copied deep link to clipboard.');
  } catch {
    toast(url.toString());
  }
});
$('#exportScreenerCsvBtn')?.addEventListener('click', downloadScreenerCsv);
$('#exportCompareCsvBtn')?.addEventListener('click', downloadCompareCsv);
$('#exportPortfolioCsvBtn')?.addEventListener('click', downloadPortfolioCsv);
$('#exportCorrCsvBtn')?.addEventListener('click', downloadCorrelationCsv);
$('#refreshBenchBtn')?.addEventListener('click', () => renderBenchmarks(true));
$('#scanBtn')?.addEventListener('click', () => scan({ force: true }));
let lastForceRefreshAt = 0;

$('#refreshBtn')?.addEventListener('click', () => {
  const now = Date.now();
  const waitMs = 20000 - (now - lastForceRefreshAt);
  if (state.mode === 'live' && waitMs > 0) {
    toast(`Refresh cooldown active (${Math.ceil(waitMs / 1000)}s left). Using shared cached data.`);
    return;
  }
  lastForceRefreshAt = now;
  refresh(true);
});
$('#openDrawerBtn')?.addEventListener('click', (e) => openPassportDrawer(e.currentTarget));
$('#closeDrawerBtn')?.addEventListener('click', closePassportDrawer);
$('#drawerBackdrop')?.addEventListener('click', closePassportDrawer);
$('#checkWatchBtn')?.addEventListener('click', checkWatch);
$('#quotaBtn')?.addEventListener('click', () => renderSystem(true));
$('#sourceSelect')?.addEventListener('change', (e) => switchSource(e.target.value));

document.addEventListener('change', (event) => {
  if (event.target.id === 'wrapperTargetSelect') {
    state.wrapperTargetId = event.target.value;
    renderCompare();
  }
  if (event.target.id === 'screenerSort') {
    state.screenerSort = event.target.value;
    renderBenchmarks();
  }
  if (event.target.id === 'issuerSortSelect') {
    state.issuerSort = event.target.value;
    renderIssuersView();
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'tradeSizeInput') {
    state.tradeUsd = Number(event.target.value) || 10000;
    if (state.tab === 'overview' && state.analysis) renderDetail();
  }
  if (event.target.id === 'screenerQuery') {
    const pos = event.target.selectionStart;
    state.screenerQuery = event.target.value;
    renderBenchmarks();
    const nextEl = $('#screenerQuery');
    if (nextEl) {
      nextEl.focus();
      if (typeof pos === 'number') nextEl.setSelectionRange(pos, pos);
    }
  }
  if (event.target.id === 'issuerSearchInput') {
    const pos = event.target.selectionStart;
    state.issuerQuery = event.target.value;
    renderIssuersView();
    const nextEl = $('#issuerSearchInput');
    if (nextEl) {
      nextEl.focus();
      if (typeof pos === 'number') nextEl.setSelectionRange(pos, pos);
    }
  }
  if (event.target.dataset?.weight) {
    state.compareWeights[event.target.dataset.weight] = Number(event.target.value) || 0;
    save(localKey('weights'), state.compareWeights);
    if (state.view === 'compare') renderCompare();
  }
  if (event.target.dataset?.watchRule) {
    const id = String(event.target.dataset.watchId);
    const field = event.target.dataset.watchRule;
    const raw = event.target.value.trim();
    const cur = state.watchRules[id] || { cooldownMin: 15, lastAlertAt: 0 };
    if (raw) cur[field] = Number(raw);
    else delete cur[field];
    state.watchRules[id] = cur;
    save(localKey('watchRules'), state.watchRules);
  }
  if (event.target.dataset?.priceAlert) {
    const val = event.target.value.trim();
    if (val) state.priceAlerts[event.target.dataset.priceAlert] = Number(val);
    else delete state.priceAlerts[event.target.dataset.priceAlert];
    save(localKey('priceAlerts'), state.priceAlerts);
  }
});

// Floating heatmap & bubble tooltip with measured viewport edge clamping
document.addEventListener('mousemove', (event) => {
  const tip = $('#heatmapTip');
  if (!tip) return;
  const tile = event.target.closest?.('.treemap-tile[data-tip], .bubble-node[data-tip]');
  if (!tile) {
    tip.hidden = true;
    return;
  }
  tip.innerHTML = tile.dataset.tip.split('\n').map((line) => `<div>${esc(line)}</div>`).join('');
  tip.hidden = false;
  const tipW = tip.offsetWidth || 260;
  const tipH = tip.offsetHeight || 120;
  const x = Math.min(window.innerWidth - tipW - 10, event.clientX + 14);
  const y = Math.min(window.innerHeight - tipH - 10, event.clientY + 14);
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
});

document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('bubble-node') && e.target.dataset?.open) {
    e.preventDefault();
    selectAsset(e.target.dataset.open);
    return;
  }
  if (e.key === 'Escape') {
    if (state.heatFull) {
      state.heatFull = false;
      renderTreemap(visibleCatalog());
      return;
    }
    if ($('#passportDrawer') && !$('#passportDrawer').hidden) {
      closePassportDrawer();
      return;
    }
  }
  if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key) && e.target.classList?.contains('treemap-tile')) {
    const tiles = [...$$('#universeTreemap .treemap-tile:not(:disabled)')];
    const idx = tiles.indexOf(e.target);
    if (idx >= 0) {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const next = tiles[(idx + delta + tiles.length) % tiles.length];
      next?.focus();
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    view('explore');
    $('#searchInput')?.focus();
  }
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (state.prefs.theme === 'system') theme();
});

async function init() {
  theme();
  setRefresh();
  renderCatalog();
  renderDetail();
  renderCenterChart();
  initWebMcp();
  const params = new URLSearchParams(location.search);
  const urlMode = params.get('mode');
  const urlRwa = params.get('rwa_id');
  const urlView = params.get('view') || location.hash.replace(/^#/, '');
  try {
    state.status = await api('/api/status');
    state.mode = urlMode && state.status.sources.includes(urlMode)
      ? urlMode
      : read('parity.v2.source', state.status.mode);
    if (!state.status.sources.includes(state.mode)) state.mode = state.status.mode;
    if ($('#sourceSelect option[value=live]')) $('#sourceSelect option[value=live]').disabled = !state.status.cmc_configured;
    if ($('#sourceSelect option[value=replay]')) $('#sourceSelect option[value=replay]').disabled = !state.status.storage.capture_count;
    restoreSource();
    sourceNotice();
    loadMacro();
    await loadCatalog(false, { autoSelect: !urlRwa });
    if (urlRwa) await selectAsset(urlRwa, undefined, { keepView: true });
    if (urlView && urlView !== 'explore') await view(urlView);
    if (state.status.cmc_configured) {
      api('/api/account')
        .then((d) => {
          state.quota = d.account;
        })
        .catch(() => {});
    }
  } catch (e) {
    error(`Startup failed: ${e.message}`);
    if ($('#assetTable')) {
      $('#assetTable').innerHTML = empty('Connection unavailable', 'Start the Node server and use Refresh to retry.', '', '');
    }
  }
}

init();
