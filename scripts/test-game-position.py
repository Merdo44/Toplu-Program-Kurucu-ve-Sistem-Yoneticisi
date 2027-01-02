"""Run after npm run build. Local production assets only, no native IPC."""
import json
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

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge',headless=True)
    page = browser.new_page()
    page.set_default_timeout(4000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if 'ErrorBoundary caught' in m.text else None)
    page.route('**/*',local)
    page.add_init_script("""{
      window.calls=[]; window.reads=0;
      window.smp={
        settings:{load:async()=>({}),save:async s=>s},
        window:{isMaximized:async()=>false,onMaximizeChanged:()=>()=>{}},
        system:{telemetry:async()=>null},defender:{status:async()=>null},
        winget:{status:async()=>({installedNames:[],installedIds:[],upgradableIds:[]}),onProgress:()=>()=>{}},
        startup:{list:async()=>[{id:'a',name:'Steam',enabled:false,command:'hidden-arguments',exePath:'steam.exe'}],
          toggle:async()=>({success:true})},
        optimizer:{
          state:async()=>{
            reads++;
            await new Promise(r=>setTimeout(r,300));
            return {powerPlans:[],tweaks:[],games:Array.from({length:18},(_,i)=>({
              name:'Test '+i,id:String(i),exePath:i+'.exe',launcher:'Test',gpuProfile:i>=4?'high':'default'
            }))};
          },
          setGameGpu:async path=>{
            calls.push(path);
            if(path==='2.exe') throw Error('simulated');
            return {success:path!=='1.exe'};
          }
        }
      }
    }""")
    page.set_viewport_size(dict(width=1120,height=600))
    page.goto('http://localhost/')
    page.locator('nav [data-page="optimizer"]').click()
    bulk=page.get_by_role('button',name='Tüm Oyunları Optimize Et')
    expect(bulk).to_be_visible()
    bulk.evaluate("e=>e.scrollIntoView({block:'start'})")
    page.wait_for_timeout(350)
    main=page.locator('main')
    top=main.evaluate('m=>m.scrollTop')
    print(top)
    assert top>0
    bulk.click()
    expect(bulk).to_be_enabled()
    page.wait_for_timeout(500)
    print('after bulk',page.evaluate('[reads,calls]'),main.evaluate('m=>m.scrollTop'))
    expect(page.locator('nav [aria-current=page]')).to_have_attribute('data-page','optimizer')
    assert abs(main.evaluate('m=>m.scrollTop')-top)<2
    page.reload()
    page.wait_for_timeout(950)
    print('after reload',page.locator('nav [aria-current=page]').get_attribute('data-page'),main.evaluate('m=>m.scrollTop'))
    expect(bulk).to_be_visible(timeout=1000)
    assert abs(main.evaluate('m=>m.scrollTop')-top)<2
    assert page.evaluate('calls')==[]
    bulk.click()
    expect(bulk).to_be_enabled()
    assert page.evaluate('[reads,calls]')==[1,['0.exe','1.exe','2.exe','3.exe']]
    profiles=main.locator('select[data-game-profile]')
    expect(profiles).to_have_count(18)
    assert profiles.evaluate_all("els=>els.filter(e=>e.value==='default').length")==2
    summary=main.locator('[data-game-summary]')
    summary.locator('summary').click()
    for result,count in [('success',2),('failed',2),('skipped',14)]:
        expect(summary.locator('[data-result='+result+']')).to_have_count(count)
    expect(summary.locator('[data-result=success]').first).to_contain_text('Test 0')
    summary.locator('summary').click()
    expect(page.get_by_text('2 oyun güncellendi, 2 oyun güncellenemedi.')).to_be_visible()
    page.evaluate('''()=>{window.smp.optimizer.setGameGpu=async path=>{ calls.push(path);return {success:true} }}''')
    bulk.click()
    expect(profiles.nth(1)).to_have_value('high')
    assert profiles.evaluate_all("els=>els.every(e=>e.value==='high')")
    assert page.evaluate('calls.slice(4)')==['1.exe','2.exe']
    bulk.click()
    expect(page.get_by_text('Tüm oyunlar zaten optimize edilmiş.')).to_be_visible()
    assert page.evaluate('[reads,calls.length]')==[1,6]
    assert abs(main.evaluate('m=>m.scrollTop')-top)<2
    page.evaluate('''()=>{window.smp.optimizer.setGameGpu=async (path,mode)=>{calls.push([path,mode]);return {success:true}}}''')
    for mode in ['eco','default','high']:
        profiles.first.select_option(mode)
        expect(profiles.first).to_have_value(mode)
        assert page.evaluate('calls.at(-1)')==['0.exe',mode]
    page.locator('nav [data-page="startup"]').click()
    switch=main.get_by_role('switch',name='Steam')
    expect(switch).to_be_visible()
    assert 'hidden-arguments' not in main.inner_text()
    expect(main.locator('.setting-help')).to_have_count(0)
    switch.click()
    expect(switch).to_have_attribute('aria-checked','true')
    page.locator('nav [data-page="privacy"]').click()
    page.wait_for_timeout(450)
    assert main.evaluate('m=>m.scrollTop')==0
    page.reload()
    expect(page.locator('nav [aria-current=page]')).to_have_attribute('data-page','privacy')
    assert not errors,errors
    browser.close()
    print('Batch and position checks passed')
