import {diskLevel,useDiskReports} from '../context/DiskReports';
import {Activity,ChevronRight} from 'lucide-react';
import {useApp} from '../context/AppContext';
import type {DefenderStatus, DiskHealthInfo,PageId} from '../types/smp';

type Check={label:string;pass:boolean|null;advice:string;page:PageId};
export function HealthSummary({defender,disks}:{defender:DefenderStatus|null;disks:DiskHealthInfo[]}) {
  const {telemetry,setActivePage,installedStatus,catalogUpgradableCount}=useApp();
  const {problem,setSelected}=useDiskReports();
  const volumes=(telemetry?.disks??[]).filter(d=>!d.isRemovable && d.totalBytes>0 && Number.isFinite(d.freeBytes));
  const low=volumes.filter(d=>d.freeBytes/d.totalBytes<.1);
  const known=disks.filter(d=>['good','caution','bad'].includes(d.healthStatus));
  const checks:Check[]=[
    {label:'Disk sağlığı',pass:disks.some(d=>diskLevel(d))?false:known.length?true:null,advice:'Disk uyarılarını incele',page:'diskHealth'},
    {label:'Boş alan',pass:volumes.length?!low.length:null,advice:low.map(d=>d.drive).join(', ')+' · %10 altında boş alan',page:'cleaner'},
    {label:'Defender',pass:defender?.available?defender.realTimeProtectionEnabled:null,advice:'Gerçek zamanlı korumayı kontrol et',page:'security'},
    {label:'Programlar',pass:installedStatus && Array.isArray(installedStatus.upgradableIds)?catalogUpgradableCount===0:null,advice:catalogUpgradableCount+' güncellemeyi incele',page:'catalog'}
  ];
  const attention=checks.filter(c=>c.pass===false && (c.page==='cleaner'||c.page==='security'));
  const available=checks.filter(c=>c.pass!==null);
  const score=available.length?Math.round(100*available.filter(c=>c.pass).length/available.length):null;
  return <details className="rounded-2xl group bg-[var(--bg-card)] border border-[var(--border-subtle)]" data-health="">
    <summary className="group/header flex items-center gap-3 px-4 py-3 cursor-pointer text-sm flex-wrap rounded-2xl focus-visible:outline-sky-500">
      <Activity size={17} className="text-sky-500"/><strong>Sistem sağlık puanı</strong>
      <span className="text-xs text-[var(--text-secondary)]">{available.length} / 4 kontrol ölçüldü</span>
      {attention.map(c=><span key={c.page} className="text-xs font-medium text-amber-800 dark:text-amber-300">
        {c.page==='cleaner'?c.advice:'Defender gerçek zamanlı koruması kapalı'}
      </span>)}
      <span role="meter"  aria-label="Sistem sağlık puanı" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score??undefined} aria-hidden={score===null} className="ml-auto w-1/4 rounded-full h-2 bg-[var(--border-strong)] overflow-hidden">
        <span style={{width:(score??0)+'%'}} className={'block h-full rounded-full '+(score===100?'bg-emerald-400':'bg-amber-400')}/>
      </span>
      <strong className="tabular-nums">{score===null?'—':score+' / 100'}</strong>
      <ChevronRight size={16} className="group-open:rotate-90 text-[var(--text-secondary)] group-hover/header:text-[var(--text-primary)]"/>
    </summary>
    <div className="grid grid-cols-2 gap-2 px-4 pb-3">
      {checks.map(c=><button key={c.page} onClick={()=>{
          if (c.page==='diskHealth' && problem) setSelected(problem.diskNumber);
          setActivePage(c.page);
        }} className="text-left text-xs p-3 rounded-xl bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] hover:bg-[var(--border-subtle)] hover:border-[var(--border-strong)] focus-visible:outline-sky-500 transition-colors flex items-center gap-2">
        <span className={'rounded-full w-2 h-2 shrink-0 '+(c.pass===null?'bg-zinc-400':c.pass?'bg-emerald-400':'bg-amber-400')}/>
        <strong>{c.label}</strong>
        <span className="text-[var(--text-secondary)]">{c.pass===null?'Veri yok':c.pass?'Sorun görülmedi':c.advice}</span>
        <ChevronRight size={14} className="ml-auto shrink-0"/>
      </button>)}
      <p className="col-span-2 text-xs text-[var(--text-secondary)]">Puan, ölçülebilen kontrollerin başarı yüzdesidir. Boş alan eşiği %10. Hariç tutulan güncellemeler sayılmaz. Defender kontrolü diğer antivirüsleri kapsamaz.</p>
    </div>
  </details>;
}
