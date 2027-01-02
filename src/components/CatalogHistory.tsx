import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {History, Undo2, X} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {QueueItem} from '../types/smp';

const titles={install:'Kurulum',upgrade:'Güncelleme',uninstall:'Kaldırma'};

export function CatalogHistory({close}:{close:()=>void}) {
  const {catalog,history,clearHistory,installedStatus,isCheckingStatus,batchRunning,runBatch}=useApp();
  const dialog=useRef<HTMLDialogElement>(null);
  const [confirm,setConfirm]=useState<QueueItem|null>(null);
  const [clear,setClear]=useState(false);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const latest=new Set<string>();
  return createPortal(
    <dialog ref={dialog} aria-label="İşlem Geçmişi" onCancel={close}
      className="m-auto w-[640px] max-w-[94vw] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] backdrop:bg-black/60 shadow-2xl">
      <header className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border-subtle)]">
        <History size={19}/><h2 className="font-semibold flex-1">İşlem Geçmişi</h2>
        {!!history.length && !confirm && <button className="text-xs text-[var(--text-secondary)]" onClick={()=>setClear(true)}>Geçmişi temizle</button>}
        <button aria-label="Kapat" className="p-2 rounded-lg hover:bg-[var(--bg-card-hover)]" onClick={close}><X size={16}/></button>
      </header>
      {confirm || clear ? <section className="p-5 space-y-4 text-sm">
        <p>{confirm ? confirm.app.name+' bilgisayardan kaldırılacak. Program ayarları ve verileri silinebilir. Önceki sürüm geri yüklenmez.' : 'Bu cihazdaki işlem kayıtları silinecek. Programlar etkilenmez.'}</p>
        <div className="flex justify-end gap-2">
          <button className="glass-card rounded-lg px-3 py-2" onClick={()=>{setConfirm(null);setClear(false)}}>Vazgeç</button>
          <button className="px-3 py-2 rounded-lg bg-rose-600 text-white" disabled={!!confirm && (batchRunning || isCheckingStatus)}
            onClick={()=>{
              if(confirm) {void runBatch('uninstall',[confirm],false);close()}
              else {clearHistory();setClear(false)}
            }}>{confirm?'Kaldırmayı onayla':'Kayıtları sil'}</button>
        </div>
      </section> : <section className="p-5 max-h-[65vh] overflow-y-auto space-y-4">
        <p className="text-xs text-[var(--text-secondary)]">{history.length?'Bu cihazdaki son 50 toplu işlem. Doğrulanan yeni kurulumları kaldırarak geri alabilirsiniz.':'Henüz kurulum, güncelleme veya kaldırma kaydı yok.'}</p>
        {history.map((record,index)=><article key={index} className="glass-card rounded-xl p-4 space-y-2">
          <header className="flex items-center justify-between gap-2 text-sm">
            <strong>{titles[record.operation]}{record.cancelled?' · İptal edildi':''}</strong>
            <time className="text-xs text-[var(--text-secondary)]">{new Date(record.finishedAt).toLocaleString('tr-TR')}</time>
          </header>
          {(['failed','warnings','succeeded'] as const).map(group=>record[group].map((item,i)=>{
            const app=catalog.find(a=>a.id===item.id);
            const source=app && record.sources?.[app.id];
            const packageId=app && (source==='msstore'?app.storeId:app.normalId||app.wingetId);
            const canUndo=app && source && packageId && !latest.has(app.id) && group==='succeeded' &&
              record.operation==='install' && installedStatus?.installedIds.some(id=>id.toLowerCase()===packageId.toLowerCase());
            if(app) latest.add(app.id);
            return <div key={group+i} className="flex items-center gap-2 text-xs">
              <span className="truncate flex-1" title={item.name}>{item.name}</span>
              <span className={group==='succeeded'?'text-emerald-600 dark:text-emerald-400':group==='failed'?'text-rose-500':'text-amber-600'}>
                {{succeeded:'Başarılı',warnings:'Uyarı',failed:'Başarısız'}[group]}
              </span>
              {canUndo && app && source && <button disabled={batchRunning||isCheckingStatus} className="glass-card rounded-lg px-2 py-1 flex items-center gap-1" onClick={()=>setConfirm({app,source})}><Undo2 size={13}/> Kurulumu geri al</button>}
            </div>
          }))}
        </article>)}
      </section>}
    </dialog>,document.body
  );
}
