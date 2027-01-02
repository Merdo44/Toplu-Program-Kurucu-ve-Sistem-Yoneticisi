// Compare local renderer builds without preload, native calls or network.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { version } = require('../package.json');
const fs = require('node:fs');
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'smp-bench-')));
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  const results = {};
  for(let n=0;n<6;n++){
    const targets = [...process.argv.slice(2),version];
    for(const v of n%2 ? targets.reverse() : targets){
      const file=v===version && !fs.existsSync('release/'+v+'-local/win-unpacked/resources/app.asar') ? path.resolve('dist/index.html') :
        path.resolve('release',v+'-local/win-unpacked/resources/app.asar/dist/index.html');
      const win=new BrowserWindow({show:false,width:1120,height:700,webPreferences:{sandbox:true,backgroundThrottling:false}});
      const web=win.webContents;
      web.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']}, (_, done)=>done({cancel:true}));
      await win.loadFile(file);
      const ready = await web.executeJavaScript(`new Promise((resolve,reject)=>{
        const check=()=> {
          if(document.querySelector('main h1')) resolve(performance.now());
          else if(performance.now()>5000) reject(new Error('Dashboard timeout'));
          else setTimeout(check,5);
        };
        check();
      })`);
      await wait(500);
      const stats={ready,nodes:await web.executeJavaScript('document.querySelectorAll("*").length')};
      web.debugger.attach();
      await web.debugger.sendCommand('HeapProfiler.collectGarbage');
      stats.heap=(await web.debugger.sendCommand('Runtime.getHeapUsage')).usedSize;
      web.debugger.detach();
      if(n) (results[v]??=[]).push(stats);
      win.destroy();
    }
  }
  for(const [v,rows] of Object.entries(results)){
    const median=k=>rows.map(x=>x[k]).sort((a,b)=>a-b)[2];
    console.log(v,'nodes',median('nodes'),'heap',median('heap'),'ready',median('ready'),rows.map(x=>x.ready));
  }
  app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
