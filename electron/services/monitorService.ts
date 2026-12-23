import fs from 'fs';
import os from 'os';
import path from 'path';
import { getDiskHealthList } from './diskHealthService';
import { parsePsJson, runCommand, runPowerShell } from './psRunner';

export interface GpuSensorInfo {
  name: string;
  tempC: number;
  fanPercent: number;
  powerWatts: number;
  clockCoreMhz: number;
  clockMemMhz: number;
  utilPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
}

export interface DiskSensorEntry {
  model: string;
  driveLetters: string;
  tempC: number | null;
  healthPercent: number | null;
  healthStatus: 'good' | 'caution' | 'bad' | 'unknown';
}

export interface SensorSnapshot {
  timestamp: string;
  cpuModel: string;
  cpuCores: number;
  cpuUsagePercent: number;
  cpuClockMhz: number;
  cpuTempC: number | null;
  ramTotalBytes: number;
  ramUsedBytes: number;
  ramFreeBytes: number;
  ramStandbyBytes: number;
  ramUsedPercent: number;
  uptimeSeconds: number;
  gpu: GpuSensorInfo | null;
  disks: DiskSensorEntry[];
}

export interface ProcessEntry {
  pid: number;
  name: string;
  memoryBytes: number;
  cpuSeconds: number;
  exePath: string;
  description: string;
}

export interface RamCleanResult {
  success: boolean;
  beforeUsedBytes: number;
  afterUsedBytes: number;
  freedBytes: number;
  trimmedProcesses: number;
  error?: string;
}

let lastCpuTimes: { idle: number; total: number } | null = null;
let cachedDiskSensors: { at: number; data: DiskSensorEntry[] } = { at: 0, data: [] };

function sampleCpuUsagePercent(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  if (!lastCpuTimes) {
    lastCpuTimes = { idle, total };
    return 0;
  }
  const idleDiff = idle - lastCpuTimes.idle;
  const totalDiff = total - lastCpuTimes.total;
  lastCpuTimes = { idle, total };
  if (totalDiff <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((1 - idleDiff / totalDiff) * 100)));
}

async function getGpuSensor(): Promise<GpuSensorInfo | null> {
  try {
    const res = await runCommand(
      'nvidia-smi',
      [
        '--query-gpu=name,temperature.gpu,fan.speed,power.draw,clocks.gr,clocks.mem,utilization.gpu,memory.used,memory.total',
        '--format=csv,noheader,nounits',
      ],
      { timeoutMs: 4000 }
    );
    if (res.code !== 0 || !res.stdout.trim()) return null;
    const firstLine = res.stdout.trim().split(/\r?\n/)[0];
    const parts = firstLine.split(',').map((s) => s.trim());
    if (parts.length < 9) return null;
    return {
      name: parts[0],
      tempC: Math.round((parseFloat(parts[1]) || 0) * 10) / 10,
      fanPercent: Math.round(parseFloat(parts[2]) || 0),
      powerWatts: Math.round((parseFloat(parts[3]) || 0) * 10) / 10,
      clockCoreMhz: Math.round(parseFloat(parts[4]) || 0),
      clockMemMhz: Math.round(parseFloat(parts[5]) || 0),
      utilPercent: Math.round(parseFloat(parts[6]) || 0),
      vramUsedMb: Math.round(parseFloat(parts[7]) || 0),
      vramTotalMb: Math.round(parseFloat(parts[8]) || 0),
    };
  } catch {
    return null;
  }
}

async function getCachedDiskSensors(): Promise<DiskSensorEntry[]> {
  const now = Date.now();
  if (cachedDiskSensors.data.length > 0 && now - cachedDiskSensors.at < 15000) {
    return cachedDiskSensors.data;
  }
  try {
    const list = await getDiskHealthList();
    const mapped: DiskSensorEntry[] = list.map((d) => ({
      model: d.model,
      driveLetters: d.driveLetters,
      tempC: d.temperatureC,
      healthPercent: d.healthPercent,
      healthStatus: d.healthStatus,
    }));
    cachedDiskSensors = { at: now, data: mapped };
    return mapped;
  } catch {
    return cachedDiskSensors.data;
  }
}

export async function getSensorSnapshot(): Promise<SensorSnapshot> {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'CPU';
  const cpuCores = cpus.length;
  const fallbackClock = cpus[0]?.speed || 0;
  const cpuUsagePercent = sampleCpuUsagePercent();

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const ramUsedPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $clock = (Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty CurrentClockSpeed)
    $perfMem = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory | Select-Object -First 1
    $standby = 0
    if ($perfMem) {
      $standby = [int64]$perfMem.StandbyCacheNormalPriorityBytes + [int64]$perfMem.StandbyCacheCoreBytes + [int64]$perfMem.ModifiedPageListBytes
    }
    $tempC = $null
    $tz = Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
    if ($tz -and $tz.CurrentTemperature -gt 2732) {
      $tempC = [math]::Round(($tz.CurrentTemperature / 10.0) - 273.15, 1)
    }
    [PSCustomObject]@{
      cpuClockMhz = if ($clock) { [int]$clock } else { 0 }
      ramStandbyBytes = [int64]$standby
      cpuTempC = $tempC
    } | ConvertTo-Json -Compress
  `;

  const [psRes, gpu, disks] = await Promise.all([
    runPowerShell(psScript, { timeoutMs: 8000 }),
    getGpuSensor(),
    getCachedDiskSensors(),
  ]);

  const parsed = parsePsJson<{
    cpuClockMhz?: number;
    ramStandbyBytes?: number;
    cpuTempC?: number | null;
  }>(psRes.stdout, {});

  return {
    timestamp: new Date().toISOString(),
    cpuModel,
    cpuCores,
    cpuUsagePercent,
    cpuClockMhz: Number(parsed.cpuClockMhz) || fallbackClock,
    cpuTempC: typeof parsed.cpuTempC === 'number' && parsed.cpuTempC > 0 && parsed.cpuTempC < 130 ? parsed.cpuTempC : null,
    ramTotalBytes: totalMem,
    ramUsedBytes: usedMem,
    ramFreeBytes: freeMem,
    ramStandbyBytes: Number(parsed.ramStandbyBytes) || 0,
    ramUsedPercent,
    uptimeSeconds: Math.round(os.uptime()),
    gpu,
    disks,
  };
}

export async function getProcessList(): Promise<ProcessEntry[]> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $list = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 80 | ForEach-Object {
      $p = ''
      $desc = ''
      try { $p = $_.Path } catch {}
      try { $desc = $_.Description } catch {}
      [PSCustomObject]@{
        pid = [int]$_.Id
        name = [string]$_.ProcessName
        memoryBytes = [int64]$_.WorkingSet64
        cpuSeconds = if ($null -ne $_.CPU) { [math]::Round([double]$_.CPU, 1) } else { 0 }
        exePath = if ($p) { [string]$p } else { '' }
        description = if ($desc) { [string]$desc } else { '' }
      }
    }
    @($list) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<ProcessEntry[] | ProcessEntry | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return arr.filter((p) => p && typeof p.pid === 'number');
}

export async function killProcess(pid: number): Promise<{ success: boolean; error?: string }> {
  const n = Math.floor(Number(pid));
  if (!Number.isFinite(n) || n <= 4) {
    return { success: false, error: 'Geçersiz veya kritik sistem işlem kimliği (PID).' };
  }
  const script = `
    try {
      Stop-Process -Id ${n} -Force -ErrorAction Stop
      Write-Output 'OK'
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 8000 });
  if (res.stdout.includes('OK')) return { success: true };
  const errMatch = res.stdout.match(/ERR:(.+)/);
  return { success: false, error: errMatch ? errMatch[1].trim() : res.stderr || 'İşlem sonlandırılamadı.' };
}

export async function cleanStandbyMemory(): Promise<RamCleanResult> {
  const beforeUsedBytes = Math.max(0, os.totalmem() - os.freemem());
  const tmpFile = path.join(os.tmpdir(), `smp-ramclean-${Date.now()}.ps1`);
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SmpMemCleaner {
  [DllImport("psapi.dll")]
  public static extern bool EmptyWorkingSet(IntPtr hProcess);
}
'@
$skip = @('System','Idle','Registry','smss','csrss','wininit','services','lsass','winlogon','dwm','fontdrvhost','Memory Compression')
$trimmed = 0
Get-Process | ForEach-Object {
  if ($skip -contains $_.ProcessName -or $_.Id -le 4) { return }
  try {
    if ($_.Handle -ne [IntPtr]::Zero) {
      if ([SmpMemCleaner]::EmptyWorkingSet($_.Handle)) {
        $trimmed++
      }
    }
  } catch {}
}
[System.GC]::Collect()
Write-Output "TRIMMED:$trimmed"
`;

  try {
    fs.writeFileSync(tmpFile, script, 'utf8');
    const res = await runPowerShell(`& '${tmpFile.replace(/'/g, "''")}'`, { timeoutMs: 20000 });
    await new Promise((r) => setTimeout(r, 400));
    const afterUsedBytes = Math.max(0, os.totalmem() - os.freemem());
    const freedBytes = Math.max(0, beforeUsedBytes - afterUsedBytes);
    const match = res.stdout.match(/TRIMMED:(\d+)/);
    return {
      success: true,
      beforeUsedBytes,
      afterUsedBytes,
      freedBytes,
      trimmedProcesses: match ? parseInt(match[1], 10) : 0,
    };
  } catch (err) {
    return {
      success: false,
      beforeUsedBytes,
      afterUsedBytes: beforeUsedBytes,
      freedBytes: 0,
      trimmedProcesses: 0,
      error: (err as Error).message,
    };
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {}
  }
}
