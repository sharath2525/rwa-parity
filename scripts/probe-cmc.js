// Deliberately print only account limits and response structure, never headers/key.
const fs = require('node:fs');
const path = require('node:path');
require('../lib/config').loadEnv();
(async () => {
  const key = process.env.CMC_API_KEY;
  if (!key || key.includes('YOUR_')) throw new Error('No configured key');
  for (const [endpoint, query] of [['/v1/key/info', ''], ['/v5/real-world-assets/quotes/latest', '?rwa_id=1,2&convert=USD'], ['/v5/real-world-assets/assets/list','?limit=10&sort=tokenized_market_cap&sort_dir=desc&convert=USD']]) {
    const response = await fetch('https://pro-api.coinmarketcap.com' + endpoint + query, { headers: { 'X-CMC_PRO_API_KEY': key }, signal: AbortSignal.timeout(20000) });
    const raw = await response.text();
    const body = JSON.parse(raw);
    console.log(JSON.stringify({ endpoint, status: response.status, api_status: body.status, account: endpoint.includes('/key/') ? body.data : undefined, keys: Object.keys(body.data || {}), first: endpoint.includes('/key/') ? undefined : body.data?.rwa_assets?.[0] }));
    if (response.ok && Number(body.status?.error_code || 0) === 0) {
      fs.mkdirSync(path.join(__dirname, '..', 'data', 'captures'), { recursive: true });
      fs.writeFileSync(path.join(__dirname, '..', 'data', 'captures', endpoint.includes('/key/') ? 'account.json' : endpoint.includes('/quotes/') ? 'verified-quotes.json' : 'verified-list.json'), JSON.stringify({ endpoint, query, retrieved_at: new Date().toISOString(), raw }, null, 2));
    }
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
