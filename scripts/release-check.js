const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
require('../lib/config').loadEnv();
const root=path.resolve(__dirname,'..');
let files;
try{files=execFileSync('git',['ls-files','-z','--cached'],{cwd:root}).toString().split('\0').filter(Boolean);}catch{console.error('Stage intended public files before running release-check.');process.exit(1);}
if(!files.length){console.error('No files are staged. Stage the intended public files first.');process.exit(1);}
const actualKey=process.env.CMC_API_KEY||'';
const problems=[];
for(const name of files){
  const normalized=name.replaceAll('\\','/');
  if(/(^|\/)(?:\.env(?:\..*)?|data|\.recovery-backups|\.archive|node_modules)(?:\/|$)/.test(normalized)&&normalized!=='.env.example')problems.push(`${name}: private path staged`);
  const file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))continue;
  const contents=fs.readFileSync(file);
  if(contents.includes(0))continue;
  const text=contents.toString('utf8');
  if(actualKey.length>=12&&text.includes(actualKey))problems.push(`${name}: configured CMC key found`);
  if(/(?:^|\n)\s*CMC_API_KEY\s*=\s*[A-Za-z0-9_-]{12,}/.test(text))problems.push(`${name}: credential-like assignment found`);
}
console.log(`${files.length} staged files inspected; ${problems.length} release-blocking finding(s).`);
for(const p of problems)console.error(p);
if(problems.length)process.exitCode=1;
