import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { ThemedSelect } from './ThemedSelect';

type Props = { id:string; value:number; onSave:(value:number)=>void; days?:boolean };

export function PresetNumber({id,value,onSave,days=false}:Props) {
  const [draft,setDraft]=useState<string|null>(null);
  const presets=days?[7,14,30]:[0,2,5,10,25,50];
  const title=days?'Bakım aralığı (gün)':'İndirme hızı (MB/sn)';
  const format=(n:number)=>days?(n===1?'Her gün':n+' günde bir'):n===0?'Sınırsız':n.toLocaleString('tr-TR')+' MB/sn';
  if(draft===null) return (
    <ThemedSelect id={id} aria-label={title} value={value}
      className="glass-card px-2 py-1.5 rounded-lg text-xs font-semibold outline-none bg-transparent shrink-0"
      onChange={e=>{
        if(e.target.value==='custom') setDraft(String(value).replace('.',','));
        else onSave(Number(e.target.value));
      }}>
      {[...presets,...(presets.includes(value)?[]:[value])].map(n=><option key={n} value={n}>{format(n)}</option>)}
      <option value="custom">Özel…</option>
    </ThemedSelect>
  );
  const number=Number(draft.replace(',','.'));
  const valid=days ? /^\d+$/.test(draft)&&number>=1&&number<=3650
    : /^\d+(?:[.,]\d{1,2})?$/.test(draft)&&number<=9999;
  const save=()=>{if(valid){onSave(number);setDraft(null)}};
  return <div className="flex flex-col gap-1">
    <div className="flex items-center gap-1">
      <input autoFocus id={id+'-input'} aria-label={title} inputMode={days?'numeric':'decimal'}
        className="w-20 glass-card rounded-lg px-2 py-2 text-xs tabular-nums"
        value={draft} onFocus={e=>e.target.select()} aria-invalid={!valid}
        onChange={e=>setDraft(e.target.value.trim())}
        onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();save()}
          if(e.key==='Escape'){e.stopPropagation();setDraft(null)}
        }}/>
      <span className="text-xs">{days?'gün':'MB/sn'}</span>
      <button type="button" className="glass-card rounded-lg p-2 text-emerald-500 disabled:opacity-40" aria-label="Değeri kaydet" disabled={!valid} onClick={save}><Check size={15}/></button>
      <button type="button" className="glass-card rounded-lg p-2" aria-label="Vazgeç" onClick={()=>setDraft(null)}><X size={15}/></button>
    </div>
    {!valid&&<span role="alert" className="text-xs text-rose-500">{days?'1–3650 arasında tam gün girin.':'0–9999 MB/sn girin (en fazla 2 ondalık).'}</span>}
  </div>;
}
