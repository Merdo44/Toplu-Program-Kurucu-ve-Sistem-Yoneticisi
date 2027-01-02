import { execFile } from 'child_process';
import path from 'path';
import { parsePsJson, runPowerShell } from './psRunner';

// Only launch an unambiguous entry returned by Windows. No paths or arguments from IPC.
let entries = new Map<string,string>();
export async function readStartApps() {
  const result = await runPowerShell('Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress',{timeoutMs:15000});
  const rows = parsePsJson<Array<{Name:string;AppID:string}>>(result.stdout,[]);
  const next = new Map<string,string>();
  for(const {Name,AppID} of Array.isArray(rows)?rows:[]) {
    if(!Name || !AppID || /["\r\n]/.test(AppID) || /uninstall|kaldır|setup|installer/i.test(Name)) continue;
    next.set(Name,next.has(Name) && next.get(Name)!==AppID ? '' : AppID);
  }
  entries=next;
  return [...entries.keys()].filter(k=>entries.get(k));
}
export function openStartApp(name:string) {
  const id=entries.get(name);
  if(!id || !process.env.SystemRoot) return false;
  const explorer=path.join(process.env.SystemRoot,'explorer.exe');
  return new Promise<boolean>(resolve=>{
    const child=execFile(explorer,['shell:AppsFolder\\'+id],{windowsHide:true});
    child.once('error',()=>resolve(false));
    child.once('spawn',()=>resolve(true));
  });
}
