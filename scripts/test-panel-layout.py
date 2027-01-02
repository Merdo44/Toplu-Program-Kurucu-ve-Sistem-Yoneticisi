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
    page.evaluate("""() => {const pending=()=>new Promise(()=>{});window.smp={optimizer:{state:pending},diskHealth:{list:pending}}}""")
    for width in (1120,1360):
        page.set_viewport_size(dict(width=width,height=790))
        for i,kind in [(6,'optimizer'),(4,'disk')]:
            page_id = ["dashboard","catalog","uninstaller","cleaner","diskHealth","monitor","optimizer","network","security","privacy","drivers","startup","usb","toolkit","settings"][i]
            page.locator(f'nav [data-page="{page_id}"]').click()
            section=page.locator('[data-skeleton="'+kind+'"]')
            expect(section).to_be_visible()
            expect(page.locator('.layout-mask')).to_have_count(0)
            assert section.evaluate('el=>el.scrollWidth<=el.clientWidth')
            page.wait_for_timeout(250)
            if width==1360:
                page.screenshot(path=out/(kind+'.png'))
    page.evaluate('window.smp=undefined')
    page.locator('nav [data-page="usb"]').click()
    filters=page.locator('.iso-filters')
    expect(filters).to_be_visible()
    filters.scroll_into_view_if_needed()
    filters.screenshot(path=out/'iso.png')
    for selector in ['.iso-caption','button,select']:
        boxes=filters.locator(selector).evaluate_all('els=>els.map(el=>[el.getBoundingClientRect().y,el.getBoundingClientRect().height])')
        print(selector,boxes)
        assert len(boxes)>1 and all(b==boxes[0] for b in boxes)
    assert not errors,errors
    browser.close()
