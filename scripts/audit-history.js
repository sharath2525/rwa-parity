// Read-only migration assessment. Legacy data is never silently rewritten.
const fs=require('node:fs');
const file=process.argv[2]||'data/snapshots.json';
if(!fs.existsSync(file)){console.log('No legacy history found.');process.exit(0);}
const rows=JSON.parse(fs.readFileSync(file,'utf8')),keys=new Set();let duplicates=0;
for(const row of rows){const key=`${row.rwa_id}:${row.observed_at}`;if(keys.has(key))duplicates++;keys.add(key);}
console.log(JSON.stringify({file,rows:rows.length,unique:keys.size,duplicates,action:'Preserved unchanged. Legacy unit policy unknown; v2 history derives only from retained source captures.'},null,2));
