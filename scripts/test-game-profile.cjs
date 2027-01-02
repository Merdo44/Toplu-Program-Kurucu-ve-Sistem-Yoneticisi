// Exercise the preference conversion in memory. Never invoke registry operations.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const src = require('node:fs').readFileSync('electron/services/optimizerService.ts','utf8');
const ts = require('typescript');
const reader = src.slice(src.indexOf('  const profiles = new Map(Object.entries(gpuPrefs)'),src.indexOf('  // 1. Steam libraries'));
const read = new Function('gpuPrefs',ts.transpile(reader,{target:9})+';return readProfile');
const exe = "C:\\Game's\\example.exe";
const block = src.slice(src.indexOf('export async function setGameGpuPreference'),src.indexOf('export async function setPowerCustomSetting'));
const api = {};
let script;
const capture = async text=>{script=text;return {code:0,stdout:'OK',stderr:''}};
new Function('exports','fs','path','escapePsString','runPowerShell',ts.transpile(block,{module:1,target:9}))(
  api,{existsSync:()=>true},require('node:path').win32,s=>s.replaceAll("'","''"),capture);
(async()=>{
  for (const [profile,expected] of [['eco','GpuPreference=1;'],['high','GpuPreference=2;'],['default','']]) {
    assert.equal((await api.setGameGpuPreference(exe,profile)).success,true);
    const mode=script.match(/\$mode = ([012])/)[1];
    const start=script.indexOf('$parts =');
    const end=script.indexOf('if ($next)');
    assert(start>0 && end>start);
    const fragment=script.slice(start,end);
    assert(!/Registry|SetValue|DeleteValue|HKCU/i.test(fragment));
    const ps="$ErrorActionPreference='Stop';$mode="+mode+";$entry='Other=1;GpuPreference=2;Extra=0;';"+fragment+";Write-Output $next";
    const result=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{encoding:'utf8',windowsHide:true}).trim();
    assert.equal(result,'Other=1;Extra=0;'+expected);
    assert.equal(read({[exe.toUpperCase()]:result})(exe),profile);
  }
  assert.equal((await api.setGameGpuPreference(exe,'invalid')).success,false);
  console.log('GPU profile read/write conversion and preservation passed');
})().catch(e=>{console.error(e);process.exitCode=1});
