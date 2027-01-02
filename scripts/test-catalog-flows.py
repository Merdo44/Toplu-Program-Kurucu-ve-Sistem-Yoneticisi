"""Run from the repo root with Python + Playwright and Node dev dependencies."""
import subprocess
from playwright.sync_api import sync_playwright, expect

fixture = """
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AppProvider, useApp} from './src/context/AppContext';
import {AppDetailModal} from './src/components/AppDetailModal';
import {CatalogPage} from './src/pages/CatalogPage';
import {DriversPage} from './src/pages/DriversPage';
import apps from './src/data/catalog.json';
const pair = [apps.find(a=>a.hasDual && a.storeId), apps.find(a=>!a.storeOnly && !a.hasDual)];
window.profile = [{id:pair[0].id,source:'msstore',version:undefined}, {id:pair[1].id,source:'winget',version:'1.2'}];
window.calls = [];window.installedExtra=[];
const reject = async()=>{throw Error('IPC failure')};
window.smp = {
 settings:{load:async()=>({})}, system:{telemetry:async()=>null,selectFolder:async()=>'mock'},
 drivers:{list:async()=>[],backup:reject,restore:reject},
 profile:{import:async()=>({loaded:true,data:{apps:window.profile}})},
 winget:{status:async()=>({installedIds:[...pair.flatMap(a=>[a.wingetId,a.storeId]),...window.installedExtra],installedNames:[...pair.map(a=>a.name),'PowerToys (Preview) x64','Node.js'],batteryHubPortable:true,installedVersions:{"microsoft.powertoys":"0.90"},availableVersions:{"microsoft.powertoys":"0.91"},upgradableIds:["Microsoft.PowerToys"],launchNames:["PowerToys (Preview)"]}),open:async name=>{window.opened=name;return true},
  versions:async()=>[], onProgress:fn=>{window.progress=fn}, batch:async (op,payload)=>{window.payload=payload;window.calls.push(op)}},
 uninstaller:{}
};
function Test(){
 const ctx=useApp();
 window.ctx=ctx;
 window.pair=pair;
 return <><CatalogPage/><AppDetailModal/><DriversPage/></>;
}
createRoot(document.getElementById('root')).render(<AppProvider><Test/></AppProvider>);
"""
bundle = subprocess.check_output(
    ['node', '-e', "process.stdout.write(require('esbuild').buildSync({stdin:{contents:require('fs').readFileSync(0,'utf8'),resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false}).outputFiles[0].text)"],
    input=fixture.encode(),
).decode()
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page()
    page.set_default_timeout(3500)
    page.route('**/*', lambda route: route.abort())
    page.route('http://localhost/',lambda r:r.fulfill(content_type='text/html',body='<div id="root"></div>'))
    page.goto('http://localhost/')
    page.add_script_tag(content=bundle)
    page.wait_for_function('window.ctx?.installedStatus')
    def click(text):
        page.get_by_role('button', name=text, exact=True).click()
    for title in ['Node.js LTS','Microsoft PowerToys','Wireless Device Battery Monitor (BatteryHub)']:
        assert page.evaluate('title=>ctx.isAppInstalled(ctx.catalog.find(a=>a.name===title))',title),title
    card=page.locator('.app-card-surface').filter(has_text='Microsoft PowerToys').first
    expect(card.locator('h3')).to_have_attribute('title','Microsoft PowerToys')
    expect(card).not_to_contain_text('0.90')
    card.get_by_role('button',name='Aç',exact=True).click()
    assert page.evaluate('opened')=='PowerToys (Preview)'
    card.get_by_role('button',name='Favorilere ekle').click()
    click('Kurulum Paketleri')
    click('Öğrenci')
    page.locator('[data-bundles] button').filter(has_text='Kuyruğa ekle').click()
    assert page.evaluate('ctx.queue.length>0 && ctx.queue.every(q=>!ctx.isAppInstalled(q.app))')
    page.evaluate('ctx.clearQueue()')
    click('Kurulum Paketleri')
    card.get_by_title('Detay & Sürüm Seçimi').click()
    expect(page.get_by_text('0.90',exact=True)).to_be_visible()
    expect(page.get_by_text('0.91',exact=True)).to_be_visible()
    click('Güncellemelerden hariç tut')
    page.evaluate("ctx.setSelectedDetailApp(null)")
    page.wait_for_function('ctx.catalogUpgradableCount===0')
    page.evaluate("ctx.runBatch('upgrade',[{app:ctx.catalog.find(a=>a.id==='Microsoft.PowerToys'),source:'winget'}])")
    assert page.evaluate('calls.length===0')
    click('Hariç tutulanlar')
    expect(page.locator('.app-card-surface')).to_have_count(1)
    click('Favoriler')
    expect(page.locator('.app-card-surface')).to_have_count(1)
    assert page.evaluate('ctx.queue.length')==0
    page.evaluate("ctx.runBatch('install',pair.map(app=>({app,source:'winget'})))")
    assert page.evaluate('calls')==[]
    click('Yüklü Olmayan')
    expect(page.get_by_text('Microsoft PowerToys',exact=True)).to_have_count(0)
    click('Yüklü')
    expect(page.get_by_text('Microsoft PowerToys',exact=True)).to_be_visible()
    page.locator('button[aria-pressed]').filter(has_text='Tümü').first.click()
    click('İçe Aktar')
    page.wait_for_function('ctx.queue.length===2')
    assert page.evaluate('ctx.queue.map(q=>({id:q.app.id,source:q.source,version:q.version}))') == page.evaluate('profile')
    click('Seçili (2)')
    page.get_by_placeholder('Program, yayıncı veya WinGet ID ara...').fill('NoSuchApp000')
    expect(page.get_by_text('Tümünü Seç',exact=False)).to_have_count(0)
    expect(page.get_by_role('button', name='Seçimi Temizle')).to_be_disabled()
    page.evaluate('ctx.setSelectedDetailApp(pair[0])')
    click('Bilgisayardan Kaldır')
    expect(page.get_by_role('dialog')).to_be_visible()
    assert page.evaluate('calls') == []
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    assert page.evaluate('calls') == []
    click('Bilgisayardan Kaldır')
    click('Evet, Kaldır')
    assert page.evaluate('calls') == ['uninstall']
    page.evaluate("progress({status:'cancelled',operation:'uninstall'})")
    search = page.get_by_placeholder('Program, yayıncı veya WinGet ID ara...')
    search.fill(page.evaluate('pair[0].name'))
    expect(page.get_by_text('Tümünü Seç',exact=False)).to_have_count(0)
    click('Seçimi Temizle')
    page.wait_for_function('ctx.queue.length===1 && ctx.queue[0].app.id===pair[1].id')
    click('Seçimi geri al')
    page.wait_for_function('ctx.queue.length===2')
    page.evaluate("ctx.clearQueue()")
    click('İçe Aktar')
    page.wait_for_function('ctx.queue.length===2')
    page.evaluate("ctx.runBatch('uninstall',ctx.queue,true)")
    page.evaluate("progress({status:'done',operation:'uninstall',succeeded:pair.map(a=>a.name)})")
    for i in range(2):
        page.wait_for_function(f'ctx.pendingDeepCleanApp?.id===pair[{i}].id')
        page.evaluate('ctx.clearPendingDeepCleanApp()')
    page.wait_for_function('ctx.pendingDeepCleanApp===null')
    for label in ['Tüm Sürücüleri Yedekle','Yedekten Geri Yükle']:
        page.evaluate("ctx.setPageActivity('drivers',null)")
        click(label)
        page.wait_for_function("ctx.pageActivity.drivers?.status==='error'")
    click('İşlem Geçmişi')
    expect(page.get_by_role('dialog')).to_contain_text('Kaldırma')
    expect(page.get_by_role('dialog')).to_contain_text('İptal')
    click('Kapat')
    page.evaluate("""async()=>{
      window.fresh=ctx.catalog.find(a=>a.wingetId && !a.storeOnly && !ctx.isAppInstalled(a));
      await ctx.runBatch('install',[pair[0],fresh].map(app=>({app,source:'winget'})));
    }""")
    assert page.evaluate('payload.length===1 && payload[0].id===fresh.id')
    page.evaluate("""()=>{
      window.installedExtra=[fresh.normalId||fresh.wingetId];
      progress({status:'done',operation:'install',succeeded:[fresh.name]})
    }""")
    page.wait_for_function('ctx.isAppInstalled(fresh) && !ctx.isCheckingStatus')
    click('İşlem Geçmişi')
    click('Kurulumu geri al')
    click('Vazgeç')
    assert page.evaluate("calls.at(-1)==='install'")
    click('Kurulumu geri al')
    click('Kaldırmayı onayla')
    assert page.evaluate("calls.at(-1)==='uninstall' && payload.length===1 && payload[0].id===fresh.id")
    page.reload()
    page.add_script_tag(content=bundle)
    page.wait_for_function('window.ctx?.installedStatus')
    assert page.evaluate("ctx.excluded.includes('Microsoft.PowerToys') && ctx.favorites.includes('Microsoft.PowerToys') && ctx.history[0].operation==='install'")
    click('Hariç tutulanlar')
    page.locator('.app-card-surface').first.get_by_title('Detay & Sürüm Seçimi').click()
    click('Güncellemelere dahil et')
    page.wait_for_function('ctx.catalogUpgradableCount===1 && ctx.excluded.length===0')
    page.evaluate("ctx.setSelectedDetailApp(null)")
    expect(page.get_by_role('button',name='Tümü',exact=True).first).to_have_attribute('aria-pressed','true')
    browser.close()
print('Catalog, uninstall and driver regression checks passed.')
