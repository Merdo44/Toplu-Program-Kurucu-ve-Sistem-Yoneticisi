// Exercise the copy service with an isolated, file-backed drive in a temp folder.
const fs = require('fs'), path = require('path'), vm = require('vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const temp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'smp-iso-'));
const input = path.join(temp, 'sample.iso');
const drive = path.join(temp, 'drive');
fs.mkdirSync(drive);
const dest = path.join(drive, 'sample.iso');
const mappedPath = {...path,join:(root,...args)=>path.join(root==='R:\\'?drive:root,...args)};
const mappedFs = {...fs,existsSync:f=>fs.existsSync(f==='R:\\'?drive:f)};
const source = fs.readFileSync('electron/services/usbService.ts','utf8');
const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const deps = {fs:mappedFs,path:mappedPath,os:{},electron:{},'./psRunner':{},child_process:{}};
const u = {};
vm.runInNewContext(js,{exports:u,require:id=>deps[id],process:{env:{}},AbortController,Date,setTimeout,clearTimeout,console,Buffer});
(async()=>{
  fs.writeFileSync(input, Buffer.alloc(6*1024*1024,7));
  let paused=false, resumed=false;
  const done=await u.copyIsoToUsb(input,'R:',e=>{
    if(!paused && e.copiedBytes && e.status==='copying'){
      paused=true;
      assert(u.pauseIsoDownload());
      setTimeout(()=>{resumed=u.resumeIsoCopy()},80);
    }
  });
  assert(done.success && resumed);
  assert(fs.readFileSync(dest).equals(fs.readFileSync(input)));
  fs.writeFileSync(dest,'keep');
  assert.equal((await u.copyIsoToUsb(input,'R:',()=>{})).success,false);
  assert.equal(fs.readFileSync(dest,'utf8'),'keep');
  fs.unlinkSync(dest);
  let cancelled=false;
  const result=await u.copyIsoToUsb(input,'R:',e=>{
    if(!cancelled && e.copiedBytes){
      cancelled=true;
      u.pauseIsoDownload();
      u.cancelIsoDownload();
    }
  });
  assert(result.cancelled && !fs.existsSync(dest));
  assert(!u.isUsbOperationActive());
  console.log('ISO pause/resume, content, conflict and cancellation passed');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
