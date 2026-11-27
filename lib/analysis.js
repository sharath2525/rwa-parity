const crypto = require('node:crypto');

const VERSION = '2.1.0';

const STATUS_LABELS = {
  ALIGNED: 'Aligned',
  WATCH: 'Watch',
  PARITY_ALERT: 'Spread alert',
  INSUFFICIENT_DATA: 'Insufficient data',
  STALE: 'Stale quotes',
  UNIT_UNVERIFIED: 'Review units',
  PARTIAL: 'Check timestamps'
};

/**
 * Verified physical/underlying denominator profiles.
 * A token enters qualified parity spread calculation ONLY when its exact CMC
 * crypto_id, symbol, and underlying ratio are backed by primary documentation.
 */
const GOLD_UNITS = {
  4705: {
    unit: 'troy oz',
    amount: 1,
    symbol: 'PAXG',
    source: 'https://www.paxos.com/blog/bringing-paxg-to-solana'
  },
  5176: {
    unit: 'troy oz',
    amount: 1,
    symbol: 'XAUt',
    source: 'https://gold.tether.to/Tether%20Gold%20Whitepaper.pdf'
  },
  34212: {
    unit: 'troy oz',
    amount: 1,
    symbol: 'XAUM',
    source: 'https://www.matrixdock.com/xaum'
  }
};

const UNIT_PROFILES_BY_RWA = {
  1: GOLD_UNITS
};

function number(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function canonical(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonical(item === undefined ? null : item)).join(',') + ']';
  }
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return '{' + keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',') + '}';
}

function hash(value) {
  return crypto
    .createHash('sha256')
    .update(typeof value === 'string' ? value : canonical(value))
    .digest('hex');
}

function usd(raw) {
  return raw.quotes?.find((quote) => quote.symbol === 'USD') || raw.quote?.USD || raw.quote?.usd || {};
}

function medianValue(values) {
  const sorted = values.filter((v) => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function classifyWrapperKind(token) {
  if (token.price === null || token.price <= 0 || token.currency !== 'USD') {
    return 'UNPRICED_INACTIVE';
  }
  const fingerprint = `${token.issuer_name || ''} ${token.name || ''}`;
  if (/derivative|perpetual|hyperliquid/i.test(fingerprint)) {
    return 'DERIVATIVE_SYNTHETIC';
  }
  return 'SPOT_WRAPPER';
}

function cleanHttpsUrl(value) {
  return typeof value === 'string' && /^https:\/\//i.test(value.trim()) ? value.trim() : null;
}

function marketSessionContext(group, now = new Date()) {
  const assetType = String(group?.asset_type || '').toLowerCase();
  const market = String(group?.tradfi_market || group?.primary_exchange || '').toUpperCase();
  let profile = null;
  if (/NASDAQ|NYSE/.test(market) || assetType === 'stock' || assetType === 'etf') {
    if (/NASDAQ|NYSE/.test(market)) {
      profile = { label: `US equities (${market})`, timezone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 };
    } else if (group?.tradfi_market === null && assetType === 'stock' && /private|pre-ipo|space/i.test(`${group?.industry || ''} ${group?.name || ''}`)) {
      return {
        label: 'Private / Pre-IPO reference',
        state: 'CONTEXT_ONLY',
        timezone: 'UTC',
        local_time: new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(now),
        note: 'No primary public equity exchange; tokenized wrappers track secondary private tranches.'
      };
    } else {
      profile = { label: 'US market hours context', timezone: 'America/New_York', open: 9 * 60 + 30, close: 16 * 60 };
    }
  } else if (['government_security', 'bond', 'treasury', 'fixed_income'].includes(assetType) || /TREASURY|BOND|RATES/.test(market)) {
    profile = { label: 'US rates context', timezone: 'America/New_York', open: 8 * 60, close: 17 * 60 };
  }
  if (!profile) {
    const time = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
    return {
      label: assetType === 'commodity' ? 'Underlying commodity context' : 'Underlying session context',
      state: 'CONTEXT_ONLY',
      timezone: 'UTC',
      local_time: time,
      note: 'CMC-linked tokens trade continuously; the underlying-market context is not a quote-validity gate.'
    };
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: profile.timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(now);
  const weekday = parts.find((part) => part.type === 'weekday')?.value || '';
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0) % 24;
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  const minutes = hour * 60 + minute;
  const localTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const weekend = weekday === 'Sat' || weekday === 'Sun';
  const state = weekend ? 'WEEKEND' : minutes < profile.open ? 'PRE_OPEN' : minutes < profile.close ? 'OPEN' : 'CLOSED';
  return {
    label: profile.label,
    state,
    timezone: profile.timezone,
    local_time: localTime,
    note: 'CMC-linked token quotes can continue outside this underlying-market context; this label is informational only; holidays and early closes are not modeled.'
  };
}

function normalizeToken(raw, group = {}) {
  const quote = usd(raw);
  const issuer = raw.issuer && typeof raw.issuer === 'object' ? raw.issuer : {};
  const ownTime = raw.last_updated ?? quote.last_updated ?? null;
  return {
    crypto_id: raw.crypto_id ?? raw.id ?? raw.token_id ?? null,
    symbol: raw.symbol || 'UNKNOWN',
    symbol_missing: Boolean(raw.symbol_missing || !raw.symbol),
    name: raw.name || raw.symbol || 'Unknown wrapper',
    issuer_id: raw.issuer_id ?? issuer.id ?? null,
    issuer_name: raw.issuer_name || issuer.name || 'Issuer not supplied',
    price: number(raw.price ?? raw.price_usd ?? quote.price),
    market_cap: number(raw.market_cap ?? quote.market_cap),
    volume_24h: number(raw.volume_24h ?? quote.volume_24h),
    last_updated: ownTime || group.last_updated || null,
    timestamp_scope: raw.timestamp_scope || (ownTime ? 'token' : group.last_updated ? 'asset' : 'missing'),
    currency: raw.currency || quote.symbol || group.currency || 'USD'
  };
}

function normalizeGroup(raw = {}, fallback = {}) {
  const quote = usd(raw);
  const about = typeof raw.about === 'object' && raw.about !== null ? raw.about : {};
  const group = {
    rwa_id: raw.rwa_id ?? raw.rwaId ?? fallback.rwa_id,
    symbol: raw.symbol || fallback.symbol || 'RWA',
    name: raw.name || fallback.name || 'Unnamed asset',
    slug: raw.slug || fallback.slug || '',
    asset_type: raw.asset_type || fallback.asset_type || 'unknown',
    rwa_rank: number(raw.rwa_rank) ?? fallback.rwa_rank ?? null,
    description: raw.description || about.description || fallback.description || '',
    website: cleanHttpsUrl(raw.website || about.website || fallback.website),
    logo: cleanHttpsUrl(raw.logo || about.logo || fallback.logo),
    date_added: about.date_added || raw.date_added || fallback.date_added || null,
    tradfi_market: raw.tradfi_market || raw.primary_exchange || fallback.tradfi_market || null,
    tradfi_markets: Array.isArray(raw.tradfi_markets) && raw.tradfi_markets.length
      ? raw.tradfi_markets
          .slice(0, 6)
          .map((m) => ({
            exchange: m.exchange?.name || m.exchange || null,
            slug: m.exchange?.slug || m.slug || null,
            ticker: m.ticker || null,
            market_url: cleanHttpsUrl(m.market_url)
          }))
          .filter((m) => m.exchange || m.ticker || m.market_url)
      : fallback.tradfi_markets || [],
    industry: raw.industry || fallback.industry || null,
    cik: raw.cik || fallback.cik || null,
    employees: number(raw.employees) ?? fallback.employees ?? null,
    founded: raw.founded || fallback.founded || null,
    reference_price: number(
      raw.average_tokenized_price ?? quote.average_tokenized_price ?? raw.reference_price ?? fallback.reference_price
    ),
    reference_kind: raw.reference_kind || 'CMC tokenized aggregate',
    tokenized_market_cap: number(
      raw.tokenized_market_cap ?? quote.tokenized_market_cap ?? fallback.tokenized_market_cap
    ),
    tokenized_volume_24h: number(
      raw.tokenized_volume_24h ?? quote.tokenized_volume_24h ?? fallback.tokenized_volume_24h
    ),
    last_updated: quote.last_updated || raw.last_updated || fallback.last_updated || null,
    currency: 'USD',
    has_tokens: raw.has_tokens ?? true,
    representations: []
  };

  const items = raw.tokens || raw.representations || raw.linked_tokens || fallback.representations || [];
  const seen = new Set();
  for (const row of Array.isArray(items) ? items : Object.values(items)) {
    if (!row || typeof row !== 'object') continue;
    const token = normalizeToken(row, group);
    const key = String(token.crypto_id ?? token.symbol);
    if (!seen.has(key)) {
      group.representations.push(token);
      seen.add(key);
    }
  }
  return group;
}

function thresholds(options = {}) {
  for (const key of ['watch_threshold', 'watch', 'watch_pct', 'alert_threshold', 'alert', 'alert_pct']) {
    if (Object.hasOwn(options, key) && number(options[key]) === null) {
      throw Object.assign(new Error('Thresholds must be finite numbers.'), { statusCode: 400 });
    }
  }
  const watch = number(options.watch_threshold ?? options.watch ?? options.watch_pct) ?? 0.5;
  const alert = number(options.alert_threshold ?? options.alert ?? options.alert_pct) ?? 1;
  if (!(watch > 0 && alert > watch && alert <= 100)) {
    throw Object.assign(new Error('Thresholds must satisfy 0 < watch < alert <= 100.'), { statusCode: 400 });
  }
  return { watch_pct: watch, alert_pct: alert };
}

function classify(spreadValue, policy) {
  if (spreadValue === null) return 'INSUFFICIENT_DATA';
  if (spreadValue >= policy.alert_pct) return 'PARITY_ALERT';
  if (spreadValue >= policy.watch_pct) return 'WATCH';
  return 'ALIGNED';
}

function spread(prices) {
  if (prices.length < 2) return null;
  const mean = prices.reduce((sum, val) => sum + val, 0) / prices.length;
  if (!(mean > 0)) return null;
  return ((Math.max(...prices) - Math.min(...prices)) / mean) * 100;
}

function sumKnown(rows, key) {
  const values = rows.map((row) => number(row[key])).filter((val) => val !== null && val >= 0);
  return values.length ? values.reduce((sum, val) => sum + val, 0) : null;
}

function computeAnalysis(input, options = {}) {
  const group = normalizeGroup(input);
  const policy = thresholds(options);
  const mode = options.mode || 'live';
  const now = new Date(options.now || Date.now());
  const rwaKey = Number(group.rwa_id);
  const profileMap = UNIT_PROFILES_BY_RWA[rwaKey] || null;

  const rows = group.representations.map((token) => {
    const parsed = Date.parse(token.last_updated);
    const ageSeconds = Number.isFinite(parsed) ? (now.getTime() - parsed) / 1000 : null;
    let unit = mode === 'demo'
      ? { unit: 'illustrative unit', amount: 1, source: 'Demo fixture; not real token terms' }
      : null;

    const profile = profileMap ? profileMap[token.crypto_id] : null;
    if (profile && String(token.symbol).toUpperCase() === String(profile.symbol).toUpperCase()) {
      unit = profile;
    }

    const validPrice = token.price !== null && token.price > 0 && token.currency === 'USD';
    const fresh = ageSeconds !== null && ageSeconds >= -60 && ageSeconds <= 900;
    const reasons = [];

    if (!validPrice) reasons.push('No valid positive USD price');
    if (!unit) reasons.push('Token unit not reviewed; excluded from qualified spread');
    if (ageSeconds === null) reasons.push('Timestamp missing or invalid');
    else if (ageSeconds < -60) reasons.push('Timestamp is in the future');
    else if (ageSeconds > 900) reasons.push('Quote older than 15 minutes');

    const freshness = fresh
      ? token.timestamp_scope === 'asset'
        ? 'GROUP_TIMESTAMP'
        : 'FRESH'
      : ageSeconds !== null && ageSeconds > 900
        ? 'STALE'
        : 'UNKNOWN';

    return {
      ...token,
      wrapper_kind: classifyWrapperKind(token),
      unit: unit?.unit || 'Unreviewed',
      unit_amount: unit?.amount ?? null,
      unit_source: unit?.source || null,
      normalized_price: validPrice && unit ? token.price / unit.amount : null,
      age_seconds: ageSeconds === null ? null : Math.round(Math.max(0, ageSeconds)),
      eligible: validPrice && !!unit && fresh,
      exclusion_reasons: reasons,
      freshness
    };
  });

  let eligible = rows.filter((row) => row.eligible);
  const times = eligible.map((row) => Date.parse(row.last_updated));
  const skew = times.length ? (Math.max(...times) - Math.min(...times)) / 1000 : null;
  if (skew !== null && skew > 300) {
    eligible = [];
    for (const row of rows) {
      if (row.eligible) {
        row.eligible = false;
        row.exclusion_reasons.push('Quote timestamp skew exceeds five minutes');
      }
    }
  }

  const priced = rows.filter((row) => row.price !== null && row.price > 0 && row.currency === 'USD');
  const unitRows = rows.filter((row) => row.normalized_price !== null);
  const crossSpread = spread(eligible.map((row) => row.normalized_price));

  let status = classify(crossSpread, policy);
  if (crossSpread === null && priced.length >= 2) {
    status = unitRows.length < 2
      ? 'UNIT_UNVERIFIED'
      : rows.some((row) => row.freshness === 'STALE')
        ? 'STALE'
        : 'PARTIAL';
  }

  // Tier-2 diagnostic clustering: isolates spot wrappers vs derivatives/outliers
  // without ever promoting unverified units into qualified parity alerts.
  const spotPriced = rows.filter((row) => row.wrapper_kind === 'SPOT_WRAPPER');
  const clusterMedian = medianValue(spotPriced.map((row) => row.price));
  const inCluster = [];
  for (const row of rows) {
    if (row.wrapper_kind !== 'SPOT_WRAPPER' || !clusterMedian) {
      row.cluster_role = row.wrapper_kind;
      row.raw_deviation_pct = row.price && clusterMedian
        ? ((row.price - clusterMedian) / clusterMedian) * 100
        : null;
      continue;
    }
    const devPct = ((row.price - clusterMedian) / clusterMedian) * 100;
    row.raw_deviation_pct = devPct;
    if (Math.abs(devPct) <= 15) {
      row.cluster_role = 'IN_CLUSTER';
      inCluster.push(row);
    } else {
      row.cluster_role = 'SCALE_OUTLIER';
    }
  }
  const clusterSpread = spread(inCluster.map((row) => row.price));
  const diagnostics = {
    spot_wrapper_count: spotPriced.length,
    derivative_count: rows.filter((row) => row.wrapper_kind === 'DERIVATIVE_SYNTHETIC').length,
    unpriced_count: rows.filter((row) => row.wrapper_kind === 'UNPRICED_INACTIVE').length,
    scale_outlier_count: rows.filter((row) => row.cluster_role === 'SCALE_OUTLIER').length,
    in_cluster_count: inCluster.length,
    cluster_median_price: clusterMedian,
    unverified_cluster_spread_pct: clusterSpread,
    note: 'Diagnostic cluster separates spot wrappers from derivatives and >15% denomination outliers; unverified units do not constitute qualified parity.'
  };

  const totalVolume = sumKnown(rows, 'volume_24h');
  const totalCap = sumKnown(rows, 'market_cap');
  const issuerMap = new Map();

  for (const row of rows) {
    const key = String(row.issuer_id || row.issuer_name);
    const issuer = issuerMap.get(key) || {
      issuer_id: row.issuer_id,
      issuer_name: row.issuer_name,
      volume_24h: null,
      token_count: 0
    };
    if (row.volume_24h !== null && row.volume_24h >= 0) {
      issuer.volume_24h = (issuer.volume_24h || 0) + row.volume_24h;
    }
    issuer.token_count++;
    issuerMap.set(key, issuer);
  }

  const issuers = [...issuerMap.values()]
    .map((issuer) => ({
      ...issuer,
      volume_share: totalVolume > 0 && issuer.volume_24h !== null ? issuer.volume_24h / totalVolume : null
    }))
    .sort((a, b) => (b.volume_share ?? -1) - (a.volume_share ?? -1));

  const hhi = totalVolume > 0
    ? issuers.reduce((sum, issuer) => sum + (issuer.volume_share || 0) ** 2, 0)
    : null;
  const ages = rows.map((row) => row.age_seconds).filter((val) => val !== null);
  const groupTime = rows.some((row) => row.eligible && row.timestamp_scope === 'asset');
  const evidenceState = crossSpread === null
    ? status
    : groupTime || eligible.length < rows.length
      ? 'PARTIAL'
      : 'COMPLETE';

  const gates = [
    { id: 'identity', label: 'CMC asset identity', state: group.rwa_id != null ? 'PASS' : 'FAIL' },
    { id: 'prices', label: 'At least two positive prices', state: priced.length >= 2 ? 'PASS' : 'FAIL' },
    {
      id: 'units',
      label: 'Reviewed comparable units',
      state: unitRows.length === rows.length && unitRows.length >= 2 ? 'PASS' : unitRows.length >= 2 ? 'PARTIAL' : 'FAIL'
    },
    {
      id: 'freshness',
      label: 'Freshness and timestamp scope',
      state: crossSpread !== null ? (groupTime ? 'PARTIAL' : 'PASS') : 'FAIL'
    },
    {
      id: 'issuers',
      label: 'Issuer identity and volume',
      state: rows.length && rows.every((row) => row.issuer_id && row.volume_24h !== null) ? 'PASS' : 'PARTIAL'
    }
  ];

  const score = gates.reduce((sum, gate) => sum + (gate.state === 'PASS' ? 20 : gate.state === 'PARTIAL' ? 10 : 0), 0);
  const reference = eligible.length
    ? eligible.reduce((sum, row) => sum + row.normalized_price, 0) / eligible.length
    : null;

  for (const row of rows) {
    row.deviation_pct = reference && row.normalized_price !== null
      ? ((row.normalized_price - reference) / reference) * 100
      : null;
  }

  const reasons = [
    crossSpread !== null
      ? `${eligible.length} comparable quotes: ${crossSpread.toFixed(3)}% observed spread.`
      : `${STATUS_LABELS[status]}: a qualified comparison cannot be made.`
  ];
  if (rows.length !== eligible.length) {
    reasons.push(`${rows.length - eligible.length} wrapper(s) excluded; inspect the reasons below.`);
  }
  if (diagnostics.scale_outlier_count > 0 || diagnostics.derivative_count > 0) {
    reasons.push(
      `Diagnostic classifier detected ${diagnostics.scale_outlier_count} denomination outlier(s) and ${diagnostics.derivative_count} derivative wrapper(s).`
    );
  }
  if (groupTime) {
    reasons.push('CMC supplies an asset-level timestamp, not individual wrapper timestamps.');
  }
  if (totalVolume === null) {
    reasons.push('Volume is not supplied; concentration is unknown.');
  }

  return {
    engine_version: VERSION,
    mode,
    identity: {
      rwa_id: group.rwa_id,
      symbol: group.symbol,
      name: group.name,
      slug: group.slug,
      asset_type: group.asset_type
    },
    group: { ...group, representations: rows },
    status,
    status_label: STATUS_LABELS[status],
    thresholds: policy,
    computed_at: now.toISOString(),
    session_context: marketSessionContext(group, now),
    metrics: {
      representation_count: rows.length,
      priced_representation_count: priced.length,
      eligible_representation_count: eligible.length,
      issuer_count: issuers.length,
      cross_token_spread_pct: crossSpread,
      raw_price_dispersion_pct: spread(priced.map((row) => row.price)),
      unverified_cluster_spread_pct: clusterSpread,
      reference_price: reference,
      reference_kind: 'Mean of eligible comparable quotes',
      cmc_aggregate_price: group.reference_price,
      total_market_cap: totalCap,
      total_volume_24h: totalVolume,
      aggregate_market_cap: group.tokenized_market_cap,
      aggregate_volume_24h: group.tokenized_volume_24h,
      volume_coverage_pct: rows.length ? rows.filter((row) => row.volume_24h !== null).length / rows.length : null,
      activity_proxy_pct: totalVolume !== null && totalCap > 0 ? (totalVolume / totalCap) * 100 : null,
      hhi,
      largest_issuer_share: issuers[0]?.volume_share ?? null,
      largest_issuer_name: issuers[0]?.issuer_name || null,
      issuer_shares: issuers,
      freshest_age_seconds: ages.length ? Math.min(...ages) : null,
      stalest_age_seconds: ages.length ? Math.max(...ages) : null,
      timestamp_skew_seconds: skew
    },
    diagnostics,
    issuers,
    evidence: {
      state: evidenceState,
      score,
      quality: evidenceState,
      coverage_pct: rows.length ? eligible.length / rows.length : 0,
      gates,
      reasons
    },
    monitoring_score: {
      score,
      label: 'Data completeness',
      parts: Object.fromEntries(gates.map((gate) => [gate.id, gate.state === 'PASS' ? 20 : gate.state === 'PARTIAL' ? 10 : 0])),
      scale: 'Field completeness, not investment quality'
    },
    limitations: [
      'CMC grouping does not prove legal equivalence, custody, reserves, redemption rights, or executable arbitrage.',
      'Qualified spread uses reviewed units and recent timestamps. Unreviewed tokens and diagnostic clusters remain strictly separated.',
      'Group timestamps do not establish token-level freshness. Unit sources describe terms, not verified backing.',
      'Observed volume and DEX pool depth are point-in-time market indicators, not guaranteed execution liquidity.'
    ]
  };
}

function dailyReturns(closes) {
  const clean = (closes || []).map((v) => number(v)).filter((v) => v !== null && v > 0);
  const returns = [];
  for (let i = 1; i < clean.length; i++) {
    returns.push((clean[i] - clean[i - 1]) / clean[i - 1]);
  }
  return returns;
}

function dailyVolatilityPct(closes) {
  const returns = dailyReturns(closes);
  if (returns.length < 2) return null;
  const mean = returns.reduce((s, v) => s + v, 0) / returns.length;
  const variance = returns.reduce((s, v) => s + (v - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * 100;
}

function pearsonCorrelation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 4) return null;
  const xs = a.slice(-n);
  const ys = b.slice(-n);
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (!(denX > 0 && denY > 0)) return null;
  return Math.max(-1, Math.min(1, num / Math.sqrt(denX * denY)));
}

function alignedDailyReturns(dates = [], closes = []) {
  const out = new Map();
  if (!Array.isArray(dates) || !Array.isArray(closes) || dates.length !== closes.length) return out;
  for (let i = 1; i < closes.length; i++) {
    const prev = number(closes[i - 1]);
    const curr = number(closes[i]);
    const d = String(dates[i] || '').slice(0, 10);
    if (d && prev !== null && curr !== null && prev > 0 && curr > 0) {
      out.set(d, (curr - prev) / prev);
    }
  }
  return out;
}

function buildCorrelationMatrix(seriesInput, minSamples = 4) {
  if (Array.isArray(seriesInput)) {
    const keys = seriesInput.map((s) => s.key);
    const mapByKey = Object.fromEntries(
      seriesInput.map((s) => [s.key, alignedDailyReturns(s.dates || [], s.closes || [])])
    );
    const rows = keys.map((rowKey) => {
      const aMap = mapByKey[rowKey];
      const values = [];
      const counts = [];
      for (const colKey of keys) {
        if (rowKey === colKey) {
          values.push(1);
          counts.push(aMap.size);
          continue;
        }
        const bMap = mapByKey[colKey];
        const xs = [];
        const ys = [];
        for (const [d, rv] of aMap.entries()) {
          if (bMap.has(d)) {
            xs.push(rv);
            ys.push(bMap.get(d));
          }
        }
        counts.push(xs.length);
        if (xs.length < minSamples) {
          values.push(null);
        } else {
          const r = pearsonCorrelation(xs, ys);
          values.push(r !== null ? Number(r.toFixed(3)) : null);
        }
      }
      return { key: rowKey, values, counts };
    });
    return { keys, min_samples: minSamples, date_aligned: true, rows };
  }

  const keys = Object.keys(seriesInput || {});
  const returnsByKey = Object.fromEntries(keys.map((k) => [k, dailyReturns(seriesInput[k])]));
  const rows = keys.map((rowKey) => ({
    key: rowKey,
    values: keys.map((colKey) => {
      if (rowKey === colKey) return 1;
      const r = pearsonCorrelation(returnsByKey[rowKey], returnsByKey[colKey]);
      return r !== null ? Number(r.toFixed(3)) : null;
    }),
    counts: keys.map((colKey) => Math.min(returnsByKey[rowKey].length, returnsByKey[colKey].length))
  }));
  return { keys, min_samples: minSamples, date_aligned: false, rows };
}

module.exports = {
  VERSION,
  STATUS_LABELS,
  GOLD_UNITS,
  UNIT_PROFILES_BY_RWA,
  number,
  canonical,
  hash,
  normalizeToken,
  normalizeGroup,
  computeAnalysis,
  thresholds,
  classify,
  marketSessionContext,
  dailyReturns,
  dailyVolatilityPct,
  pearsonCorrelation,
  buildCorrelationMatrix
};
