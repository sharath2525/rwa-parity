const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {computeAnalysis,normalizeGroup,thresholds,classify,hash}=require('../lib/analysis');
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
