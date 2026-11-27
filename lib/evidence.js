const { hash, number, thresholds, VERSION } = require('./analysis');

function median(values) {
  const sorted = values
    .map(number)
    .filter((v) => v !== null)
    .sort((a, b) => a - b);
  const count = sorted.length;
  if (!count) return null;
  return count % 2 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2;
}

function scoreRollingMad(rows, options = {}) {
  const key = options.valueKey || 'spread_pct';
  const window = Math.max(5, Math.min(120, number(options.window) || 24));
  const unique = [...new Map((rows || []).map((row) => [`${row.rwa_id || ''}:${row.observed_at}`, row])).values()].sort(
    (a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at)
  );

  return unique.map((row, index, all) => {
    const value = number(row[key]);
    const baseline = all
      .slice(Math.max(0, index - window), index)
      .filter((prior) => Date.parse(row.observed_at) - Date.parse(prior.observed_at) <= 48 * 3600000)
      .map((prior) => number(prior[key]))
      .filter((v) => v !== null);

    if (value === null || baseline.length < 5) {
      return {
        ...row,
        mad_score: null,
        mad_anomaly: false,
        mad_baseline_count: baseline.length,
        mad_note: 'At least five prior comparable observations required'
      };
    }

    const center = median(baseline);
    const mad = median(baseline.map((v) => Math.abs(v - center)));
    const delta = value - center;
    const score = mad > 1e-9 ? (0.6745 * delta) / mad : null;
    const anomaly =
      Math.abs(delta) >= Math.max(0.05, Math.abs(center) * 0.25) &&
      (score === null ? delta !== 0 : Math.abs(score) >= 3.5);

    return {
      ...row,
      mad_score: score === null ? null : Number(score.toFixed(3)),
      mad_anomaly: anomaly,
      mad_baseline_count: baseline.length,
      mad_median: center,
      mad_value: mad,
      mad_note: score === null ? 'Flat baseline: material change, z-score undefined' : 'Prior observations only'
    };
  });
}

function deriveEvents(rows, thresholdOptions = { watch: 0.5, alert: 1 }) {
  const policy = thresholds(thresholdOptions);
  const sorted = scoreRollingMad(rows);
  const events = [];

  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1];
    const row = sorted[i];
    const prevSpread = number(before.spread_pct);
    const currSpread = number(row.spread_pct);
    const base = {
      rwa_id: row.rwa_id,
      observed_at: row.observed_at,
      spread_pct: currSpread,
      policy_version: VERSION,
      thresholds: policy
    };
    const add = (type, message) => events.push({ ...base, type, message, id: hash({ ...base, type }).slice(0, 24) });

    if (Date.parse(row.observed_at) - Date.parse(before.observed_at) > 3600000) continue;

    if (prevSpread !== null && currSpread !== null) {
      if (prevSpread < policy.alert_pct && currSpread >= policy.alert_pct) {
        add('ALERT_ENTERED', `Spread crossed ${policy.alert_pct}%`);
      } else if (prevSpread >= policy.alert_pct && currSpread < policy.alert_pct) {
        add('ALERT_CLEARED', `Spread returned below ${policy.alert_pct}%`);
      }
      if (row.mad_anomaly && !before.mad_anomaly) {
        add('DIVERGENCE_ANOMALY', row.mad_note);
      }
    }

    if (prevSpread !== null && currSpread === null) {
      add('EVIDENCE_LOST', 'Comparable fresh evidence is no longer available');
    }
    if (prevSpread === null && currSpread !== null) {
      add('EVIDENCE_RESTORED', 'Comparable fresh evidence is available again');
    }

    const prevShare = number(before.largest_issuer_share);
    const currShare = number(row.largest_issuer_share);
    if (prevShare !== null && currShare !== null && Math.abs(currShare - prevShare) >= 0.05) {
      add('ISSUER_CONCENTRATION_SHIFT', 'Largest observed issuer share moved at least 5 percentage points');
    }
  }

  return events.slice(-100).reverse();
}

function verifyClaim(input, analysis) {
  let claim = input;
  if (typeof input === 'string') {
    const match = input
      .trim()
      .match(/^(?:The )?(?:cross-token )?spread is (below|above|at most|at least) (\d+(?:\.\d+)?)%\.?$/i);
    claim = match
      ? {
          metric: 'cross_token_spread_pct',
          operator: { below: '<', above: '>', 'at most': '<=', 'at least': '>=' }[match[1].toLowerCase()],
          value: Number(match[2])
        }
      : null;
  }

  const metrics = ['cross_token_spread_pct', 'total_volume_24h', 'representation_count', 'largest_issuer_share'];
  const operators = {
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b
  };

  const valid =
    claim &&
    typeof claim === 'object' &&
    Object.keys(claim).every((key) => ['metric', 'operator', 'value'].includes(key)) &&
    metrics.includes(claim.metric) &&
    Object.hasOwn(operators, claim.operator) &&
    number(claim.value) !== null &&
    number(claim.value) >= 0;

  const observed = valid ? analysis.metrics[claim.metric] : null;
  const usable = valid && number(observed) !== null && !['STALE', 'PARTIAL', 'INSUFFICIENT_DATA'].includes(analysis.status);

  const result = {
    claim: input,
    verdict: usable ? (operators[claim.operator](observed, Number(claim.value)) ? 'SUPPORTED' : 'CONTRADICTED') : 'UNVERIFIABLE',
    rule: valid
      ? `${claim.metric} ${claim.operator} ${claim.value}`
      : 'Choose one supported metric, operator, and value; free-form assertions are not verified.',
    observed,
    evidence: {
      identity: analysis.identity,
      observed_at: analysis.computed_at,
      mode: analysis.mode
    },
    qualification: 'Applies to this captured observation and documented exclusions only; not a legal or safety assertion.',
    receipt_hash: null
  };

  result.receipt_hash = hash(result);
  return result;
}

function makeReceipt(analysis, sources = []) {
  const payload = {
    schema_version: '2.0',
    engine_version: VERSION,
    mode: analysis.mode,
    analysis,
    sources,
    hashing:
      'SHA-256 of canonical JSON payload: recursively sorted object keys, array order retained; receipt_hash excluded. Raw source hashes cover UTF-8 response bytes.',
    meaning: 'Integrity of captured bytes and calculations; not a CMC signature or proof of legal rights.'
  };
  return { payload, receipt_hash: hash(payload) };
}

function verifyReceipt(receipt) {
  return (
    !!receipt?.payload &&
    Array.isArray(receipt.payload.sources) &&
    typeof receipt.receipt_hash === 'string' &&
    hash(receipt.payload) === receipt.receipt_hash &&
    receipt.payload.sources.every((source) => source && typeof source.raw === 'string' && hash(source.raw) === source.response_sha256)
  );
}

module.exports = { scoreRollingMad, deriveEvents, verifyClaim, makeReceipt, verifyReceipt };
