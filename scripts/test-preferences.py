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
    out=root/'release'/(json.loads((root/'package.json').read_text(encoding='utf8'))['version']+'-local')
    out.mkdir(exist_ok=True,parents=True)
    page.set_viewport_size(dict(width=1360,height=840))
    page.evaluate("""() => {
      window.calls=[]
      window.smp={privacy:{state:async()=>({scorePercent:0,toggles:['telemetry','advertisingId','clipboardSync','wer','recall'].map(id=>({id,title:id,description:id,enabled:false})),services:[]}),
        setToggle:async(id,val)=>{calls.push([id,val]);return {success:true}}}}
    }""")
    page.locator('nav [data-page="privacy"]').click()
    profile=page.get_by_label('Kullanım profili',exact=True)
    for name,count in [('Günlük',2),('Oyun',3),('İş',3)]:
        profile.select_option(label=name)
        expect(page.get_by_text('Önerilen',exact=True)).to_have_count(count)
    assert page.evaluate("getComputedStyle(document.documentElement,'::-webkit-scrollbar').width")=='11px'
    assert page.evaluate('calls')==[]
    page.wait_for_timeout(400)
    page.screenshot(path=out/'privacy.png')
    page.get_by_role('button',name='Önerileri Uygula').click()
    page.wait_for_function("calls.length===3")
    assert page.evaluate('calls')==[['advertisingId',True],['clipboardSync',True],['recall',True]]
    page.evaluate('window.smp=undefined')
    page.locator('nav [data-page="drivers"]').click()
    scan=page.get_by_role('button',name='Güncelleme Tara',exact=True)
    assert scan.evaluate("e=>e===e.parentElement.lastElementChild")
    page.evaluate("""() => {
        window.saved={}
        window.smp={settings:{save:async next=>Object.assign(saved,next)}}
    }""")
    page.locator('nav [data-page="settings"]').click()
    def custom(key,value,expected):
        control=page.locator('#'+key)
        control.select_option(value='custom')
        entry=page.locator('#'+key+'-input')
        entry.fill('-1')
        entry.press('Enter')
        expect(entry).to_be_visible()
        entry.fill(value)
        entry.press('Enter')
        expect(control).to_have_value(expected)
    custom('settings-speed','7,5','7.5')
    custom('maintenance-days','11','11')
    page.evaluate("""() => {
        window.smp.usb=new Proxy({
          list:async()=>[{diskNumber:1,driveLetters:['D'],hasVentoy:true,ventoyVersion:'1.1.19',sizeGb:32,model:'Test',fileSystem:'NTFS'}],
          latestVentoy:async()=>({version:'1.1.19',tagName:'v1.1.19'}),
          onVentoyProgress:()=>()=>{},onIsoProgress:()=>()=>{},listOtherOsIsos:async()=>[]
        },{get:(t,k)=>t[k]|| (async()=>null)})
    }""")
    page.locator('nav [data-page="usb"]').click()
    speed=page.locator('#iso-speed-limit')
    expect(speed).to_have_value('7.5')
    assert speed.bounding_box()['width']<=112
    expect(speed).to_be_enabled()
    page.wait_for_timeout(350)
    page.locator('.iso-filters').screenshot(path=out/'iso.png')
    speed.click()
    page.locator('.smp-listbox').get_by_role('option',name='Özel…').click()
    page.locator('#iso-speed-limit-input').fill('12.25')
    page.get_by_role('button',name='Değeri kaydet',exact=True).click()
    assert page.evaluate('saved.isoSpeedLimitMBps')==12.25
    assert page.evaluate('saved.autoMaintenance.intervalDays')==11
    page.locator('nav [data-page="settings"]').click()
    expect(page.locator('#settings-speed')).to_have_value('12.25')
    expect(page.locator('#maintenance-days')).to_have_value('11')
    page.locator('#maintenance-days').scroll_into_view_if_needed()
    page.screenshot(path=out/'settings.png')
    assert not errors,errors
    browser.close()
    print('Profile, custom speed, days, driver order passed')
