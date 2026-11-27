// Deliberately print only account limits and response structure, never headers or API keys.
const fs = require('node:fs');
const path = require('node:path');
require('../lib/config').loadEnv();

const { ipv4HttpsFetch } = require('../lib/cmc');

const ENDPOINTS = [
  ['account', '/v1/key/info', ''],
  ['verified-quotes', '/v5/real-world-assets/quotes/latest', '?rwa_id=1,2,9&convert=USD'],
  ['verified-list', '/v5/real-world-assets/assets/list', '?start=1&limit=15&sort=tokenized_market_cap&sort_dir=desc&convert=USD'],
  ['crypto-info', '/v2/cryptocurrency/info', '?id=4705,5176,34212'],
  ['dex-uniswap-paxg', '/v4/dex/spot-pairs/latest', '?network_slug=ethereum&dex_slug=uniswap-v3&base_asset_contract_address=0x45804880de22913dafe09f4980848ece6ecbaf78&limit=5'],
  ['ohlcv-gold', '/v2/cryptocurrency/ohlcv/historical', '?id=4705,5176,34212&count=7&interval=daily&convert=USD'],
  ['global-metrics', '/v1/global-metrics/quotes/latest', '?convert=USD'],
  ['fear-greed', '/v3/fear-and-greed/latest', '']
];

(async () => {
  const key = process.env.CMC_API_KEY;
  if (!key || key.includes('YOUR_')) throw new Error('No configured CMC_API_KEY');
  fs.mkdirSync(path.join(__dirname, '..', 'data', 'captures'), { recursive: true });

  try {
    for (const [label, endpoint, query] of ENDPOINTS) {
      const response = await ipv4HttpsFetch('https://pro-api.coinmarketcap.com' + endpoint + query, {
        headers: { 'X-CMC_PRO_API_KEY': key, Accept: 'application/json' },
        signal: AbortSignal.timeout(20000)
      });
      const raw = await response.text();
      const body = JSON.parse(raw);
      console.log(JSON.stringify({
        label,
        endpoint,
        status: response.status,
        api_status: body.status,
        keys: Object.keys(body.data || {}).slice(0, 6)
      }));
      if (response.ok && Number(body.status?.error_code || 0) === 0) {
        fs.writeFileSync(
          path.join(__dirname, '..', 'data', 'captures', `${label}.json`),
          JSON.stringify({ endpoint, query, retrieved_at: new Date().toISOString(), raw }, null, 2)
        );
      }
    }
  } finally {
    ipv4HttpsFetch.resetAgent();
  }
})().catch((error) => {
  console.error(String(error.message).replaceAll(process.env.CMC_API_KEY || '', '[REDACTED]'));
  process.exitCode = 1;
});
