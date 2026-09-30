const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {loadEnv} = require('./lib/config');
const {Store} = require('./lib/store');
const {CmcGateway,ApiError} = require('./lib/cmc');
const {ParityService} = require('./lib/service');
const {computeAnalysis,thresholds,hash,VERSION} = require('./lib/analysis');
const {verifyClaim,verifyReceipt} = require('./lib/evidence');
loadEnv();
function createApp(options={}) {
  const key=options.key ?? process.env.CMC_API_KEY ?? '';
  const store=new Store(options.dataDir||process.env.DATA_DIR||path.join(__dirname,'data'));
  const gateway=new CmcGateway({key,store,fetcher:options.fetcher,dailyBudget:Number(process.env.CMC_DAILY_BUDGET||250),delayMs:options.delayMs??250});
  const service=new ParityService(gateway,store);
  const seed=path.join(store.directory,'captures','verified-quotes.json');
  if(fs.existsSync(seed)){
    const c=JSON.parse(fs.readFileSync(seed,'utf8'));
    if(c.endpoint==='/v5/real-world-assets/quotes/latest'&&Number(JSON.parse(c.raw).status?.error_code)===0)
      store.capture({endpoint:c.endpoint,params:Object.fromEntries(new URLSearchParams(c.query.replace(/^\?/,''))),retrieved_at:c.retrieved_at,raw:c.raw,response_sha256:hash(c.raw),method:'GET',live:true,status:200,ok:true,latency_ms:null,cache_hit:false});
  }
  const rate=new Map();let working=false,timer=null;
  const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"};
  function json(res,status,data){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
  async function body(req){let data='';for await(const chunk of req){data+=chunk;if(Buffer.byteLength(data)>1024*1024)throw new ApiError('Request body too large.',413);}try{return JSON.parse(data||'{}');}catch{throw new ApiError('Invalid JSON.',400);}}
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost'),route=url.pathname,q=Object.fromEntries(url.searchParams);
      if(req.url.length>6000)throw new ApiError('Request URL too long.',414);
      if(route.startsWith('/api/')){
        const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)throw new ApiError('Cross-origin requests are not permitted.',403);
        const ip=req.socket.remoteAddress,now=Date.now();let bucket=rate.get(ip);
        if(!bucket||now-bucket.at>60000){bucket={at:now,count:0};rate.set(ip,bucket);}
        if(++bucket.count>180)throw new ApiError('Too many requests; wait a minute.',429);
        if(rate.size>500)for(const [k,b] of rate)if(now-b.at>60000)rate.delete(k);
        if(req.method==='GET'){
          if(route==='/api/status')return json(res,200,{application:'RWA Parity',version:VERSION,mode:key?'live':'demo',cmc_configured:!!key,sources:['demo',...(key?['live']:[]),...(store.data.captures.length?['replay']:[])],quota:gateway.status(),storage:store.stats(),worker_enabled:!!key&&process.env.DISABLE_WORKER!=='1',worker_interval_minutes:15});
          if(route==='/api/ready')return json(res,store.error||(key&&gateway.capabilities['/v5/real-world-assets/quotes/latest']?.state!=='AVAILABLE')?503:200,{configured:!!key,capabilities:gateway.capabilities,storage_error:store.error});
          if(route==='/api/account')return json(res,200,{account:await gateway.quota(),...gateway.status()});
          if(route==='/api/rwa/list'||route==='/api/search')return json(res,200,await service.catalog(q));
          if(route==='/api/analyze')return json(res,200,await service.analyze(q));
          if(route==='/api/scan')return json(res,200,await service.scan(q));
          if(route==='/api/snapshots')return json(res,200,service.history(q));
          if(route==='/api/issuers')return json(res,200,await service.issuers(q));
          if(route==='/api/receipt'||route==='/api/passport')return json(res,200,service.getReceipt(q.receipt_id));
          if(route==='/api/captures')return json(res,200,{captures:store.data.captures.slice().reverse().map(c=>({id:c.id,at:c.source.retrieved_at,assets:c.groups.map(g=>({rwa_id:g.rwa_id,symbol:g.symbol}))}))});
          if(route==='/api/market-pairs'){
            if(!/^\d+$/.test(q.rwa_id||''))throw new ApiError('One numeric RWA ID is required.',400);
            if(service.mode(q)!=='live')return json(res,200,{available:false,reason:'Venue requests require live mode; no simulated venue evidence.'});
            try{const r=await gateway.get('/v5/real-world-assets/market-pairs/list',{rwa_id:q.rwa_id,limit:50,convert:'USD'},{ttlMs:3600000});return json(res,200,{available:true,body:r.body,trace:r.trace});}
            catch(e){return json(res,200,{available:false,reason:e.message,status:e.statusCode,trace:e.trace});}
          }
          throw new ApiError('API route not found.',404);
        }
        if(req.method==='POST'){
          const data=await body(req);
          if(!data||typeof data!=='object'||Array.isArray(data))throw new ApiError('Expected a JSON object.',400);
          if(route==='/api/verify-receipt')return json(res,200,{valid:verifyReceipt(data),note:'Checks content integrity, not provider authenticity.'});
          if(route==='/api/claim-check'){const receipt=service.getReceipt(data.receipt_id);return json(res,200,verifyClaim(data.claim,receipt.payload.analysis));}
          if(route==='/api/recalculate'){
            const receipt=service.getReceipt(data.receipt_id),a=receipt.payload.analysis,policy=thresholds(data.thresholds||{});
            const analysis=computeAnalysis(a.group,{...policy,mode:a.mode==='demo'?'demo':'live',now:a.computed_at});
            Object.assign(analysis,{mode:a.mode,traces:a.traces,capture_ids:a.capture_ids,source_observed_at:a.source_observed_at,replay_at:a.replay_at});
            return json(res,200,{analysis:service.register(analysis,receipt.payload.sources)});
          }
          throw new ApiError('API route not found.',404);
        }
        throw new ApiError('Method not allowed.',405);
      }
      if(req.method!=='GET'&&req.method!=='HEAD')throw new ApiError('Method not allowed.',405);
      const allowed={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/styles.css':'styles.css','/favicon.svg':'favicon.svg'};
      if(!allowed[route])throw new ApiError('Not found.',404);
      const target=path.join(__dirname,'public',allowed[route]),content=fs.readFileSync(target),type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[path.extname(target)];
      res.writeHead(200,{...headers,'Content-Type':type+'; charset=utf-8','Cache-Control':'no-cache','Content-Length':content.length});res.end(req.method==='HEAD'?undefined:content);
    }catch(error){if(!res.headersSent)json(res,error.statusCode||500,{error:error.message,trace:error.trace||null});else res.end();}
  });
  async function collect(){
    if(working||!key)return;working=true;store.data.worker.last_attempt=new Date().toISOString();
    try{await service.scan({mode:'live',limit:'50'});store.data.worker.last_success=new Date().toISOString();store.data.worker.error=null;}
    catch(error){store.data.worker.error=error.message;}
    finally{working=false;try{store.flush();}catch(error){console.error(error.message);}}
  }
  function startWorker(){if(key&&process.env.DISABLE_WORKER!=='1'){timer=setInterval(collect,15*60000);timer.unref();}}
  function close(){clearInterval(timer);server.closeIdleConnections();return new Promise(resolve=>server.close(resolve));}
  return {server,service,gateway,store,startWorker,collect,close};
}
if(require.main===module){const app=createApp();app.server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>{console.log(`RWA Parity ready at http://${process.env.HOST||'127.0.0.1'}:${process.env.PORT||3000}`);app.startWorker();});for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>app.close().then(()=>process.exit(0)));}
module.exports={createApp};
