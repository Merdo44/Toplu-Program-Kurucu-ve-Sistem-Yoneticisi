const assert = require('node:assert/strict');
const apps = require('../src/data/catalog.json');
const {outputFiles} = require('esbuild').buildSync({
  entryPoints:['src/context/catalogMatcher.ts'],bundle:true,write:false,platform:'node'
});
const mod = {exports:{}};
new Function('module','exports',outputFiles[0].text)(mod,mod.exports);
const match = (id, installedNames, extra = {}) => mod.exports.createCatalogMatcher({
  installedNames, installedIds:[], upgradableIds:[], ...extra
})(apps.find(a => a.id === id));
const node = 'OpenJS.NodeJS.LTS';
const toys = 'Microsoft.PowerToys';
const hub = 'krisgfx9.WirelessDeviceBatteryMonitor';
assert.equal(match(node,['Node.js']), 'Node.js yüklü');
assert.equal(match(node,['Node.js'],{installedIds:[node]}), 'Yüklü');
assert.equal(match(node,['Node.js Tools']), null);
assert.equal(match(toys,['PowerToys (Preview)']), 'Yüklü');
assert.equal(match(toys,['PowerToys (Preview) x64']), 'Yüklü');
assert.equal(match(toys,['Microsoft PowerToys Run Plugin']), null);
assert.equal(match(hub,[],{batteryHubPortable:true}), 'Yüklü · Taşınabilir');
assert.equal(match(hub,['BatteryHub 1.1.5']), 'Yüklü');
assert.equal(match(hub,['BatteryHub Helper']), null);
console.log('9 catalog detection checks passed');

const parsed={exports:{}};
const tableCode=require('esbuild').buildSync({
  entryPoints:['electron/services/wingetTable.ts'],bundle:true,write:false,platform:'node'
}).outputFiles[0].text;
new Function('module','exports','require',tableCode)(parsed,parsed.exports,require);
const row=(a,b,c,d)=>a.padEnd(22)+b.padEnd(28)+c.padEnd(14)+d.padEnd(18)+'winget';
for(const header of [row('Name','Id','Version','Available'),row('Ad','Kimlik','Sürüm','Kullanılabilir')]){
  const text=[header,'-'.repeat(86),row('PowerToys','Microsoft.PowerToys','0.90','0.91'),row('Node.js','OpenJS.NodeJS.LTS','22.1','')].join('\n');
  const info=parsed.exports.parseWingetTableIds(text);
  assert.equal(info.installedVersions['microsoft.powertoys'],'0.90');
  assert.equal(info.availableVersions['microsoft.powertoys'],'0.91');
  assert.equal(info.availableVersions['openjs.nodejs.lts'],undefined);
}
console.log('WinGet version comparisons passed');
