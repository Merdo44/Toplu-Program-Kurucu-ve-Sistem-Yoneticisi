import React, {createContext, useCallback, useContext, useRef, useState} from 'react';
import type {DiskHealthInfo,SmartAttribute,DefenderStatus} from '../types/smp';

export function diskLevel(d:DiskHealthInfo) {
  if (d.healthStatus==='bad' || d.attributes.some(a=>a.status==='bad')) return 'bad';
  if (d.healthStatus==='caution' || d.attributes.some(a=>a.status==='caution')) return 'caution';
  return null;
}

export function diskAdvice(d:DiskHealthInfo,a?:SmartAttribute) {
  const backup='Önemli dosyalarınızı başka bir diske yedekleyin.';
  if (!a) return 'Diskin genel durumunda sorun bildirildi. '+backup+' Üreticinin tanılama aracıyla kontrol edin.';
  if (d.smartProtocol==='nvme') {
    switch(a.id) {
      case '01': return 'Disk kendi denetiminde kritik bir durum bildirdi. '+backup+' Üreticinin tanılama aracını açın.';
      case '02': return 'Disk sıcaklığı yüksek. Yoğun işlemleri azaltın ve hava akışını kontrol edin.';
      case '03': return 'Aşınan hücrelerin yerine kullanılabilecek yedek alan azaldı. '+backup+' Disk değişimini planlayın.';
      case '05': return 'Tahmini yazma ömrünün büyük bölümü kullanıldı. Bu değer kesin arıza tarihi vermez. '+backup+' Değişim planlayın.';
      case '0E': return 'Disk veri bütünlüğü hatası kaydetti. '+backup+' Hata sayısının artıp artmadığını izleyin.';
      case '10':
      case '11': return 'Disk geçmişte '+(a.id==='11'?'kritik sıcaklık':'sıcaklık uyarı')+' eşiğini aştı. Bu sayaç anlık sıcaklığı göstermez. Sıcaklığı ve hava akışını kontrol edin.';
    }
    if (a.name.startsWith('Temperature Sensor')) return 'Bir sıcaklık sensörü yüksek değer bildiriyor. Yükü azaltıp soğutmayı kontrol edin.';
  }
  if (d.smartProtocol==='ata') {
    if (a.id==='05') return 'Disk bazı sektörleri yedek alana taşıdı. '+backup+' Sayının artıp artmadığını izleyin.';
    if (a.id==='C5') return 'Okunması güç sektörler yeniden değerlendirme bekliyor. '+backup+' Ardından üreticinin disk testini çalıştırın.';
    if (a.id==='C6') return 'Düzeltilemeyen sektör hataları kaydedildi. '+backup+' Diskin değiştirilmesini değerlendirin.';
  }
  return 'Bu değer disk tarafından sorunlu olarak bildirildi. '+backup+' Üreticinin tanılama aracıyla kontrol edin.';
}

type Sample = {at:number; health:number|null; temp:number|null};
type History = Record<string,Sample[]>;
const key='smp.disk.samples.v1';
function readHistory(): History {
  try {
    const data=JSON.parse(localStorage.getItem(key) || '{}');
    const valid:History={};
    for (const [id,rows] of Object.entries(data)) {
      if (/^[a-f0-9]{64}$/.test(id) && Array.isArray(rows))
        valid[id]=rows.filter(r=>r && Number.isFinite(r.at) && (r.health===null || Number.isFinite(r.health)) &&
          (r.temp===null || Number.isFinite(r.temp))).slice(-100);
    }
    return valid;
  } catch {return {};}
}

async function identity(d:DiskHealthInfo) {
  const serial=d.serialNumber?.trim();
  if (!serial || /^(?:0+|[-—]+|unknown|n\/a)$/i.test(serial) || !crypto.subtle) return null;
  const bytes=new TextEncoder().encode(JSON.stringify([d.model,serial,d.sizeBytes]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

function useReports() {
  const [defender,setDefender]=useState<DefenderStatus|null>(null);
  const [disks,setDisks]=useState<DiskHealthInfo[]>([]);
  const [samples,setSamples]=useState<Record<number,Sample[]>>({});
  const [loading,setLoading]=useState(Boolean(window.smp?.diskHealth));
  const [loadError,setError]=useState<string|null>(null);
  const [selected,setSelected]=useState<number|null>(null);
  const pending=useRef<Promise<DiskHealthInfo[]>|null>(null);
  const last=useRef(0);
  const cache=useRef<DiskHealthInfo[]>([]);
  const history=useRef<History>();
  const refresh=useCallback((force=false)=>{
    if (pending.current) return pending.current;
    if (!force && Date.now()-last.current<10000) return Promise.resolve(cache.current);
    if (!window.smp?.diskHealth?.list) return Promise.resolve([]);
    setLoading(true);
    setError(null);
    pending.current=Promise.resolve().then(async()=>{
      const data=await window.smp!.diskHealth.list();
      const list=Array.isArray(data)?data.map(d=>({...d,attributes:Array.isArray(d.attributes)?d.attributes:[]})):[];
      const now=Date.now();
      const store=history.current ??= readHistory();
      const ids=await Promise.all(list.map(d=>identity(d).catch(()=>null)));
      const current:Record<number,Sample[]>={};
      list.forEach((d,i)=>{
        const id=ids[i];
        if (!id || ids.indexOf(id)!==ids.lastIndexOf(id)) return;
        const health=Number.isFinite(d.healthPercent)?d.healthPercent:null;
        const temp=Number.isFinite(d.temperatureC)?d.temperatureC:null;
        const rows=store[id]??[];
        if (health!==null || temp!==null) rows.push({at:now,health,temp});
        current[d.diskNumber]=store[id]=rows.slice(-100);
      });
      try {localStorage.setItem(key,JSON.stringify(store));} catch { /* In-memory history remains usable. */ }
      setSamples(current);
      setDisks(list);
      cache.current=list;
      last.current=now;
      return list;
    }).catch(error=>{
      setError(error instanceof Error ? error.message : String(error));
      setDisks([]);
      last.current=0;
      throw error;
    }).finally(()=>{pending.current=null;setLoading(false);});
    return pending.current;
  },[]);
  const problem=disks.find(d=>diskLevel(d)==='bad') ?? disks.find(d=>diskLevel(d));
  return {defender,setDefender,disks,problem,loading,loadError,refresh,samples,selected,setSelected};
}

const Reports=createContext<ReturnType<typeof useReports>|null>(null);
export function DiskProvider({children}:{children:React.ReactNode}) {
  return <Reports.Provider value={useReports()}>{children}</Reports.Provider>;
}
export function useDiskReports() {
  const value=useContext(Reports);
  if (!value) throw new Error('DiskProvider missing');
  return value;
}
