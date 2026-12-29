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
    expect(nav).to_have_count(15)
    version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
    expect(page).to_have_title('System Manager Pro v'+version)
    for w,h in [(1120,700),(1440,900)]:
        page.set_viewport_size(dict(width=w,height=h))
        expect(nav.last).to_be_in_viewport()
        seen = set()
        for i in range(15):
            nav.nth(i).click()
            page.wait_for_timeout(450)
            main = page.locator('main')
            expect(main.locator('[data-page-loading]')).to_have_count(0)
            text = main.inner_text().strip()
            assert len(text)>15 and text not in seen, (i,text[:80])
            seen.add(text)
            assert main.evaluate('e=>e.scrollWidth<=e.clientWidth+2'), (w,i,'overflow')
            assert not errors, errors
            print(w,i,text[:35].replace('\n',' '))
        page.keyboard.press('Control+k')
        expect(page.locator('input:visible').first).to_be_focused()
        page.keyboard.press('Escape')
        page.wait_for_timeout(250)
        assert not errors, errors
    browser.close()
print('30 page checks passed')
