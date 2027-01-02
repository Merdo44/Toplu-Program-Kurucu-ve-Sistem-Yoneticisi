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
    page.wait_for_timeout(800)
    cdp=page.context.new_cdp_session(page)
    cdp.send('HeapProfiler.collectGarbage')
    print('DOM',page.locator('*').count(),'heap',cdp.send('Runtime.getHeapUsage')['usedSize'],
          'JS',page.evaluate("performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js')).reduce((sum,e)=>sum+e.decodedBodySize,0)"),
          'paint',page.evaluate("performance.getEntriesByType('paint').map(e=>e.startTime)"))
    page.get_by_role('button',name='Menüyü Daralt').click()
    page.wait_for_timeout(500)
    nav.first.hover()
    tip=page.locator('#sidebar-tip')
    expect(tip).to_contain_text('Genel Bakış',timeout=1200)
    assert tip.bounding_box()['x'] >= page.locator('aside').first.bounding_box()['width']
    page.keyboard.press('Escape')
    expect(tip).to_be_hidden()
    page.get_by_role('button',name='Menüyü genişlet').click()
    page.wait_for_timeout(500)
    def item(key):
        return page.locator(f'nav [data-page="{key}"]')
    page.evaluate('''localStorage.setItem('smp.sidebar.order.v1',JSON.stringify({groups:['catalog'],catalog:['startup']}))''')
    page.reload()
    expect(page.locator('aside [draggable=true]')).to_have_count(0)
    expect(page.get_by_role('button',name='Sıralamayı sıfırla')).to_have_count(0)
    item('catalog').press('Alt+ArrowDown')
    item('catalog').drag_to(item('startup'))
    groups=page.locator('nav [aria-expanded]')
    groups.first.drag_to(groups.nth(1))
    expect(groups.first).to_have_attribute('aria-controls','sidebar-dashboard')
    expect(nav.first).to_have_attribute('data-page','dashboard')
    expect(nav.nth(1)).to_have_attribute('data-page','catalog')
    item('catalog').click()
    search=page.locator('main input:visible').first
    search.fill('Chrome')
    item('dashboard').click()
    expect(page.locator('main input[placeholder*="WinGet"]')).to_have_count(0)
    item('catalog').click()
    expect(search).to_have_value('Chrome')
    page.reload()
    page.evaluate("""() => {
      window.attempts=[]
      const asset={name:'example.exe',kind:'setup',arch:'x64',downloadUrl:'https://example.invalid/app.exe',size:100}
      window.smp={app:{
        releases:async()=>({currentVersion:'1',latestVersion:'2',platform:'win32',currentArch:'x64',hasUpdate:true,releases:[{isLatest:true,assets:[asset]}]}),
        downloadRelease:async(url)=>{attempts.push(url);return {success:false,error:'Test failure 123'}}
      }}
    }""")
    page.get_by_role('button',name='Şimdi Güncelle').click(timeout=5500)
    failure=page.locator('[data-update-failure]:visible').first
    expect(failure).to_contain_text('Test failure 123')
    failure.get_by_role('button',name='Yeniden dene').click()
    page.wait_for_function('attempts.length===2')
    assert page.evaluate('attempts')==['https://example.invalid/app.exe']*2
    item('settings').click()
    expect(page.locator('main [data-update-failure]')).to_contain_text('Test failure 123')
    page.evaluate("window.smp.app.downloadRelease=async()=>({success:true,launched:false})")
    page.locator('main [data-update-failure] button').click()
    expect(page.locator('main [data-update-failure]')).to_have_count(0)
    assert not errors, errors
    browser.close()
    print('Shell checks passed')
