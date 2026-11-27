const { getDemoGroups, getDemoSnapshots, getDemoCandles, getDemoPulse, getDemoBenchmarks } = require('./demo-data');
const { normalizeGroup, computeAnalysis, thresholds, number, dailyVolatilityPct, buildCorrelationMatrix } = require('./analysis');
const { makeReceipt, deriveEvents, scoreRollingMad } = require('./evidence');
const { ApiError } = require('./cmc');

function httpsUrl(value) {
  return typeof value === 'string' && /^https:\/\//i.test(value.trim()) ? value.trim() : null;
}

function dailyCandleTtlMs(now = new Date()) {
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5, 0);
  return Math.max(3600000, Math.min(14400000, nextMidnight - now.getTime()));
}

const ROOT = '/v5/real-world-assets';
const ALLOWED_ASSET_TYPES = ['stock', 'commodity', 'currency', 'government_security', 'etf', 'real_estate'];

/** Primary DEX slug defaults used by /v4/dex/spot-pairs/latest per chain slug. */
const CHAIN_DEX_DEFAULTS = {
  ethereum: { network_slug: 'ethereum', dex_slug: 'uniswap-v3' },
  solana: { network_slug: 'solana', dex_slug: 'raydium' },
  bnb: { network_slug: 'bsc', dex_slug: 'pancakeswap-v3' },
  arbitrum: { network_slug: 'arbitrum', dex_slug: 'uniswap-v3-arbitrum' },
  base: { network_slug: 'base', dex_slug: 'uniswap-v3-base' },
  polygon: { network_slug: 'polygon', dex_slug: 'uniswap-v3-polygon' }
};

function records(body) {
  if (!Array.isArray(body?.data?.rwa_assets)) {
    throw new ApiError('Unexpected CMC RWA response shape; no data was guessed.', 502);
  }
  return body.data.rwa_assets;
}

function integer(value, defaultValue, min, max) {
  if (value === undefined || value === '') return defaultValue;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ApiError(`Expected integer between ${min} and ${max}.`, 400);
  }
  return parsed;
}

function traceExcerpt(source) {
  const { raw, ...rest } = source;
  return {
    ...rest,
    response_excerpt: JSON.stringify(JSON.parse(raw), null, 2).slice(0, 6000)
  };
}

function validateIdentifier(value) {
  const identifier = String(value || '').trim();
  if (
    !identifier ||
    identifier.length > 100 ||
    identifier.includes('..') ||
    /[\r\n\t\0\\]/.test(identifier) ||
    !/^[A-Za-z0-9_$.\/ -]+$/.test(identifier)
  ) {
    throw new ApiError('Invalid single-asset identifier.', 400);
  }
  return identifier;
}

const DEMO_ISSUER_URLS = {
  'Paxos Trust Company': 'https://paxos.com',
  'Tether Holdings': 'https://tether.to',
  'Matrixdock': 'https://www.matrixdock.com',
  'BlackRock / Securitize': 'https://securitize.io',
  'Ondo Finance': 'https://ondo.finance',
  'Backed Finance': 'https://backed.fi',
  'Circle Internet Financial': 'https://www.circle.com',
  'Franklin Templeton': 'https://www.franklintempleton.com',
  'MakerDAO / Sky': 'https://sky.money',
  'Centrifuge': 'https://centrifuge.io'
};

function extractIssuerDirectory(groups) {
  const map = new Map();
  for (const group of groups) {
    const analysis = computeAnalysis(group, { mode: 'live', now: group.last_updated || new Date().toISOString() });
    const totalVol = analysis.metrics.total_volume_24h;
    for (const token of analysis.group.representations || []) {
      const id = String(token.issuer_id || token.issuer_name || 'unknown');
      const issuerName = token.issuer_name || 'Issuer not supplied';
      const existing = map.get(id) || {
        issuer_id: id,
        name: issuerName,
        website: DEMO_ISSUER_URLS[issuerName] || null,
        num_tokens: 0,
        linked_assets: []
      };
      existing.num_tokens++;
      existing.linked_assets.push({
        rwa_id: group.rwa_id,
        rwa_symbol: group.symbol,
        rwa_name: group.name,
        asset_type: group.asset_type,
        token_symbol: token.symbol,
        crypto_id: token.crypto_id,
        price: token.price,
        volume_24h: token.volume_24h,
        volume_share: totalVol > 0 && token.volume_24h !== null ? token.volume_24h / totalVol : null,
        wrapper_kind: token.wrapper_kind
      });
      map.set(id, existing);
    }
  }
  return map;
}

class ParityService {
  constructor(gateway, store) {
    this.gateway = gateway;
    this.store = store;
    this.receipts = new Map();
    this.scannedQuotes = new Map();
    this.demoAt = new Date().toISOString();
    this.demo = getDemoGroups(Date.parse(this.demoAt));
  }

  mode(query = {}) {
    const mode = query.mode || (this.gateway.key ? 'live' : 'demo');
    if (!['live', 'demo', 'replay'].includes(mode)) {
      throw new ApiError('Choose live, demo or replay.', 400);
    }
    return mode;
  }

  resolve(query, groups) {
    const fields = ['rwa_id', 'symbol', 'rwa_slug'].filter(
      (key) => query[key] !== undefined && query[key] !== ''
    );
    if (fields.length !== 1) {
      throw new ApiError('Supply exactly one asset ID, symbol or slug.', 400);
    }
    const field = fields[0];
    const value = String(query[field]);
    if (value.length > 100) {
      throw new ApiError('Identifier too long.', 400);
    }
    const matches = groups.filter(
      (group) => String(group[field === 'rwa_slug' ? 'slug' : field]).toLowerCase() === value.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new ApiError(
        matches.length ? 'Ambiguous identifier. Use the asset ID.' : 'Asset not found.',
        matches.length ? 409 : 404
      );
    }
    return matches[0];
  }

  catalogDemo(query) {
    if (query.asset_type && !ALLOWED_ASSET_TYPES.includes(query.asset_type)) {
      throw new ApiError('Unsupported asset type.', 400);
    }
    let groups = this.demo.map((group) => normalizeGroup(group));
    if (query.q) {
      const term = String(query.q).toLowerCase();
      groups = groups.filter((group) =>
        [group.name, group.symbol, group.slug].some((val) => val.toLowerCase().includes(term))
      );
    }
    if (query.asset_type) {
      groups = groups.filter((group) => group.asset_type === query.asset_type);
    }
    const start = integer(query.start, 1, 1, 10000);
    const limit = integer(query.limit, 50, 1, 250);
    const total = groups.length;
    groups.sort((a, b) => (b.tokenized_market_cap || 0) - (a.tokenized_market_cap || 0));

    return {
      groups: groups.slice(start - 1, start - 1 + limit),
      meta: {
        total_count: total,
        has_more: start - 1 + limit < total,
        next_start: start + limit,
        start,
        loaded_count: Math.min(limit, Math.max(0, total - start + 1))
      },
      traces: []
    };
  }

  catalogReplay(query) {
    if (query.asset_type && !ALLOWED_ASSET_TYPES.includes(query.asset_type)) {
      throw new ApiError('Unsupported asset type.', 400);
    }
    const policy = thresholds(query);
    const byId = new Map();
    for (const capture of this.store.data.captures) {
      for (const group of capture.groups) {
        byId.set(String(group.rwa_id), { group, capture });
      }
    }

    let entries = [...byId.values()];
    if (query.q) {
      const term = String(query.q).toLowerCase();
      entries = entries.filter(({ group }) =>
        [group.name, group.symbol, group.slug].some((val) => String(val || '').toLowerCase().includes(term))
      );
    }
    if (query.asset_type) {
      entries = entries.filter(({ group }) => group.asset_type === query.asset_type);
    }

    const groups = entries
      .map(({ group, capture }) => {
        const analysis = computeAnalysis(group, {
          ...policy,
          mode: 'live',
          now: capture.source.retrieved_at
        });
        return {
          ...group,
          capture_id: capture.id,
          parity_status: analysis.status,
          evidence_state: analysis.evidence.state,
          ...analysis.metrics,
          diagnostics: analysis.diagnostics,
          computed_at: analysis.computed_at
        };
      })
      .sort((a, b) => (b.tokenized_market_cap || 0) - (a.tokenized_market_cap || 0));

    return {
      mode: 'replay',
      groups,
      meta: { total_count: groups.length, loaded_count: groups.length, has_more: false },
      traces: []
    };
  }

  async catalog(query = {}) {
    const mode = this.mode(query);
    if (mode === 'demo') return { mode, ...this.catalogDemo(query) };
    if (mode === 'replay') return this.catalogReplay(query);

    if (query.asset_type && !ALLOWED_ASSET_TYPES.includes(query.asset_type)) {
      throw new ApiError('Unsupported asset type.', 400);
    }
    const start = integer(query.start, 1, 1, 10000);
    const limit = integer(query.limit, 250, 1, 250);
    const bypassCache = query.force === '1';

    if (query.all_stocks === '1') {
      const assetType = query.asset_type && query.asset_type !== '' ? query.asset_type : 'stock';
      const traces = [];
      let rows = [];
      let total = 0;
      for (let offset = 1; offset <= 10000; offset += 250) {
        const page = await this.gateway.get(
          `${ROOT}/map`,
          { start: offset, limit: 250, sort: 'name', asset_type: assetType },
          { ttlMs: 86400000, bypassCache }
        );
        traces.push(page.trace);
        const batch = records(page.body);
        total = page.body.data.total_size ?? (rows.length + batch.length);
        rows.push(...batch);
        if (!page.body.data.has_more || !batch.length) break;
      }
      const term = String(query.q || '').trim().toLowerCase();
      if (term) {
        rows = rows.filter((g) =>
          [g.name, g.symbol, g.slug].some((val) => String(val || '').toLowerCase().includes(term))
        );
      }
      const normalized = rows
        .map((group) => normalizeGroup(group))
        .sort((a, b) => (a.rwa_rank ?? 999999) - (b.rwa_rank ?? 999999));
      return {
        mode,
        groups: normalized,
        meta: {
          start: 1,
          loaded_count: normalized.length,
          total_count: normalized.length,
          directory_total: total,
          has_more: false,
          index_complete: true
        },
        traces: traces.slice(0, 2)
      };
    }

    if (query.q) {
      const term = String(query.q).trim();
      if (term.length > 80) {
        throw new ApiError('Search is limited to 80 characters.', 400);
      }
      const traces = [];
      if (/^[A-Za-z0-9._-]{1,20}$/.test(term)) {
        try {
          const exactRes = await this.gateway.get(
            `${ROOT}/map`,
            { symbol: term.toUpperCase() },
            { ttlMs: 86400000, bypassCache }
          );
          traces.push(exactRes.trace);
          const exactRows = records(exactRes.body).filter(
            (group) => !query.asset_type || group.asset_type === query.asset_type
          );
          if (exactRows.length) {
            return {
              mode,
              groups: exactRows.map((group) => normalizeGroup(group)),
              meta: {
                total_count: exactRows.length,
                loaded_count: exactRows.length,
                has_more: false,
                index_scanned: exactRows.length,
                index_total: exactRows.length,
                search_complete: true
              },
              traces
            };
          }
        } catch {
          // Non-exact symbol or multi-word name falls through to bounded directory scan
        }
      }

      let matches = [];
      let scanned = 0;
      let total = 0;
      for (let offset = 1; offset <= 5000; offset += 250) {
        const page = await this.gateway.get(
          `${ROOT}/map`,
          { start: offset, limit: 250, sort: 'name', asset_type: query.asset_type },
          { ttlMs: 86400000, bypassCache }
        );
        traces.push(page.trace);
        const rows = records(page.body);
        scanned += rows.length;
        total = page.body.data.total_size ?? scanned;
        const filtered = rows.filter((group) => {
          const matchesText = [group.name, group.symbol, group.slug].some((val) =>
            String(val || '').toLowerCase().includes(term.toLowerCase())
          );
          const matchesType = !query.asset_type || group.asset_type === query.asset_type;
          return matchesText && matchesType;
        });
        matches.push(...filtered);
        if (!page.body.data.has_more || matches.length >= 250) break;
      }
      return {
        mode,
        groups: matches.map((group) => normalizeGroup(group)),
        meta: {
          total_count: matches.length,
          loaded_count: matches.length,
          has_more: false,
          index_scanned: scanned,
          index_total: total,
          search_complete: scanned >= total
        },
        traces
      };
    }

    const result = await this.gateway.get(
      `${ROOT}/assets/list`,
      { start, limit, sort: 'tokenized_market_cap', sort_dir: 'desc', convert: 'USD', asset_type: query.asset_type },
      { ttlMs: 3600000, staleTtlMs: 21600000, bypassCache }
    );
    const groups = records(result.body).map((group) => normalizeGroup(group));
    const data = result.body.data;

    return {
      mode,
      groups,
      meta: {
        start,
        loaded_count: groups.length,
        total_count: data.total_size ?? null,
        has_more: !!data.has_more,
        next_start: data.has_more ? start + groups.length : null
      },
      traces: [result.trace]
    };
  }

  register(analysis, sources) {
    const receipt = makeReceipt(analysis, sources);
    const id = receipt.receipt_hash;
    this.receipts.set(id, receipt);
    if (this.receipts.size > 512) {
      this.receipts.delete(this.receipts.keys().next().value);
    }
    return { ...analysis, receipt_id: id };
  }

  getReceipt(id) {
    const receipt = this.receipts.get(id);
    if (!receipt) {
      throw new ApiError('This analysis receipt expired. Open a saved capture or refresh the asset.', 410);
    }
    return receipt;
  }

  async analyze(query = {}) {
    const mode = this.mode(query);
    const policy = thresholds(query);
    let group;
    const sources = [];
    const warnings = [];
    let now;
    let capture;

    if (mode === 'demo') {
      group = this.resolve(query, this.demo);
      now = this.demoAt;
    } else if (mode === 'replay') {
      capture = query.capture_id
        ? this.store.find(query.capture_id)
        : [...this.store.data.captures].reverse().find((item) => {
            try {
              return !!this.resolve(query, item.groups);
            } catch {
              return false;
            }
          });
      if (!capture) {
        throw new ApiError('No retained capture for this asset. Capture live data first.', 404);
      }
      group = this.resolve(query, capture.groups);
      sources.push(capture.source);
      now = capture.source.retrieved_at;
    } else {
      const ids = ['rwa_id', 'symbol', 'rwa_slug'].filter((key) => query[key]);
      if (ids.length !== 1) {
        throw new ApiError('Supply exactly one identifier.', 400);
      }
      const identifier = validateIdentifier(query[ids[0]]);
      const params = { [ids[0]]: identifier };
      const bypassCache = query.force === '1';
      const cachedScan = !bypassCache && ids[0] === 'rwa_id' ? this.scannedQuotes.get(String(identifier)) : null;
      if (cachedScan && Date.now() - cachedScan.at < 180000) {
        group = cachedScan.group;
        sources.push({ ...cachedScan.source, cache_hit: true });
      } else {
        const quotes = await this.gateway.get(
          `${ROOT}/quotes/latest`,
          { ...params, convert: 'USD' },
          { ttlMs: 180000, staleTtlMs: 600000, bypassCache }
        );
        group = this.resolve(query, records(quotes.body));
        sources.push(quotes.source);
        if (group?.rwa_id != null) {
          this.scannedQuotes.set(String(group.rwa_id), { group, source: quotes.source, at: Date.now() });
        }
      }
      try {
        const info = await this.gateway.get(
          `${ROOT}/info`,
          params,
          { ttlMs: 86400000, staleTtlMs: 172800000, bypassCache }
        );
        const meta = this.resolve(query, records(info.body));
        group = normalizeGroup(group, normalizeGroup(meta));
        sources.push(info.source);
      } catch (error) {
        warnings.push(`Asset metadata unavailable: ${error.message}`);
      }
    }

    const calculation = computeAnalysis(group, { ...policy, mode: mode === 'replay' ? 'live' : mode, now });
    calculation.mode = mode;
    calculation.warnings = warnings;

    if (mode === 'replay') {
      const selectedAt = Date.parse(group.last_updated || now);
      const all = this.store.capturesFor(group.rwa_id);
      const selectedIndex = all.findIndex((item) => item.id === capture.id);
      const previous = all
        .slice(0, selectedIndex)
        .filter((item) => {
          const found = item.groups.find((x) => String(x.rwa_id) === String(group.rwa_id));
          return found && Date.parse(found.last_updated || item.source.retrieved_at) < selectedAt;
        })
        .at(-1);

      if (previous) {
        const priorGroup = previous.groups.find((g) => String(g.rwa_id) === String(group.rwa_id));
        const prior = computeAnalysis(priorGroup, { ...policy, mode: 'live', now: previous.source.retrieved_at });
        const current = calculation.metrics.cross_token_spread_pct;
        const before = prior.metrics.cross_token_spread_pct;
        calculation.replay_comparison = {
          previous_capture_id: previous.id,
          previous_at: priorGroup.last_updated || previous.source.retrieved_at,
          previous_status: prior.status,
          previous_spread_pct: before,
          previous_eligible_count: prior.metrics.eligible_representation_count,
          previous_largest_issuer_share: prior.metrics.largest_issuer_share,
          spread_change_pp: before !== null && current !== null ? current - before : null,
          source: 'Two retained CMC quote responses; same current rule; observed timestamps, not a continuous price history.'
        };
        sources.push(previous.source);
      }
    }

    calculation.traces = sources.map(traceExcerpt);
    calculation.capture_ids = this.store
      .capturesFor(calculation.identity.rwa_id)
      .slice(-12)
      .map((item) => ({ id: item.id, at: item.source.retrieved_at }));
    calculation.source_observed_at = group.last_updated || calculation.group.last_updated;
    calculation.replay_at = mode === 'replay' ? now : null;

    return { analysis: this.register(calculation, sources) };
  }

  async scan(query = {}) {
    const mode = this.mode(query);
    const policy = thresholds(query);
    const bypassCache = query.force === '1';
    let groups;
    const sources = [];

    if (mode === 'demo') {
      groups = this.demo;
    } else if (mode === 'replay') {
      return this.catalogReplay(query);
    } else {
      let ids = query.ids ? String(query.ids).split(',') : null;
      if (!ids) {
        const list = await this.catalog(query);
        ids = list.groups.filter((group) => group.rwa_id != null).map((group) => String(group.rwa_id));
      }
      if (ids.length > 250 || ids.some((id) => !/^\d+$/.test(id))) {
        throw new ApiError('Scan 1–250 numeric RWA IDs.', 400);
      }
      if (!ids.length) {
        return { mode, summaries: [], meta: { requested: 0, analyzed: 0 } };
      }
      groups = [];
      for (let i = 0; i < ids.length; i += 100) {
        const result = await this.gateway.get(
          `${ROOT}/quotes/latest`,
          {
            rwa_id: ids.slice(i, i + 100).join(','),
            convert: 'USD',
            skip_invalid: 'true'
          },
          { ttlMs: 180000, staleTtlMs: 600000, bypassCache }
        );
        const batchRows = records(result.body);
        const nowTs = Date.now();
        for (const item of batchRows) {
          if (item?.rwa_id != null) {
            this.scannedQuotes.set(String(item.rwa_id), { group: item, source: result.source, at: nowTs });
          }
        }
        if (this.scannedQuotes.size > 512) {
          for (const k of this.scannedQuotes.keys()) {
            this.scannedQuotes.delete(k);
            if (this.scannedQuotes.size <= 400) break;
          }
        }
        groups.push(...batchRows);
        sources.push(result.trace);
      }
    }

    const analyses = groups.map((group) =>
      computeAnalysis(group, { ...policy, mode, now: mode === 'demo' ? this.demoAt : undefined })
    );
    const momentumByCryptoId = new Map();
    const logoByCryptoId = new Map();
    const demoPulse = mode === 'demo' ? getDemoPulse() : null;

    if (mode === 'live' && query.include_momentum !== '0') {
      const primaryIds = [];
      for (const a of analyses) {
        const spot =
          a.group.representations.find((r) => r.wrapper_kind === 'SPOT_WRAPPER' && /^\d+$/.test(String(r.crypto_id || ''))) ||
          a.group.representations.find((r) => /^\d+$/.test(String(r.crypto_id || '')));
        if (spot) primaryIds.push(String(spot.crypto_id));
      }
      const uniqueIds = [...new Set(primaryIds)];
      for (let i = 0; i < uniqueIds.length; i += 100) {
        const batch = uniqueIds.slice(i, i + 100).join(',');
        try {
          const infoRes = await this.gateway.get(
            '/v2/cryptocurrency/info',
            { id: batch, skip_invalid: 'true' },
            { ttlMs: 86400000 }
          );
          for (const [id, item] of Object.entries(infoRes.body?.data || {})) {
            const safeLogo = httpsUrl(item?.logo);
            if (safeLogo) logoByCryptoId.set(String(id), safeLogo);
          }
        } catch {
          // Optional logo enrichment must not block parity scan
        }
        try {
          const quoteRes = await this.gateway.get(
            '/v2/cryptocurrency/quotes/latest',
            { id: batch, convert: 'USD', skip_invalid: 'true' },
            { ttlMs: 180000, bypassCache }
          );
          for (const [id, item] of Object.entries(quoteRes.body?.data || {})) {
            const qUsd = item?.quote?.USD || {};
            momentumByCryptoId.set(String(id), {
              price: number(qUsd.price),
              percent_change_1h: number(qUsd.percent_change_1h),
              percent_change_24h: number(qUsd.percent_change_24h),
              percent_change_7d: number(qUsd.percent_change_7d),
              num_market_pairs: number(item?.num_market_pairs)
            });
          }
        } catch {
          // Optional 24h momentum lookup must not block parity scan
        }
      }
    }

    const summaries = analyses.map((analysis) => {
      const reps = (analysis.group.representations || []).filter((r) => /^\d+$/.test(String(r.crypto_id || '')));
      const primaryRep = reps.find((r) => r.wrapper_kind === 'SPOT_WRAPPER') || reps[0];
      const cid = primaryRep ? String(primaryRep.crypto_id) : null;
      const mom = mode === 'demo' ? demoPulse?.[String(analysis.identity.rwa_id)] : cid ? momentumByCryptoId.get(cid) : null;
      const resolvedLogo =
        (cid && logoByCryptoId.get(cid)) ||
        reps.map((r) => logoByCryptoId.get(String(r.crypto_id))).find(Boolean) ||
        analysis.group.logo ||
        null;
      return {
        ...analysis.identity,
        rwa_rank: analysis.group.rwa_rank,
        tradfi_market: analysis.group.tradfi_market,
        tradfi_markets: analysis.group.tradfi_markets,
        average_tokenized_price: analysis.group.reference_price,
        logo: resolvedLogo,
        primary_crypto_id: cid ? Number(cid) : null,
        percent_change_1h: mom?.percent_change_1h ?? null,
        percent_change_24h: mom?.percent_change_24h ?? null,
        percent_change_7d: mom?.percent_change_7d ?? null,
        num_market_pairs: mom?.num_market_pairs ?? null,
        parity_status: analysis.status,
        evidence_state: analysis.evidence.state,
        ...analysis.metrics,
        diagnostics: analysis.diagnostics,
        tokenized_market_cap: analysis.group.tokenized_market_cap,
        tokenized_volume_24h: analysis.group.tokenized_volume_24h,
        computed_at: analysis.computed_at
      };
    });

    return {
      mode,
      summaries,
      meta: { requested: query.ids ? query.ids.split(',').length : groups.length, analyzed: summaries.length },
      traces: sources
    };
  }

  history(query = {}) {
    const mode = this.mode(query);
    const policy = thresholds(query);
    let snapshots;

    if (mode === 'demo') {
      const group = this.resolve(query, this.demo);
      snapshots = getDemoSnapshots(group.rwa_id, 48, Date.parse(this.demoAt));
      if (group.representations.length < 2) {
        snapshots = snapshots.map((row) => ({ ...row, spread_pct: null }));
      }
    } else {
      if (!query.rwa_id) {
        throw new ApiError('rwa_id is required for history.', 400);
      }
      let captures = this.store.capturesFor(query.rwa_id);
      if (mode === 'replay' && query.capture_id) {
        const index = captures.findIndex((item) => item.id === query.capture_id);
        if (index < 0) throw new ApiError('Capture not found for this asset.', 404);
        captures = captures.slice(0, index + 1);
      }
      snapshots = captures.map((capture) => {
        const group = capture.groups.find((g) => String(g.rwa_id) === String(query.rwa_id));
        const analysis = computeAnalysis(group, { ...policy, mode: 'live', now: capture.source.retrieved_at });
        return {
          rwa_id: group.rwa_id,
          observed_at: group.last_updated || capture.source.retrieved_at,
          spread_pct: analysis.metrics.cross_token_spread_pct,
          raw_dispersion_pct: analysis.metrics.raw_price_dispersion_pct,
          largest_issuer_share: analysis.metrics.largest_issuer_share,
          status: analysis.status,
          capture_id: capture.id,
          mode: 'live'
        };
      });
    }

    snapshots = scoreRollingMad(snapshots);

    return {
      mode,
      snapshots,
      events: deriveEvents(snapshots, policy),
      thresholds: policy,
      legacy_note: 'Legacy v1 history is preserved on disk, but excluded because its unit policy was not comparable.'
    };
  }

  demoOhlcvHistory(rwaId) {
    const group = this.demo.find((item) => String(item.rwa_id) === String(rwaId));
    if (!group) return { available: false, reason: 'Demo group not found.' };
    const candles = getDemoCandles(group, 14, Date.parse(this.demoAt));
    const snaps = getDemoSnapshots(group.rwa_id, 14, Date.parse(this.demoAt));
    const daily = candles.map((c, idx) => ({
      date: c.date,
      mean_close: c.close,
      spread_pct: group.representations.length >= 2 ? snaps[idx]?.spread_pct ?? null : null,
      wrappers: group.representations.length,
      total_volume: c.volume
    }));
    return {
      available: true,
      source_endpoint: 'demo-ohlcv',
      note: 'Illustrative 14-day OHLC candlesticks and modeled wrapper trajectory.',
      qualified_units: group.representations.length >= 2,
      tokens: group.representations.slice(0, 1).map((t) => ({ crypto_id: t.crypto_id, symbol: t.symbol, points: candles.length })),
      candles,
      volatility_14d_pct: dailyVolatilityPct(candles.map((c) => c.close)),
      daily,
      traces: []
    };
  }

  /**
   * Reconstructs multi-day daily OHLC candlesticks, volatility & spread context from CMC's Startup-accessible
   * /v2/cryptocurrency/ohlcv/historical endpoint (1 credit across multiple token IDs).
   */
  async wrapperOhlcvHistory(rwaId) {
    const captures = this.store.capturesFor(rwaId);
    const latestGroup = captures.at(-1)?.groups.find((g) => String(g.rwa_id) === String(rwaId));
    if (!latestGroup) return { available: false, reason: 'Load live quotes first to resolve wrapper IDs.' };

    const analysis = computeAnalysis(latestGroup, { mode: 'live', now: captures.at(-1).source.retrieved_at });
    const eligible = analysis.group.representations.filter((r) => r.eligible && r.crypto_id);
    const candidates = eligible.length >= 2
      ? eligible
      : analysis.group.representations.filter((r) => r.cluster_role === 'IN_CLUSTER' && r.crypto_id);
    const chosen = (candidates.length ? candidates : analysis.group.representations.filter((r) => r.crypto_id)).slice(0, 4);
    if (!chosen.length) return { available: false, reason: 'No spot wrapper IDs available for historical OHLCV.' };

    const traces = [];
    // Probe /v5/real-world-assets/quotes/historical only if not known restricted
    let rwaHistNote = 'Startup tier uses per-wrapper /v2/cryptocurrency/ohlcv/historical fallback.';
    const capState = this.gateway.capabilities[`${ROOT}/quotes/historical`];
    if (!capState || capState.state === 'AVAILABLE') {
      try {
        const rh = await this.gateway.get(
          `${ROOT}/quotes/historical`,
          { rwa_id: rwaId, count: 14, interval: '1d', convert: 'USD' },
          { ttlMs: 900000 }
        );
        traces.push(traceExcerpt(rh.source));
        return {
          available: true,
          source_endpoint: `${ROOT}/quotes/historical`,
          qualified_units: eligible.length >= 2,
          data: rh.body.data,
          traces
        };
      } catch (err) {
        rwaHistNote = `RWA historical endpoint unavailable (${err.statusCode || err.message}); reconstructed via /v2/cryptocurrency/ohlcv/historical.`;
      }
    }

    try {
      const ids = chosen.map((c) => c.crypto_id).join(',');
      const res = await this.gateway.get(
        '/v2/cryptocurrency/ohlcv/historical',
        { id: ids, count: 14, interval: 'daily', convert: 'USD' },
        { ttlMs: dailyCandleTtlMs(), staleTtlMs: 86400000 }
      );
      traces.push(traceExcerpt(res.source));

      const rawData = res.body?.data || {};
      const byDay = new Map();
      let primaryCandles = [];
      const seriesTokens = chosen.map((token, idx) => {
        const record = rawData[String(token.crypto_id)] || (rawData.id === token.crypto_id ? rawData : null);
        const quotes = Array.isArray(record?.quotes) ? record.quotes : [];
        const tokenCandles = [];
        for (const q of quotes) {
          const day = String(q.time_close || q.quote?.USD?.timestamp || '').slice(0, 10);
          const open = number(q.quote?.USD?.open);
          const high = number(q.quote?.USD?.high);
          const low = number(q.quote?.USD?.low);
          const close = number(q.quote?.USD?.close);
          const vol = number(q.quote?.USD?.volume);
          if (!day || close === null || !(close > 0)) continue;
          if (!byDay.has(day)) byDay.set(day, []);
          byDay.get(day).push({ symbol: token.symbol, close, volume: vol });
          tokenCandles.push({
            date: day,
            open: open ?? close,
            high: high ?? close,
            low: low ?? close,
            close,
            volume: vol
          });
        }
        if (idx === 0 || (!primaryCandles.length && tokenCandles.length)) {
          primaryCandles = tokenCandles;
        }
        return {
          crypto_id: token.crypto_id,
          symbol: token.symbol,
          points: quotes.length,
          volatility_14d_pct: dailyVolatilityPct(tokenCandles.map((c) => c.close))
        };
      });

      const daily = [...byDay.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, points]) => {
          const closes = points.map((p) => p.close);
          const mean = closes.reduce((s, v) => s + v, 0) / closes.length;
          const spreadPct = closes.length >= 2 && mean > 0
            ? ((Math.max(...closes) - Math.min(...closes)) / mean) * 100
            : null;
          return {
            date: day,
            mean_close: mean,
            spread_pct: spreadPct,
            wrappers: points.length,
            total_volume: points.reduce((s, p) => s + (p.volume || 0), 0)
          };
        });

      return {
        available: true,
        source_endpoint: '/v2/cryptocurrency/ohlcv/historical',
        note: rwaHistNote,
        qualified_units: eligible.length >= 2,
        tokens: seriesTokens,
        candles: primaryCandles,
        volatility_14d_pct: dailyVolatilityPct(primaryCandles.map((c) => c.close)),
        daily,
        traces
      };
    } catch (error) {
      return { available: false, reason: error.message, note: rwaHistNote, traces };
    }
  }

  /**
   * Resolves on-chain contract addresses, deployment chains, official links (/v2/cryptocurrency/info)
   * and verified DEX pool liquidity (/v4/dex/spot-pairs/latest) for an asset's wrappers.
   */
  async enrichment(query = {}) {
    const mode = this.mode(query);
    if (mode === 'demo') {
      const group = this.resolve(query, this.demo);
      return {
        mode,
        available: true,
        note: 'Illustrative demo chain & DEX depth fixtures.',
        wrappers: (group.representations || []).map((t, idx) => ({
          crypto_id: t.crypto_id,
          symbol: t.symbol,
          platform: idx === 0 ? 'Ethereum' : 'Solana',
          contract_address: idx === 0 ? '0xDEMO...0001' : 'So11...DEMO',
          urls: { website: [], technical_doc: [], explorer: [] },
          dex_pools: [
            {
              dex: idx === 0 ? 'uniswap-v3' : 'raydium',
              pair: `${t.symbol}/USDC`,
              liquidity_usd: idx === 0 ? 4850000 : 38000,
              volume_24h: idx === 0 ? 1120000 : 19400
            }
          ],
          total_dex_liquidity_usd: idx === 0 ? 4850000 : 38000,
          thin_liquidity: idx !== 0
        })),
        traces: []
      };
    }

    const rwaId = validateIdentifier(query.rwa_id || '');
    const capture = [...this.store.data.captures].reverse().find((c) =>
      c.groups.some((g) => String(g.rwa_id) === String(rwaId))
    );
    let group = capture?.groups.find((g) => String(g.rwa_id) === String(rwaId));

    const traces = [];
    if (!group && mode === 'live') {
      const quotes = await this.gateway.get(`${ROOT}/quotes/latest`, { rwa_id: rwaId, convert: 'USD' });
      group = normalizeGroup(records(quotes.body)[0]);
      traces.push(traceExcerpt(quotes.source));
    }
    if (!group) {
      throw new ApiError('No retained or live asset found for enrichment.', 404);
    }
    if (mode === 'replay') {
      return {
        mode,
        available: false,
        note: 'Replay mode inspects retained RWA quote captures only. Switch to Live to fetch /v2/cryptocurrency/info and /v4/dex/spot-pairs/latest.',
        wrappers: [],
        traces: []
      };
    }

    const tokens = (group.representations || []).filter((t) => /^\d+$/.test(String(t.crypto_id || ''))).slice(0, 10);
    if (!tokens.length) {
      return { mode, available: false, note: 'No numeric wrapper crypto_id values available.', wrappers: [], traces };
    }

    let infoMap = {};
    try {
      const infoRes = await this.gateway.get(
        '/v2/cryptocurrency/info',
        { id: tokens.map((t) => t.crypto_id).join(','), skip_invalid: 'true' },
        { ttlMs: 86400000 }
      );
      traces.push(traceExcerpt(infoRes.source));
      infoMap = infoRes.body?.data || {};
    } catch (err) {
      return {
        mode,
        available: false,
        note: `On-chain metadata lookup returned an upstream notice (${err.message}).`,
        wrappers: [],
        traces
      };
    }

    const wrappers = [];
    let dexProbes = 0;

    for (const token of tokens) {
      const meta = infoMap[String(token.crypto_id)] || {};
      const contracts = Array.isArray(meta.contract_address) ? meta.contract_address : [];
      const deployments = [];

      if (meta.platform?.token_address) {
        deployments.push({
          network: meta.platform.name || 'Unknown',
          slug: meta.platform.slug || '',
          address: meta.platform.token_address
        });
      }
      for (const c of contracts) {
        const addr = c.contract_address;
        const slug = c.platform?.coin?.slug || '';
        const name = c.platform?.name || '';
        if (addr && !deployments.some((d) => d.address.toLowerCase() === addr.toLowerCase() && d.slug === slug)) {
          deployments.push({ network: name, slug, address: addr });
        }
      }

      const dexPools = [];
      // Probe up to 3 DEX-compatible token deployments per asset inspection to protect credit budget
      const probeTargets = deployments.filter((d) => CHAIN_DEX_DEFAULTS[d.slug]);
      if (probeTargets.length && dexProbes < 3) {
        const target = probeTargets[0];
        const cfg = CHAIN_DEX_DEFAULTS[target.slug];
        dexProbes++;
        try {
          const dexRes = await this.gateway.get(
            '/v4/dex/spot-pairs/latest',
            {
              network_slug: cfg.network_slug,
              dex_slug: cfg.dex_slug,
              base_asset_contract_address: target.address,
              limit: 5
            },
            { ttlMs: 600000, staleTtlMs: 1800000 }
          );
          traces.push(traceExcerpt(dexRes.source));
          const targetAddrLower = target.address.toLowerCase();
          const rawPairs = Array.isArray(dexRes.body?.data) ? dexRes.body.data : [];
          for (const pair of rawPairs) {
            const baseAddr = String(pair.base_asset_contract_address || '').toLowerCase();
            const quoteAddr = String(pair.quote_asset_contract_address || '').toLowerCase();
            if (baseAddr !== targetAddrLower && quoteAddr !== targetAddrLower) continue;
            const q = pair.quote?.[0] || {};
            dexPools.push({
              dex: cfg.dex_slug,
              network: cfg.network_slug,
              pair: pair.name,
              pair_address: pair.contract_address,
              price: number(q.price),
              liquidity_usd: number(q.liquidity),
              volume_24h: number(q.volume_24h),
              last_updated: q.last_updated || null
            });
          }
        } catch (err) {
          // Record unavailable DEX depth cleanly without failing metadata enrichment
        }
      }

      dexPools.sort((a, b) => (b.liquidity_usd || 0) - (a.liquidity_usd || 0));

      const totalLiquidity = dexPools.length
        ? dexPools.reduce((sum, pool) => sum + (pool.liquidity_usd || 0), 0)
        : null;

      wrappers.push({
        crypto_id: token.crypto_id,
        symbol: token.symbol,
        name: meta.name || token.name,
        logo: httpsUrl(meta.logo),
        platform: deployments[0]?.network || 'Native / Unlisted',
        contract_address: deployments[0]?.address || null,
        deployments,
        urls: {
          website: meta.urls?.website || [],
          technical_doc: meta.urls?.technical_doc || [],
          explorer: meta.urls?.explorer || []
        },
        dex_pools: dexPools,
        total_dex_liquidity_usd: totalLiquidity,
        thin_liquidity: totalLiquidity !== null && totalLiquidity < 50000
      });
    }

    return {
      mode,
      available: true,
      wrappers,
      traces
    };
  }

  async macroContext(query = {}) {
    const mode = this.mode(query);
    if (mode === 'demo') {
      return {
        mode,
        available: true,
        illustrative: true,
        btc_dominance: 58.2,
        eth_dominance: 13.4,
        total_market_cap_usd: 2150000000000,
        total_volume_24h_usd: 94000000000,
        fear_greed_value: 28,
        fear_greed_label: 'Fear (Demo fixture)',
        traces: []
      };
    }
    if (mode !== 'live') {
      return {
        mode,
        available: false,
        reason: 'Global macro endpoints run in Live mode; Replay isolates recorded RWA captures.',
        traces: []
      };
    }

    const traces = [];
    let gm = null;
    let fg = null;
    try {
      const res = await this.gateway.get(
        '/v1/global-metrics/quotes/latest',
        { convert: 'USD' },
        { ttlMs: 300000, staleTtlMs: 900000, bypassCache: query.force === '1' }
      );
      traces.push(traceExcerpt(res.source));
      gm = res.body?.data || null;
    } catch {}
    try {
      const res = await this.gateway.get(
        '/v3/fear-and-greed/latest',
        {},
        { ttlMs: 300000, staleTtlMs: 900000, bypassCache: query.force === '1' }
      );
      traces.push(traceExcerpt(res.source));
      fg = res.body?.data || null;
    } catch {}

    if (!gm && !fg) {
      return { mode, available: false, reason: 'Global macro endpoints unavailable.', traces };
    }

    return {
      mode,
      available: true,
      btc_dominance: number(gm?.btc_dominance),
      eth_dominance: number(gm?.eth_dominance),
      total_market_cap_usd: number(gm?.quote?.USD?.total_market_cap),
      total_volume_24h_usd: number(gm?.quote?.USD?.total_volume_24h),
      fear_greed_value: number(fg?.value),
      fear_greed_label: fg?.value_classification || null,
      updated_at: gm?.last_updated || fg?.update_time || new Date().toISOString(),
      traces
    };
  }

  async issuers(query = {}) {
    const mode = this.mode(query);
    if (mode !== 'live') {
      const groups = mode === 'demo' ? this.demo : (await this.catalog({ mode })).groups;
      const map = extractIssuerDirectory(groups);
      if (query.issuer_id) {
        const single = map.get(String(query.issuer_id));
        if (!single) {
          throw new ApiError('Issuer not found in this dataset.', 404);
        }
        return { mode, issuers: [single], details: single, traces: [] };
      }
      const issuers = [...map.values()].sort((a, b) => b.num_tokens - a.num_tokens);
      return { mode, issuers, traces: [] };
    }

    const bypassCache = query.force === '1';
    const endpoint = query.issuer_id ? '/issuers' : '/issuers/list';
    const params = query.issuer_id ? { issuer_id: query.issuer_id } : { limit: 100 };
    const result = await this.gateway.get(ROOT + endpoint, params, {
      ttlMs: 86400000,
      staleTtlMs: 172800000,
      bypassCache
    });

    // Cross-link observed RWA groups from local captures for richer issuer context
    const latestById = new Map();
    for (const capture of this.store.data.captures) {
      for (const g of capture.groups) latestById.set(String(g.rwa_id), g);
    }
    const dirMap = extractIssuerDirectory([...latestById.values()]);
    const details = query.issuer_id ? result.body.data : null;
    let linkedAssets = [];
    if (query.issuer_id) {
      const hit = dirMap.get(String(query.issuer_id));
      if (hit) linkedAssets = hit.linked_assets;
    }

    return {
      mode,
      issuers: result.body.data?.issuers || [],
      details: details ? { ...details, linked_assets_in_captures: linkedAssets } : null,
      traces: [result.trace]
    };
  }

  /**
   * Benchmarks tokenized RWAs against BTC (1) and ETH (1027) over a 14/30/90-day daily OHLCV window
   * and computes a strict intersecting-date Pearson daily-return correlation matrix.
   */
  async benchmarks(query = {}) {
    const mode = this.mode(query);
    const windowDays = [14, 30, 90].includes(Number(query.window)) ? Number(query.window) : 14;
    if (mode === 'demo') {
      const series = getDemoBenchmarks(Date.parse(this.demoAt), windowDays).map((s) => ({
        ...s,
        volatility_14d_pct: dailyVolatilityPct(s.closes),
        volatility_window_pct: dailyVolatilityPct(s.closes)
      }));
      return {
        mode,
        window_days: windowDays,
        available: true,
        illustrative: true,
        series,
        correlation: buildCorrelationMatrix(series),
        traces: []
      };
    }
    if (mode === 'replay') {
      return {
        mode,
        window_days: windowDays,
        available: false,
        reason: 'Cross-asset BTC/ETH benchmark correlations run in Live or Demo mode.',
        traces: []
      };
    }

    const defaults = [
      { key: 'BTC', label: 'Bitcoin (BTC)', kind: 'crypto', crypto_id: 1, rwa_id: null },
      { key: 'ETH', label: 'Ethereum (ETH)', kind: 'crypto', crypto_id: 1027, rwa_id: null },
      { key: 'GOLD', label: 'Gold (PAXG)', kind: 'commodity', crypto_id: 4705, rwa_id: 1 },
      { key: 'NVDA', label: 'NVIDIA (NVDAX)', kind: 'stock', crypto_id: 36992, rwa_id: 2 },
      { key: 'QQQ', label: 'Invesco QQQ (QQQX)', kind: 'etf', crypto_id: 37057, rwa_id: 118 }
    ];

    let specs = [...defaults];
    if (query.extra) {
      const extraTokens = String(query.extra)
        .split(',')
        .map((pair) => pair.split(':'))
        .filter(([cid, lbl]) => /^\d+$/.test(cid || '') && lbl)
        .slice(0, 3);
      for (const [cid, lbl, rwaId] of extraTokens) {
        if (!specs.some((s) => String(s.crypto_id) === String(cid))) {
          specs.push({
            key: String(lbl).slice(0, 12).toUpperCase(),
            label: `${String(lbl).slice(0, 24)}`,
            kind: 'rwa',
            crypto_id: Number(cid),
            rwa_id: /^\d+$/.test(rwaId || '') ? Number(rwaId) : null
          });
        }
      }
    }

    // Always request count=90 once so 14d / 30d / 90d window toggles slice the shared daily cache with zero extra calls
    const res = await this.gateway.get(
      '/v2/cryptocurrency/ohlcv/historical',
      { id: specs.map((s) => s.crypto_id).join(','), count: 90, interval: 'daily', convert: 'USD' },
      { ttlMs: dailyCandleTtlMs(), staleTtlMs: 86400000, bypassCache: query.force === '1' }
    );
    const rawData = res.body?.data || {};
    const series = [];

    for (const s of specs) {
      const rec = rawData[String(s.crypto_id)];
      const quotes = Array.isArray(rec?.quotes) ? rec.quotes : [];
      const points = quotes
        .map((q) => ({
          date: String(q.time_close || q.quote?.USD?.timestamp || '').slice(0, 10),
          close: number(q.quote?.USD?.close)
        }))
        .filter((p) => p.date && p.close !== null && p.close > 0)
        .slice(-windowDays);
      if (points.length < 3) continue;
      const base = points[0].close;
      const normalized = points.map((p) => Number(((p.close / base) * 100).toFixed(2)));
      const closes = points.map((p) => p.close);
      const vol = dailyVolatilityPct(closes);
      const retPct = Number((normalized.at(-1) - 100).toFixed(2));
      series.push({
        key: s.key,
        label: s.label,
        kind: s.kind,
        rwa_id: s.rwa_id,
        crypto_id: s.crypto_id,
        dates: points.map((p) => p.date),
        days_available: points.length,
        closes,
        normalized,
        change_24h_pct:
          closes.length >= 2 ? Number((((closes.at(-1) - closes.at(-2)) / closes.at(-2)) * 100).toFixed(2)) : null,
        return_14d_pct: retPct,
        return_window_pct: retPct,
        volatility_14d_pct: vol,
        volatility_window_pct: vol
      });
    }

    return {
      mode,
      window_days: windowDays,
      available: series.length > 0,
      series,
      correlation: buildCorrelationMatrix(series),
      traces: [traceExcerpt(res.source)]
    };
  }
}

module.exports = { ParityService, records, integer, validateIdentifier };
