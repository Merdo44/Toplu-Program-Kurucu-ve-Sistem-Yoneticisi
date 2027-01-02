const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('electron/services/optimizerService.ts','utf8');
const code=require('typescript').transpile(source.slice(source.indexOf('export async function clearNvidiaShaderCache'),source.indexOf('export async function openNvidiaControlPanel')),{module:1,target:9});
const api={};
let locked=true;
const mock={existsSync:()=>true,readdirSync:()=>[{name:'file',isFile:()=>true}],statSync:()=>({size:1024}),unlinkSync:()=>{if(locked)throw Error('locked')}};
new Function('exports','process','fs','path',code)(api,{env:{LOCALAPPDATA:'D:/dummy'}},mock,require('node:path'));
(async()=>{
 const failure=await api.clearNvidiaShaderCache();
 assert.equal(failure.success,false);
 assert.equal(failure.skipped,2);
 locked=false;
 const success=await api.clearNvidiaShaderCache();
 assert.equal(success.removed,2);
 assert.equal(success.success,true);
 console.log('Mock NVIDIA cache checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
