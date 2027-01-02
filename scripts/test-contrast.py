"""Run after npm run build. Local production assets only, no native IPC."""
import json, os, subprocess
import mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
errors = []

def local(route):
    prefix = 'http://localhost/'
    if route.request.url.startswith(prefix):
        resource = route.request.url[len(prefix):].split('?')[0] or 'index.html'
        path = (dist / resource).resolve()
        if path.is_relative_to(dist) and path.is_file():
            kind = 'application/javascript' if path.suffix == '.js' else mimetypes.guess_type(path)[0]
            return route.fulfill(path=path, content_type=kind)
    route.abort()

fixture="""
import React from 'react';
import {createRoot} from 'react-dom/client';
import {DockedQueuePanel} from './src/components/DockedQueuePanel';
import {QueueDrawer} from './src/components/QueueDrawer';
window.mock={queue:[{app:{id:'blitz',name:'Blitz'},source:'winget'}],batchRunning:true,isQueueOpen:true,
 batchProgress:{percent:15},itemProgressMap:{blitz:{state:'running',percent:15}},logLang:'tr',
 batchLogs:[{tr:'Blitz kuruluyor',en:'Installing Blitz'},{tr:'Paket indiriliyor…',en:'Downloading package…'}],
 isAppInstalled:()=>false,isAppUpgradable:()=>false,installationLabel:()=>''};
createRoot(document.getElementById('root')).render(window.drawer?<QueueDrawer/>:<DockedQueuePanel open/>)
"""
build="""require('esbuild').build({stdin:{contents:require('fs').readFileSync(0,'utf8'),resolveDir:process.cwd(),loader:'tsx'},
 bundle:true,write:false,plugins:[{name:'mock',setup(b){
 b.onResolve({filter:/AppContext$/},()=>({path:'ctx',namespace:'mock'}))
 b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const useApp=()=>window.mock'}))
 }}]}).then(r=>process.stdout.write(r.outputFiles[0].text))"""
bundle=subprocess.check_output(['node','-e',build],input=fixture.encode(),cwd=root).decode()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge',headless=True)
    page = browser.new_page()
    page.set_default_timeout(4000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if 'ErrorBoundary caught' in m.text else None)
    page.route('**/*',local)
    page.goto('http://localhost/')
    nav = page.locator('nav button[data-page]')
    expect(nav).to_have_count(16)
    version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
    expect(page).to_have_title('System Manager Pro v'+version)
    page.add_style_tag(content="*{transition:none!important;animation:none!important}")
    page.set_viewport_size(dict(width=1360,height=840))
    failures={}
    for i in range(18):
        if i<16:
            nav.nth(i).click()
        else:
            page.goto('about:blank')
            page.set_content('<html class="ui-minimal"><body><div style="display:flex;height:100vh" id="root"></div></body></html>')
            page.add_style_tag(path=str(next((dist/'assets').glob('*.css'))))
            page.add_style_tag(content='*{transition:none!important}')
            page.evaluate('v=>window.drawer=v',i==17)
            page.add_script_tag(content=bundle)
            expect(page.get_by_text('Blitz kuruluyor')).to_be_visible()
        page.wait_for_timeout(470)
        for dark in [False,True]:
            found=page.evaluate("""dark=>{
              document.documentElement.classList.toggle('dark',dark)
              const rgb=s=>s.match(/[0-9.]+/g).map(Number)
              const mix=(bg,fg)=>bg.map((c,k)=>c+(fg[k]-c)*(fg[3]??1))
              const lum=a=>a.reduce((l,c,k)=>l+[.2126,.7152,.0722][k]*(c<=10?c/3294.6:((c/255+.055)/1.055)**2.4),.05)
              let out=[]
              for(const e of document.querySelectorAll('body *')){
                if(!e.getClientRects().length||e.closest(':disabled,[aria-disabled=true]')||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue
                let bg=dark?[24,24,27]:[244,243,239]
                let parents=[],skip=false
                for(let a=e;a;a=a.parentElement){
                  const s=getComputedStyle(a)
                  if(+s.opacity<.95||s.visibility==='hidden'||s.backgroundImage!=='none'&&a!==document.body){skip=true;break}
                  const highlight=a.querySelector(':scope > .catalog-highlight')
                  if(highlight)parents.unshift(rgb(getComputedStyle(highlight).backgroundColor))
                  if(a.classList.contains('smp-monogram'))parents.unshift([0,0,0,.35])
                  parents.unshift(rgb(s.backgroundColor))
                }
                if(skip)continue
                for(const p of parents)bg=mix(bg,p)
                const fg=mix(bg,rgb(getComputedStyle(e).color))
                let r=lum(bg)/lum(fg); r=Math.max(r,1/r)
                if(r<4.5)out.push([r.toFixed(2),fg.map(Math.round).join(),bg.map(Math.round).join(),e.textContent.trim().slice(0,22)])
              }
              return out
            }""",dark)
            if i>=16:
                expect(page.locator('.smp-log')).to_be_visible()
                expect(page.locator('.smp-stop')).to_have_css('color','rgb(255, 255, 255)')
                if os.getenv('QUEUE_SCREENSHOTS') and i==16:
                    panel=page.locator('.smp-log').locator('../..')
                    panel.screenshot(path=root/'release'/f'queue-preview-{dark}.png')
            for r,f,b,t in found: failures.setdefault((dark,f,b),(i,r,t))
    print('Contrast issues:',failures)
    assert not failures,failures
    assert not errors,errors
