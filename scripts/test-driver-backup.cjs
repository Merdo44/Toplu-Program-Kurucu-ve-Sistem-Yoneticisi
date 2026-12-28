const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('electron/services/driverService.ts','utf8');
const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
const driver = {};
let reply;
const modules = {electron:{},fs:{existsSync:()=>true},path:require('node:path').win32,'./psRunner':{
  runPowerShell:async()=>({stdout:JSON.stringify(reply),stderr:'',code:0}),
  parsePsJson:JSON.parse
}};
vm.runInNewContext(js,{exports:driver,require:id=>modules[id]});
(async()=>{
  for(const [count,totalBytes,expected] of [[0,0,false],[1,0,false],[0,128,false],[1,128,true]]){
    reply={success:true,count,totalBytes};
    const result=await driver.backupDrivers('X:/fixture',()=>{});
    assert.equal(result.success,expected);
    if(!expected)assert.ok(result.error);
  }
  console.log('4 driver backup checks passed');
})().catch(e=>{ console.error(e);process.exitCode=1; });
