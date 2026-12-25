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
  powerLimitWatts: number;
  powerMaxLimitWatts: number;
  clockCoreMhz: number;
  clockMemMhz: number;
  utilPercent: number;
  memUtilPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  pState: string;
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
  cpuPhysicalCores: number;
  cpuLogicalCores: number;
  cpuUsagePercent: number;
  cpuBaseClockMhz: number;
  cpuClockMhz: number;
  cpuPowerWatts: number;
  cpuMaxTdpWatts: number;
  cpuPowerEstimated: boolean;
  cpuTempC: number | null;
  cpuTempSource: 'sensor' | 'acpi' | 'none';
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
  trustLevel?: 'system' | 'signed' | 'unknown' | 'suspicious';
  publisher?: string;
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

function estimateCpuTdpWatts(cpuModel: string): number {
  const m = (cpuModel || '').toUpperCase();
  if (/I9-.*K|14900K|13900K|12900K|I7-.*K|14700K|13700K/.test(m)) return 253;
  if (/I5-.*K|14600K|13600K|12600K/.test(m)) return 181;
  if (/RYZEN 9.*X/.test(m)) return 170;
  if (/RYZEN 7.*X3D|RYZEN 7.*X/.test(m)) return 120;
  if (/RYZEN 5.*X/.test(m)) return 105;
  if (/\b\d+[A-Z]*HX\b|\b\d+[A-Z]*H\b/.test(m)) return 65;
  if (/\b\d+[A-Z]*P\b|\b\d+[A-Z]*U\b/.test(m)) return 28;
  return 95;
}

async function getGpuSensor(): Promise<GpuSensorInfo | null> {
  try {
    const res = await runCommand(
      'nvidia-smi',
      [
        '--query-gpu=name,temperature.gpu,fan.speed,power.draw,power.limit,power.max_limit,clocks.gr,clocks.mem,utilization.gpu,utilization.memory,memory.used,memory.total,pstate',
        '--format=csv,noheader,nounits',
      ],
      { timeoutMs: 4000 }
    );
    if (res.code !== 0 || !res.stdout.trim()) return null;
    const firstLine = res.stdout.trim().split(/\r?\n/)[0];
    const parts = firstLine.split(',').map((s) => s.trim());
    if (parts.length < 13) return null;
    return {
      name: parts[0],
      tempC: Math.round((parseFloat(parts[1]) || 0) * 10) / 10,
      fanPercent: Math.round(parseFloat(parts[2]) || 0),
      powerWatts: Math.round((parseFloat(parts[3]) || 0) * 10) / 10,
      powerLimitWatts: Math.round((parseFloat(parts[4]) || 0) * 10) / 10,
      powerMaxLimitWatts: Math.round((parseFloat(parts[5]) || 0) * 10) / 10,
      clockCoreMhz: Math.round(parseFloat(parts[6]) || 0),
      clockMemMhz: Math.round(parseFloat(parts[7]) || 0),
      utilPercent: Math.round(parseFloat(parts[8]) || 0),
      memUtilPercent: Math.round(parseFloat(parts[9]) || 0),
      vramUsedMb: Math.round(parseFloat(parts[10]) || 0),
      vramTotalMb: Math.round(parseFloat(parts[11]) || 0),
      pState: parts[12] || 'P0',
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
  const logicalFallback = cpus.length;
  const fallbackClock = cpus[0]?.speed || 0;
  let cpuUsagePercent = sampleCpuUsagePercent();

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const ramUsedPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed,LoadPercentage
    $perfCpu = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'" | Select-Object -First 1 PercentProcessorPerformance,PercentProcessorUtility
    $perfMem = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory | Select-Object -First 1
    $standby = 0
    if ($perfMem) {
      $standby = [int64]$perfMem.StandbyCacheNormalPriorityBytes + [int64]$perfMem.StandbyCacheCoreBytes + [int64]$perfMem.StandbyCacheReserveBytes
    }
    $hwTemp = $null
    $hwPower = $null
    $tempSrc = 'none'
    foreach ($ns in @('root\\LibreHardwareMonitor','root\\OpenHardwareMonitor')) {
      $sensors = Get-CimInstance -Namespace $ns -ClassName Sensor -ErrorAction SilentlyContinue
      if ($sensors) {
        if ($null -eq $hwTemp) {
          $t = $sensors | Where-Object { $_.SensorType -eq 'Temperature' -and ($_.Name -match 'CPU Package|Core \\(Tctl/Tdie\\)|CPU Core #1') } | Select-Object -First 1
          if ($t -and $t.Value -gt 0 -and $t.Value -lt 130) { $hwTemp = [math]::Round([double]$t.Value, 1); $tempSrc = 'sensor' }
        }
        if ($null -eq $hwPower) {
          $pw = $sensors | Where-Object { $_.SensorType -eq 'Power' -and $_.Name -match 'CPU Package|Package' } | Select-Object -First 1
          if ($pw -and $pw.Value -gt 0 -and $pw.Value -lt 500) { $hwPower = [math]::Round([double]$pw.Value, 1) }
        }
      }
    }
    if ($null -eq $hwTemp) {
      $tz = Get-CimInstance -Namespace root\\wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
      if ($tz -and $tz.CurrentTemperature -gt 2732) {
        $hwTemp = [math]::Round(($tz.CurrentTemperature / 10.0) - 273.15, 1)
        $tempSrc = 'acpi'
      }
    }
    [PSCustomObject]@{
      cpuPhysicalCores = if ($cpu.NumberOfCores) { [int]$cpu.NumberOfCores } else { 0 }
      cpuLogicalCores = if ($cpu.NumberOfLogicalProcessors) { [int]$cpu.NumberOfLogicalProcessors } else { 0 }
      cpuBaseClockMhz = if ($cpu.MaxClockSpeed) { [int]$cpu.MaxClockSpeed } else { 0 }
      cpuLoadPct = if ($null -ne $cpu.LoadPercentage) { [int]$cpu.LoadPercentage } else { -1 }
      perfPct = if ($perfCpu.PercentProcessorPerformance) { [double]$perfCpu.PercentProcessorPerformance } else { 0 }
      perfUtil = if ($null -ne $perfCpu.PercentProcessorUtility) { [double]$perfCpu.PercentProcessorUtility } else { -1 }
      ramStandbyBytes = [int64]$standby
      cpuTempC = $hwTemp
      cpuTempSource = $tempSrc
      cpuPowerWatts = $hwPower
    } | ConvertTo-Json -Compress
  `;

  const [psRes, gpu, disks] = await Promise.all([
    runPowerShell(psScript, { timeoutMs: 8000 }),
    getGpuSensor(),
    getCachedDiskSensors(),
  ]);

  const parsed = parsePsJson<{
    cpuPhysicalCores?: number;
    cpuLogicalCores?: number;
    cpuBaseClockMhz?: number;
    cpuLoadPct?: number;
    perfPct?: number;
    perfUtil?: number;
    ramStandbyBytes?: number;
    cpuTempC?: number | null;
    cpuTempSource?: 'sensor' | 'acpi' | 'none';
    cpuPowerWatts?: number | null;
  }>(psRes.stdout, {});

  const cpuPhysicalCores = Number(parsed.cpuPhysicalCores) || Math.max(1, Math.floor(logicalFallback / 2));
  const cpuLogicalCores = Number(parsed.cpuLogicalCores) || logicalFallback;
  const cpuBaseClockMhz = Number(parsed.cpuBaseClockMhz) || fallbackClock;
  const perfPct = Number(parsed.perfPct) || 0;
  const cpuClockMhz =
    perfPct > 10 ? Math.round(cpuBaseClockMhz * (perfPct / 100)) : cpuBaseClockMhz;

  if (cpuUsagePercent === 0 && typeof parsed.cpuLoadPct === 'number' && parsed.cpuLoadPct > 0) {
    cpuUsagePercent = Math.min(100, Math.round(parsed.cpuLoadPct));
  }

  const cpuMaxTdpWatts = estimateCpuTdpWatts(cpuModel);
  const hasRealPower = typeof parsed.cpuPowerWatts === 'number' && parsed.cpuPowerWatts > 0;
  let cpuPowerWatts: number;
  if (hasRealPower) {
    cpuPowerWatts = Number(parsed.cpuPowerWatts!.toFixed(1));
  } else {
    const idleFloor = Math.max(8, Math.round(cpuMaxTdpWatts * 0.08));
    const turboRatio = cpuBaseClockMhz > 0 ? Math.min(1.6, Math.max(0.6, cpuClockMhz / cpuBaseClockMhz)) : 1;
    const loadFactor = Math.max(0, Math.min(1, cpuUsagePercent / 100));
    cpuPowerWatts = Math.min(
      cpuMaxTdpWatts,
      Number((idleFloor + (cpuMaxTdpWatts - idleFloor) * Math.pow(loadFactor, 0.85) * (0.6 + 0.4 * turboRatio)).toFixed(1))
    );
  }

  const rawTemp = parsed.cpuTempC;
  const validTemp = typeof rawTemp === 'number' && rawTemp > 0 && rawTemp < 130 ? rawTemp : null;

  return {
    timestamp: new Date().toISOString(),
    cpuModel,
    cpuCores: cpuLogicalCores,
    cpuPhysicalCores,
    cpuLogicalCores,
    cpuUsagePercent,
    cpuBaseClockMhz,
    cpuClockMhz,
    cpuPowerWatts,
    cpuMaxTdpWatts,
    cpuPowerEstimated: !hasRealPower,
    cpuTempC: validTemp,
    cpuTempSource: validTemp !== null ? (parsed.cpuTempSource || 'acpi') : 'none',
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
    $sigCache = @{}
    $list = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 80 | ForEach-Object {
      $p = ''
      $desc = ''
      try { $p = $_.Path } catch {}
      try { $desc = $_.Description } catch {}
      $trust = 'unknown'
      $pub = ''
      if (-not $p -and ($_.Id -le 4 -or $_.ProcessName -in @('System','Idle','Registry','Memory Compression','smss','csrss','wininit','services','lsass','svchost','dwm'))) {
        $trust = 'system'
        $pub = 'Microsoft Windows'
      } elseif ($p) {
        $key = $p.ToLower()
        if ($sigCache.ContainsKey($key)) {
          $trust = $sigCache[$key].trust
          $pub = $sigCache[$key].pub
        } else {
          $isWinDir = $key.StartsWith('c:\\windows\\')
          try {
            $sig = Get-AuthenticodeSignature -LiteralPath $p -ErrorAction Stop
            if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate) {
              $subj = [string]$sig.SignerCertificate.Subject
              if ($subj -match 'CN=([^,]+)') { $pub = $Matches[1].Trim('"') }
              if ($isWinDir -or $pub -match 'Microsoft') { $trust = 'system' } else { $trust = 'signed' }
            } else {
              if ($isWinDir) { $trust = 'system'; $pub = 'Windows' }
              elseif ($key -match '\\\\temp\\\\|\\\\appdata\\\\local\\\\temp\\\\|\\\\downloads\\\\') { $trust = 'suspicious' }
              else { $trust = 'unknown' }
            }
          } catch {
            if ($isWinDir) { $trust = 'system'; $pub = 'Windows' } else { $trust = 'unknown' }
          }
          $sigCache[$key] = @{ trust = $trust; pub = $pub }
        }
      }
      [PSCustomObject]@{
        pid = [int]$_.Id
        name = [string]$_.ProcessName
        memoryBytes = [int64]$_.WorkingSet64
        cpuSeconds = if ($null -ne $_.CPU) { [math]::Round([double]$_.CPU, 1) } else { 0 }
        exePath = if ($p) { [string]$p } else { '' }
        description = if ($desc) { [string]$desc } else { '' }
        trustLevel = $trust
        publisher = $pub
      }
    }
    @($list) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 18000 });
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
Get-Process | Where-Object { $_.WorkingSet64 -gt 5MB } | ForEach-Object {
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
