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
      window.calls=0;window.writes=[];
      const cfg={menuTitle:'USB başlığı', subtitleText:'Test', menuAliases:[],bgColor:'#18181b',titleColor:'#fafafa',accentColor:'#38bdf8',itemColor:'#a1a1aa',selectedItemColor:'#ffffff',backgroundImagePath:'',menuLanguage:'tr_TR',displayMode:'GUI',gfxMode:'1920x1080',menuTimeoutSec:0,win11LocalAccountName:''};
      window.smp={defender:{openSecurity:async section=>{window.section=section;return true}},usb:new Proxy({
        openAutoPlay:async()=>{window.autoOpened=true;return true},
        protectionStatus:async()=> 'controlled-access',
        readVentoyConfig:async()=>cfg,
        saveVentoyConfig:async(letters,value,ids)=>{window.writes.push({letters,value,ids});return window.fail?{success:false,error:'USB çıkarıldı',savedDrives:[]}:{success:true,savedDrives:letters}},
        uninstallVentoy:async(...args)=>{window.removed=args;return {success:true,succeeded:[1],restoredFiles:0}},
        list:async()=>[{diskNumber:1,driveLetters:['D:'],volumeLabel:'Merdooo',model:'USB Flash DISK',sizeBytes:16231956480,freeBytes:16183590912,fileSystem:'NTFS',partitionStyle:'MBR',partitionCount:1,hasVentoy:true,deviceId:"mock-usb"}],
        latestVentoy:async()=>({version:'1.1.19',tagName:'v1.1.19'}),
        installVentoy:async options=>{window.calls++;window.usbName=options.volumeLabel;return {success:false,preflight:'controlled-access',succeeded:[],failed:[{diskNumber:1,error:'Denetimli Klasör Erişimi disk yazımını engelleyebilir. USB değiştirilmedi.'}]}},
      },{get:(o,k)=>o[k]||(/Config|Preset/.test(k)?undefined:k.startsWith('on')?()=>()=>{}:async()=>[])})};
    }""")
    page.locator('nav [data-page="usb"]').click()
    page.wait_for_timeout(600)
    print(errors,page.locator('main').inner_text()[:250])
    expect(page.locator('#usb-iso-options')).to_have_js_property('disabled',False)
    expect(page.get_by_role('button',name='Windows 11',exact=True).first).to_be_enabled()
    title=page.get_by_placeholder('System Manager Pro Boot',exact=True)
    expect(title).to_have_value('USB başlığı')
    preset=page.get_by_role('button',name='Varsayılan (Koyu Gri)')
    expect(preset).to_be_visible()
    assert preset.evaluate('e=>e.scrollWidth<=e.clientWidth && e.clientWidth>=174')
    page.wait_for_timeout(850)
    assert not page.evaluate('writes.length')
    page.get_by_role('button',name='Yeşil Vurgu').click()
    title.fill('Bir')
    title.fill('Son başlık')
    expect(page.get_by_text('Otomatik kaydedildi',exact=False).first).to_be_visible()
    writes=page.evaluate('writes')
    assert len(writes)==1 and writes[0]['value']['menuTitle']=='Son başlık' and writes[0]['ids']==['mock-usb']
    page.evaluate('window.fail=true')
    title.fill('Deneme')
    expect(page.get_by_text('USB çıkarıldı',exact=False).first).to_be_visible()
    page.evaluate('window.fail=false')
    page.get_by_role('button',name='Tekrar dene',exact=True).click()
    page.wait_for_function('writes.length===3')
    page.get_by_role('textbox',name='USB adı',exact=True).fill('merdo')
    page.get_by_role('button',name="Ventoy'u Kaldır",exact=True).click()
    dialog=page.get_by_role('dialog')
    expect(dialog).to_contain_text('Eski USB adı')
    expect(dialog).to_contain_text('Merdooo')
    expect(dialog).to_contain_text('Yeni USB adı')
    expect(dialog).to_contain_text('merdo')
    dialog.get_by_role('button',name='Evet, Verileri Koruyarak Kaldır').click()
    page.wait_for_function('window.removed!==undefined')
    assert page.evaluate('removed')==[[1],True,'merdo',['mock-usb']]
    assert not errors,errors
    browser.close()
    print('Auto-save passed')
