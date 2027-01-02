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
    page.set_viewport_size(dict(width=1360,height=840))
    page.evaluate("""() => {
      window.actions=[];
      window.smp={optimizer:{
        state:async()=>({games:[],powerPlans:[],tweaks:[],nvidia:{detected:true,name:'NVIDIA GPU',shaderCacheMb:1103,driverVersion:'555',vramUsedMb:512,vramTotalMb:8192}}),
        openNvidiaPanel:()=>actions.push('panel'), openNvidiaApp:()=>actions.push('app'),
        clearNvidiaCache:async()=>{actions.push('clear');return {success:false,freedMb:0}}
      }}
    }""")
    page.locator('nav [data-page="optimizer"]').click()
    panel=page.get_by_role('button',name="NVIDIA Denetim Masası'nı Aç")
    app=page.get_by_role('button',name="NVIDIA App'i Aç")
    clear=page.get_by_role('button',name='Shader Cache Temizle')
    expect(clear).to_be_visible()
    page.wait_for_timeout(350)
    for dark in [True,False]:
        page.evaluate("v=>document.documentElement.classList.toggle('dark',v)",dark)
        page.wait_for_timeout(350)
        boxes=[b.bounding_box() for b in (panel,app,clear)]
        assert boxes[0]['x']<boxes[1]['x']<boxes[2]['x'], boxes
        assert max(b['height'] for b in boxes)-min(b['height'] for b in boxes)<1
        colors=[b.evaluate("e=>getComputedStyle(e).backgroundColor") for b in (panel,app,clear)]
        assert colors[0]==colors[1]!=colors[2], colors
    panel.click()
    app.click()
    clear.click()
    expect(page.get_by_text('Shader Cache temizlenemedi',exact=True)).to_be_visible()
    assert page.evaluate("actions")==['panel','app','clear']
    assert not errors, errors
    browser.close()
    print('NVIDIA action order, theme, size, callbacks and failure feedback passed')
