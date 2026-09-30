const fs = require('node:fs');
const path = require('node:path');
const {hash,normalizeGroup} = require('./analysis');
class Store {
  constructor(directory) {
    this.directory=directory; this.file=path.join(directory,'parity-v2.json'); this.error=null;
    fs.mkdirSync(directory,{recursive:true});
    this.data={version:2,captures:[],ledger:{},worker:{last_attempt:null,last_success:null,error:null}};
    if(fs.existsSync(this.file)){
      try { const data=JSON.parse(fs.readFileSync(this.file,'utf8'));if(data.version!==2||!Array.isArray(data.captures))throw new Error('Unsupported store schema');this.data=data; }
      catch(error){throw new Error(`Cannot read observation store; original preserved: ${error.message}`);}
    }
  }
  flush() {
    const temporary=this.file+'.tmp';
    try{fs.writeFileSync(temporary,JSON.stringify(this.data));fs.renameSync(temporary,this.file);this.error=null;}
    catch(error){this.error=error.message;throw new Error('Observation storage failed: '+error.message);}
  }
  recordCredit(amount) {
    const today=new Date().toISOString().slice(0,10);
    this.data.ledger[today]=(this.data.ledger[today]||0)+amount;
    for(const day of Object.keys(this.data.ledger))if(day<new Date(Date.now()-40*86400000).toISOString().slice(0,10))delete this.data.ledger[day];
    this.flush();
  }
  capture(source) {
    const id=hash({endpoint:source.endpoint,params:source.params,response_sha256:source.response_sha256}).slice(0,24);
    if(this.data.captures.some(c=>c.id===id))return id;
    const groups=(JSON.parse(source.raw).data?.rwa_assets||[]).map(r=>normalizeGroup(r));
    if(!groups.length)return null;
    this.data.captures.push({id,source,groups});
    // Explicit bounded replay retention. Older legacy snapshots are kept separately.
    this.data.captures=this.data.captures.slice(-96);
    while(Buffer.byteLength(JSON.stringify(this.data.captures))>24*1024*1024&&this.data.captures.length>1)this.data.captures.shift();
    this.flush();return id;
  }
  capturesFor(id){return this.data.captures.filter(c=>c.groups.some(g=>String(g.rwa_id)===String(id)));}
  find(id){return this.data.captures.find(c=>c.id===id);}
  stats(){return {capture_count:this.data.captures.length,retention:'Up to 96 response captures / 24 MB; export evidence you need to retain',durability:'Local atomic file; deploy DATA_DIR on a persistent volume',error:this.error,worker:this.data.worker};}
}
module.exports={Store};
