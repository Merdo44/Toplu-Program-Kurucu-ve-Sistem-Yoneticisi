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
    nav = page.locator('nav button')
    page.set_viewport_size(dict(width=1370,height=840))
    page.evaluate("""() => {window.smp={network:new Proxy({
      state:()=>new Promise(resolve=>window.finish=resolve),
      connections:async()=>[]
    },{get:(t,k)=>t[k]||(()=>()=>{})})}}""")
    nav.nth(7).click()
    expect(page.locator('.loading-layout')).to_be_visible()
    gauge=page.locator('svg[viewBox="0 0 340 296"]')
    expect(gauge).to_be_visible()
    page.wait_for_timeout(400)
    before=gauge.bounding_box()
    out=root/'release'/'5.10.26-local'
    out.mkdir(exist_ok=True,parents=True)
    page.screenshot(path=out/'network-loading.png')
    page.evaluate('window.finish({dns:{interfaceDescription:"Test",adapterName:"Ethernet",dnsServers:["1.1.1.1"]},restorePoints:[]})')
    expect(page.locator('.loading-layout')).to_have_count(0)
    after=gauge.bounding_box()
    print(before,after,errors)
    assert all(abs(before[k]-after[k])<1 for k in before)
    assert not errors
    browser.close()
