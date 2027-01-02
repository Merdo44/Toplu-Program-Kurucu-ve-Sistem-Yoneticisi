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
    groups = page.locator('nav button[aria-expanded]')
    expect(groups).to_have_count(6,timeout=1700)
    for index in range(6):
        header = groups.nth(index)
        panel = page.locator('#'+header.get_attribute('aria-controls'))
        header.press('Enter')
        expect(header).to_have_attribute('aria-expanded','false')
        expect(panel).to_be_hidden()
        header.press('Space')
        expect(panel).to_be_visible()
    groups.nth(1).click()
    page.reload()
    expect(groups.nth(1)).to_have_attribute('aria-expanded','false')
    expect(page.locator('nav [data-page="catalog"]')).to_be_hidden()
    page.get_by_role('button',name='Menüyü Daralt').click()
    expect(page.locator('nav [data-page="catalog"]')).to_be_visible()
    expect(groups).to_have_count(0)
    page.wait_for_timeout(600)
    for height in (700, 1100):
        page.set_viewport_size(dict(width=1120, height=height))
        offsets = nav.evaluate_all("""buttons => buttons.map(button => {
            const center = el => {
                const r = el.getBoundingClientRect()
                return r.x + r.width / 2
            }
            const icon = center(button.querySelector('svg'))
            return [button.dataset.page, icon - center(button), icon - center(button.closest('aside'))]
        })""")
        assert all(abs(dx)<0.6 and abs(axis)<0.6 for _,dx,axis in offsets), offsets
    page.get_by_role('button',name='Menüyü genişlet').click()
    expect(groups.nth(1)).to_have_attribute('aria-expanded','false')
    groups.nth(1).click()
    assert page.locator('.sidebar-scroll').evaluate("el=>getComputedStyle(el,'::-webkit-scrollbar').width")=='6px'
    page.reload()
    version = json.loads((root/'package.json').read_text(encoding='utf8'))['version']
    expect(page).to_have_title('System Manager Pro v'+version)
    checked=0
    for w,h,dark in [(1120,700,True),(1440,900,False),(1120,700,False),(1440,900,True)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.evaluate("dark=>document.documentElement.classList.toggle('dark',dark)",dark)
        expect(nav.last).to_be_in_viewport()
        seen = set()
        for i in range(16):
            nav.nth(i).click()
            page.wait_for_timeout(450)
            main = page.locator('main')
            expect(main.locator('[data-page-loading]')).to_have_count(0)
            text = main.inner_text().strip()
            assert len(text)>15 and text not in seen, (i,text[:80])
            key = nav.nth(i).get_attribute('data-page')
            if key=='repair':
                assert 'SFC /scannow' in text and 'Hız Testi' not in text and 'DISM /RestoreHealth' in text
            if key=='network':
                assert 'Hız Testi' in text and 'SFC /scannow' not in text
            seen.add(text)
            assert main.evaluate('e=>e.scrollWidth<=e.clientWidth+2'), (w,i,'overflow')
            buttons = page.locator('button:visible').evaluate_all('''buttons => {
                // Hidden floating tooltips extend scroll bounds but do not occupy button space.
                const issues = new Set()
                const hidden = document.createElement('style')
                hidden.textContent='button [role="tooltip"] {display:none!important}'
                document.head.append(hidden)
                for(const b of buttons) {
                    const r=b.getBoundingClientRect()
                    const label=(b.innerText||b.title||b.getAttribute('aria-label')||b.className).slice(0,45)
                    if (b.scrollWidth>b.clientWidth+2 || b.scrollHeight>b.clientHeight+2)
                        issues.add('overflow '+label)
                    const icons=b.querySelectorAll(':scope > svg')
                    if (icons.length!==1 || r.height>54 || getComputedStyle(icons[0]).position==='absolute') continue
                    const i=icons[0].getBoundingClientRect()
                    if(!i.width || !i.height) continue
                    if(Math.abs(i.y+i.height/2-r.y-r.height/2)>1.5 ||
                       (!b.textContent.trim() && b.children.length===1 && Math.abs(i.x+i.width/2-r.x-r.width/2)>1.5))
                        issues.add('icon '+label)
                }
                hidden.remove()
                return [buttons.length,Array.from(issues)]
            }''')
            checked+=buttons[0]
            assert not buttons[1],(w,dark,key,buttons)
            assert not errors, errors
            print(w,i,text[:35].replace('\n',' '))
        page.keyboard.press('Control+k')
        expect(page.locator('input:visible').first).to_be_focused()
        page.keyboard.press('Escape')
        page.wait_for_timeout(250)
        assert not errors, errors
    browser.close()
print('64 page checks passed, visible button checks:',checked)
