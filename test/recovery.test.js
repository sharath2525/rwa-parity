const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {computeAnalysis,normalizeGroup,thresholds,classify,hash,dailyVolatilityPct,buildCorrelationMatrix}=require('../lib/analysis');
const {makeReceipt,verifyReceipt,verifyClaim,deriveEvents}=require('../lib/evidence');
const {Store}=require('../lib/store');
const {CmcGateway}=require('../lib/cmc');
const {createApp}=require('../server');
const {ParityService}=require('../lib/service');
const now='2026-09-30T16:00:00.000Z';
const gold=()=>({rwa_id:1,symbol:'GOLD',last_updated:now,tokens:[{crypto_id:4705,symbol:'PAXG',price:4000},{crypto_id:5176,symbol:'XAUt',price:4004},{crypto_id:20245,symbol:'CGO',price:130}]});
function tmp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'parity-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('mixed gold units cannot fabricate a huge qualified spread',()=>{
 const a=computeAnalysis(gold(),{now});assert.equal(a.metrics.eligible_representation_count,2);assert.ok(a.metrics.cross_token_spread_pct<.11);assert.ok(a.metrics.raw_price_dispersion_pct>100);assert.equal(a.group.representations[2].eligible,false);assert.equal(a.evidence.state,'PARTIAL');
});
test('asset timestamps retain their scope through repeated normalization',()=>{
 const g=normalizeGroup(normalizeGroup(gold()));assert.equal(g.representations[0].timestamp_scope,'asset');assert.equal(computeAnalysis(g,{now}).group.representations[0].freshness,'GROUP_TIMESTAMP');
});
test('missing volume and price are not zero; zero volume remains known',()=>{
 const g=gold();g.tokens[0].price=null;const a=computeAnalysis(g,{now});assert.equal(a.group.representations[0].price,null);assert.equal(a.metrics.hhi,null);assert.equal(a.metrics.total_volume_24h,null);g.tokens[0].volume_24h=0;assert.equal(computeAnalysis(g,{now}).metrics.total_volume_24h,0);
});
test('stale, missing, future and skewed timestamps do not qualify',()=>{
 for(const timestamp of [null,'invalid','2026-09-30T15:00:00Z','2026-09-30T16:02:00Z']){const g=gold();g.last_updated=timestamp;assert.equal(computeAnalysis(g,{now}).metrics.cross_token_spread_pct,null);}
 const g=gold();g.tokens[0].last_updated='2026-09-30T15:50:00Z';assert.equal(computeAnalysis(g,{now}).metrics.cross_token_spread_pct,null);
});
test('unreviewed assets never receive a qualified spread',()=>{const g=gold();g.rwa_id=2;assert.equal(computeAnalysis(g,{now}).status,'UNIT_UNVERIFIED');});
test('threshold validation and equality have one policy',()=>{
 for(const watch of ['junk',null,-1,Infinity])assert.throws(()=>thresholds({watch}),{statusCode:400});
 assert.throws(()=>thresholds({watch:2,alert:1}));assert.equal(classify(.5,thresholds()),'WATCH');assert.equal(classify(1,thresholds()),'PARITY_ALERT');
});
test('market cap alone cannot improve evidence completeness',()=>{const g=gold();const a=computeAnalysis(g,{now});g.tokens.forEach(t=>t.market_cap=1e12);assert.equal(computeAnalysis(g,{now}).evidence.score,a.evidence.score);});
test('negated, compound and legal claims are never supported',()=>{
 const a=computeAnalysis(gold(),{now});for(const claim of ['The spread is not below 1%','This legally redeemable token has spread below 1%','The spread is below 1% and above 9%'])assert.equal(verifyClaim(claim,a).verdict,'UNVERIFIABLE');
 for(const [operator,expected] of [['<','CONTRADICTED'],['<=','SUPPORTED'],['>','CONTRADICTED'],['>=','SUPPORTED']])assert.equal(verifyClaim({metric:'representation_count',operator,value:3},a).verdict,expected);
});
test('receipt tampering and malformed source lists fail verification',()=>{
 const raw='{"data":{}}',r=makeReceipt(computeAnalysis(gold(),{now}),[{raw,response_sha256:hash(raw)}]);assert.equal(verifyReceipt(r),true);r.payload.analysis.status='fake';assert.equal(verifyReceipt(r),false);const invalid={payload:{sources:{}}};invalid.receipt_hash=hash(invalid.payload);assert.equal(verifyReceipt(invalid),false);
});
test('duplicate observations do not duplicate crossings; long gaps are not crossings',()=>{
 const a={rwa_id:1,observed_at:now,spread_pct:.1},b={rwa_id:1,observed_at:'2026-09-30T16:15:00Z',spread_pct:2};assert.deepEqual(deriveEvents([a,b,b]),deriveEvents([a,b]));assert.equal(deriveEvents([a,{...b,observed_at:'2026-09-30T18:00:00Z'}]).length,0);
});
test('capture storage is idempotent and survives restart',t=>{
 const directory=tmp(t),store=new Store(directory),raw=JSON.stringify({data:{rwa_assets:[gold()]}}),source={endpoint:'/quotes/latest',params:{rwa_id:1},retrieved_at:now,raw,response_sha256:hash(raw)};
 const id=store.capture(source);assert.equal(store.capture(source),id);assert.equal(new Store(directory).data.captures.length,1);
});
test('replay compares the prior distinct observation without a live request',async t=>{
 const store=new Store(tmp(t));
 for(const [at,price] of [['2026-09-30T15:45:00Z',4001],[now,4010]]){
  const group=gold();group.last_updated=at;group.tokens[1].price=price;
  const raw=JSON.stringify({data:{rwa_assets:[group]}});
  store.capture({endpoint:'/v5/real-world-assets/quotes/latest',params:{rwa_id:1},retrieved_at:at,raw,response_sha256:hash(raw)});
 }
 const selectedId=store.data.captures[1].id,late=gold();late.last_updated='2026-09-30T15:50:00Z';
 const lateRaw=JSON.stringify({data:{rwa_assets:[late]}});store.capture({endpoint:'/v5/real-world-assets/quotes/latest',params:{rwa_id:1},retrieved_at:'2026-09-30T16:05:00Z',raw:lateRaw,response_sha256:hash(lateRaw)});
 const service=new ParityService({key:''},store),{analysis}=await service.analyze({mode:'replay',rwa_id:1,capture_id:selectedId});
 assert.ok(analysis.replay_comparison);assert.ok(analysis.replay_comparison.spread_change_pp>0);assert.equal(service.getReceipt(analysis.receipt_id).payload.sources.length,2);
 assert.equal(service.history({mode:'replay',rwa_id:1,capture_id:selectedId}).snapshots.length,2);
});
test('gateway shares concurrent requests and preserves cache source time',async()=>{
 let calls=0;const gateway=new CmcGateway({key:'test',delayMs:0,fetcher:async()=>{calls++;await new Promise(r=>setTimeout(r,5));return new Response(JSON.stringify({status:{error_code:'0'},data:{rwa_assets:[]}}));}});
 const rows=await Promise.all(Array.from({length:10},()=>gateway.get('/x',{b:2,a:1})));assert.equal(calls,1);const cached=await gateway.get('/x',{a:1,b:2});assert.equal(cached.source.cache_hit,true);assert.equal(cached.trace.retrieved_at,rows[0].trace.retrieved_at);await gateway.get('/x',{a:1,b:2},{ttlMs:0});assert.equal(calls,2);
});
test('credit ceiling blocks upstream work',async()=>{
 let calls=0;const gateway=new CmcGateway({key:'test',delayMs:0,dailyBudget:1,store:{data:{ledger:{[new Date().toISOString().slice(0,10)]:1}}},fetcher:async()=>{calls++;}});await assert.rejects(gateway.get('/x'),{statusCode:429});assert.equal(calls,0);
});
test('provider errors remain errors and redact the credential',async()=>{
 let calls=0;const gateway=new CmcGateway({key:'secret-test',delayMs:0,fetcher:async()=>{calls++;return new Response(JSON.stringify({status:{error_code:1001,error_message:'denied secret-test'}}),{status:403});}});await assert.rejects(gateway.get('/x'),e=>e.statusCode===403&&!e.message.includes('secret-test'));assert.equal(gateway.capabilities['/x'].state,'RESTRICTED');await assert.rejects(gateway.get('/x'),{statusCode:403});assert.equal(calls,1);
});
test('HTTP identity, export, recalculation and private-file contracts',async t=>{
 const app=createApp({key:'',dataDir:tmp(t),delayMs:0});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));t.after(()=>app.close());const root='http://127.0.0.1:'+app.server.address().port;
 for(const route of ['/api/analyze?mode=demo&rwa_id=999999','/public/app.js.bak','/.env','/server.js'])assert.equal((await fetch(root+route)).status,404);
 assert.equal((await fetch(root+'/api/analyze?mode=demo&rwa_id=1001&symbol=NVDA')).status,400);
 const {analysis:a}=await (await fetch(root+'/api/analyze?mode=demo&symbol=GOLD')).json();assert.equal(a.identity.symbol,'GOLD');
 const receipt=await (await fetch(root+'/api/receipt?receipt_id='+a.receipt_id)).json();assert.equal(verifyReceipt(receipt),true);assert.deepEqual(receipt.payload.analysis.metrics,a.metrics);
 const result=await (await fetch(root+'/api/recalculate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt_id:a.receipt_id,thresholds:{watch:.01,alert:.02}})})).json();assert.equal(result.analysis.computed_at,a.computed_at);assert.equal(result.analysis.metrics.cross_token_spread_pct,a.metrics.cross_token_spread_pct);assert.equal(result.analysis.thresholds.alert_pct,.02);assert.equal(app.store.data.captures.length,0);
 assert.equal((await fetch(root+'/api/claim-check',{method:'POST',body:'null'})).status,400);
 assert.equal((await fetch(root+'/api/claim-check',{method:'POST',headers:{Origin:'https://other.example'},body:'{}'})).status,403);
});

test('replay catalog analyzes captures immediately and issuers filter single records',async t=>{
  const store=new Store(tmp(t));
  const raw=JSON.stringify({data:{rwa_assets:[gold()]}});
  store.capture({endpoint:'/v5/real-world-assets/quotes/latest',params:{rwa_id:1},retrieved_at:now,raw,response_sha256:hash(raw)});
  const service=new ParityService({key:''},store);
  const cat=await service.catalog({mode:'replay'});
  assert.equal(cat.groups.length,1);
  assert.equal(cat.groups[0].parity_status,'ALIGNED');
  assert.ok(cat.groups[0].cross_token_spread_pct<0.11);

  const single=await service.issuers({mode:'demo',issuer_id:'issuer-paxos'});
  assert.equal(single.details.issuer_id,'issuer-paxos');
  assert.ok(single.details.linked_assets.some(a=>a.token_symbol==='PAXG'));
  await assert.rejects(service.issuers({mode:'demo',issuer_id:'missing-issuer'}),{statusCode:404});
});

test('diagnostic cluster isolates derivatives, unpriced tokens, and denomination outliers without faking qualified spread',()=>{
  const spcx={
    rwa_id:9,symbol:'SPCX',asset_type:'stock',last_updated:now,
    tokens:[
      {crypto_id:40218,symbol:'SPCXx',issuer_name:'Backed Assets',price:165.9,volume_24h:1000},
      {crypto_id:40232,symbol:'SPCXon',issuer_name:'Ondo Assets',price:165.4,volume_24h:1000},
      {crypto_id:37656,symbol:'SPACEX',issuer_name:'PreStocks Assets',price:590.5,volume_24h:1000},
      {crypto_id:39501,symbol:'SPCX',issuer_name:'NA (Derivatives)',price:165.5,volume_24h:5000},
      {crypto_id:28616,symbol:'SPCX.D',issuer_name:'Dinari Assets',price:null}
    ]
  };
  const analysis=computeAnalysis(spcx,{mode:'live',now});
  assert.equal(analysis.status,'UNIT_UNVERIFIED');
  assert.equal(analysis.metrics.cross_token_spread_pct,null);
  assert.equal(analysis.diagnostics.derivative_count,1);
  assert.equal(analysis.diagnostics.unpriced_count,1);
  assert.equal(analysis.diagnostics.scale_outlier_count,1);
  assert.ok(analysis.diagnostics.unverified_cluster_spread_pct>0 && analysis.diagnostics.unverified_cluster_spread_pct<1);
});

test('enrichment, macro, ohlcv history fallback, dotted symbols, and dual Node+Python verification work end-to-end',async t=>{
  const addrPaxg='0x45804880de22913dafe09f4980848ece6ecbaf78';
  const fetcher=async(url)=>{
    const u=String(url);
    if(u.includes('/v5/real-world-assets/quotes/latest')){
      return new Response(JSON.stringify({status:{error_code:'0',credit_count:1},data:{rwa_assets:[{rwa_id:1,symbol:'GOLD',asset_type:'commodity',last_updated:new Date().toISOString(),tokens:[{crypto_id:4705,symbol:'PAXG',issuer_name:'Paxos',price:4000,volume_24h:500},{crypto_id:5176,symbol:'XAUt',issuer_name:'Tether',price:4004,volume_24h:500},{crypto_id:28616,symbol:'NVDA.D',issuer_name:'Dinari',price:130}]}]}}));
    }
    if(u.includes('/v5/real-world-assets/info')){
      return new Response(JSON.stringify({status:{error_code:'0',credit_count:1},data:{rwa_assets:[{rwa_id:1,symbol:'GOLD',description:'Gold',tokens:[]}]}}));
    }
    if(u.includes('/v2/cryptocurrency/info')){
      return new Response(JSON.stringify({status:{error_code:0,credit_count:1},data:{'4705':{name:'PAX Gold',platform:{name:'Ethereum',slug:'ethereum',token_address:addrPaxg},contract_address:[],urls:{website:['https://paxos.com']}}}}));
    }
    if(u.includes('/v4/dex/spot-pairs/latest')){
      return new Response(JSON.stringify({status:{error_code:'0',credit_count:1},data:[
        {name:'USDC/WETH',base_asset_contract_address:'0x000000',quote_asset_contract_address:'0x111111',quote:[{liquidity:9999999,volume_24h:9999999}]},
        {name:'PAXG/XAUt',contract_address:'0xpool',base_asset_contract_address:addrPaxg,quote_asset_contract_address:'0x6874',quote:[{price:4001,liquidity:25000,volume_24h:10000}]}
      ]}));
    }
    if(u.includes('/v5/real-world-assets/quotes/historical')){
      return new Response(JSON.stringify({status:{error_code:1006,error_message:'Plan restricted'}}),{status:403});
    }
    if(u.includes('/v2/cryptocurrency/ohlcv/historical')){
      return new Response(JSON.stringify({status:{error_code:0,credit_count:1},data:{'4705':{id:4705,quotes:[{time_close:'2026-11-25T23:59:59Z',quote:{USD:{close:4000,volume:100}}}]},'5176':{id:5176,quotes:[{time_close:'2026-11-25T23:59:59Z',quote:{USD:{close:4010,volume:100}}}]}}}));
    }
    if(u.includes('/v1/global-metrics/quotes/latest')){
      return new Response(JSON.stringify({status:{error_code:0,credit_count:1},data:{btc_dominance:58.5,eth_dominance:13.2,quote:{USD:{total_market_cap:2e12,total_volume_24h:8e10}}}}));
    }
    if(u.includes('/v3/fear-and-greed/latest')){
      return new Response(JSON.stringify({status:{error_code:0,credit_count:1},data:{value:12,value_classification:'Extreme fear'}}));
    }
    return new Response(JSON.stringify({status:{error_code:'0'},data:{rwa_assets:[]}}));
  };
  const app=createApp({key:'live-test-key',dataDir:tmp(t),delayMs:0,fetcher});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));t.after(()=>app.close());
  const root='http://127.0.0.1:'+app.server.address().port;

  const dotRes=await fetch(root+'/api/analyze?mode=demo&symbol=NVDA.D');
  assert.equal(dotRes.status,404);

  const aRes=await (await fetch(root+'/api/analyze?mode=live&rwa_id=1')).json();
  const enr=await (await fetch(root+'/api/enrichment?mode=live&rwa_id=1')).json();
  assert.equal(enr.available,true);
  const paxg=enr.wrappers.find(w=>w.crypto_id===4705);
  assert.equal(paxg.dex_pools.length,1);
  assert.equal(paxg.dex_pools[0].pair,'PAXG/XAUt');
  assert.equal(paxg.thin_liquidity,true);

  const hist=await (await fetch(root+'/api/snapshots?mode=live&rwa_id=1&include_ohlcv=1')).json();
  assert.equal(hist.ohlcv_series.available,true);
  assert.equal(hist.ohlcv_series.source_endpoint,'/v2/cryptocurrency/ohlcv/historical');
  assert.equal(hist.ohlcv_series.daily.length,1);

  const macro=await (await fetch(root+'/api/macro?mode=live')).json();
  assert.equal(macro.btc_dominance,58.5);
  assert.equal(macro.fear_greed_value,12);

  const receipt=await (await fetch(root+'/api/receipt?receipt_id='+aRes.analysis.receipt_id)).json();
  const pyVerify=await (await fetch(root+'/api/python-verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(receipt)})).json();
  assert.equal(pyVerify.node_valid,true);
  if(pyVerify.python?.available){assert.equal(pyVerify.python.valid,true);}
});

test('gateway retries transient network errors and analysis retains session_context, info metadata, and duplicate symbols',async t=>{
  let attempts=0;
  const fetcher=async(url)=>{
    const u=String(url);
    if(u.includes('/v5/real-world-assets/quotes/latest')){
      attempts++;
      if(attempts<3)throw Object.assign(new Error('read ECONNRESET'),{code:'ECONNRESET'});
      return new Response(JSON.stringify({status:{error_code:'0',credit_count:1},data:{rwa_assets:[{
        rwa_id:118,symbol:'QQQ',name:'Invesco QQQ Trust',asset_type:'etf',last_updated:new Date().toISOString(),
        tokens:[
          {crypto_id:40100,symbol:'QQQ',issuer_name:'Hyperliquid Assets',price:1099.75,volume_24h:1000},
          {crypto_id:40101,symbol:'QQQ',issuer_name:'Robinhood',price:637.11,volume_24h:2000},
          {crypto_id:40102,symbol:null,issuer_name:'NA (Derivatives)',price:null}
        ]
      }]}}));
    }
    if(u.includes('/v5/real-world-assets/info')){
      return new Response(JSON.stringify({status:{error_code:'0',credit_count:1},data:{rwa_assets:[{
        rwa_id:118,symbol:'QQQ',asset_type:'etf',primary_exchange:'Nasdaq',industry:'Index ETF',cik:'0001067839',rwa_rank:4,
        about:{description:'Tracks the Nasdaq-100 Index',website:'https://example.com'}
      }]}}));
    }
    return new Response(JSON.stringify({status:{error_code:'0'},data:{rwa_assets:[]}}));
  };

  const app=createApp({key:'retry-test-key',dataDir:tmp(t),delayMs:0,fetcher});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));t.after(()=>app.close());
  const root='http://127.0.0.1:'+app.server.address().port;

  const {analysis:a}=await (await fetch(root+'/api/analyze?mode=live&rwa_id=118')).json();
  assert.equal(attempts,3);
  assert.equal(a.group.tradfi_market,'Nasdaq');
  assert.equal(a.group.industry,'Index ETF');
  assert.equal(a.group.cik,'0001067839');
  assert.equal(a.group.rwa_rank,4);
  assert.ok(['OPEN','CLOSED','WEEKEND','PRE_OPEN'].includes(a.session_context.state));
  assert.equal(a.group.representations.length,3);
  assert.equal(a.group.representations.find(r=>r.crypto_id===40102).symbol_missing,true);
});

test('benchmarks correlation, all_stocks map index, momentum logos, demo candles, and tradfi_markets work end-to-end', async t => {
  const vol = dailyVolatilityPct([100, 102, 101, 105, 103]);
  assert.ok(vol > 0);
  const corr = buildCorrelationMatrix({
    A: [100, 110, 99, 115, 105],
    B: [100, 90, 101, 85, 95]
  });
  assert.equal(corr.rows[0].values[0], 1);
  assert.ok(corr.rows[0].values[1] < -0.9);

  const fetcher = async (url) => {
    const u = String(url);
    if (u.includes('/v5/real-world-assets/map')) {
      return new Response(JSON.stringify({
        status: { error_code: '0', credit_count: 0 },
        data: {
          total_size: 2,
          has_more: false,
          rwa_assets: [
            { rwa_id: 2, symbol: 'NVDA', name: 'NVIDIA', asset_type: 'stock', rwa_rank: 2 },
            { rwa_id: 5001, symbol: 'TAIL', name: 'Tail Corp', asset_type: 'stock', rwa_rank: 4800 }
          ]
        }
      }));
    }
    if (u.includes('/v5/real-world-assets/quotes/latest')) {
      return new Response(JSON.stringify({
        status: { error_code: '0', credit_count: 1 },
        data: {
          rwa_assets: [{
            rwa_id: 2, symbol: 'NVDA', name: 'NVIDIA', asset_type: 'stock', last_updated: new Date().toISOString(),
            average_tokenized_price: 156.8,
            tradfi_markets: [{ exchange: { name: 'Binance', slug: 'binance' }, ticker: 'NVDA', market_url: 'https://www.binance.com/en/stocks/EQ_NVDA' }],
            tokens: [{ crypto_id: 36992, symbol: 'NVDAX', issuer_name: 'Backed Assets', price: 156.8, market_cap: 1000000, volume_24h: 500000 }]
          }]
        }
      }));
    }
    if (u.includes('/v2/cryptocurrency/info')) {
      return new Response(JSON.stringify({
        status: { error_code: '0', credit_count: 1 },
        data: { '36992': { id: 36992, symbol: 'NVDAX', logo: 'https://s2.coinmarketcap.com/static/img/coins/64x64/36992.png' } }
      }));
    }
    if (u.includes('/v2/cryptocurrency/quotes/latest')) {
      return new Response(JSON.stringify({
        status: { error_code: '0', credit_count: 1 },
        data: { '36992': { id: 36992, num_market_pairs: 120, quote: { USD: { price: 156.8, percent_change_1h: 0.4, percent_change_24h: 4.87, percent_change_7d: 9.1 } } } }
      }));
    }
    if (u.includes('/v2/cryptocurrency/ohlcv/historical')) {
      const mk = (mult) => ({
        quotes: [0, 1, 2, 3, 4].map((d) => ({
          time_close: `2026-11-2${d}T23:59:59.000Z`,
          quote: { USD: { close: 100 + (d % 2 === 0 ? mult : -mult) * (d + 1), open: 100, high: 112, low: 88, volume: 1000 } }
        }))
      });
      return new Response(JSON.stringify({ status: { error_code: '0', credit_count: 1 }, data: { '1': mk(2), '1027': mk(3), '4705': mk(1), '36992': mk(-2), '37057': mk(1.5) } }));
    }
    return new Response(JSON.stringify({ status: { error_code: '0' }, data: { rwa_assets: [] } }));
  };

  const app = createApp({ key: 'bench-test-key', dataDir: tmp(t), delayMs: 0, fetcher });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const root = 'http://127.0.0.1:' + app.server.address().port;

  const demoSnap = await (await fetch(root + '/api/snapshots?mode=demo&rwa_id=1002&include_ohlcv=1')).json();
  assert.equal(demoSnap.ohlcv_series.available, true);
  assert.equal(demoSnap.ohlcv_series.candles.length, 14);

  const demoBench = await (await fetch(root + '/api/benchmarks?mode=demo')).json();
  assert.equal(demoBench.available, true);
  assert.equal(demoBench.correlation.keys.includes('BTC'), true);

  const allIdx = await (await fetch(root + '/api/rwa/list?mode=live&asset_type=stock&all_stocks=1')).json();
  assert.equal(allIdx.meta.index_complete, true);
  assert.equal(allIdx.groups.length, 2);

  const scanRes = await (await fetch(root + '/api/scan?mode=live&ids=2&include_momentum=1')).json();
  assert.equal(scanRes.summaries[0].logo, 'https://s2.coinmarketcap.com/static/img/coins/64x64/36992.png');
  assert.equal(scanRes.summaries[0].percent_change_24h, 4.87);
  assert.equal(scanRes.summaries[0].num_market_pairs, 120);
  assert.equal(scanRes.summaries[0].tradfi_markets[0].exchange, 'Binance');

  const liveBench = await (await fetch(root + '/api/benchmarks?mode=live')).json();
  assert.equal(liveBench.available, true);
  assert.ok(liveBench.series.length >= 4);
  assert.equal(liveBench.correlation.rows[0].values[0], 1);
});

test('Phase 1 Step 4: SWR cache, forceCooldownMs, negative 404 caching, endpoint telemetry, and scan->analyze quote reuse', async (t) => {
  let quoteCalls = 0;
  let unsupportedCalls = 0;
  const fetcher = async (url) => {
    const u = String(url);
    if (u.includes('/v5/real-world-assets/quotes/latest')) {
      quoteCalls++;
      return new Response(
        JSON.stringify({
          status: { error_code: '0', credit_count: 1 },
          data: {
            rwa_assets: [
              {
                rwa_id: 1,
                symbol: 'GOLD',
                name: 'Gold',
                asset_type: 'commodity',
                last_updated: new Date().toISOString(),
                tokens: [
                  { crypto_id: 4705, symbol: 'PAXG', issuer_name: 'Paxos Trust Company', price: 2700, volume_24h: 1000000 },
                  { crypto_id: 5176, symbol: 'XAUt', issuer_name: 'Tether Holdings', price: 2702, volume_24h: 900000 }
                ]
              }
            ]
          }
        })
      );
    }
    if (u.includes('/v5/real-world-assets/missing-ep')) {
      unsupportedCalls++;
      return new Response(JSON.stringify({ status: { error_code: '404', error_message: 'Not found' } }), { status: 404 });
    }
    if (u.includes('/v2/cryptocurrency/info')) {
      return new Response(JSON.stringify({ status: { error_code: '0', credit_count: 1 }, data: {} }));
    }
    return new Response(JSON.stringify({ status: { error_code: '0', credit_count: 0 }, data: { rwa_assets: [] } }));
  };

  const gw = new CmcGateway({ key: 'test-swr-key', delayMs: 0, forceCooldownMs: 10000, fetcher });
  const first = await gw.get('/v5/real-world-assets/quotes/latest', { rwa_id: '1' }, { ttlMs: 10, staleTtlMs: 5000 });
  assert.equal(first.trace.cache_hit, false);
  assert.equal(quoteCalls, 1);

  // Forced bypass within forceCooldownMs should reuse fresh/cached response rather than hitting CMC again
  const cooled = await gw.get('/v5/real-world-assets/quotes/latest', { rwa_id: '1' }, { ttlMs: 10, staleTtlMs: 5000, bypassCache: true });
  assert.equal(cooled.trace.cache_hit, true);
  assert.equal(quoteCalls, 1);

  // Wait beyond ttlMs (10ms) inside staleTtlMs (5000ms) -> serves stale immediately + refreshes in background
  await new Promise((r) => setTimeout(r, 25));
  const swr = await gw.get('/v5/real-world-assets/quotes/latest', { rwa_id: '1' }, { ttlMs: 10, staleTtlMs: 5000 });
  assert.equal(swr.trace.stale, true);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(quoteCalls >= 2);

  // Negative caching for 404/unsupported
  await assert.rejects(() => gw.get('/v5/real-world-assets/missing-ep', { id: '99' }));
  await assert.rejects(() => gw.get('/v5/real-world-assets/missing-ep', { id: '99' }));
  assert.equal(unsupportedCalls, 1);
  assert.equal(gw.capabilities['/v5/real-world-assets/missing-ep']?.state, 'UNSUPPORTED');

  const st = gw.status();
  assert.ok(st.endpoints['/v5/real-world-assets/quotes/latest'].stale_hits >= 1);
  assert.equal(st.endpoints['/v5/real-world-assets/quotes/latest'].last_credit_count, 1);

  // App-level scan -> analyze quote cache reuse test
  let appQuoteCalls = 0;
  const appFetcher = async (url) => {
    const u = String(url);
    if (u.includes('/v5/real-world-assets/quotes/latest')) {
      appQuoteCalls++;
      return new Response(
        JSON.stringify({
          status: { error_code: '0', credit_count: 1 },
          data: {
            rwa_assets: [
              {
                rwa_id: 1,
                symbol: 'GOLD',
                name: 'Gold',
                asset_type: 'commodity',
                last_updated: new Date().toISOString(),
                tokens: [
                  { crypto_id: 4705, symbol: 'PAXG', issuer_name: 'Paxos', price: 2700, volume_24h: 1000000 },
                  { crypto_id: 5176, symbol: 'XAUt', issuer_name: 'Tether', price: 2705, volume_24h: 800000 }
                ]
              }
            ]
          }
        })
      );
    }
    return new Response(JSON.stringify({ status: { error_code: '0', credit_count: 1 }, data: {} }));
  };
  const app = createApp({ key: 'scan-reuse-key', dataDir: tmp(t), delayMs: 0, fetcher: appFetcher });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const root = 'http://127.0.0.1:' + app.server.address().port;

  await (await fetch(root + '/api/scan?mode=live&ids=1')).json();
  const afterScan = appQuoteCalls;
  await (await fetch(root + '/api/analyze?mode=live&rwa_id=1')).json();
  assert.equal(appQuoteCalls, afterScan);
});

test('Phase 2: Multi-window 14d/30d/90d benchmarks slice 90d cache with strict intersecting-date correlation counts', async (t) => {
  let ohlcvCalls = 0;
  const fetcher = async (url) => {
    const u = String(url);
    if (u.includes('/v2/cryptocurrency/ohlcv/historical')) {
      ohlcvCalls++;
      const mk = (len, offset) => ({
        quotes: Array.from({ length: len }, (_, i) => {
          const day = new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10) + 'T23:59:59.000Z';
          return {
            time_close: day,
            quote: { USD: { close: 100 + Math.sin(i * 0.4 + offset) * 5 + i * 0.2 } }
          };
        })
      });
      return new Response(
        JSON.stringify({
          status: { error_code: '0', credit_count: 1 },
          data: { '1': mk(60, 0), '1027': mk(60, 1), '4705': mk(60, 2), '36992': mk(3, 3), '37057': mk(4, 4) }
        })
      );
    }
    return new Response(JSON.stringify({ status: { error_code: '0', credit_count: 0 }, data: {} }));
  };

  const app = createApp({ key: 'p2-corr-key', dataDir: tmp(t), delayMs: 0, fetcher });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const root = 'http://127.0.0.1:' + app.server.address().port;

  // Demo 30d & 90d
  const d30 = await (await fetch(root + '/api/benchmarks?mode=demo&window=30')).json();
  assert.equal(d30.window_days, 30);
  assert.equal(d30.series[0].dates.length, 30);

  // Live 14d, 30d, 90d must hit upstream OHLCV ONCE (shared count=90 daily cache)
  const l14 = await (await fetch(root + '/api/benchmarks?mode=live&window=14')).json();
  const l30 = await (await fetch(root + '/api/benchmarks?mode=live&window=30')).json();
  const l90 = await (await fetch(root + '/api/benchmarks?mode=live&window=90')).json();
  assert.equal(ohlcvCalls, 1);
  assert.equal(l14.series[0].days_available, 14);
  assert.equal(l30.series[0].days_available, 30);
  assert.equal(l90.series[0].days_available, 60);

  // Strict intersecting-date check: token 37057 (QQQ) has 4 quotes = 3 return days (< 4 min_samples), so correlation must be null!
  const qqqRow = l90.correlation.rows.find((r) => r.key === 'QQQ');
  assert.ok(qqqRow);
  const btcIdx = l90.correlation.keys.indexOf('BTC');
  assert.equal(qqqRow.values[btcIdx], null);
  assert.equal(qqqRow.counts[btcIdx], 3);
});

test('Phase 3: API downgrade resilience (401/403/429/timeout never mix Demo and keep Replay online)', async (t) => {
  let err429Count = 0;
  const fetcher = async (url) => {
    const u = String(url);
    if (u.includes('/v1/key/info')) {
      return new Response(JSON.stringify({ status: { error_code: '401', error_message: 'Invalid API Key' } }), { status: 401 });
    }
    if (u.includes('/v5/real-world-assets/quotes/latest')) {
      return new Response(JSON.stringify({ status: { error_code: '403', error_message: 'Key expired or plan restricted' } }), { status: 403 });
    }
    if (u.includes('/v5/real-world-assets/assets/list')) {
      err429Count++;
      return new Response(JSON.stringify({ status: { error_code: '429', error_message: 'Rate limit exceeded' } }), {
        status: 429,
        headers: { 'retry-after': '0' }
      });
    }
    if (u.includes('/v1/global-metrics/quotes/latest') || u.includes('/v3/fear-and-greed/latest') || u.includes('/v2/cryptocurrency/ohlcv/historical')) {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'AbortError';
      throw err;
    }
    return new Response(JSON.stringify({ status: { error_code: '0' }, data: {} }));
  };

  const dir = tmp(t);
  const app = createApp({ key: 'secret-expired-key-xyz', dataDir: dir, delayMs: 0, fetcher });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const root = 'http://127.0.0.1:' + app.server.address().port;

  // Seed one valid retained capture to confirm Replay stays operational despite Live key failure
  app.store.capture({
    endpoint: '/v5/real-world-assets/quotes/latest',
    params: { rwa_id: '1' },
    status: 200,
    ok: true,
    retrieved_at: new Date().toISOString(),
    raw: JSON.stringify({
      status: { error_code: '0', credit_count: 1 },
      data: { rwa_assets: [{ rwa_id: 1, symbol: 'GOLD', name: 'Gold', asset_type: 'commodity', last_updated: new Date().toISOString(), tokens: [{ crypto_id: 4705, symbol: 'PAXG', price: 2700, volume_24h: 100000 }, { crypto_id: 5176, symbol: 'XAUt', price: 2705, volume_24h: 90000 }] }] }
    })
  });

  // 401 on /api/account -> non-2xx + no secret leakage
  const acctRes = await fetch(root + '/api/account');
  assert.equal(acctRes.status, 401);
  assert.equal((await acctRes.text()).includes('secret-expired-key-xyz'), false);

  // 403 on live analyze -> explicit 403 error, never silent Demo substitution
  const liveAnalyze = await fetch(root + '/api/analyze?mode=live&rwa_id=1');
  assert.equal(liveAnalyze.status, 403);
  const liveErrBody = await liveAnalyze.json();
  assert.equal(liveErrBody.analysis, undefined);

  // 429 retry exhaustion on catalog list -> explicit 429 + multiple backoff attempts
  const list429 = await fetch(root + '/api/rwa/list?mode=live');
  assert.equal(list429.status, 429);
  assert.equal(err429Count, 4);

  // Timeout on macro -> graceful degraded response without crash; timeout on benchmarks -> 502 error without Demo data
  const macroRes = await fetch(root + '/api/macro?mode=live');
  assert.equal(macroRes.status, 200);
  const macroBody = await macroRes.json();
  assert.equal(macroBody.available, false);
  const benchTimeout = await fetch(root + '/api/benchmarks?mode=live');
  assert.ok(benchTimeout.status >= 500);
  const benchErr = await benchTimeout.json();
  assert.equal(benchErr.illustrative, undefined);

  // Replay mode continues serving stored captures cleanly even while Live is downgraded
  const replayCat = await fetch(root + '/api/rwa/list?mode=replay');
  assert.equal(replayCat.status, 200);
  const replayJson = await replayCat.json();
  assert.equal(replayJson.mode, 'replay');
  assert.equal(replayJson.groups.length, 1);
});
