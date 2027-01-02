import {useEffect,useState} from 'react';
import type {CatalogApp, InstalledStatusResult, BatchSummary, QueueItem} from '../types/smp';

export type HistoryRecord = BatchSummary & { sources?: Record<string,QueueItem['source']> };

export function useSavedList<T>(key:string, valid:(item:T)=>boolean) {
  const [items,setItems]=useState<T[]>(()=>{
    try {
      const data=JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(data)?data.filter(valid):[];
    } catch {return [];}
  });
  useEffect(()=>{
    try {localStorage.setItem(key,JSON.stringify(items));} catch { /* session only */ }
  },[key,items]);
  return [items,setItems] as const;
}

export function catalogDetails(app:CatalogApp,status:InstalledStatusResult|null) {
  const ids=[app.wingetId,app.normalId,app.storeId].filter(Boolean).map(id=>id.toLowerCase());
  const id=ids.find(k=>status?.availableVersions?.[k]) ?? ids.find(k=>status?.installedVersions?.[k]);
  const aliases=[app.name,app.registryName].filter(Boolean);
  if(app.id==='Microsoft.PowerToys') aliases.push('PowerToys','PowerToys (Preview)','PowerToys (Preview) x64');
  if(app.id==='OpenJS.NodeJS.LTS') aliases.push('Node.js');
  const names=aliases.map(s=>s.trim().toLowerCase());
  const launch=status?.launchNames?.find(n=>names.includes(n.toLowerCase()));
  const registry=names.map(n=>status?.registryVersions?.[n]).find(Boolean);
  const current=(id && status?.installedVersions?.[id]) || registry ||
    (app.id==='krisgfx9.WirelessDeviceBatteryMonitor'?status?.batteryHubVersion:undefined);
  const next=id && status?.availableVersions?.[id];
  return {current,next,launch};
}
