const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { loadEnv } = require('./lib/config');
const { Store } = require('./lib/store');
const { CmcGateway, ApiError } = require('./lib/cmc');
const { ParityService } = require('./lib/service');
const { computeAnalysis, thresholds, hash, VERSION } = require('./lib/analysis');
const { verifyClaim, verifyReceipt } = require('./lib/evidence');

loadEnv();

function resolvePythonExecutable() {
  const candidates = [
    process.env.PYTHON_BIN,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Python', 'Python313', 'python.exe')
      : null,
    'python3',
    'python'
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate) || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runPythonVerify(payload) {
  const pythonBin = resolvePythonExecutable();
  if (!pythonBin) {
    return Promise.resolve({ available: false, reason: 'Python runtime not configured on host.' });
  }
  const scriptPath = path.join(__dirname, 'python', 'cmc_research_cli.py');
  if (!fs.existsSync(scriptPath)) {
    return Promise.resolve({ available: false, reason: 'Python auditor module missing.' });
  }
  return new Promise((resolve) => {
    const child = execFile(
      pythonBin,
      [scriptPath, 'verify-receipt', '-'],
      { timeout: 5000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error && !stdout) {
          return resolve({ available: false, reason: error.message });
        }
        try {
          resolve({ available: true, ...JSON.parse(stdout) });
        } catch {
          resolve({ available: false, reason: 'Unreadable Python auditor output.' });
        }
      }
    );
    child.stdin?.end(JSON.stringify(payload));
  });
}

function createApp(options = {}) {
  const key = options.key ?? process.env.CMC_API_KEY ?? '';
  const defaultDir = process.env.VERCEL
    ? path.join(os.tmpdir(), 'rwa-parity-data')
    : path.join(__dirname, 'data');
  const store = new Store(options.dataDir || process.env.DATA_DIR || defaultDir);
  const gateway = new CmcGateway({
    key,
    store,
    fetcher: options.fetcher,
    dailyBudget: Number(process.env.CMC_DAILY_BUDGET || 3000),
    delayMs: options.delayMs ?? 120,
    forceCooldownMs: options.forceCooldownMs ?? 20000
  });
  const service = new ParityService(gateway, store);

  const seed = path.join(store.directory, 'captures', 'verified-quotes.json');
  if (fs.existsSync(seed)) {
    const c = JSON.parse(fs.readFileSync(seed, 'utf8'));
    if (c.endpoint === '/v5/real-world-assets/quotes/latest' && Number(JSON.parse(c.raw).status?.error_code) === 0) {
      store.capture({
        endpoint: c.endpoint,
        params: Object.fromEntries(new URLSearchParams(c.query.replace(/^\?/, ''))),
        retrieved_at: c.retrieved_at,
        raw: c.raw,
        response_sha256: hash(c.raw),
        method: 'GET',
        live: true,
        status: 200,
        ok: true,
        latency_ms: null,
        cache_hit: false
      });
    }
  }

  const rate = new Map();
  let working = false;
  let timer = null;

  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://s2.coinmarketcap.com https://*.coinmarketcap.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  };

  function json(res, status, data) {
    res.writeHead(status, {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(data));
  }

  async function body(req) {
    let data = '';
    for await (const chunk of req) {
      data += chunk;
      if (Buffer.byteLength(data) > 1024 * 1024) {
        throw new ApiError('Request body too large.', 413);
      }
    }
    try {
      return JSON.parse(data || '{}');
    } catch {
      throw new ApiError('Invalid JSON.', 400);
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const originalPath = req.headers['x-matched-path'] || req.headers['x-invoke-path'] || req.headers['x-now-route-matches'];
      const rawUrl = originalPath && originalPath.startsWith('/api/') ? originalPath : req.url;
      const url = new URL(rawUrl, 'http://localhost');
      let route = url.pathname;
      if (route === '/api/index.js' || route === '/api') {
        const sub = url.searchParams.get('path');
        if (sub) {
          route = '/api/' + sub.replace(/^\/+/, '');
        } else if (originalPath && originalPath.startsWith('/api/')) {
          route = originalPath.split('?')[0];
        }
      }
      const q = Object.fromEntries(url.searchParams);

      if (req.url.length > 6000) {
        throw new ApiError('Request URL too long.', 414);
      }

      if (route.startsWith('/api/')) {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) {
          throw new ApiError('Cross-origin requests are not permitted.', 403);
        }

        const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || '127.0.0.1';
        const now = Date.now();
        let bucket = rate.get(ip);
        if (!bucket || now - bucket.at > 60000) {
          bucket = { at: now, count: 0 };
          rate.set(ip, bucket);
        }
        if (++bucket.count > 180) {
          throw new ApiError('Too many requests; wait a minute.', 429);
        }
        if (rate.size > 500) {
          for (const [k, b] of rate) {
            if (now - b.at > 60000) rate.delete(k);
          }
        }

        if (req.method === 'GET') {
          if (route === '/api/status') {
            return json(res, 200, {
              application: 'RWA Parity',
              version: VERSION,
              mode: key ? 'live' : 'demo',
              cmc_configured: !!key,
              sources: ['demo', ...(key ? ['live'] : []), ...(store.data.captures.length ? ['replay'] : [])],
              quota: gateway.status(),
              storage: store.stats(),
              worker_enabled: !!key && process.env.DISABLE_WORKER !== '1',
              worker_interval_minutes: 15
            });
          }

          if (route === '/api/ready') {
            const unhealthy =
              store.error || (key && gateway.capabilities['/v5/real-world-assets/quotes/latest']?.state !== 'AVAILABLE');
            return json(res, unhealthy ? 503 : 200, {
              configured: !!key,
              capabilities: gateway.capabilities,
              storage_error: store.error
            });
          }

          if (route === '/api/account') return json(res, 200, { account: await gateway.quota(), ...gateway.status() });
          if (route === '/api/rwa/list' || route === '/api/search') return json(res, 200, await service.catalog(q));
          if (route === '/api/analyze') return json(res, 200, await service.analyze(q));
          if (route === '/api/scan') return json(res, 200, await service.scan(q));
          if (route === '/api/snapshots') {
            const payload = service.history(q);
            if (q.include_ohlcv === '1' && /^\d+$/.test(String(q.rwa_id || ''))) {
              if (payload.mode === 'live') {
                payload.ohlcv_series = await service.wrapperOhlcvHistory(q.rwa_id);
              } else if (payload.mode === 'demo') {
                payload.ohlcv_series = service.demoOhlcvHistory(q.rwa_id);
              }
            }
            return json(res, 200, payload);
          }
          if (route === '/api/enrichment') return json(res, 200, await service.enrichment(q));
          if (route === '/api/macro') return json(res, 200, await service.macroContext(q));
          if (route === '/api/issuers') return json(res, 200, await service.issuers(q));
          if (route === '/api/benchmarks') return json(res, 200, await service.benchmarks(q));
          if (route === '/api/receipt' || route === '/api/passport') return json(res, 200, service.getReceipt(q.receipt_id));
          if (route === '/api/captures') {
            return json(res, 200, {
              captures: store.data.captures
                .slice()
                .reverse()
                .map((c) => ({
                  id: c.id,
                  at: c.source.retrieved_at,
                  assets: c.groups.map((g) => ({ rwa_id: g.rwa_id, symbol: g.symbol }))
                }))
            });
          }
          if (route === '/api/market-pairs') {
            if (!/^\d+$/.test(q.rwa_id || '')) {
              throw new ApiError('One numeric RWA ID is required.', 400);
            }
            if (service.mode(q) !== 'live') {
              return json(res, 200, { available: false, reason: 'Venue requests require live mode; no simulated venue evidence.' });
            }
            try {
              const r = await gateway.get(
                '/v5/real-world-assets/market-pairs/list',
                { rwa_id: q.rwa_id, limit: 50, convert: 'USD' },
                { ttlMs: 3600000 }
              );
              return json(res, 200, { available: true, body: r.body, trace: r.trace });
            } catch (e) {
              return json(res, 200, { available: false, reason: e.message, status: e.statusCode, trace: e.trace });
            }
          }
          throw new ApiError('API route not found.', 404);
        }

        if (req.method === 'POST') {
          const data = await body(req);
          if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new ApiError('Expected a JSON object.', 400);
          }
          if (route === '/api/verify-receipt') {
            return json(res, 200, {
              valid: verifyReceipt(data),
              note: 'Checks content integrity, not provider authenticity.'
            });
          }
          if (route === '/api/python-verify') {
            const nodeValid = verifyReceipt(data);
            const pythonResult = await runPythonVerify(data);
            return json(res, 200, { node_valid: nodeValid, python: pythonResult });
          }
          if (route === '/api/claim-check') {
            const receipt = service.getReceipt(data.receipt_id);
            return json(res, 200, verifyClaim(data.claim, receipt.payload.analysis));
          }
          if (route === '/api/recalculate') {
            const receipt = service.getReceipt(data.receipt_id);
            const a = receipt.payload.analysis;
            const policy = thresholds(data.thresholds || {});
            const analysis = computeAnalysis(a.group, {
              ...policy,
              mode: a.mode === 'demo' ? 'demo' : 'live',
              now: a.computed_at
            });
            Object.assign(analysis, {
              mode: a.mode,
              traces: a.traces,
              capture_ids: a.capture_ids,
              source_observed_at: a.source_observed_at,
              replay_at: a.replay_at
            });
            return json(res, 200, { analysis: service.register(analysis, receipt.payload.sources) });
          }
          throw new ApiError('API route not found.', 404);
        }

        throw new ApiError('Method not allowed.', 405);
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        throw new ApiError('Method not allowed.', 405);
      }

      const allowed = {
        '/': 'index.html',
        '/index.html': 'index.html',
        '/app.js': 'app.js',
        '/styles.css': 'styles.css',
        '/favicon.svg': 'favicon.svg'
      };
      if (!allowed[route]) {
        throw new ApiError('Not found.', 404);
      }

      const target = path.join(__dirname, 'public', allowed[route]);
      const content = fs.readFileSync(target);
      const type = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.svg': 'image/svg+xml'
      }[path.extname(target)];

      res.writeHead(200, {
        ...headers,
        'Content-Type': `${type}; charset=utf-8`,
        'Cache-Control': 'no-cache',
        'Content-Length': content.length
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (!res.headersSent) {
        json(res, error.statusCode || 500, { error: error.message, trace: error.trace || null });
      } else {
        res.end();
      }
    }
  });

  async function collect() {
    if (working || !key) return;
    working = true;
    store.data.worker.last_attempt = new Date().toISOString();
    try {
      await service.scan({ mode: 'live', limit: '50' });
      store.data.worker.last_success = new Date().toISOString();
      store.data.worker.error = null;
    } catch (error) {
      store.data.worker.error = error.message;
    } finally {
      working = false;
      try {
        store.flush();
      } catch (error) {
        console.error(error.message);
      }
    }
  }

  function startWorker() {
    if (key && process.env.DISABLE_WORKER !== '1') {
      timer = setInterval(collect, 15 * 60000);
      timer.unref();
    }
  }

  function close() {
    clearInterval(timer);
    try {
      store.flush();
    } catch {}
    gateway.destroy?.();
    server.closeIdleConnections();
    return new Promise((resolve) => server.close(resolve));
  }

  return { server, service, gateway, store, startWorker, collect, close };
}

let vercelHandler;
function defaultHandler(req, res) {
  if (!vercelHandler) {
    process.env.DISABLE_WORKER = '1';
    const app = createApp();
    vercelHandler = (request, response) => app.server.emit('request', request, response);
  }
  return vercelHandler(req, res);
}

if (require.main === module) {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  app.server.listen(port, host, () => {
    console.log(`RWA Parity ready at http://${host}:${port}`);
    app.startWorker();
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => app.close().then(() => process.exit(0)));
  }
}

defaultHandler.createApp = createApp;
module.exports = defaultHandler;
