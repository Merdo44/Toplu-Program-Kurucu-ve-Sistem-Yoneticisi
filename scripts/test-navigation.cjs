const assert = require('node:assert/strict');
const read = f=>require('node:fs').readFileSync(f,'utf8');
const monitor=read('electron/services/monitorService.ts');
assert(!monitor.includes('$isWinDir'), 'Location cannot establish signature validity');
assert(!monitor.includes("$_.ProcessName -in @('System'"),'Do not trust process names');
assert(!read('src/pages/MonitorPage.tsx').includes('Güvenli · Sistem'));
assert(!read('src/pages/ToolkitPage.tsx').includes('Tam Yedek Al'));
assert(!read('electron/services/toolkitService.ts').includes("appVersion: '5.9.2'"));
assert(!read('src/pages/CleanerPage.tsx').includes('Tümünü Kaldır'));
const ids=Array.from(read('src/components/Sidebar.tsx').matchAll(/\{ id: '(\w+)', label:/g),m=>m[1]);
assert.equal(new Set(ids).size,15);
for(const id of ids){
  assert(read('src/App.tsx').includes("case '"+id+"'") || id==='catalog'||id==='dashboard',id);
  assert.equal(read('src/i18n/translations.ts').split("'nav."+id+"'").length,3,id);
}
console.log('Navigation, process trust and backup labels passed');
