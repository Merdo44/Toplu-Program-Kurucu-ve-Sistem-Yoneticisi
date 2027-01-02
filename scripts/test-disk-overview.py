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
    page.set_viewport_size(dict(width=1120,height=700))
    page.evaluate("""()=>{
      window.calls=0;
      const disk={diskNumber:0,model:'Mock Disk',driveLetters:'C:',healthStatus:'good',healthLabel:'İyi',
        healthPercent:88,temperatureC:54,serialNumber:'private-serial',sizeGbFormatted:'1000 GB',
        totalHostReadsGb:null,totalHostWritesGb:null,powerOnCount:null,powerOnHours:null,
        smartProtocol:'nvme',attributes:[]};
      window.smp={defender:{status:async()=>null},diskHealth:{list:async()=>{
        calls++;
        return [disk,{...disk,diskNumber:1,model:'Mock Two',driveLetters:'D:',serialNumber:'mock-two',
          healthPercent:calls===1?85:82,temperatureC:calls===1?44:50,
          attributes:[{id:'11',status:calls===1?'bad':'good',name:'Critical Composite Temperature Time',rawHex:'01',rawDec:'1'}]}]
      }}};
    }""")
    page.locator('nav [data-page="diskHealth"]').click()
    dot=page.locator('nav [data-page="diskHealth"] [data-issue="bad"]')
    expect(dot).to_be_visible()
    page.locator('nav [data-page="dashboard"]').click()
    alert=page.locator('[data-disk-notice]')
    expect(alert).to_contain_text('D:')
    alert.click()
    expect(page.locator('[data-disk-advice]')).to_contain_text('geçmişte')
    assert page.evaluate('calls')==1
    history=page.locator('[data-disk-history]')
    history.locator('summary').click()
    expect(history).to_contain_text('44 °C')
    page.keyboard.press('F5')
    expect(dot).to_have_count(0)
    expect(history).to_contain_text('47 °C')
    expect(history).to_contain_text('50 °C')
    expect(history.locator('svg polyline')).to_have_count(1)
    assert 'private-serial' not in page.evaluate("JSON.stringify(localStorage)")
    page.locator('nav [data-page="dashboard"]').click()
    expect(alert).to_have_count(0)
    assert not errors,errors
    browser.close()
    print('Overview, shared scan, warning reset and disk history passed')
