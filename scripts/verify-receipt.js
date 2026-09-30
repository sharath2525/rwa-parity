const fs=require('node:fs');
const {verifyReceipt}=require('../lib/evidence');
const file=process.argv[2];
if(!file){console.error('Usage: npm run verify-receipt -- /path/to/passport.json');process.exitCode=1;}
else{try{const valid=verifyReceipt(JSON.parse(fs.readFileSync(file,'utf8')));console.log(valid?'PASS: canonical payload and source-response hashes match.':'FAIL: content does not match its hashes.');process.exitCode=valid?0:1;}catch(e){console.error(e.message);process.exitCode=1;}}
