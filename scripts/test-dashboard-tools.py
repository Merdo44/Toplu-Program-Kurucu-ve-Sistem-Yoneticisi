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
    page.set_viewport_size(dict(width=1360,height=820))
    page.add_init_script("""{
      window.smp={
        settings:{load:async()=>({}),save:async s=>s},
        window:{isMaximized:async()=>false,onMaximizeChanged:()=>()=>{}},
        system:{telemetry:async()=>null},defender:{status:async()=>({available:true,realTimeProtectionEnabled:true})},
        diskHealth:{list:async()=>[{healthStatus:'bad'}]},
        winget:{status:async()=>({installedNames:['Telegram Desktop'],installedIds:[],upgradableIds:[],launchNames:['Telegram Desktop']}),onProgress:()=>()=>{}},
        uninstaller:{list:async()=>[10,200,0,70].map((size,i)=>({displayName:'Test '+i,registryKey:String(i),estimatedSizeKb:size*1024}))}
      }
    }""")
    page.goto('http://localhost/')
    nav=page.locator('nav button[data-page]')
    expect(page.locator('[data-health]')).to_contain_text('67 / 100')
    health=page.locator('[data-health]')
    health.locator('summary').click()
    def background(el):
        return el.evaluate('e=>getComputedStyle(e).backgroundColor')
    for theme in ['light','dark']:
        page.evaluate("t=>document.documentElement.classList.toggle('dark',t==='dark')",theme)
        page.mouse.move(1,1)
        page.wait_for_timeout(300)
        base=background(health)
        rows=health.locator('button')
        resting=background(rows.first)
        for target in [health.locator('summary strong').first,health.locator('p'),rows.first]:
            target.hover()
            page.wait_for_timeout(250)
            assert background(health)==base, 'Health panel changed color on hover'
            assert background(rows.nth(1))==resting and resting!=base
        assert background(rows.first)!=resting
        assert background(health.locator('[role="meter"]'))!=base
    page.locator('nav [data-page="uninstaller"]').click()
    page.locator('[data-storage] summary').click()
    bars=page.locator('[data-storage] button')
    expect(bars).to_have_count(3)
    expect(bars.first).to_contain_text('Test 1')
    bars.first.click()
    expect(page.locator('[data-program-row]')).to_have_count(1)
    page.locator('nav [data-page="catalog"]').click()
    page.locator('.app-card-surface h3').first.click()
    toggle=page.get_by_role('button',name='Kuyrukta: 1',exact=True)
    expect(toggle).to_have_attribute('aria-expanded','true')
    toggle.click()
    expect(toggle).to_have_attribute('aria-expanded','false')
    toggle.click()
    expect(toggle).to_have_attribute('aria-expanded','true')
    page.wait_for_timeout(650)
    icons=page.locator('.catalog-actions').first.locator('button')
    expect(icons).to_have_count(3)
    for w in [1120,1360,1700]:
        page.set_viewport_size(dict(width=w,height=780))
        page.wait_for_timeout(400)
        assert icons.evaluate_all('els=>els.every(e=>e.offsetWidth===24 && e.offsetHeight===24)')
        assert page.locator('.app-card-surface').evaluate_all('els=>els.every(e=>e.scrollWidth<=e.clientWidth+2)')
    for i in [0,1]:
        icons.nth(i).hover()
        assert icons.nth(i).evaluate("e=>getComputedStyle(e,'::after').content.includes(e.dataset.hint)")
    assert not errors,errors
    browser.close()
print('Health, storage, dock and card controls passed.')
