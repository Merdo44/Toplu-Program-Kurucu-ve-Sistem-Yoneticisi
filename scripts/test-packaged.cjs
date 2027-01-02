// Load packaged pages without the native preload or system services.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const version = require('../package.json').version;
const archive = path.resolve(process.argv[2] || 'release/' + version + '-local/win-unpacked/resources/app.asar');
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'smp-ui-')));
app.whenReady().then(async () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(archive, 'package.json'), 'utf8')).version, version);
  const win = new BrowserWindow({show:false, width:1120, height:700, useContentSize:true,
    webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false, backgroundThrottling:false}});
  const web = win.webContents;
  web.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']}, (_, done) => done({cancel:true}));
  await win.loadFile(path.join(archive, 'dist/index.html'));
  assert.equal(web.getTitle(), 'System Manager Pro v' + version);
  const seen = new Set();
  const count = await web.executeJavaScript("document.querySelectorAll('nav button[data-page]').length");
  assert.equal(count,16);
  for(let i=0;i<count;i++){
    await web.executeJavaScript("document.querySelectorAll('nav button[data-page]')["+i+"].click()");
    await wait(450);
    const text = await web.executeJavaScript("document.querySelector('main').innerText.trim()");
    assert.ok(text.length>15 && !seen.has(text), 'Screen '+i+' failed');
    seen.add(text);
  }
  console.log('Packaged Electron UI passed: '+seen.size+' screens, version '+version);
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
