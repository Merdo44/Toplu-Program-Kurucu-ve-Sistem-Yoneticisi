import os from 'os';
import { parsePsJson, runPowerShell } from './psRunner';

export interface DiskInfo {
  drive: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
}

export interface SystemTelemetry {
  hostname: string;
  osName: string;
  osBuild: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  cpuUsagePercent: number;
  gpuName: string;
  ramTotalBytes: number;
  ramUsedBytes: number;
  ramFreeBytes: number;
  ramUsedPercent: number;
  uptimeSeconds: number;
  isAdmin: boolean;
  disks: DiskInfo[];
}

let staticInfoCache: {
  osName: string;
  osBuild: string;
  gpuName: string;
  isAdmin: boolean;
} | null = null;

function sampleCpuUsage(): Promise<number> {
  const start = os.cpus().map((c) => ({ ...c.times }));
  return new Promise((resolve) => {
    setTimeout(() => {
      const end = os.cpus();
      let idleDiff = 0;
      let totalDiff = 0;
      for (let i = 0; i < end.length; i++) {
        const s = start[i];
        const e = end[i].times;
        const idle = e.idle - s.idle;
        const total =
          e.user - s.user + (e.nice - s.nice) + (e.sys - s.sys) + (e.irq - s.irq) + idle;
        idleDiff += idle;
        totalDiff += total;
      }
      if (totalDiff <= 0) return resolve(0);
      resolve(Math.min(100, Math.max(0, Math.round(((totalDiff - idleDiff) / totalDiff) * 100))));
    }, 180);
  });
}

async function getStaticInfo() {
  if (staticInfoCache) return staticInfoCache;
  const script = `
    $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    $gpu = (Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -First 1).Name
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    [PSCustomObject]@{
      osName = if ($os) { $os.Caption } else { 'Windows' }
      osBuild = if ($os) { $os.BuildNumber } else { '' }
      gpuName = if ($gpu) { $gpu } else { 'Bilinmiyor' }
      isAdmin = [bool]$admin
    } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  staticInfoCache = parsePsJson(res.stdout, {
    osName: `Windows ${os.release()}`,
    osBuild: '',
    gpuName: 'Bilinmiyor',
    isAdmin: false,
  });
  return staticInfoCache;
}

async function getDisks(): Promise<DiskInfo[]> {
  const script = `
    $drives = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | ForEach-Object {
      $total = [double]$_.Size
      $free = [double]$_.FreeSpace
      $used = $total - $free
      [PSCustomObject]@{
        drive = $_.DeviceID
        label = if ($_.VolumeName) { $_.VolumeName } else { 'Yerel Disk' }
        totalBytes = $total
        freeBytes = $free
        usedBytes = $used
        usedPercent = if ($total -gt 0) { [math]::Round(($used / $total) * 100, 1) } else { 0 }
      }
    }
    @($drives) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<DiskInfo[] | DiskInfo | null>(res.stdout, []);
  return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
}

export async function getSystemTelemetry(): Promise<SystemTelemetry> {
  const [cpuUsagePercent, staticInfo, disks] = await Promise.all([
    sampleCpuUsage(),
    getStaticInfo(),
    getDisks(),
  ]);

  const ramTotalBytes = os.totalmem();
  const ramFreeBytes = os.freemem();
  const ramUsedBytes = ramTotalBytes - ramFreeBytes;
  const cpus = os.cpus();

  return {
    hostname: os.hostname(),
    osName: staticInfo.osName,
    osBuild: staticInfo.osBuild,
    arch: os.arch(),
    cpuModel: cpus[0]?.model?.trim() || 'CPU',
    cpuCores: cpus.length,
    cpuUsagePercent,
    gpuName: staticInfo.gpuName,
    ramTotalBytes,
    ramUsedBytes,
    ramFreeBytes,
    ramUsedPercent: Math.round((ramUsedBytes / Math.max(ramTotalBytes, 1)) * 100),
    uptimeSeconds: Math.floor(os.uptime()),
    isAdmin: staticInfo.isAdmin,
    disks,
  };
}

export async function isRunningAsAdmin(): Promise<boolean> {
  const info = await getStaticInfo();
  return info.isAdmin;
}
