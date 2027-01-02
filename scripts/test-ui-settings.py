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
    page.goto('http://localhost/')
    nav = page.locator('nav button[data-page]')
    page.set_viewport_size(dict(width=1140,height=760))
    page.evaluate("""() => {
      window.saved=[]; window.serviceCalls=[];
      window.smp={
        monitor:{sensors:()=>new Promise(()=>{}),processes:()=>new Promise(()=>{})},
        battery:{state:async()=>({devices:[],installed:true}),getSettings:async()=>({taskbarWidget:true,taskbarOffset:12,widgetStyle:2}),saveSettings:async p=>{saved.push(p);return {success:true,settings:p}}},
        privacy:{state:async()=>({scorePercent:50,toggles:[{id:'advertisingId',title:'Reklam Kimliği',enabled:true,description:'Reklamlar'},{id:'wer',title:'Hata raporlama',description:'Raporlar'}],
          services:[{name:'WSearch',displayName:'Windows Search (Dizin Oluşturma)',status:'Running',startType:'Automatic',description:'Dosya dizini'},{name:'MapsBroker',displayName:'İndirilen Haritalar Yöneticisi',status:'Stopped',startType:'Disabled',description:'Haritalar'}]}),
          setService:async (...args)=>{serviceCalls.push(args);return {success:true}}}
      }
    }""")
    page.locator('nav [data-page="monitor"]').click()
    page.get_by_text('Süreçler',exact=True).click()
    expect(page.locator('tbody .smp-shimmer').first).to_be_visible()
    page.get_by_text('Kablosuz Piller',exact=True).click()
    page.get_by_role("button",name="BatteryHub hakkında bilgi").click()
    expect(page.locator('.setting-guide')).to_contain_text('Görev çubuğu örneği')
    page.keyboard.press("Escape")
    for tab,n in [('Görünüm & Görev Çubuğu',9),('Uyarılar & Güç',9),('Oyun Overlay',3)]:
        page.get_by_text(tab,exact=True).click()
        expect(page.locator('.setting-help:not([aria-label^=BatteryHub])')).to_have_count(n)
        page.locator('.setting-help:not([aria-label^=BatteryHub])').first.hover()
        expect(page.locator('.setting-guide')).to_contain_text('Temsili')
        page.keyboard.press('Escape')
    page.get_by_text('Varsayılana dön',exact=True).click()
    page.get_by_text('Vazgeç',exact=True).click()
    assert page.evaluate('saved.length')==0
    page.get_by_text('Varsayılana dön',exact=True).click()
    page.get_by_text('Ayarları sıfırla',exact=True).click()
    assert page.evaluate('Object.keys(saved[0]).length')==21
    page.locator('nav [data-page="privacy"]').click()
    page.locator('.service-row .setting-help').first.hover()
    expect(page.locator('.setting-guide')).to_contain_text('Günlük')
    expect(page.locator('.setting-guide')).to_contain_text('Hizmeti başlatmak')
    page.keyboard.press('Escape')
    for w in [980,1440]:
        page.set_viewport_size(dict(width=w,height=800))
        page.wait_for_timeout(300)
        for row in page.locator('.service-row').all():
            assert row.evaluate("e=>e.scrollWidth<=e.clientWidth+2 && e.querySelector('select').offsetHeight===30 && e.querySelector('select').offsetHeight===e.lastElementChild.querySelector('button').offsetHeight")
    sel=page.locator('.service-mode').first
    sel.click()
    expect(page.locator('.smp-listbox')).to_be_visible()
    page.keyboard.press('Escape')
    assert not page.evaluate('serviceCalls.length')
    sel.click()
    page.locator('.smp-listbox').get_by_text('Manuel').click()
    page.wait_for_timeout(250)
    assert page.evaluate('serviceCalls[0][1]')=='manual'
    sel.focus()
    page.keyboard.press('Enter')
    page.keyboard.press('End')
    page.keyboard.press('Enter')
    page.wait_for_timeout(250)
    assert page.evaluate('serviceCalls[1][1]')=='disable'
    assert not errors,errors
    print('Process loading, BatteryHub, privacy, popup and control sizes passed')
    browser.close()
