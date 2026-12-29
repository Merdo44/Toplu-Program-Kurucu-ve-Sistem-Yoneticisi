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
