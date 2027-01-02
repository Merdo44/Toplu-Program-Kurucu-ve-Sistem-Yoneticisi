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
    expect(nav).to_have_count(16)
    version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
    expect(page).to_have_title('System Manager Pro v'+version)
    page.evaluate("""() => {
      window.calls=0; window.catalogCalls=0;
      window.smp={defender:{openSecurity:async section=>{window.section=section;return true}},usb:new Proxy({
        openAutoPlay:async()=>{window.autoOpened=true;return true},
        protectionStatus:async()=> 'controlled-access',
        listOtherOsIsos:async()=>{window.catalogCalls++;return []},
        list:async()=>[{diskNumber:1,driveLetters:['D:'],volumeLabel:'Merdooo',model:'USB Flash DISK',sizeBytes:16231956480,freeBytes:16183590912,fileSystem:'NTFS',partitionStyle:'MBR',partitionCount:1,hasVentoy:false}],
        latestVentoy:async()=>({version:'1.1.19',tagName:'v1.1.19'}),
        installVentoy:async options=>{window.calls++;window.usbName=options.volumeLabel;return {success:false,preflight:'controlled-access',succeeded:[],failed:[{diskNumber:1,error:'Denetimli Klasör Erişimi disk yazımını engelleyebilir. USB değiştirilmedi.'}]}},
      },{get:(o,k)=>o[k]||(/Config|Preset/.test(k)?undefined:k.startsWith('on')?()=>()=>{}:async()=>[])})};
    }""")
    page.locator('nav [data-page="usb"]').click()
    page.wait_for_timeout(600)
    print(errors,page.locator('main').inner_text()[:250])
    trigger=page.get_by_role('button',name='Yedekle & Ventoy Kur')
    name=page.get_by_role('textbox',name='USB adı',exact=True)
    expect(name).to_have_value('Merdooo')
    step=page.locator('#usb-iso-options')
    expect(step).to_have_js_property('disabled',True)
    expect(step).to_have_js_property('inert',True)
    assert float(step.evaluate("e=>getComputedStyle(e).opacity"))<=0.56
    expect(step.locator('button').first).to_be_disabled()
    assert step.locator('button:enabled,select:enabled,input:enabled').count()==0
    assert page.evaluate('catalogCalls')==0
    name.fill('KURULUM')
    page.get_by_role('button',name='Gelişmiş Seçenekler').click()
    expect(page.get_by_text('NTFS · Otomatik (Önerilen)',exact=True)).to_be_visible()
    expect(page.get_by_role('button',name='Yeni Kur (Yedekli)')).to_be_visible()
    page.get_by_text('Hızlı Sıfırdan Kur (Verileri Sil)').click()
    expect(page.get_by_role('button',name='Yeni Kur (Verileri Siler)')).to_be_visible()
    page.get_by_text('Verileri Yedekle + Temiz Kur').click()
    page.get_by_role('button',name='Otomatik Kullan ayarları').click()
    assert page.evaluate('window.autoOpened')
    for theme in ['dark','light']:
        page.evaluate("t=>document.documentElement.classList.toggle('dark',t==='dark')",theme)
        for w in [1120,1360,1700]:
            page.set_viewport_size(dict(width=w,height=840))
            row=trigger.locator('..')
            sizes=row.locator('button,select,input').evaluate_all('els=>els.map(e=>[e.offsetHeight,getComputedStyle(e).fontSize])')
            assert len(sizes)==4 and all(size==[38,'13px'] for size in sizes),sizes
            assert row.evaluate('e=>e.scrollWidth<=e.clientWidth')
            widths=row.locator('button,select,input').evaluate_all('els=>els.map(e=>e.offsetWidth)')
            assert widths==[174,108,132,174],widths
            advanced=page.locator('.usb-advanced-row button,.usb-selected-fs').evaluate_all('els=>els.map(e=>e.offsetHeight)')
            assert len(set(advanced))==1,advanced
        trigger.click()
        dialog=page.get_by_role('dialog')
        expect(dialog).to_be_visible()
        expect(dialog).to_contain_text('Eski USB adı')
        expect(dialog).to_contain_text('Merdooo')
        expect(dialog).to_contain_text('Yeni USB adı')
        expect(dialog).to_contain_text('KURULUM')
        print(theme,dialog.evaluate("e=>[getComputedStyle(e).backgroundColor,getComputedStyle(e).color,e.scrollWidth-e.clientWidth]"))
        assert dialog.evaluate('e=>e.scrollWidth===e.clientWidth')
        for w,h in [(1360,840),(960,540),(800,340)]:
            page.set_viewport_size(dict(width=w,height=h))
            box=dialog.bounding_box()
            assert abs(box['y']+box['height']/2-h/2)<1 and abs(box['x']+box['width']/2-w/2)<1,box
        page.set_viewport_size(dict(width=1280,height=720))
        expected = 'rgb(31, 31, 35)' if theme=='dark' else 'rgb(250, 249, 246)'
        assert dialog.evaluate('e=>getComputedStyle(e).backgroundColor')==expected
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        assert page.evaluate('calls')==0
    trigger.click()
    dialog.get_by_role('button',name='Yedekle ve Ventoy Kur').click()
    expect(page.get_by_text('Kurulum başlamadı',exact=True)).to_be_visible()
    expect(page.get_by_text('Hazırlanıyor...',exact=True)).to_have_count(0)
    assert page.evaluate('window.usbName')=='KURULUM'
    alert=page.get_by_role('alert').filter(has_text='Denetimli klasör erişimi açık.')
    expect(alert).to_be_visible()
    expect(alert).not_to_contain_text('Koruma geçmişi')
    expect(alert).not_to_contain_text('Ventoy2Disk.exe')
    assert alert.get_by_role('button',name='Durumu yeniden kontrol et').bounding_box()['height']>=34
    page.get_by_role('button', name='Durumu yeniden kontrol et').click()
    expect(page.get_by_text('Koruma etkin. USB’ye işlem yapılmadı.',exact=True)).to_be_visible()
    assert page.evaluate('calls')==1
    assert not errors,errors
    browser.close()
