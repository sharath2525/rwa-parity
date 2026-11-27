const DEMO_GROUPS = [
  {
    rwa_id: 1001,
    symbol: 'NVDA',
    name: 'NVIDIA',
    slug: 'nvidia',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:NVDA',
    reference_price: 226.46,
    tokenized_market_cap: 138400000,
    tokenized_volume_24h: 8650000,
    representations: [
      { crypto_id: 50101, symbol: 'NVDAX', name: 'NVIDIA tokenized representation', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 226.33, market_cap: 79100000, volume_24h: 6880000 },
      { crypto_id: 50102, symbol: 'NVDAon', name: 'NVIDIA tokenized representation', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 226.50, market_cap: 59300000, volume_24h: 1770000 }
    ]
  },
  {
    rwa_id: 1002,
    symbol: 'GOLD',
    name: 'Gold',
    slug: 'gold',
    asset_type: 'commodity',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'XAU/USD',
    reference_price: 4400.21,
    tokenized_market_cap: 4610000000,
    tokenized_volume_24h: 384000000,
    representations: [
      { crypto_id: 50201, symbol: 'PAXG', name: 'PAX Gold', issuer_id: 'issuer-paxos', issuer_name: 'Paxos', price: 4404.61, market_cap: 1910000000, volume_24h: 183000000 },
      { crypto_id: 50202, symbol: 'XAUt', name: 'Tether Gold', issuer_id: 'issuer-tether', issuer_name: 'Tether', price: 4399.08, market_cap: 2700000000, volume_24h: 201000000 }
    ]
  },
  {
    rwa_id: 1003,
    symbol: 'USTB',
    name: 'Short-Term US Treasury Basket',
    slug: 'short-term-us-treasury-basket',
    asset_type: 'government_security',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'US Treasury bills',
    reference_price: 100.07,
    tokenized_market_cap: 326000000,
    tokenized_volume_24h: 1290000,
    representations: [
      { crypto_id: 50301, symbol: 'TBILL', name: 'Tokenized Treasury basket', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 100.08, market_cap: 246000000, volume_24h: 1010000 },
      { crypto_id: 50302, symbol: 'USDY', name: 'Yield-bearing dollar asset', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 100.05, market_cap: 80000000, volume_24h: 280000 }
    ]
  },
  {
    rwa_id: 1004,
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF Trust',
    slug: 'spdr-sp-500-etf-trust',
    asset_type: 'etf',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NYSE Arca:SPY',
    reference_price: 654.30,
    tokenized_market_cap: 52100000,
    tokenized_volume_24h: 740000,
    representations: [
      { crypto_id: 50401, symbol: 'SPYx', name: 'Tokenized SPY representation', issuer_id: 'issuer-backpack', issuer_name: 'Backpack', price: 654.61, market_cap: 52100000, volume_24h: 740000 }
    ]
  },
  {
    rwa_id: 1005,
    symbol: 'TSLA',
    name: 'Tesla',
    slug: 'tesla',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:TSLA',
    reference_price: 332.10,
    tokenized_market_cap: 48600000,
    tokenized_volume_24h: 5200000,
    representations: [
      { crypto_id: 50501, symbol: 'TSLAX', name: 'Tesla tokenized representation', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 331.40, market_cap: 40200000, volume_24h: 4500000 },
      { crypto_id: 50502, symbol: 'TSLAon', name: 'Tesla tokenized representation', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 335.05, market_cap: 8400000, volume_24h: 700000 }
    ]
  },
  {
    rwa_id: 1006,
    symbol: 'AAPL',
    name: 'Apple Inc',
    slug: 'apple-inc',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:AAPL',
    reference_price: 237.80,
    tokenized_market_cap: 95200000,
    tokenized_volume_24h: 6100000,
    representations: [
      { crypto_id: 50601, symbol: 'AAPLx', name: 'Apple tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 237.65, market_cap: 72000000, volume_24h: 4800000 },
      { crypto_id: 50602, symbol: 'AAPLs', name: 'Apple tokenized', issuer_id: 'issuer-swarm', issuer_name: 'Swarm', price: 238.10, market_cap: 23200000, volume_24h: 1300000 }
    ]
  },
  {
    rwa_id: 1007,
    symbol: 'COIN',
    name: 'Coinbase Global',
    slug: 'coinbase-global',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:COIN',
    reference_price: 265.40,
    tokenized_market_cap: 31500000,
    tokenized_volume_24h: 4200000,
    representations: [
      { crypto_id: 50701, symbol: 'COINx', name: 'Coinbase tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 265.18, market_cap: 31500000, volume_24h: 4200000 }
    ]
  },
  {
    rwa_id: 1008,
    symbol: 'MSFT',
    name: 'Microsoft',
    slug: 'microsoft',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:MSFT',
    reference_price: 442.50,
    tokenized_market_cap: 112000000,
    tokenized_volume_24h: 7800000,
    representations: [
      { crypto_id: 50801, symbol: 'MSFTx', name: 'Microsoft tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 442.30, market_cap: 84000000, volume_24h: 6200000 },
      { crypto_id: 50802, symbol: 'MSFTon', name: 'Microsoft tokenized', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 442.80, market_cap: 28000000, volume_24h: 1600000 }
    ]
  },
  {
    rwa_id: 1009,
    symbol: 'AMZN',
    name: 'Amazon',
    slug: 'amazon',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:AMZN',
    reference_price: 198.75,
    tokenized_market_cap: 67000000,
    tokenized_volume_24h: 3900000,
    representations: [
      { crypto_id: 50901, symbol: 'AMZNx', name: 'Amazon tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 198.50, market_cap: 52000000, volume_24h: 3100000 },
      { crypto_id: 50902, symbol: 'AMZNon', name: 'Amazon tokenized', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 199.10, market_cap: 15000000, volume_24h: 800000 }
    ]
  },
  {
    rwa_id: 1010,
    symbol: 'XAG',
    name: 'Silver',
    slug: 'silver',
    asset_type: 'commodity',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'XAG/USD',
    reference_price: 31.85,
    tokenized_market_cap: 890000000,
    tokenized_volume_24h: 42000000,
    representations: [
      { crypto_id: 51001, symbol: 'XAGt', name: 'Tether Silver', issuer_id: 'issuer-tether', issuer_name: 'Tether', price: 31.92, market_cap: 560000000, volume_24h: 28000000 },
      { crypto_id: 51002, symbol: 'SILVx', name: 'Silver tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 31.70, market_cap: 330000000, volume_24h: 14000000 }
    ]
  },
  {
    rwa_id: 1011,
    symbol: 'OIL',
    name: 'Crude Oil WTI',
    slug: 'crude-oil-wti',
    asset_type: 'commodity',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NYMEX:CL',
    reference_price: 71.20,
    tokenized_market_cap: 245000000,
    tokenized_volume_24h: 18500000,
    representations: [
      { crypto_id: 51101, symbol: 'OILm', name: 'Oil tokenized', issuer_id: 'issuer-matrixdock', issuer_name: 'Matrixdock', price: 72.85, market_cap: 168000000, volume_24h: 14200000 },
      { crypto_id: 51102, symbol: 'WTIx', name: 'WTI tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 70.50, market_cap: 77000000, volume_24h: 4300000 }
    ]
  },
  {
    rwa_id: 1012,
    symbol: 'TBOND',
    name: '10-Year US Treasury Note',
    slug: '10-year-us-treasury-note',
    asset_type: 'government_security',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'US 10Y Note',
    reference_price: 98.45,
    tokenized_market_cap: 520000000,
    tokenized_volume_24h: 8900000,
    representations: [
      { crypto_id: 51201, symbol: 'BENJI', name: 'Franklin OnChain US Gov', issuer_id: 'issuer-franklin', issuer_name: 'Franklin Templeton', price: 98.42, market_cap: 412000000, volume_24h: 7200000 },
      { crypto_id: 51202, symbol: 'OUSG', name: 'Ondo Short-Term Gov', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 98.50, market_cap: 108000000, volume_24h: 1700000 }
    ]
  },
  {
    rwa_id: 1013,
    symbol: 'EUR',
    name: 'Euro',
    slug: 'euro',
    asset_type: 'currency',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'EUR/USD',
    reference_price: 1.088,
    tokenized_market_cap: 2100000000,
    tokenized_volume_24h: 156000000,
    representations: [
      { crypto_id: 51301, symbol: 'EURC', name: 'Euro Coin', issuer_id: 'issuer-circle', issuer_name: 'Circle', price: 1.0878, market_cap: 1580000000, volume_24h: 118000000 },
      { crypto_id: 51302, symbol: 'EURx', name: 'Euro tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 1.0885, market_cap: 520000000, volume_24h: 38000000 }
    ]
  },
  {
    rwa_id: 1014,
    symbol: 'QQQ',
    name: 'Invesco QQQ Trust',
    slug: 'invesco-qqq-trust',
    asset_type: 'etf',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:QQQ',
    reference_price: 518.90,
    tokenized_market_cap: 42000000,
    tokenized_volume_24h: 2800000,
    representations: [
      { crypto_id: 51401, symbol: 'QQQx', name: 'QQQ tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 518.60, market_cap: 28000000, volume_24h: 1900000 },
      { crypto_id: 51402, symbol: 'QQQs', name: 'QQQ tokenized', issuer_id: 'issuer-swarm', issuer_name: 'Swarm', price: 519.30, market_cap: 14000000, volume_24h: 900000 }
    ]
  },
  {
    rwa_id: 1015,
    symbol: 'IVV',
    name: 'iShares Core S&P 500',
    slug: 'ishares-core-sp-500',
    asset_type: 'etf',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NYSE Arca:IVV',
    reference_price: 586.20,
    tokenized_market_cap: 35000000,
    tokenized_volume_24h: 1500000,
    representations: [
      { crypto_id: 51501, symbol: 'IVVx', name: 'iShares S&P tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 586.40, market_cap: 35000000, volume_24h: 1500000 }
    ]
  },
  {
    rwa_id: 1016,
    symbol: 'META',
    name: 'Meta Platforms',
    slug: 'meta-platforms',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:META',
    reference_price: 582.30,
    tokenized_market_cap: 54000000,
    tokenized_volume_24h: 3200000,
    representations: [
      { crypto_id: 51601, symbol: 'METAon', name: 'Meta tokenized', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 582.10, market_cap: 38000000, volume_24h: 2400000 },
      { crypto_id: 51602, symbol: 'METAx', name: 'Meta tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 582.60, market_cap: 16000000, volume_24h: 800000 }
    ]
  },
  {
    rwa_id: 1017,
    symbol: 'MSTR',
    name: 'MicroStrategy',
    slug: 'microstrategy',
    asset_type: 'stock',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NASDAQ:MSTR',
    reference_price: 388.50,
    tokenized_market_cap: 28000000,
    tokenized_volume_24h: 5600000,
    representations: [
      { crypto_id: 51701, symbol: 'MSTRx', name: 'MicroStrategy tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 384.20, market_cap: 21000000, volume_24h: 4800000 },
      { crypto_id: 51702, symbol: 'MSTRon', name: 'MicroStrategy tokenized', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 393.40, market_cap: 7000000, volume_24h: 800000 }
    ]
  },
  {
    rwa_id: 1018,
    symbol: 'REIT',
    name: 'US Real Estate Index Trust',
    slug: 'us-real-estate-index-trust',
    asset_type: 'real_estate',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'US Real Estate',
    reference_price: 42.15,
    tokenized_market_cap: 18500000,
    tokenized_volume_24h: 420000,
    representations: [
      { crypto_id: 51801, symbol: 'REALt', name: 'RealT tokenized property', issuer_id: 'issuer-realt', issuer_name: 'RealT', price: 42.05, market_cap: 12000000, volume_24h: 310000 },
      { crypto_id: 51802, symbol: 'LOFTy', name: 'Lofty property token', issuer_id: 'issuer-lofty', issuer_name: 'Lofty', price: 42.30, market_cap: 6500000, volume_24h: 110000 }
    ]
  },
  {
    rwa_id: 1019,
    symbol: 'PLAT',
    name: 'Platinum',
    slug: 'platinum',
    asset_type: 'commodity',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'XPT/USD',
    reference_price: 1012.50,
    tokenized_market_cap: 156000000,
    tokenized_volume_24h: 9800000,
    representations: [
      { crypto_id: 51901, symbol: 'XPTg', name: 'Platinum tokenized', issuer_id: 'issuer-paxos', issuer_name: 'Paxos', price: 1013.20, market_cap: 112000000, volume_24h: 7600000 },
      { crypto_id: 51902, symbol: 'PLATx', name: 'Platinum tokenized', issuer_id: 'issuer-backed', issuer_name: 'Backed', price: 1011.40, market_cap: 44000000, volume_24h: 2200000 }
    ]
  },
  {
    rwa_id: 1020,
    symbol: 'SGOV',
    name: 'iShares 0-3 Month Treasury Bond',
    slug: 'ishares-0-3-month-treasury-bond',
    asset_type: 'etf',
    description: 'Illustrative offline dataset for the local preview. Live mode uses CMC responses.',
    tradfi_market: 'NYSE Arca:SGOV',
    reference_price: 100.12,
    tokenized_market_cap: 280000000,
    tokenized_volume_24h: 4200000,
    representations: [
      { crypto_id: 52001, symbol: 'BUIDL', name: 'BlackRock USD Institutional Digital Liquidity Fund', issuer_id: 'issuer-blackrock', issuer_name: 'BlackRock', price: 100.10, market_cap: 195000000, volume_24h: 3100000 },
      { crypto_id: 52002, symbol: 'USDY2', name: 'Ondo tokenized treasury', issuer_id: 'issuer-ondo', issuer_name: 'Ondo', price: 100.15, market_cap: 85000000, volume_24h: 1100000 }
    ]
  }
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getDemoGroups(at = Date.now()) {
  const groups = clone(DEMO_GROUPS);
  const now = new Date(at).toISOString();
  for (const group of groups) {
    const observedAt = group.symbol === 'USTB' ? new Date(at - 22 * 60 * 1000).toISOString() : group.symbol === 'REIT' ? new Date(at - 25 * 60 * 1000).toISOString() : now;
    group.last_updated = observedAt;
    for (const token of group.representations) token.last_updated = observedAt;
  }
  return groups;
}

function getDemoSnapshots(rwaId, points = 48, at = Date.now()) {
  const group = DEMO_GROUPS.find((item) => String(item.rwa_id) === String(rwaId));
  if (!group) return [];
  const baseSpread = group.representations.length > 1
    ? Math.abs(group.representations[0].price - group.representations[1].price) / ((group.representations[0].price + group.representations[1].price) / 2) * 100
    : 0.06;
  const snapshots = [];
  const now = at;
  for (let i = points - 1; i >= 0; i -= 1) {
    const phase = (points - i) / 4;
    const burst = group.symbol === 'NVDA' && i === 17 ? 1.48 : 0;
    const spread = Math.max(0.03, baseSpread + Math.abs(Math.sin(phase)) * (group.symbol === 'TSLA' ? 0.32 : 0.12) + burst);
    const totalVolume = group.tokenized_volume_24h * (0.88 + Math.abs(Math.sin(phase * 0.7)) * 0.24);
    const largestIssuerShare = group.representations.length > 1
      ? Math.min(0.96, 0.5 + Math.abs(Math.cos(phase)) * 0.26)
      : 1;
    const firstIssuer = group.representations[0];
    const secondIssuer = group.representations[1];
    const issuerShares = firstIssuer ? [{ issuer_id: firstIssuer.issuer_id, issuer_name: firstIssuer.issuer_name, volume_share: largestIssuerShare, token_count: 1 }] : [];
    if (secondIssuer) issuerShares.push({ issuer_id: secondIssuer.issuer_id, issuer_name: secondIssuer.issuer_name, volume_share: 1 - largestIssuerShare, token_count: 1 });
    snapshots.push({
      observed_at: new Date(now - i * 15 * 60 * 1000).toISOString(),
      rwa_id: group.rwa_id,
      spread_pct: Number(spread.toFixed(4)),
      reference_price: group.reference_price * (1 + Math.sin(phase / 8) * 0.006),
      total_volume_24h: totalVolume,
      largest_issuer_share: largestIssuerShare,
      issuer_shares: issuerShares,
      hhi: largestIssuerShare ** 2 + (1 - largestIssuerShare) ** 2,
      freshness_seconds: 8 + Math.round(Math.abs(Math.sin(phase)) * 18),
      status: spread > 1 ? 'PARITY_ALERT' : spread > 0.5 ? 'WATCH' : 'ALIGNED',
      mode: 'demo'
    });
  }
  return snapshots;
}

function getDemoCandles(group, days = 14, at = Date.now()) {
  const base = Number(group?.reference_price) || 100;
  const seed = Number(group?.rwa_id) || 1;
  const vol = group?.asset_type === 'commodity' ? 0.011 : group?.asset_type === 'government_security' || group?.symbol === 'SGOV' ? 0.002 : 0.024;
  const out = [];
  let prevClose = base * (1 - vol * 1.4);
  for (let i = days - 1; i >= 0; i--) {
    const dayDate = new Date(at - i * 86400000).toISOString().slice(0, 10);
    const drift = Math.sin((days - i + seed) * 0.65) * vol + Math.cos((days - i) * 0.35 + seed) * (vol * 0.45);
    const open = prevClose;
    const close = i === 0 ? base : Math.max(0.01, open * (1 + drift * 0.6));
    const hiPad = Math.abs(Math.sin(seed + i)) * vol * 0.55;
    const loPad = Math.abs(Math.cos(seed * 2 + i)) * vol * 0.55;
    const high = Math.max(open, close) * (1 + hiPad);
    const low = Math.max(0.01, Math.min(open, close) * (1 - loPad));
    const volume = (Number(group?.tokenized_volume_24h) || 1000000) * (0.75 + Math.abs(Math.sin(i + seed)) * 0.5);
    out.push({
      date: dayDate,
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
      volume: Math.round(volume)
    });
    prevClose = close;
  }
  return out;
}

function getDemoPulse() {
  const pct24BySym = {
    NVDA: 4.82,
    GOLD: 1.94,
    USTB: 0.04,
    SPY: 0.91,
    TSLA: -2.65,
    AAPL: 1.38,
    COIN: -3.42,
    MSFT: 1.15,
    AMZN: 2.18,
    XAG: 2.74,
    GOOGL: 0.84,
    META: -1.24,
    MSTR: -4.18,
    REIT: 0.32,
    PLAT: 1.42,
    SGOV: 0.02
  };
  const pairsByType = { commodity: 420, stock: 96, etf: 68, government_security: 18, real_estate: 6 };
  const map = {};
  for (const g of DEMO_GROUPS) {
    const first = g.representations[0];
    if (!first) continue;
    const p24 = pct24BySym[g.symbol] ?? 0.5;
    map[String(g.rwa_id)] = {
      rwa_id: g.rwa_id,
      crypto_id: first.crypto_id,
      symbol: g.symbol,
      logo: null,
      percent_change_1h: Number((p24 * 0.18).toFixed(2)),
      percent_change_24h: p24,
      percent_change_7d: Number((p24 * 1.9).toFixed(2)),
      num_market_pairs: pairsByType[g.asset_type] || 24,
      price: g.reference_price
    };
  }
  return map;
}

function getDemoBenchmarks(at = Date.now(), windowDays = 14) {
  const days = [14, 30, 90].includes(Number(windowDays)) ? Number(windowDays) : 14;
  const specs = [
    { key: 'BTC', label: 'Bitcoin (BTC)', kind: 'crypto', rwa_id: null, seed: 7, base: 92400, vol: 0.031, drift: 0.004 },
    { key: 'ETH', label: 'Ethereum (ETH)', kind: 'crypto', rwa_id: null, seed: 11, base: 3320, vol: 0.036, drift: 0.003 },
    { key: 'GOLD', label: 'Gold (PAXG)', kind: 'commodity', rwa_id: 1002, seed: 2, base: 4400.21, vol: 0.010, drift: 0.002 },
    { key: 'NVDA', label: 'NVIDIA (NVDAX)', kind: 'stock', rwa_id: 1001, seed: 1, base: 226.46, vol: 0.026, drift: 0.005 },
    { key: 'USTB', label: 'US Treasury (TBILL)', kind: 'government_security', rwa_id: 1003, seed: 3, base: 100.07, vol: 0.0015, drift: 0.0002 }
  ];
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(new Date(at - i * 86400000).toISOString().slice(0, 10));
  const series = specs.map((s) => {
    const closes = [];
    let val = 100;
    for (let i = 0; i < days; i++) {
      if (i > 0) {
        const ret = s.drift + Math.sin(i * 0.7 + s.seed) * s.vol * 0.65;
        val = val * (1 + ret);
      }
      closes.push(Number(val.toFixed(2)));
    }
    const retPct = Number((closes[days - 1] - 100).toFixed(2));
    return {
      key: s.key,
      label: s.label,
      kind: s.kind,
      rwa_id: s.rwa_id,
      dates,
      days_available: days,
      normalized: closes,
      closes: closes.map((n) => Number(((n / 100) * s.base).toFixed(2))),
      change_24h_pct: Number((((closes[days - 1] - closes[days - 2]) / closes[days - 2]) * 100).toFixed(2)),
      return_14d_pct: retPct,
      return_window_pct: retPct
    };
  });
  return series;
}

module.exports = { DEMO_GROUPS, getDemoGroups, getDemoSnapshots, getDemoCandles, getDemoPulse, getDemoBenchmarks };
