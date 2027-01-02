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
    page.set_viewport_size(dict(width=1360,height=790))
    gap=page.get_by_role('heading',name='Sistem Özeti').evaluate("h=>{const e=h.parentElement.parentElement;return e.nextElementSibling.getBoundingClientRect().top-e.getBoundingClientRect().bottom}")
    print('gap',gap)
    assert gap>=16
    page.screenshot(path=out/'dashboard.png')
    page.get_by_role("button",name="BatteryHub hakkında bilgi").click()
    tip=page.locator('.setting-guide')
    expect(tip).to_contain_text('%92')
    assert tip.evaluate('e=>e.scrollWidth<=e.clientWidth')
    tip.screenshot(path=out/'headphones.png')
    page.keyboard.press('Escape')
    page.evaluate("""() => {
      const wait=()=>new Promise(()=>{}), off=()=>()=>{}
      window.smp={startup:{list:wait},drivers:{list:wait},monitor:{sensors:wait,processes:wait},
      battery:{state:wait,getSettings:wait},defender:{status:wait,onLog:off},optimizer:{state:wait},
      network:{state:wait,onLog:off,connections:wait}}
    }""")
    for i,kind,selector in [(5,'storage','[data-storage-preview]'),(6,'gpu','[data-gpu-preview]'),(7,'network','.layout-mask span'),(8,'security','.layout-mask span'),(10,'drivers','tbody tr'),(11,'startup','[data-skeleton=startup]>div>div')]:
        page_id = ["dashboard","catalog","uninstaller","cleaner","diskHealth","monitor","optimizer","network","security","privacy","drivers","startup","usb","toolkit","settings"][i]
        page.locator(f'nav [data-page="{page_id}"]').click()
        item=page.locator(selector)
        expect(item.first).to_be_visible()
        for w,h in [(1120,740),(1360,900)]:
            page.set_viewport_size(dict(width=w,height=h))
            page.wait_for_timeout(200)
            if i>=10:
                last=item.last.bounding_box()
                print(kind,h,item.count(),last['y']+last['height'])
                assert last['y']+last['height']>=h-60
            if i in (7,8):
                assert item.first.evaluate('e=>getComputedStyle(e).opacity')=='1'
            if w==1360: page.screenshot(path=out/(kind+'.png'))
    assert not errors,errors
    browser.close()
