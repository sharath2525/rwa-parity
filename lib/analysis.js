const crypto = require('node:crypto');
const VERSION = '2.0.0';
const STATUS_LABELS = { ALIGNED: 'Aligned', WATCH: 'Watch', PARITY_ALERT: 'Spread alert', INSUFFICIENT_DATA: 'Insufficient data', STALE: 'Stale quotes', UNIT_UNVERIFIED: 'Review units', PARTIAL: 'Check timestamps' };
const GOLD_UNITS = {
  4705: { unit: 'troy oz', amount: 1, symbol: 'PAXG', source: 'https://www.paxos.com/blog/bringing-paxg-to-solana' },
  5176: { unit: 'troy oz', amount: 1, symbol: 'XAUT', source: 'https://gold.tether.to/Tether%20Gold%20Whitepaper.pdf' },
  34212: { unit: 'troy oz', amount: 1, symbol: 'XAUM', source: 'https://www.matrixdock.com/xaum' }
};
function number(v) { return v === null || v === undefined || v === '' || typeof v === 'boolean' ? null : Number.isFinite(Number(v)) ? Number(v) : null; }
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(v => canonical(v === undefined ? null : v)).join(',') + ']';
  return '{' + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}
function hash(v) { return crypto.createHash('sha256').update(typeof v === 'string' ? v : canonical(v)).digest('hex'); }
function usd(raw) { return raw.quotes?.find(q => q.symbol === 'USD') || raw.quote?.USD || raw.quote?.usd || {}; }
function normalizeToken(raw, group = {}) {
  const q = usd(raw), issuer = raw.issuer && typeof raw.issuer === 'object' ? raw.issuer : {};
  const ownTime = raw.last_updated ?? q.last_updated ?? null;
  return { crypto_id: raw.crypto_id ?? raw.id ?? raw.token_id ?? null, symbol: raw.symbol || 'UNKNOWN', name: raw.name || raw.symbol || 'Unknown wrapper',
    issuer_id: raw.issuer_id ?? issuer.id ?? null, issuer_name: raw.issuer_name || issuer.name || 'Issuer not supplied',
    price: number(raw.price ?? raw.price_usd ?? q.price), market_cap: number(raw.market_cap ?? q.market_cap), volume_24h: number(raw.volume_24h ?? q.volume_24h),
    last_updated: ownTime || group.last_updated || null, timestamp_scope: raw.timestamp_scope || (ownTime ? 'token' : group.last_updated ? 'asset' : 'missing'),
    currency: raw.currency || q.symbol || group.currency || 'USD' };
}
function normalizeGroup(raw = {}, fallback = {}) {
  const q = usd(raw), about = typeof raw.about === 'object' ? raw.about : {};
  const group = { rwa_id: raw.rwa_id ?? raw.rwaId ?? fallback.rwa_id, symbol: raw.symbol || fallback.symbol || 'RWA', name: raw.name || fallback.name || 'Unnamed asset',
    slug: raw.slug || fallback.slug || '', asset_type: raw.asset_type || fallback.asset_type || 'unknown', description: raw.description || about.description || fallback.description || '',
    website: raw.website || about.website || fallback.website || null, tradfi_market: raw.tradfi_market || raw.primary_exchange || fallback.tradfi_market || null,
    tradfi_markets: raw.tradfi_markets || fallback.tradfi_markets || [], reference_price: number(raw.average_tokenized_price ?? q.average_tokenized_price ?? raw.reference_price ?? fallback.reference_price),
    reference_kind: raw.reference_kind || 'CMC tokenized aggregate', tokenized_market_cap: number(raw.tokenized_market_cap ?? q.tokenized_market_cap ?? fallback.tokenized_market_cap),
    tokenized_volume_24h: number(raw.tokenized_volume_24h ?? q.tokenized_volume_24h ?? fallback.tokenized_volume_24h), last_updated: q.last_updated || raw.last_updated || fallback.last_updated || null,
    currency: 'USD', has_tokens: raw.has_tokens ?? true, representations: [] };
  const items = raw.tokens || raw.representations || raw.linked_tokens || fallback.representations || [], seen = new Set();
  for (const row of Array.isArray(items) ? items : Object.values(items)) {
    if (!row || typeof row !== 'object') continue;
    const token = normalizeToken(row, group), id = String(token.crypto_id ?? token.symbol);
    if (!seen.has(id)) { group.representations.push(token); seen.add(id); }
  }
  return group;
}
function thresholds(options = {}) {
  for (const key of ['watch_threshold','watch','watch_pct','alert_threshold','alert','alert_pct']) {
    if (Object.hasOwn(options,key) && number(options[key]) === null) throw Object.assign(new Error('Thresholds must be finite numbers.'), {statusCode:400});
  }
  const watch = number(options.watch_threshold ?? options.watch ?? options.watch_pct) ?? 0.5;
  const alert = number(options.alert_threshold ?? options.alert ?? options.alert_pct) ?? 1;
  if (!(watch > 0 && alert > watch && alert <= 100)) throw Object.assign(new Error('Thresholds must satisfy 0 < watch < alert ≤ 100.'), { statusCode: 400 });
  return { watch_pct: watch, alert_pct: alert };
}
function classify(spread, t) { return spread === null ? 'INSUFFICIENT_DATA' : spread >= t.alert_pct ? 'PARITY_ALERT' : spread >= t.watch_pct ? 'WATCH' : 'ALIGNED'; }
function spread(prices) { const mean = prices.reduce((a,b) => a+b, 0) / prices.length; return prices.length < 2 || !(mean > 0) ? null : (Math.max(...prices)-Math.min(...prices))/mean*100; }
function sumKnown(rows, key) { const values = rows.map(r => number(r[key])).filter(v => v !== null && v >= 0); return values.length ? values.reduce((a,b) => a+b,0) : null; }
function computeAnalysis(input, options = {}) {
  const group = normalizeGroup(input), t = thresholds(options), mode = options.mode || 'live', now = new Date(options.now || Date.now());
  const rows = group.representations.map(token => {
    const parsed = Date.parse(token.last_updated), age = Number.isFinite(parsed) ? (now.getTime()-parsed)/1000 : null;
    let unit = mode === 'demo' ? { unit: 'illustrative unit', amount: 1, source: 'Demo fixture; not real token terms' } : null;
    const profile = String(group.rwa_id) === '1' ? GOLD_UNITS[token.crypto_id] : null;
    if (profile && token.symbol.toUpperCase() === profile.symbol) unit = profile;
    const validPrice = token.price !== null && token.price > 0 && token.currency === 'USD', fresh = age !== null && age >= -60 && age <= 900, reasons = [];
    if (!validPrice) reasons.push('No valid positive USD price');
    if (!unit) reasons.push('Token unit not reviewed; excluded from qualified spread');
    if (age === null) reasons.push('Timestamp missing or invalid');
    else if (age < -60) reasons.push('Timestamp is in the future');
    else if (age > 900) reasons.push('Quote older than 15 minutes');
    return { ...token, unit: unit?.unit || 'Unreviewed', unit_amount: unit?.amount ?? null, unit_source: unit?.source || null,
      normalized_price: validPrice && unit ? token.price/unit.amount : null, age_seconds: age === null ? null : Math.round(Math.max(0, age)), eligible: validPrice && !!unit && fresh,
      exclusion_reasons: reasons, freshness: fresh ? token.timestamp_scope === 'asset' ? 'GROUP_TIMESTAMP' : 'FRESH' : age !== null && age > 900 ? 'STALE' : 'UNKNOWN' };
  });
  let eligible = rows.filter(r => r.eligible);
  const times = eligible.map(r => Date.parse(r.last_updated)), skew = times.length ? (Math.max(...times)-Math.min(...times))/1000 : null;
  if (skew > 300) { eligible = []; for (const row of rows) if (row.eligible) { row.eligible = false; row.exclusion_reasons.push('Quote timestamp skew exceeds five minutes'); } }
  const priced = rows.filter(r => r.price !== null && r.price > 0 && r.currency === 'USD'), unitRows = rows.filter(r => r.normalized_price !== null), cross = spread(eligible.map(r => r.normalized_price));
  let status = classify(cross,t);
  if (cross === null && priced.length >= 2) status = unitRows.length < 2 ? 'UNIT_UNVERIFIED' : rows.some(r => r.freshness === 'STALE') ? 'STALE' : 'PARTIAL';
  const totalVolume = sumKnown(rows,'volume_24h'), totalCap = sumKnown(rows,'market_cap'), issuerMap = new Map();
  for (const row of rows) {
    const key = String(row.issuer_id || row.issuer_name), issuer = issuerMap.get(key) || { issuer_id: row.issuer_id, issuer_name: row.issuer_name, volume_24h: null, token_count: 0 };
    if (row.volume_24h !== null && row.volume_24h >= 0) issuer.volume_24h = (issuer.volume_24h || 0) + row.volume_24h;
    issuer.token_count++; issuerMap.set(key,issuer);
  }
  const issuers = [...issuerMap.values()].map(i => ({...i, volume_share: totalVolume > 0 && i.volume_24h !== null ? i.volume_24h/totalVolume : null})).sort((a,b) => (b.volume_share ?? -1)-(a.volume_share ?? -1));
  const hhi = totalVolume > 0 ? issuers.reduce((s,i) => s+(i.volume_share || 0)**2,0) : null, ages = rows.map(r => r.age_seconds).filter(a => a !== null);
  const groupTime = rows.some(r => r.eligible && r.timestamp_scope === 'asset'), evidenceState = cross === null ? status : groupTime || eligible.length < rows.length ? 'PARTIAL' : 'COMPLETE';
  const gates = [
    { id:'identity', label:'CMC asset identity', state:group.rwa_id != null ? 'PASS':'FAIL' },
    { id:'prices', label:'At least two positive prices', state:priced.length >= 2 ? 'PASS':'FAIL' },
    { id:'units', label:'Reviewed comparable units', state:unitRows.length === rows.length && unitRows.length >= 2 ? 'PASS':unitRows.length >= 2 ? 'PARTIAL':'FAIL' },
    { id:'freshness', label:'Freshness and timestamp scope', state:cross !== null ? groupTime ? 'PARTIAL':'PASS':'FAIL' },
    { id:'issuers', label:'Issuer identity and volume', state:rows.length && rows.every(r => r.issuer_id && r.volume_24h !== null) ? 'PASS':'PARTIAL' }
  ];
  const score = gates.reduce((s,g) => s+(g.state === 'PASS' ? 20:g.state === 'PARTIAL' ? 10:0),0), reference = eligible.length ? eligible.reduce((s,r) => s+r.normalized_price,0)/eligible.length : null;
  for (const row of rows) row.deviation_pct = reference && row.normalized_price !== null ? (row.normalized_price-reference)/reference*100 : null;
  const reasons = [cross !== null ? `${eligible.length} comparable quotes: ${cross.toFixed(3)}% observed spread.` : STATUS_LABELS[status] + ': a qualified comparison cannot be made.'];
  if (rows.length !== eligible.length) reasons.push(`${rows.length-eligible.length} wrapper(s) excluded; inspect the reasons below.`);
  if (groupTime) reasons.push('CMC supplies an asset-level timestamp, not individual wrapper timestamps.');
  if (totalVolume === null) reasons.push('Volume is not supplied; concentration is unknown.');
  return { engine_version: VERSION, mode, identity: { rwa_id:group.rwa_id, symbol:group.symbol, name:group.name, slug:group.slug, asset_type:group.asset_type },
    group: {...group, representations:rows}, status, status_label:STATUS_LABELS[status], thresholds:t, computed_at:now.toISOString(),
    metrics:{ representation_count:rows.length, priced_representation_count:priced.length, eligible_representation_count:eligible.length, issuer_count:issuers.length,
      cross_token_spread_pct:cross, raw_price_dispersion_pct:spread(priced.map(r=>r.price)), reference_price:reference, reference_kind:'Mean of eligible comparable quotes', cmc_aggregate_price:group.reference_price,
      total_market_cap:totalCap, total_volume_24h:totalVolume, aggregate_market_cap:group.tokenized_market_cap, aggregate_volume_24h:group.tokenized_volume_24h,
      volume_coverage_pct:rows.length ? rows.filter(r=>r.volume_24h !== null).length/rows.length:null,
      activity_proxy_pct:totalVolume !== null && totalCap > 0 ? totalVolume/totalCap*100:null, hhi, largest_issuer_share:issuers[0]?.volume_share ?? null,
      largest_issuer_name:issuers[0]?.issuer_name || null, issuer_shares:issuers, freshest_age_seconds:ages.length?Math.min(...ages):null, stalest_age_seconds:ages.length?Math.max(...ages):null, timestamp_skew_seconds:skew },
    issuers, evidence:{state:evidenceState,score,quality:evidenceState,coverage_pct:rows.length?eligible.length/rows.length:0,gates,reasons},
    monitoring_score:{score,label:'Data completeness',parts:Object.fromEntries(gates.map(g=>[g.id,g.state==='PASS'?20:g.state==='PARTIAL'?10:0])),scale:'Field completeness, not investment quality'},
    limitations:['CMC grouping does not prove legal equivalence, custody, reserves, redemption rights, or executable arbitrage.',
      'Qualified spread uses reviewed units and recent timestamps. Unreviewed tokens are visible but excluded.',
      'Group timestamps do not establish token-level freshness. Unit sources describe terms, not verified backing.',
      'Observed volume and market cap are not order-book liquidity.'] };
}
module.exports={VERSION,STATUS_LABELS,GOLD_UNITS,number,canonical,hash,normalizeToken,normalizeGroup,computeAnalysis,thresholds,classify};
