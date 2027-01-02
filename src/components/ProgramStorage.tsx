import {useMemo} from 'react';
import {ChartBar,ChevronRight} from 'lucide-react';
import type {InstalledProgram} from '../types/smp';
import {formatBytes} from '../data/presets';

export function ProgramStorage({loading,programs,select}:{loading:boolean;programs:InstalledProgram[];select:(name:string)=>void}){
  const ranked=useMemo(()=>programs.filter(p=>Number.isFinite(p.estimatedSizeKb)&&p.estimatedSizeKb>0)
    .sort((a,b)=>b.estimatedSizeKb-a.estimatedSizeKb),[programs]);
  const total=ranked.reduce((sum,p)=>sum+p.estimatedSizeKb,0);
  return <details data-storage="" className="group glass-card rounded-2xl">
    <summary className="flex gap-2 items-center px-4 py-3 text-sm cursor-pointer">
      <ChartBar size={17} className="text-sky-500"/><strong>Depolama haritası</strong>
      <span className="ml-auto text-xs text-[var(--text-secondary)]">{loading?'Boyutlar okunuyor…':ranked.length?ranked.length+' program · '+formatBytes(total*1024):'Boyut bilgisi yok'}</span>
      <ChevronRight size={16} className="group-open:rotate-90"/>
    </summary>
    <div className="px-4 pb-4 space-y-2">
      <p className="text-xs text-[var(--text-secondary)]">Windows’un bildirdiği tahmini boyutlar. En büyük 10 programdan birini seçerek listede bulun. Boyutu bilinmeyen {programs.length-ranked.length} program toplamın dışında.</p>
      {ranked.slice(0,10).map((p,i)=><button key={p.registryKey||i} onClick={()=>select(p.displayName)}
        className="grid w-full grid-cols-[24px_35%_1fr_80px] gap-2 items-center text-xs p-1.5 hover:bg-[var(--bg-card-hover)] rounded-lg text-left">
        <span className="text-[var(--text-muted)]">{i+1}</span>
        <span className="truncate" title={p.displayName}>{p.displayName}</span>
        <span className="rounded-full h-2 bg-[var(--bg-card-hover)] overflow-hidden">
          <span className="block rounded-full h-full bg-gradient-to-r from-sky-500 to-teal-400" style={{width:(100*p.estimatedSizeKb/ranked[0].estimatedSizeKb)+'%'}}/>
        </span>
        <strong className="text-right tabular-nums">{formatBytes(p.estimatedSizeKb*1024)}</strong>
      </button>)}
    </div>
  </details>;
}
