// No external commands, downloads or device access. Only the TS source is read.
const ts = require('typescript'), vm = require('node:vm'), assert = require('node:assert/strict');
const path = require('node:path').win32;
const source = require('node:fs').readFileSync('electron/services/usbService.ts','utf8');
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
async function run(mode, policy, change, mount, existing, labelOK=true) {
  let removed=false, copies=0, reset="", launchArgs="";
  const backup = mode==="backup";
  let lists=0, launches=0, config=existing;
  const fs = {
    statfsSync:()=>({bavail:1e9,bsize:1}),rmSync:()=>{removed=true},
    existsSync:f=>f.includes("SystemManagerPro-UsbBackup")||f.endsWith('1.1.19')||/Ventoy2Disk\.exe$|cli_done\.txt$|^V:\\$/.test(f) || (f.endsWith('ventoy.json') && !!config),
    mkdirSync:()=>{},unlinkSync:()=>{},
    readFileSync:f=>f.endsWith('ventoy.json')?config:'0',
    writeFileSync:(f,data)=>{if(f.endsWith('ventoy.json'))config=data}
  };
  const ps = {escapePsString:s=>s,parsePsJson:s=>JSON.parse(s),runPowerShell:async s=>{
    let stdout='';
    if(s.includes('Clear-Disk')){reset=s;stdout='OK:V:'}
    else if(s.includes('fileCount = [int]'))stdout=backup && !(existing==='badRestore' && launches) && !(existing==='badBackup' && copies)?'{"bytes":100,"fileCount":1}':'{"bytes":0,"fileCount":0}';
    else if(s.includes('Set-Volume'))stdout=labelOK?'OK':'';
    else if(s.includes('Get-MpPreference'))stdout=Array.isArray(policy)?policy.shift():policy;
    else if(s.includes('Get-WinEvent'))stdout='[{"disk":7,"date":"28.12.2026 17:21"},{"disk":1,"date":"28.12.2026 19:52"}]';
    else if(s.includes('Get-Disk | Where-Object')){
      ++lists;
      stdout=JSON.stringify([...(change==='duplicate'?[{diskNumber:8,deviceId:'fake',sizeBytes:1e9,driveLetters:['W:']}]:[]),{diskNumber:7,deviceId:change===true&&lists>1?'other':'fake',sizeBytes:1e9,
        volumeLabel:reset?(existing||'Merdooo'):'Merdooo',hasVentoy:mode==='remove'?!reset:launches?mount:mode==='update',driveLetters:['V:'],partitionCount:backup&&!launches?1:2,fileSystem:'NTFS'}]);
    } else if (s.includes('Start-Process')) {launchArgs=s;launches++;stdout='STARTED'}
    return {stdout,code:0,stderr:''}
  }};
  const mods = {fs,path,'./psRunner':ps,os:{tmpdir:()=> 'C:/tmp'},electron:{},child_process:{spawn:()=>({on:(event,fn)=>{if(event==='close'){copies++;fn(1)}}})}};
  const u={};
  vm.runInNewContext(code,{exports:u,require:id=>mods[id],process:{env:{LOCALAPPDATA:'X:\\fixture'}},AbortController,setTimeout:cb=>queueMicrotask(cb),clearTimeout,fetch:async()=>({ok:false})});
  if(mode==='remove'){
    const result=await u.uninstallVentoyFromDrives([7],true,()=>{},existing,['fake']);
    return {result,reset};
  }
  if(mode==='autosave'){
    const files = new Map();
    const json = 'V:\\ventoy\\ventoy.json';
    files.set(json,JSON.stringify({control:[{CUSTOM:'ok'}],theme:{font:'keep'},custom_plugin:[1,2]}));
    fs.existsSync=f=>f==='V:\\'||files.has(f);
    fs.writeFileSync=(f,data)=>files.set(f,data);
    fs.readFileSync=f=>files.get(f);
    fs.renameSync=(from,to)=>{files.set(to,files.get(from));files.delete(from)};
    launches=1;
    const cfg=await u.readVentoyConfig('V:');
    cfg.menuTitle='Yeni';
    assert(!(await u.saveVentoyConfig(['V:'],cfg,['removed'])).success);
    assert.equal(files.size,1);
    const saved=await u.saveVentoyConfig(['V:'],cfg,['fake']);
    assert(saved.success,saved.error);
    const result=JSON.parse(files.get(json));
    assert.deepEqual(result.custom_plugin,[1,2]);
    assert.equal(result.theme.font,'keep');
    assert(result.control.some(c=>c.CUSTOM==='ok'));
    assert.equal((await u.readVentoyConfig('V:')).menuTitle,'Yeni');
    files.set(json,'{');
    assert(!(await u.saveVentoyConfig(['V:'],cfg,['fake'])).success);
    assert.equal(files.get(json),'{');
    return;
  }
  const result=await u.installVentoyToDrives({diskNumbers:[7],deviceIds:['fake'],backupAndRestore:backup,mode:backup?'install':mode,partitionStyle:'GPT',fileSystem:'NTFS',secureBoot:true,volumeLabel:"Merdooo"},()=>{});
  return {removed,copies,result,config,launches,launchArgs};
}
(async()=>{
  for(const policy of ['1','3','unknown']){
    const stopped=await run('install',policy,false,true);
    assert(!stopped.result.success && !stopped.launches);
    assert.equal(stopped.result.preflight,policy==='unknown'?'unverified':'controlled-access');
  }
  await assert.rejects(run('install','0',true,true),/USB kimliği/);
  assert(!(await run('install','0',false,false)).result.success);
  const fresh=await run('install','0',false,true);
  assert(fresh.result.success && fresh.launches===1 && fresh.config);
  const old=JSON.stringify({control:[{VTOY_MENU_TIMEOUT:'17'}],theme:{file:'/custom/theme.txt'}});
  const updated=await run('update','0',false,true,old);
  assert(updated.result.success && updated.launches===1);
  assert.equal(updated.config,old);
  const mismatch=await run('install','0',false,true,undefined,false);
  assert(mismatch.result.success && mismatch.config && mismatch.result.warnings?.length===1);
  assert(!fresh.result.warnings?.length);
  await run('autosave','0',false,true);
  for(const name of ['merdo','']){
    const removed=await run('remove','0',false,true,name);
    assert(removed.result.success);
    assert(removed.reset.includes("-NewFileSystemLabel '"+(name||'Merdooo')+"'"));
    assert(removed.reset.includes('-AssignDriveLetter:$false'));
    assert(removed.reset.indexOf('Format-Volume')<removed.reset.indexOf('-NewDriveLetter'));
  }
  assert(!(await run('remove','0',false,true,'bad/name')).reset);
  const changed=await run('install',['0','1'],false,true);
  assert(!changed.launches && !changed.result.success);
  const match=await run('install','1',false,true);
  assert(match.result.failed[0].error.includes('28.12.2026 17:21'));
  assert(!match.result.failed[0].error.includes('19:52'));
  const safe=await run('backup','1',false,true);
  assert(safe.removed && safe.copies===2);
  assert(!(await run('backup','1',false,true,'badBackup')).launches);
  const incomplete=await run('backup','1',false,true,'badRestore');
  assert(!incomplete.result.success && !incomplete.removed && incomplete.copies===2);
  assert(safe.result.success && safe.launches===1 && safe.launchArgs.includes('/Drive:V:'));
  assert(!(await run('backup','unknown',false,true)).launches);
  assert(!(await run('backup','1',false,false)).result.success);
  assert(!(await run('remove','0','duplicate',true)).reset,'ambiguous USB reset');
  assert(!(await run('install','0','duplicate',true)).launches,'ambiguous USB install');
  console.log('21 simulated Ventoy checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
