const {DEMO_GROUPS,getDemoGroups,getDemoSnapshots}=require('./demo-data');
const {normalizeGroup,computeAnalysis,thresholds,hash}=require('./analysis');
const {makeReceipt,deriveEvents,scoreRollingMad}=require('./evidence');
const {ApiError}=require('./cmc');
const ROOT='/v5/real-world-assets';
function records(body){if(!Array.isArray(body?.data?.rwa_assets))throw new ApiError('Unexpected CMC RWA response shape; no data was guessed.',502);return body.data.rwa_assets;}
function integer(v,def,min,max){if(v===undefined||v==='')return def;const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw new ApiError(`Expected integer between ${min} and ${max}.`,400);return n;}
class ParityService {
  constructor(gateway,store){this.gateway=gateway;this.store=store;this.receipts=new Map();this.demoAt=new Date().toISOString();this.demo=getDemoGroups(Date.parse(this.demoAt));}
  mode(query={}){const mode=query.mode||(this.gateway.key?'live':'demo');if(!['live','demo','replay'].includes(mode))throw new ApiError('Choose live, demo or replay.',400);return mode;}
  resolve(query,groups){
    const fields=['rwa_id','symbol','rwa_slug'].filter(k=>query[k]!==undefined&&query[k]!=='');
    if(fields.length!==1)throw new ApiError('Supply exactly one asset ID, symbol or slug.',400);
    const field=fields[0],value=String(query[field]);if(value.length>100)throw new ApiError('Identifier too long.',400);
    const matches=groups.filter(g=>String(g[field==='rwa_slug'?'slug':field]).toLowerCase()===value.toLowerCase());
    if(matches.length!==1)throw new ApiError(matches.length?'Ambiguous identifier. Use the asset ID.':'Asset not found.',matches.length?409:404);
    return matches[0];
  }
  catalogDemo(query){let groups=this.demo.map(g=>normalizeGroup(g));if(query.q)groups=groups.filter(g=>[g.name,g.symbol,g.slug].some(v=>v.toLowerCase().includes(String(query.q).toLowerCase())));if(query.asset_type)groups=groups.filter(g=>g.asset_type===query.asset_type);
    const start=integer(query.start,1,1,10000),limit=integer(query.limit,50,1,250),total=groups.length;
    groups.sort((a,b)=>(b.tokenized_market_cap||0)-(a.tokenized_market_cap||0));
    return {groups:groups.slice(start-1,start-1+limit),meta:{total_count:total,has_more:start-1+limit<total,next_start:start+limit,start,loaded_count:Math.min(limit,Math.max(0,total-start+1))},traces:[]};}
  async catalog(query={}){
    const mode=this.mode(query);if(mode==='demo')return {mode,...this.catalogDemo(query)};
    if(mode==='replay'){
      const byId=new Map();for(const c of this.store.data.captures)for(const g of c.groups)byId.set(String(g.rwa_id),{...g,capture_id:c.id});
      let groups=[...byId.values()];if(query.q)groups=groups.filter(g=>[g.name,g.symbol].some(v=>v.toLowerCase().includes(String(query.q).toLowerCase())));
      return {mode,groups,meta:{total_count:groups.length,loaded_count:groups.length,has_more:false},traces:[]};
    }
    const start=integer(query.start,1,1,10000),limit=integer(query.limit,50,1,250);
    let result;
    if(query.q){
      const term=String(query.q).trim();if(term.length>80)throw new ApiError('Search is limited to 80 characters.',400);
      // Search a paginated identity index, with no invented symbol fallback.
      let matches=[],scanned=0,total=0;const traces=[];
      for(let offset=1;offset<=10000;offset+=250){
        const page=await this.gateway.get(ROOT+'/map',{start:offset,limit:250,sort:'name'},{ttlMs:86400000});traces.push(page.trace);
        const rows=records(page.body);scanned+=rows.length;total=page.body.data.total_size??scanned;
        matches.push(...rows.filter(g=>[g.name,g.symbol,g.slug].some(v=>String(v||'').toLowerCase().includes(term.toLowerCase()))));
        if(!page.body.data.has_more||matches.length>=250)break;
      }
      return {mode,groups:matches.map(g=>normalizeGroup(g)),meta:{total_count:matches.length,loaded_count:matches.length,has_more:false,index_scanned:scanned,index_total:total,search_complete:scanned>=total},traces};
    }
    const allowed=['stock','commodity','currency','government_security','etf','real_estate'];
    if(query.asset_type&&!allowed.includes(query.asset_type))throw new ApiError('Unsupported asset type.',400);
    result=await this.gateway.get(ROOT+'/assets/list',{start,limit,sort:'tokenized_market_cap',sort_dir:'desc',convert:'USD',asset_type:query.asset_type},{ttlMs:3600000});
    const groups=records(result.body).map(g=>normalizeGroup(g)),data=result.body.data;
    return {mode,groups,meta:{start,loaded_count:groups.length,total_count:data.total_size??null,has_more:!!data.has_more,next_start:data.has_more?start+groups.length:null},traces:[result.trace]};
  }
  register(analysis,sources){const receipt=makeReceipt(analysis,sources),id=receipt.receipt_hash;this.receipts.set(id,receipt);if(this.receipts.size>512)this.receipts.delete(this.receipts.keys().next().value);return {...analysis,receipt_id:id};}
  getReceipt(id){const receipt=this.receipts.get(id);if(!receipt)throw new ApiError('This analysis receipt expired. Open a saved capture or refresh the asset.',410);return receipt;}
  async analyze(query={}){
    const mode=this.mode(query),policy=thresholds(query);let group,sources=[],warnings=[],now,capture;
    if(mode==='demo'){group=this.resolve(query,this.demo);now=this.demoAt;}
    else if(mode==='replay'){
      capture=query.capture_id?this.store.find(query.capture_id):[...this.store.data.captures].reverse().find(c=>{try{return !!this.resolve(query,c.groups);}catch{return false;}});
      if(!capture)throw new ApiError('No retained capture for this asset. Capture live data first.',404);
      group=this.resolve(query,capture.groups);sources=[capture.source];now=capture.source.retrieved_at;
    }else{
      const ids=['rwa_id','symbol','rwa_slug'].filter(k=>query[k]);if(ids.length!==1)throw new ApiError('Supply exactly one identifier.',400);
      const identifier=String(query[ids[0]]);if(!/^[\w$@-]{1,100}$/.test(identifier))throw new ApiError('Invalid single-asset identifier.',400);
      const params={[ids[0]]:identifier};
      const quotes=await this.gateway.get(ROOT+'/quotes/latest',{...params,convert:'USD'});group=this.resolve(query,records(quotes.body));sources.push(quotes.source);
      try{const info=await this.gateway.get(ROOT+'/info',params,{ttlMs:86400000});const meta=this.resolve(query,records(info.body));group=normalizeGroup(group,normalizeGroup(meta));sources.push(info.source);}catch(error){warnings.push('Asset metadata unavailable: '+error.message);}
    }
    const calculation=computeAnalysis(group,{...policy,mode:mode==='replay'?'live':mode,now});calculation.mode=mode;calculation.warnings=warnings;
    if(mode==='replay'){
      const selectedAt=Date.parse(group.last_updated||now);
      const all=this.store.capturesFor(group.rwa_id),selectedIndex=all.findIndex(c=>c.id===capture.id);
      const previous=all.slice(0,selectedIndex).filter(c=>{
        const g=c.groups.find(x=>String(x.rwa_id)===String(group.rwa_id));
        return g&&Date.parse(g.last_updated||c.source.retrieved_at)<selectedAt;
      }).at(-1);
      if(previous){
        const priorGroup=previous.groups.find(g=>String(g.rwa_id)===String(group.rwa_id));
        const prior=computeAnalysis(priorGroup,{...policy,mode:'live',now:previous.source.retrieved_at});
        const current=calculation.metrics.cross_token_spread_pct,before=prior.metrics.cross_token_spread_pct;
        calculation.replay_comparison={previous_capture_id:previous.id,previous_at:priorGroup.last_updated||previous.source.retrieved_at,
          previous_status:prior.status,previous_spread_pct:before,previous_eligible_count:prior.metrics.eligible_representation_count,
          previous_largest_issuer_share:prior.metrics.largest_issuer_share,spread_change_pp:before!==null&&current!==null?current-before:null,
          source:'Two retained CMC quote responses; same current rule; observed timestamps, not a continuous price history.'};
        sources.push(previous.source);
      }
    }
    calculation.traces=sources.map(({raw,...trace})=>({...trace,response_excerpt:JSON.stringify(JSON.parse(raw),null,2).slice(0,6000)}));
    calculation.capture_ids=this.store.capturesFor(calculation.identity.rwa_id).slice(-12).map(c=>({id:c.id,at:c.source.retrieved_at}));
    calculation.source_observed_at=group.last_updated||calculation.group.last_updated;calculation.replay_at=mode==='replay'?now:null;
    return {analysis:this.register(calculation,sources)};
  }
  async scan(query={}){
    const mode=this.mode(query),policy=thresholds(query);let groups,sources=[];
    if(mode==='demo')groups=this.demo;
    else if(mode==='replay')return {mode,summaries:[],note:'Open a recorded asset to replay its exact capture.'};
    else{
      let ids=query.ids?String(query.ids).split(','):null;
      if(!ids){const list=await this.catalog(query);ids=list.groups.filter(g=>g.rwa_id!=null).map(g=>String(g.rwa_id));}
      if(ids.length>250||ids.some(id=>!/^\d+$/.test(id)))throw new ApiError('Scan 1–250 numeric RWA IDs.',400);
      if(!ids.length)return {mode,summaries:[],meta:{requested:0,analyzed:0}};
      groups=[];
      for(let i=0;i<ids.length;i+=100){const result=await this.gateway.get(ROOT+'/quotes/latest',{rwa_id:ids.slice(i,i+100).join(','),convert:'USD',skip_invalid:'true'});groups.push(...records(result.body));sources.push(result.trace);}
    }
    const summaries=groups.map(g=>{const a=computeAnalysis(g,{...policy,mode,now:mode==='demo'?this.demoAt:undefined});return {...a.identity,parity_status:a.status,evidence_state:a.evidence.state,...a.metrics,tokenized_market_cap:a.group.tokenized_market_cap,tokenized_volume_24h:a.group.tokenized_volume_24h,computed_at:a.computed_at};});
    return {mode,summaries,meta:{requested:query.ids?query.ids.split(',').length:groups.length,analyzed:summaries.length},traces:sources};
  }
  history(query={}){
    const mode=this.mode(query),t=thresholds(query);let snapshots;
    if(mode==='demo'){const group=this.resolve(query,this.demo);snapshots=getDemoSnapshots(group.rwa_id,48,Date.parse(this.demoAt));if(group.representations.length<2)snapshots=snapshots.map(r=>({...r,spread_pct:null}));}
    else{
      if(!query.rwa_id)throw new ApiError('rwa_id is required for history.',400);
      let captures=this.store.capturesFor(query.rwa_id);
      if(mode==='replay'&&query.capture_id){const index=captures.findIndex(c=>c.id===query.capture_id);if(index<0)throw new ApiError('Capture not found for this asset.',404);captures=captures.slice(0,index+1);}
      snapshots=captures.map(c=>{
        const g=c.groups.find(g=>String(g.rwa_id)===String(query.rwa_id)),a=computeAnalysis(g,{...t,mode:'live',now:c.source.retrieved_at});
        return {rwa_id:g.rwa_id,observed_at:g.last_updated||c.source.retrieved_at,spread_pct:a.metrics.cross_token_spread_pct,raw_dispersion_pct:a.metrics.raw_price_dispersion_pct,largest_issuer_share:a.metrics.largest_issuer_share,status:a.status,capture_id:c.id,mode:'live'};
      });
    }
    snapshots=scoreRollingMad(snapshots);return {mode,snapshots,events:deriveEvents(snapshots,t),thresholds:t,legacy_note:'Legacy v1 history is preserved on disk, but excluded because its unit policy was not comparable.'};
  }
  async issuers(query={}){
    const mode=this.mode(query);
    if(mode!=='live'){
      const groups=mode==='demo'?this.demo:(await this.catalog({mode})).groups, map=new Map();
      for(const g of groups)for(const r of g.representations||[]){const id=String(r.issuer_id||'unknown');if(!map.has(id))map.set(id,{issuer_id:id,name:r.issuer_name,num_tokens:0});map.get(id).num_tokens++;}
      return {mode,issuers:[...map.values()]};
    }
    const endpoint=query.issuer_id?'/issuers':'/issuers/list',params=query.issuer_id?{issuer_id:query.issuer_id}:{limit:100};
    const r=await this.gateway.get(ROOT+endpoint,params,{ttlMs:86400000});return {mode,issuers:r.body.data?.issuers||[],details:query.issuer_id?r.body.data:null,traces:[r.trace]};
  }
}
module.exports={ParityService,records,integer};
