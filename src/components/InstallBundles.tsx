import {useState} from 'react';
import {Check,Plus} from 'lucide-react';
import {BUNDLE_PRESETS} from '../data/presets';
import {useApp} from '../context/AppContext';

export function InstallBundles({expand}:{expand?:()=>void}) {
  const {catalog,installedStatus,isCheckingStatus,isAppInstalled,isInQueue,addManyToQueue,batchRunning,pushToast}=useApp();
  const [selected,select]=useState('gamer');
  const [skipped,skip]=useState<string[]>([]);
  const preset=BUNDLE_PRESETS.find(p=>p.id===selected)!;
  const apps=preset.appNames.flatMap(name=>catalog.filter(a=>a.name===name));
  const ready=installedStatus && !isCheckingStatus;
  const pending=apps.filter(a=>!isAppInstalled(a)&&!isInQueue(a.id)&&!skipped.includes(a.id));
  return <section data-bundles="" className="glass-card rounded-2xl p-4 space-y-3">
    <div className="flex flex-wrap gap-2">
      {BUNDLE_PRESETS.map(p=><button key={p.id} aria-pressed={selected===p.id}
        className={'rounded-xl text-xs px-3 py-2 '+(selected===p.id?'bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)]':'glass-card')}
        onClick={()=>{select(p.id);skip([])}}>{p.name}</button>)}
    </div>
    <p className="text-xs text-[var(--text-secondary)]">{preset.description}</p>
    <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
      {apps.map(app=>{
        const locked=isAppInstalled(app)?'Yüklü':isInQueue(app.id)?'Kuyrukta':'';
        const checked=!!ready && !locked && !skipped.includes(app.id);
        return <button key={app.id} title={app.name} aria-pressed={checked} disabled={!ready||!!locked||batchRunning}
          className="flex gap-2 items-center text-xs text-left p-2 rounded-lg bg-[var(--bg-card-hover)] disabled:opacity-60"
          onClick={()=>skip(prev=>checked?[...prev,app.id]:prev.filter(id=>id!==app.id))}>
          <span className="shrink-0 w-4 h-4 grid place-items-center rounded border border-[var(--border-strong)]">{checked&&<Check size={13}/>}</span>
          <span className="truncate">{app.name}</span><small className="ml-auto">{locked}</small>
        </button>
      })}
    </div>
    <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
      <span className="text-[var(--text-secondary)]">{ready?'Seçimi düzenleyin. Kurulum için kuyrukta onayınız gerekir.':isCheckingStatus?'Programlar kontrol ediliyor…':'Önce program listesini yenileyin.'}</span>
      <button disabled={!ready||batchRunning||!pending.length} className="flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold bg-[var(--pill-active-bg)] text-[var(--pill-active-fg)] disabled:opacity-50"
        onClick={()=>{addManyToQueue(pending);expand?.();pushToast(preset.name,'success',pending.length+' program kuyruğa eklendi.')}}>
        <Plus size={14}/> Kuyruğa ekle ({ready?pending.length:0})
      </button>
    </div>
  </section>;
}
