"""Run after npm run build. Local production assets only, no native IPC."""
import os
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
    import re
    source=(root/'electron/services/optimizerService.ts').read_text(encoding='utf8')
    source=source.replace(chr(92)+chr(39),chr(96))
    rows=[dict(id=i,title=t.replace(chr(96),chr(39)),description=d,category=c,enabled=False) for i,t,d,c in re.findall(r"id: '([^']+)',\s+title: '([^']+)',\s+description: '([^']+)',\s+category: '([^']+)'",source)]
    assert len(rows)==12,len(rows)
    page.evaluate("rows=>{window.smp={optimizer:{state:async()=>({games:[],powerPlans:[],tweaks:rows})}}}",rows)
    page.locator('nav [data-page="optimizer"]').click()
    for row in rows:
        button=page.get_by_role('button',name=row['title']+' hakkında bilgi',exact=True)
        button.scroll_into_view_if_needed()
        button.focus()
        card=page.locator('.setting-guide')
        expect(card).to_contain_text('Günlük')
        expect(card).to_contain_text('Açık')
        expect(card).to_contain_text('Kapalı')
        assert card.evaluate('e=>e.getBoundingClientRect().right<=innerWidth && e.getBoundingClientRect().bottom<=innerHeight')
        if row["id"]=="showFileExtensions" and os.getenv("GUIDE_PREVIEW"):
            card.screenshot(path=os.environ["GUIDE_PREVIEW"])
        page.keyboard.press('Escape')
        expect(card).to_have_count(0)
        expect(page.get_by_role('switch',name=row['title'],exact=True)).not_to_be_checked()
    assert not errors,errors
    print('12 guides OK')

    privacy=(root/'electron/services/privacyService.ts').read_text(encoding='utf8')
    ids=re.findall(r"\bid: '(\w+)'",privacy)
    names=re.findall(r"\bname: '(\w+)', displayName:",privacy)
    assert (len(ids),len(names))==(10,14)
    page.evaluate("""([ids,names])=>{window.smp.privacy={state:async()=>({
        toggles:ids.map((id,i)=>({id,title:id,description:id,enabled:i%2===1})),
        services:names.map((name,i)=>({name,displayName:name,description:name,
          status:i===13?'Unknown':i%2?'Running':'Stopped',startType:'Manual'}))
    })}}""",[ids,names])
    page.locator('nav [data-page="privacy"]').click()
    for index,name in enumerate(ids+names):
        button=page.get_by_role('button',name=name+' hakkında bilgi',exact=True)
        button.scroll_into_view_if_needed()
        button.focus()
        expect(card).to_contain_text('Günlük')
        preview=card.locator('[data-switch-preview]')
        expect(preview).to_contain_text('Kapalı',timeout=1000)
        expect(preview).to_contain_text('Açık')
        current=preview.locator('[aria-current=true]')
        if index==23:
            expect(current).to_have_count(0)
            expect(card).to_contain_text('bilinmiyor')
        else:
            expect(current).to_contain_text('Açık' if index%2 else 'Kapalı')
        page.keyboard.press('Escape')
        expect(card).to_have_count(0)
    assert not errors,errors
    print('24 privacy and service guides OK')