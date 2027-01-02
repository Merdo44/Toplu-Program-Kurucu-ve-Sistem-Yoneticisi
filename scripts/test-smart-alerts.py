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
    page.set_viewport_size(dict(width=1120,height=700))
    page.evaluate("""() => {
        const disk={diskNumber:0,model:'Test SSD',driveLetters:'C:',healthStatus:'good',
          healthLabel:'İyi',healthPercent:88,temperatureC:54,serialNumber:'mock',sizeGbFormatted:'1000 GB',
          totalHostReadsGb:null,totalHostWritesGb:null,powerOnCount:null,powerOnHours:null,
          smartProtocol:'nvme',attributes:Array.from({length:44},(_,i)=>({
            id:String(i+1),name:'Test '+i,status:i===24||i===43?'caution':i===35?'bad':'good',
            rawHex:'0',rawDec:'0',humanValue:'1'
          }))};
        window.smp={diskHealth:{list:async()=>[disk,{...disk,diskNumber:1,driveLetters:'D:',
          smartProtocol:'ata',attributes:disk.attributes.slice(0,10)}]}};
    }""")
    page.locator('nav [data-page="diskHealth"]').click()
    bar=page.locator('[data-smart-alerts]')
    expect(bar).to_be_visible(timeout=2000)
    def frame():
        return page.evaluate('''()=>[document.querySelector('aside').getBoundingClientRect().top,
          document.querySelector('main').getBoundingClientRect().bottom,
          document.querySelector('.sidebar-scroll').scrollTop,window.scrollY]''')
    page.wait_for_timeout(400)
    initial=frame()
    def jump(direction, severity, index):
        button=bar.locator(f'button[data-direction="{direction}"][data-level="{severity}"]')
        button.click()
        row=page.locator('main tbody tr').nth(index)
        expect(row).to_be_focused()
        page.wait_for_timeout(650)
        assert frame()==initial,(initial,frame())
        assert row.evaluate("""r=>{
          const b=r.getBoundingClientRect(), t=r.closest('table');
          return b.top>=document.querySelector("main").getBoundingClientRect().top-1 && b.top>=t.tHead.getBoundingClientRect().bottom-1 &&
            b.bottom<=Math.min(innerHeight,t.parentElement.getBoundingClientRect().bottom)+1
        }""")
    jump('down','caution',24)
    jump('down','bad',35)
    page.emulate_media(reduced_motion='reduce')
    page.evaluate("document.documentElement.classList.remove('dark')")
    page.set_viewport_size(dict(width=1360,height=840))
    page.wait_for_timeout(300)
    initial=frame()
    jump('down','caution',43)
    jump('up','caution',24)
    page.get_by_role('button',name='D:',exact=False).first.click()
    expect(bar).to_have_count(0)
    assert page.locator('main table').evaluate('t=>t.parentElement.scrollTop===0')
    assert not errors,errors
    browser.close()
    print('SMART navigation passed')
