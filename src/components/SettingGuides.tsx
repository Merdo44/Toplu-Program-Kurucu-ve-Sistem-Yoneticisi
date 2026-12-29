import React, {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Info, Headphones, Wifi, Volume2, Mouse, BatteryMedium, Gamepad2, Bell, Monitor, Clock3} from 'lucide-react';
import type {WirelessBatterySettings} from '../types/smp';

function Guide({title, children}: React.PropsWithChildren<{title:string}>) {
  const id=useId();
  const anchor=useRef<HTMLButtonElement>(null);
  const card=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const timer=useRef<number>();
  const cancel=()=>window.clearTimeout(timer.current);
  const leave=()=>{cancel(); timer.current=window.setTimeout(()=>setOpen(false),180)};
  useEffect(()=>cancel,[]);
  useLayoutEffect(()=>{
    if(!open) return;
    const position=()=>{
      const rect=anchor.current!.getBoundingClientRect(), el=card.current!;
      el.style.left=Math.max(10,Math.min(innerWidth-el.offsetWidth-10,rect.left-24))+'px';
      el.style.top=Math.max(10,rect.bottom+el.offsetHeight+16<innerHeight?rect.bottom+8:rect.top-el.offsetHeight-8)+'px';
    };
    position();
    const dismiss=(e:Event)=>{if(!card.current?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))setOpen(false)};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',key);
    return ()=>{window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',key)};
  },[open]);
  return <>
    <button type="button" ref={anchor} className="setting-help" aria-label={title+' hakkında bilgi'} aria-expanded={open} aria-describedby={open?id:undefined}
      onMouseEnter={()=>{cancel();setOpen(true)}} onMouseLeave={leave} onFocus={()=>{cancel();setOpen(true)}} onBlur={leave}
      onClick={e=>{e.stopPropagation();cancel();setOpen(true)}}><Info size={15}/></button>
    {open && createPortal(<div id={id} role="tooltip" ref={card} className="setting-guide" onMouseEnter={cancel} onMouseLeave={leave}>
      <strong className="block text-sm mb-2">{title}</strong>{children}
    </div>,document.body)}
  </>;
}

export function BatteryHubInfo(){
  return <Guide title="BatteryHub">
    Desteklenen kablosuz cihazların pilini görev çubuğunda gösterir. Pil azaldığında bildirim alabilirsiniz.
    <div className="mt-3 mb-2 text-[11px] text-[var(--text-muted)]">Görev çubuğu örneği</div>
    <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] py-3 px-1">
      <Headphones size={16} aria-label="Kulaklık"/><b className="text-emerald-500">%92</b>
      <Gamepad2 size={17}/><b className="text-emerald-500">%86</b>
      <Mouse size={16}/><b className="text-amber-500">%24</b>
      <span className="h-5 border-l border-[var(--border-strong)]"/><Wifi size={15}/><Volume2 size={15}/>14.30
    </div>
    <p className="mt-3">İsteğe bağlıdır. Pil takibi için BatteryHub ayrıca indirilir. Bu önizleme kurulum başlatmaz.</p>
  </Guide>
}

export function VentoyInfo(){
  return <Guide title="Ventoy">
    Bilgisayarı USB’den başlattığınızda kullanmak istediğiniz ISO dosyasını menüden seçebilirsiniz.
    <div className="my-3 rounded-xl bg-zinc-950 p-3 text-zinc-100">
      <div className="mb-2 text-center text-xs">Örnek açılış menüsü</div>
      <div className="rounded bg-zinc-800 px-2 py-1 text-cyan-300">▸ Windows11.iso</div>
      <div className="px-5 py-1">Ubuntu.iso</div>
    </div>
    Kurulum USB belleği biçimlendirebilir. Önce dosyalarınızı yedekleyin. Sonrasında yeni ISO dosyalarını doğrudan kopyalayabilirsiniz.
  </Guide>
}

const examples: Record<keyof WirelessBatterySettings,[string,string,string]>={
  taskbarWidget:['Görev çubuğunda pil yüzdesini, bildirim alanında ise yalnızca simgeyi görürsünüz.','Görev çubuğu','Bildirim alanı'],
  widgetStyle:['Aynı pil düzeyinin dört görünümü.','Simge + yüzde','Halka'],
  showPercentSign:['Pil değerinin yanında yüzde işaretini gösterir.','72%','72'],
  showLevelBar:['Yüzdenin altında kalan pili gösteren çubuk belirir.','72%','72%'],
  brandColors:['Desteklenen cihazlarda marka rengi kullanılır.','Renkli','Tek renk'],
  otherTaskbars:['İkinci monitörün görev çubuğunda da pil görünür.','2 ekran','Ana ekran'],
  smallTaskbarIcons:['Daha küçük simgeler görev çubuğunda yer açar.','Küçük','Normal'],
  moveToTrayWhenEmpty:['Cihaz bağlı değilken gösterge bildirim alanına taşınır.','Tepside','Şeritte'],
  taskbarOffset:['Göstergeyle bildirim alanı arasındaki boşluğu piksel olarak ayarlar.','24 px','0 px'],
  defaultAlertThreshold:['Seçilen düzeyde düşük pil bildirimi gelir.','%20 · Pil az','Uyarı yok'],
  chargedAlert:['Şarj tamamlandığında bildirim gösterir.','%100 · Dolu','Sessiz'],
  chargeLimitAlert:['Eşiğe ulaşınca haber verir. Şarjı otomatik durdurmaz.','%80 · Uyarı','Uyarı yok'],
  pollIntervalSeconds:['Kısa aralıklar daha sık ölçüm yapar.','15 saniye','60 saniye'],
  idleAwarePolling:['Bilgisayar boşta kaldığında pil okumalarını duraklatır.','Duraklatıldı','Okunuyor'],
  dimSleepingDevices:['Uyuyan cihazların simgeleri soluk görünür.','Uyku','Normal'],
  keepMouseLastKnown:['Bağlantı kesilince son ölçümü korur. Bu değer güncel olmayabilir.','Son · %72','Bilinmiyor'],
  recordBatteryHistory:['Zaman içindeki pil değişimini kaydeder.','%84 → %72','Yalnız %72'],
  idleControllerDisconnectMinutes:['Kumanda seçilen süre boyunca kullanılmazsa Bluetooth bağlantısını keser.','10 dk · Kes','Bağlı kalır'],
  gameOverlay:['Oyundayken pil göstergesi ekranın üzerinde yer alır.','%72','Gizli'],
  overlayNames:['Oyun göstergesinde cihaz adını da gösterir.','Fare · %72','%72'],
  overlayLowOnly:['Yalnızca düşük pil uyarı eşiğindeki cihazları gösterir.','%12','%12 · %72'],
};
export function BatteryGuide({title,setting}:{title:string;setting:keyof WirelessBatterySettings}){
  const [description,a,b]=examples[setting];
  const Icon=/Alert|alert/.test(setting)?Bell:/overlay|game|Controller/.test(setting)?Gamepad2:/Taskbars/.test(setting)?Monitor:/poll|Polling/.test(setting)?Clock3:Mouse;
  const modes= ['taskbarWidget','widgetStyle','taskbarOffset','pollIntervalSeconds'].includes(setting);
  return <Guide title={title}><p>{description}</p>
    <div className="grid grid-cols-2 gap-2 mt-3">
    {(setting==='widgetStyle'?['Simge + yüzde','Sıkışık yüzde','Halka','Sıkışık çubuk']:[a,b]).map((value,i)=>
      <div key={i} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-1 py-2 text-center">
        <span className="text-[11px] text-[var(--text-muted)]">{modes?value:i?'Kapalı':'Açık'}</span>
        <div className="flex justify-center items-center gap-1 h-9 font-semibold" style={{opacity:setting==='dimSleepingDevices'&&!i ? 0.4 : 1,color:setting==='brandColors'&&!i?'#38bdf8':undefined}}>
        {setting==='taskbarWidget'||setting==='taskbarOffset'||setting==='otherTaskbars'?
          <span className="flex items-center gap-1 rounded-md bg-[var(--bg-card-hover)] px-2 py-1">
            {setting==='otherTaskbars'?<><Monitor size={16}/>{!i&&<Monitor size={16}/>}</>:setting==='taskbarWidget'&&i?<BatteryMedium size={16}/>:<><Mouse size={13}/>72%</>}
            <Wifi size={13} style={{marginLeft:setting==='taskbarOffset'&&!i?24:3}}/><Volume2 size={13}/>
          </span>
        :setting==='gameOverlay'||setting==='overlayNames'||setting==='overlayLowOnly'?
          <span className="relative block overflow-hidden rounded w-full h-9 bg-slate-900">
            <svg viewBox="0 0 124 36" className="absolute inset-0 w-full h-full" aria-hidden="true"><path fill="#284963" d="M0 30L25 8L57 28L80 7L124 33V36H0Z"/><path fill="#3b636b" d="M0 22L20 33L47 17L80 34L100 13L124 26V36H0Z"/></svg>
            {!(setting==='gameOverlay'&&i)&&<span className="absolute top-1 right-1 flex items-center gap-1 rounded bg-black/80 text-white px-1 text-[10px]"><Gamepad2 size={12}/>{value}</span>}
          </span>
        :setting==='widgetStyle'?i===2?<span className="battery-ring">72</span>:i===3?<meter min={0} max={100} value={72}/>:<>{!i&&<BatteryMedium size={20}/>}72%</>:
        <><Icon size={setting==='smallTaskbarIcons'&&!i?12:18}/>
          <span>{value}{setting==='showLevelBar'&&!i&&<span className="block h-1 bg-emerald-400 w-3/4"/>}</span>
          </>}
        </div>
      </div>)}
    </div><div className="mt-2 text-[11px] text-[var(--text-muted)]">Temsili önizleme</div>
  </Guide>
}

const advice: Record<string,[string,string,string,string]>={
  telemetry:['Evet','Koşullu','Evet','İş bilgisayarında kurumun tanılama politikasını izleyin.'],
  advertisingId:['Evet','Evet','Evet','Kişiselleştirilmiş reklamları azaltmak istiyorsanız seçin.'],
  copilot:['Koşullu','Koşullu','Koşullu','Copilot kullanıyorsanız kapatmayın.'],
  recall:['Evet','Evet','Koşullu','Ekran geçmişine ihtiyaç duyuyorsanız etkisini değerlendirin.'],
  bingSearch:['Evet','Koşullu','Koşullu','Başlat menüsünden web araması yapıyorsanız açık bırakın.'],
  suggestions:['Evet','Evet','Evet','Önerileri kaldırmak daha sade bir Başlat menüsü sağlar.'],
  activityHistory:['Evet','Koşullu','Evet','Etkinlik geçmişi kullanan iş akışlarında önce kontrol edin.'],
  wer:['Hayır','Hayır','Koşullu','Hata raporları oyun ve uygulama çökmelerini araştırırken yararlı olabilir.'],
  backgroundApps:['Koşullu','Hayır','Koşullu','Mesaj, takvim ve bildirim alan uygulamalar etkilenebilir.'],
  clipboardSync:['Koşullu','Evet','Koşullu','Cihazlar arası kopyalama kullanıyorsanız eşitlemeyi koruyun.'],
  DiagTrack:['Koşullu','Koşullu','Koşullu','Windows tanılama verilerine ihtiyaç duyulduğunda çalıştırın.'],
  dmwappushservice:['Hayır','Koşullu','Hayır','Kurumsal cihaz yönetimi gerektiriyorsa yöneticinizin ayarını kullanın.'],
  SysMain:['Evet','Evet','Evet','Sık kullanılan uygulamaların açılışını hızlandırabilir.'],
  WSearch:['Koşullu','Evet','Evet','Dosya veya posta aramaları için dizin oluşturur.'],
  Spooler:['Koşullu','Koşullu','Koşullu','Yazıcı veya PDF’ye yazdırma özelliğini kullanıyorsanız başlatın.'],
  Fax:['Hayır','Koşullu','Koşullu','Yalnızca faks gönderip alıyorsanız gerekir.'],
  MapsBroker:['Koşullu','Koşullu','Koşullu','Çevrimdışı harita kullanıyorsanız gerektiğinde çalışmasına izin verin.'],
  XblAuthManager:['Koşullu','Hayır','Koşullu','Xbox hesabıyla oturum açan oyunlar için gerekebilir.'],
  XblGameSave:['Koşullu','Hayır','Koşullu','Xbox bulut kayıtlarını eşitlemek için gerekebilir.'],
  XboxGipSvc:['Koşullu','Hayır','Koşullu','Xbox aksesuarı kullanıyorsanız gerekebilir.'],
  XboxNetApiSvc:['Koşullu','Hayır','Koşullu','Xbox ağı üzerinden çok oyunculu oyunlarda gerekebilir.'],
  WerSvc:['Koşullu','Koşullu','Koşullu','Hata raporu gönderirken Windows gerektiğinde başlatabilir.'],
  RemoteRegistry:['Hayır','Koşullu','Hayır','Yalnızca kurumunuzun uzaktan yönetim için açıkça talep etmesi durumunda değerlendirin.'],
  WMPNetworkSvc:['Koşullu','Koşullu','Koşullu','Medya kitaplığınızı ağdaki cihazlarla paylaşıyorsanız gerekebilir.'],
};
export const usageProfiles = ['Oyun','İş','Günlük'] as const;
export function recommendation(name:string,profile:number){
  return advice[name]?.[profile];
}
export function PrivacyGuide({name,title,description,service=false,usage}:{usage?:number;name:string;title:string;description:string;service?:boolean}){
 const row=advice[name];
 return <Guide title={title}>{description}
 {row&&<><p className="mt-3 font-semibold">{service?'Hizmeti başlatmak':'Gizlilik korumasını açmak'} önerilir mi?</p>
 <div className="grid grid-cols-3 my-2 gap-1">{usageProfiles.map((label,i)=><div key={label} aria-current={usage===i?true:undefined} className="rounded-lg py-1 text-center bg-[var(--bg-panel)] aria-[current=true]:ring-1 aria-[current=true]:ring-emerald-500">{label}<strong className={'block '+(row[i]==='Evet'?'text-emerald-700 dark:text-emerald-300':row[i]==='Hayır'?'text-rose-700 dark:text-rose-300':'text-amber-700 dark:text-amber-300')}>{row[i]}</strong></div>)}</div>
 <span>{row[3]}</span>{service&&<p className="mt-2">Başlat, hizmeti şimdi çalıştırır. Başlangıç türünü değiştirmez.</p>}</>}</Guide>
}
