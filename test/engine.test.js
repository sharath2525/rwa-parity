const test = require('node:test');
const assert = require('node:assert/strict');
const { computeAnalysis, deriveEvents, verifyClaim, scoreRollingMad, marketSessionContext } = require('../lib/engine');
const { getDemoGroups } = require('../lib/demo-data');

test('computes parity and concentration from linked representations', () => {
  const group = getDemoGroups()[0];
  const analysis = computeAnalysis(group, { mode: 'demo' });
  assert.equal(analysis.identity.rwa_id, 1001);
  assert.equal(analysis.metrics.representation_count, 2);
  assert.ok(analysis.metrics.cross_token_spread_pct > 0);
  assert.ok(analysis.metrics.hhi > 0.5);
  assert.ok(analysis.monitoring_score.score >= 0 && analysis.monitoring_score.score <= 100);
  assert.ok(['ALIGNED', 'WATCH', 'PARITY_ALERT'].includes(analysis.status));
});

test('returns insufficient data for one representation', () => {
  const group = getDemoGroups().find((item) => item.symbol === 'SPY');
  const analysis = computeAnalysis(group, { mode: 'demo' });
  assert.equal(analysis.status, 'INSUFFICIENT_DATA');
});

test('supports custom watch and alert thresholds', () => {
  const group = getDemoGroups().find((item) => item.symbol === 'NVDA');
  const analysis = computeAnalysis(group, { mode: 'demo', watch_threshold: 0.01, alert_threshold: 0.05 });
  assert.equal(analysis.status, 'PARITY_ALERT');
  assert.equal(analysis.thresholds.alert_pct, 0.05);
});

test('detects a parity alert entering the event ledger', () => {
  const events = deriveEvents([
    { observed_at: '2026-01-01T00:00:00Z', spread_pct: 0.2 },
    { observed_at: '2026-01-01T00:15:00Z', spread_pct: 1.4 }
  ]);
  assert.equal(events[0].type, 'ALERT_ENTERED');
});

test('scores rolling median and MAD anomalies', () => {
  const rows = Array.from({ length: 6 }, (_, index) => ({ observed_at: new Date(Date.UTC(2026, 0, 1, index)).toISOString(), spread_pct: 0.2 }));
  rows.push({ observed_at: '2026-01-01T06:00:00Z', spread_pct: 2.1 });
  const scored = scoreRollingMad(rows);
  assert.equal(scored.at(-1).mad_score, null);
  assert.match(scored.at(-1).mad_note, /Flat baseline/);
  assert.equal(scored.at(-1).mad_anomaly, true);
});

test('emits issuer concentration shifts', () => {
  const events = deriveEvents([
    { observed_at: '2026-01-01T00:00:00Z', spread_pct: 0.2, largest_issuer_share: 0.5 },
    { observed_at: '2026-01-01T00:15:00Z', spread_pct: 0.2, largest_issuer_share: 0.7 }
  ]);
  assert.ok(events.some((event) => event.type === 'ISSUER_CONCENTRATION_SHIFT'));
});

test('classifies underlying market session context without treating it as a quote gate', () => {
  const session = marketSessionContext({ asset_type: 'stock', tradfi_market: 'NASDAQ:NVDA' }, new Date('2026-01-05T15:00:00Z'));
  assert.equal(session.state, 'OPEN');
  assert.match(session.note, /informational|context/i);
});

test('claim verifier supports spread claims', () => {
  const group = getDemoGroups()[0];
  const analysis = computeAnalysis(group, { mode: 'demo' });
  const result = verifyClaim('The cross-token spread is below 2%', analysis);
  assert.equal(result.verdict, 'SUPPORTED');
  assert.ok(result.receipt_hash);
});

test('claim verifier refuses unsupported legal claims', () => {
  const group = getDemoGroups()[0];
  const analysis = computeAnalysis(group, { mode: 'demo' });
  const result = verifyClaim('This token is legally redeemable by every user', analysis);
  assert.equal(result.verdict, 'UNVERIFIABLE');
});
