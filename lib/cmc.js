const https = require('node:https');
const { hash, number } = require('./analysis');

function createCmcAgent() {
  const agent = new https.Agent({
    keepAlive: true,
    keepAliveMsecs: 5000,
    maxSockets: 1,
    maxFreeSockets: 1
  });
  agent.on('free', (socket) => {
    socket.unref();
  });
  return agent;
}

function ipv4HttpsFetch(url, options = {}) {
  const agent = options.agent || ipv4HttpsFetch.sharedAgent;
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err, resetPool = false) => {
      if (resetPool && agent === ipv4HttpsFetch.sharedAgent) {
        ipv4HttpsFetch.resetAgent();
      }
      if (settled) return;
      settled = true;
      options.signal?.removeEventListener('abort', onAbort);
      reject(err);
    };

    const parsed = new URL(url);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: options.method || 'GET',
        family: 4,
        agent,
        headers: { ...(options.headers || {}) }
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', (err) => fail(err, true));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          options.signal?.removeEventListener('abort', onAbort);
          const connHeader = String(res.headers.connection || '').toLowerCase();
          if (connHeader === 'close' && agent === ipv4HttpsFetch.sharedAgent) {
            ipv4HttpsFetch.resetAgent();
          }
          const textBody = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode || 502,
            headers: {
              get: (name) => {
                const val = res.headers[String(name).toLowerCase()];
                return Array.isArray(val) ? val[0] : val ?? null;
              }
            },
            text: async () => textBody
          });
        });
      }
    );

    const onAbort = () => {
      const err = new Error('CMC HTTP request aborted or timed out');
      req.destroy(err);
      fail(err, true);
    };
    if (options.signal) {
      if (options.signal.aborted) return onAbort();
      options.signal.addEventListener('abort', onAbort, { once: true });
    }
    req.on('error', (err) => fail(err, true));
    req.end();
  });
}

ipv4HttpsFetch.sharedAgent = createCmcAgent();
ipv4HttpsFetch.resetAgent = () => {
  try {
    ipv4HttpsFetch.sharedAgent.destroy();
  } catch {
    // ignore cleanup failures
  }
  ipv4HttpsFetch.sharedAgent = createCmcAgent();
};

class ApiError extends Error {
  constructor(message, statusCode = 502, trace = null) {
    super(message);
    this.statusCode = statusCode;
    this.trace = trace;
  }
}

class CmcGateway {
  constructor({
    key,
    store,
    fetcher = ipv4HttpsFetch,
    dailyBudget = Number(process.env.CMC_DAILY_BUDGET) || 3000,
    delayMs = 120,
    forceCooldownMs = 20000
  }) {
    this.key = key;
    this.store = store;
    this.fetcher = fetcher;
    this.dailyBudget = dailyBudget;
    this.delayMs = delayMs;
    this.forceCooldownMs = forceCooldownMs;
    this.cache = new Map();
    this.inflight = new Map();
    this.capabilities = {};
    this.endpointMetrics = {};
    this.queue = Promise.resolve();
    this.metrics = { requests: 0, credits: 0, cache_hits: 0, stale_hits: 0 };
    this.account = null;
  }

  statFor(endpoint, ttlMs) {
    if (!this.endpointMetrics[endpoint]) {
      this.endpointMetrics[endpoint] = {
        requests: 0,
        credits: 0,
        cache_hits: 0,
        stale_hits: 0,
        failures: 0,
        last_credit_count: 0,
        last_ok_at: null,
        last_error: null,
        ttl_ms: ttlMs ?? null
      };
    } else if (ttlMs !== undefined) {
      this.endpointMetrics[endpoint].ttl_ms = ttlMs;
    }
    return this.endpointMetrics[endpoint];
  }

  fetchSingleFlight(key, endpoint, clean) {
    if (this.inflight.has(key)) {
      return this.inflight.get(key);
    }
    const job = this.queue.catch(() => {}).then(async () => {
      if (this.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, this.delayMs));
      }
      return this.request(endpoint, clean);
    });
    this.queue = job.then(() => {}, () => {});
    this.inflight.set(key, job);
    return job
      .then((value) => {
        this.cache.set(key, { at: Date.now(), value });
        if (this.cache.size > 256) {
          this.cache.delete(this.cache.keys().next().value);
        }
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });
  }

  async get(endpoint, params = {}, options = {}) {
    if (!this.key || this.key.includes('YOUR_')) {
      throw new ApiError('Live CMC access is not configured. Choose the labeled demo.', 503);
    }

    const clean = Object.fromEntries(
      Object.entries(params)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([a], [b]) => a.localeCompare(b))
    );
    const key = `${endpoint}?${new URLSearchParams(clean)}`;
    const cached = this.cache.get(key);
    const ttl = options.ttlMs ?? 180000;
    const staleTtl = options.staleTtlMs ?? ttl;
    const epStat = this.statFor(endpoint, ttl);
    const ageMs = cached ? Date.now() - cached.at : Infinity;

    if (options.bypassCache && cached && this.forceCooldownMs > 0 && ageMs < this.forceCooldownMs) {
      this.metrics.cache_hits++;
      epStat.cache_hits++;
      return {
        ...cached.value,
        trace: {
          ...cached.value.trace,
          cache_hit: true,
          stale: false,
          cooldown_active: true,
          cooldown_remaining_ms: this.forceCooldownMs - ageMs,
          age_ms: ageMs
        },
        source: { ...cached.value.source, cache_hit: true }
      };
    }

    if (!options.bypassCache && cached && ageMs < ttl) {
      this.metrics.cache_hits++;
      epStat.cache_hits++;
      return {
        ...cached.value,
        trace: { ...cached.value.trace, cache_hit: true, stale: false, age_ms: ageMs },
        source: { ...cached.value.source, cache_hit: true }
      };
    }

    const capability = this.capabilities[endpoint];
    if (capability?.state === 'RESTRICTED' && Date.now() - Date.parse(capability.checked_at) < 3600000) {
      throw new ApiError(
        'CMC access to this endpoint was denied on the configured plan. Try again after the access state is refreshed.',
        403
      );
    }
    if (capability?.state === 'UNSUPPORTED' && Date.now() - Date.parse(capability.checked_at) < 900000) {
      throw new ApiError(
        'This endpoint returned unsupported/not-found recently; cached negative status active.',
        404
      );
    }

    if (!options.bypassCache && cached && staleTtl > ttl && ageMs < staleTtl) {
      this.metrics.cache_hits++;
      this.metrics.stale_hits++;
      epStat.cache_hits++;
      epStat.stale_hits++;
      const today = new Date().toISOString().slice(0, 10);
      const used = this.store?.data.ledger[today] || 0;
      if ((endpoint === '/v1/key/info' || used < this.dailyBudget) && !this.inflight.has(key)) {
        this.fetchSingleFlight(key, endpoint, clean).catch(() => {});
      }
      return {
        ...cached.value,
        trace: {
          ...cached.value.trace,
          cache_hit: true,
          stale: true,
          age_ms: ageMs,
          refreshed_in_background: true
        },
        source: { ...cached.value.source, cache_hit: true }
      };
    }

    return this.fetchSingleFlight(key, endpoint, clean);
  }

  async request(endpoint, params) {
    const today = new Date().toISOString().slice(0, 10);
    const used = this.store?.data.ledger[today] || 0;
    if (endpoint !== '/v1/key/info' && used >= this.dailyBudget) {
      throw new ApiError(
        'Application daily credit budget reached. Cached captures and replay remain available.',
        429
      );
    }
    if (endpoint !== '/v1/key/info' && this.account?.effective_credits_left === 0) {
      throw new ApiError('CMC effective credit allowance is exhausted.', 429);
    }

    let response;
    let raw;
    let body;
    let started;

    const epStat = this.statFor(endpoint);
    for (let attempt = 0; attempt < 4; attempt++) {
      started = Date.now();
      this.metrics.requests++;
      epStat.requests++;
      try {
        response = await this.fetcher(`https://pro-api.coinmarketcap.com${endpoint}?${new URLSearchParams(params)}`, {
          headers: {
            'X-CMC_PRO_API_KEY': this.key,
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(8000)
        });
        raw = await response.text();
      } catch (err) {
        if (attempt < 3) {
          const waits = [250, 600, 1200];
          await new Promise((resolve) => setTimeout(resolve, waits[attempt] || 1200));
          continue;
        }
        const safeErr = String(err?.code || err?.message || 'network_error').replaceAll(this.key, '[REDACTED]');
        epStat.failures++;
        epStat.last_error = safeErr;
        this.capabilities[endpoint] = {
          state: 'UNAVAILABLE',
          checked_at: new Date().toISOString(),
          detail: safeErr
        };
        throw new ApiError(
          'CMC connection failed or timed out. Last captured data remains available in Replay.',
          502
        );
      }

      try {
        body = JSON.parse(raw);
      } catch {
        epStat.failures++;
        epStat.last_error = 'non_json_response';
        throw new ApiError('CMC returned a non-JSON response.', 502);
      }

      const credits = Math.max(0, number(body.status?.credit_count) || 0);
      this.metrics.credits += credits;
      epStat.credits += credits;
      epStat.last_credit_count = credits;
      if (credits && this.store) {
        this.store.recordCredit(credits);
      }
      if (this.account && credits) {
        this.account.effective_credits_left = Math.max(0, this.account.effective_credits_left - credits);
      }

      if (response.status !== 429 || attempt === 3) break;
      const retry = Number(response.headers.get('retry-after'));
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(10000, retry > 0 ? retry * 1000 : 1000 * 2 ** attempt + Math.random() * 300))
      );
    }

    const ok = response.ok && Number(body.status?.error_code || 0) === 0;
    const trace = {
      endpoint,
      method: 'GET',
      params,
      status: response.status,
      ok,
      live: true,
      cache_hit: false,
      stale: false,
      latency_ms: Date.now() - started,
      retrieved_at: new Date().toISOString(),
      response_sha256: hash(raw),
      api_status: body.status || null
    };

    this.capabilities[endpoint] = {
      state: ok
        ? 'AVAILABLE'
        : [401, 403].includes(response.status)
          ? 'RESTRICTED'
          : [404, 410, 501].includes(response.status)
            ? 'UNSUPPORTED'
            : 'UNAVAILABLE',
      checked_at: trace.retrieved_at
    };

    if (ok) {
      epStat.last_ok_at = trace.retrieved_at;
    } else {
      const safeMsg = String(body.status?.error_message || `CMC HTTP ${response.status}`).replaceAll(this.key, '[REDACTED]');
      epStat.failures++;
      epStat.last_error = safeMsg;
      throw new ApiError(
        safeMsg,
        response.status >= 400 ? response.status : 502,
        trace
      );
    }

    if (endpoint === '/v1/key/info') {
      const plan = body.data?.plan || {};
      const usage = body.data?.usage || {};
      const limits = [number(plan.credit_limit_monthly), number(plan.subkey_monthly_credit_cap)].filter(
        (v) => v !== null && v > 0
      );
      const remaining = [
        number(usage.current_month?.credits_left),
        number(usage.subkey_monthly_credit_usage?.credits_left)
      ].filter((v) => v !== null);

      this.account = {
        monthly_limit: number(plan.credit_limit_monthly),
        monthly_used: number(usage.current_month?.credits_used),
        key_limit: number(plan.subkey_monthly_credit_cap),
        key_used: number(usage.subkey_monthly_credit_usage?.credits_used),
        effective_limit: limits.length ? Math.min(...limits) : null,
        effective_credits_left: remaining.length ? Math.min(...remaining) : null,
        rate_limit_minute: number(plan.rate_limit_minute),
        reset_at: plan.credit_limit_monthly_reset_timestamp,
        checked_at: trace.retrieved_at
      };
    }

    const source = { ...trace, raw };
    if (endpoint.endsWith('/quotes/latest') && endpoint.includes('real-world-assets') && this.store) {
      this.store.capture(source);
    }

    return { body, trace, source };
  }

  async quota() {
    await this.get('/v1/key/info', {}, { ttlMs: 3600000 });
    return this.account;
  }

  status() {
    const today = new Date().toISOString().slice(0, 10);
    return {
      account: this.account,
      capabilities: this.capabilities,
      endpoints: this.endpointMetrics,
      session: this.metrics,
      daily_budget: this.dailyBudget,
      force_cooldown_ms: this.forceCooldownMs,
      credits_today: this.store?.data.ledger[today] || 0
    };
  }

  destroy() {
    if (typeof this.fetcher?.resetAgent === 'function') {
      this.fetcher.resetAgent();
    }
  }
}

module.exports = { CmcGateway, ApiError, ipv4HttpsFetch };
