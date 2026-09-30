const {hash,number} = require('./analysis');
class ApiError extends Error {constructor(message,statusCode=502,trace=null){super(message);this.statusCode=statusCode;this.trace=trace;}}
class CmcGateway {
  constructor({key,store,fetcher=fetch,dailyBudget=250,delayMs=250}){
    this.key=key;this.store=store;this.fetcher=fetcher;this.dailyBudget=dailyBudget;this.delayMs=delayMs;
    this.cache=new Map();this.inflight=new Map();this.capabilities={};this.queue=Promise.resolve();this.metrics={requests:0,credits:0,cache_hits:0};this.account=null;
  }
  async get(endpoint,params={},options={}){
    if(!this.key||this.key.includes('YOUR_'))throw new ApiError('Live CMC access is not configured. Choose the labeled demo.',503);
    const clean=Object.fromEntries(Object.entries(params).filter(([,v])=>v!==undefined&&v!==null&&v!=='').sort(([a],[b])=>a.localeCompare(b)));
    const key=endpoint+'?'+new URLSearchParams(clean),cached=this.cache.get(key),ttl=options.ttlMs??180000;
    if(cached&&Date.now()-cached.at<ttl){this.metrics.cache_hits++;return {...cached.value,trace:{...cached.value.trace,cache_hit:true},source:{...cached.value.source,cache_hit:true}};}
    const capability=this.capabilities[endpoint];
    if(capability?.state==='RESTRICTED'&&Date.now()-Date.parse(capability.checked_at)<3600000)throw new ApiError('CMC access to this endpoint was denied. Try again after the access state is refreshed.',403);
    if(this.inflight.has(key))return this.inflight.get(key);
    const job=this.queue.catch(()=>{}).then(async()=>{
      if(this.delayMs)await new Promise(r=>setTimeout(r,this.delayMs));
      return this.request(endpoint,clean);
    });
    this.queue=job.then(()=>{},()=>{});this.inflight.set(key,job);
    try { const value=await job;this.cache.set(key,{at:Date.now(),value});if(this.cache.size>256)this.cache.delete(this.cache.keys().next().value);return value; }
    finally{this.inflight.delete(key);}
  }
  async request(endpoint,params){
    const today=new Date().toISOString().slice(0,10),used=this.store?.data.ledger[today]||0;
    if(endpoint!=='/v1/key/info'&&used>=this.dailyBudget)throw new ApiError('Application daily credit budget reached. Cached captures and replay remain available.',429);
    if(endpoint!=='/v1/key/info'&&this.account?.effective_credits_left===0)throw new ApiError('CMC effective credit allowance is exhausted.',429);
    let response,raw,body,started;
    for(let attempt=0;attempt<3;attempt++){
      started=Date.now();this.metrics.requests++;
      try{response=await this.fetcher('https://pro-api.coinmarketcap.com'+endpoint+'?'+new URLSearchParams(params),{headers:{'X-CMC_PRO_API_KEY':this.key,Accept:'application/json'},signal:AbortSignal.timeout(20000)});raw=await response.text();}
      catch{this.capabilities[endpoint]={state:'UNAVAILABLE',checked_at:new Date().toISOString()};throw new ApiError('CMC connection failed or timed out. Last captured data remains available in Replay.',502);}
      try{body=JSON.parse(raw);}catch{throw new ApiError('CMC returned a non-JSON response.',502);}
      const credits=Math.max(0,number(body.status?.credit_count)||0);this.metrics.credits+=credits;if(credits&&this.store)this.store.recordCredit(credits);
      if(this.account&&credits)this.account.effective_credits_left=Math.max(0,this.account.effective_credits_left-credits);
      if(response.status!==429||attempt===2)break;
      const retry=Number(response.headers.get('retry-after'));
      await new Promise(r=>setTimeout(r,Math.min(10000,retry>0?retry*1000:1000*2**attempt+Math.random()*300)));
    }
    const ok=response.ok&&Number(body.status?.error_code||0)===0;
    const trace={endpoint,method:'GET',params,status:response.status,ok,live:true,cache_hit:false,latency_ms:Date.now()-started,retrieved_at:new Date().toISOString(),response_sha256:hash(raw),api_status:body.status||null};
    this.capabilities[endpoint]={state:ok?'AVAILABLE':[401,403].includes(response.status)?'RESTRICTED':'UNAVAILABLE',checked_at:trace.retrieved_at};
    if(!ok)throw new ApiError(String(body.status?.error_message||`CMC HTTP ${response.status}`).replaceAll(this.key,'[REDACTED]'),response.status>=400?response.status:502,trace);
    if(endpoint==='/v1/key/info'){
      const p=body.data?.plan||{},u=body.data?.usage||{};
      const limits=[number(p.credit_limit_monthly),number(p.subkey_monthly_credit_cap)].filter(v=>v!==null&&v>0);
      const remaining=[number(u.current_month?.credits_left),number(u.subkey_monthly_credit_usage?.credits_left)].filter(v=>v!==null);
      this.account={monthly_limit:number(p.credit_limit_monthly),monthly_used:number(u.current_month?.credits_used),key_limit:number(p.subkey_monthly_credit_cap),key_used:number(u.subkey_monthly_credit_usage?.credits_used),
        effective_limit:limits.length?Math.min(...limits):null,effective_credits_left:remaining.length?Math.min(...remaining):null,rate_limit_minute:number(p.rate_limit_minute),reset_at:p.credit_limit_monthly_reset_timestamp,checked_at:trace.retrieved_at};
    }
    const source={...trace,raw};
    if(endpoint.endsWith('/quotes/latest')&&endpoint.includes('real-world-assets')&&this.store)this.store.capture(source);
    return {body,trace,source};
  }
  async quota(){await this.get('/v1/key/info',{}, {ttlMs:3600000});return this.account;}
  status(){return {account:this.account,capabilities:this.capabilities,session:this.metrics,daily_budget:this.dailyBudget,credits_today:this.store?.data.ledger[new Date().toISOString().slice(0,10)]||0};}
}
module.exports={CmcGateway,ApiError};
