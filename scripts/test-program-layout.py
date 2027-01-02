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
    page.set_viewport_size(dict(width=1360,height=840))
    out=root/'release'/(json.loads((root/'package.json').read_text(encoding='utf8'))['version']+'-local')
    out.mkdir(exist_ok=True,parents=True)
    page.get_by_role("button",name="BatteryHub hakkında bilgi").click()
    expect(page.locator('.setting-guide')).to_contain_text('Görev çubuğu örneği')
    page.screenshot(path=out/'battery-info.png')
    page.keyboard.press("Escape")
    page.evaluate("""() => {window.smp={uninstaller:{list:()=>new Promise(resolve=>window.done=resolve)}}}""")
    page.locator('nav [data-page="uninstaller"]').click()
    rows=page.locator('[data-program-row]')
    expect(rows.first).to_be_visible()
    def positions():
        return rows.first.evaluate("""r=>[r,r.firstChild.firstChild,r.firstChild.lastChild,r.children[1],r.lastChild,r.nextSibling].map(el=>{const {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height]})""")
    page.wait_for_timeout(350)
    initial=positions()
    page.screenshot(path=out/'program-loading.png')
    page.evaluate("""window.done(Array.from({length:30},(_,i)=>({registryKey:'app'+i,displayName:'Uygulama '+i, publisher:'Test',estimatedSizeKb:10000})))""")
    expect(page.locator('.loading-layout')).to_have_count(0)
    print(initial,positions(),errors)
    assert initial==positions()
    assert not errors
    page.evaluate('window.smp=undefined')
    page.locator('nav [data-page="usb"]').click()
    page.get_by_role("button",name="Ventoy hakkında bilgi",exact=True).click()
    expect(page.locator('.setting-guide')).to_contain_text('Örnek açılış menüsü')
    assert not errors,errors
    browser.close()
