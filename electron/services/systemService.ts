import os from 'os';
import { parsePsJson, runPowerShell } from './psRunner';

export interface DiskInfo {
  drive: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  isRemovable: boolean;
}

export interface RamStickInfo {
  manufacturer: string;
  capacityBytes: number;
  speedMhz: number;
  ddrType: string;
  slot: string;
  partNumber: string;
}

export interface StorageModelInfo {
  model: string;
  sizeBytes: number;
  interfaceType: string;
}

export interface HardwareSpecs {
  motherboard: string;
  ramSummary: string;
  ramSticks: RamStickInfo[];
  storageModels: StorageModelInfo[];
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
  hardware: HardwareSpecs;
}

let staticInfoCache: {
  osName: string;
  osBuild: string;
  gpuName: string;
  isAdmin: boolean;
  hardware: HardwareSpecs;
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
    $bb = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1
    $mb = if ($bb) { ("$($bb.Manufacturer) $($bb.Product)").Trim() } else { '' }
    $memItems = @(Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue)
    $sticks = @($memItems | ForEach-Object {
      $ddr = switch ([int]$_.SMBIOSMemoryType) {
        24 { 'DDR3' }
        26 { 'DDR4' }
        34 { 'DDR5' }
        default { '' }
      }
      $spd = if ($_.ConfiguredClockSpeed -and $_.ConfiguredClockSpeed -gt 0) { [int]$_.ConfiguredClockSpeed } elseif ($_.Speed) { [int]$_.Speed } else { 0 }
      [PSCustomObject]@{
        manufacturer = if ($_.Manufacturer) { $_.Manufacturer.Trim() } else { '' }
        capacityBytes = [double]$_.Capacity
        speedMhz = $spd
        ddrType = $ddr
        slot = if ($_.DeviceLocator) { $_.DeviceLocator.Trim() } else { '' }
        partNumber = if ($_.PartNumber) { $_.PartNumber.Trim() } else { '' }
      }
    })
    $disksModels = @(Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue | ForEach-Object {
      [PSCustomObject]@{
        model = if ($_.Model) { $_.Model.Trim() } else { '' }
        sizeBytes = [double]$_.Size
        interfaceType = if ($_.InterfaceType) { $_.InterfaceType.Trim() } else { '' }
      }
    })
    [PSCustomObject]@{
      osName = if ($os) { $os.Caption } else { 'Windows' }
      osBuild = if ($os) { $os.BuildNumber } else { '' }
      gpuName = if ($gpu) { $gpu } else { 'Bilinmiyor' }
      isAdmin = [bool]$admin
      motherboard = $mb
      ramSticks = $sticks
      storageModels = $disksModels
    } | ConvertTo-Json -Depth 4 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const raw = parsePsJson<{
    osName: string;
    osBuild: string;
    gpuName: string;
    isAdmin: boolean;
    motherboard?: string;
    ramSticks?: RamStickInfo[] | RamStickInfo | null;
    storageModels?: StorageModelInfo[] | StorageModelInfo | null;
  }>(res.stdout, {
    osName: `Windows ${os.release()}`,
    osBuild: '',
    gpuName: 'Bilinmiyor',
    isAdmin: false,
    motherboard: '',
    ramSticks: [],
    storageModels: [],
  });

  const ramSticks = Array.isArray(raw.ramSticks)
    ? raw.ramSticks
    : raw.ramSticks
      ? [raw.ramSticks]
      : [];
  const storageModels = Array.isArray(raw.storageModels)
    ? raw.storageModels
    : raw.storageModels
      ? [raw.storageModels]
      : [];

  let channelLabel = '';
  if (ramSticks.length === 1) {
    channelLabel = 'Single Channel';
  } else if (ramSticks.length >= 2) {
    channelLabel = ramSticks.length % 2 === 0 ? 'Dual Channel' : 'Multi Channel';
  }
  const ddrType = ramSticks.find((s) => s.ddrType)?.ddrType || '';
  const maxSpeed = ramSticks.reduce((m, s) => (s.speedMhz > m ? s.speedMhz : m), 0);
  const ramTotalGb = Math.round(
    ramSticks.reduce((sum, s) => sum + (Number(s.capacityBytes) || 0), 0) / (1024 * 1024 * 1024)
  );
  const summaryParts = [
    ramTotalGb > 0 ? `${ramTotalGb} GB` : '',
    ddrType,
    maxSpeed > 0 ? `${maxSpeed} MHz` : '',
    channelLabel,
  ].filter(Boolean);

  staticInfoCache = {
    osName: raw.osName,
    osBuild: raw.osBuild,
    gpuName: raw.gpuName,
    isAdmin: raw.isAdmin,
    hardware: {
      motherboard: raw.motherboard || '',
      ramSummary: summaryParts.join(' · '),
      ramSticks,
      storageModels,
    },
  };
  return staticInfoCache;
}

async function getDisks(): Promise<DiskInfo[]> {
  const script = `
    $drives = Get-CimInstance Win32_LogicalDisk -Filter "(DriveType=2 OR DriveType=3)" -ErrorAction SilentlyContinue | ForEach-Object {
      $total = [double]$_.Size
      $free = [double]$_.FreeSpace
      $used = $total - $free
      $isRem = [bool]($_.DriveType -eq 2)
      [PSCustomObject]@{
        drive = $_.DeviceID
        label = if ($_.VolumeName) { $_.VolumeName } elseif ($isRem) { 'Çıkarılabilir Disk' } else { 'Yerel Disk' }
        totalBytes = $total
        freeBytes = $free
        usedBytes = $used
        usedPercent = if ($total -gt 0) { [math]::Round(($used / $total) * 100, 1) } else { 0 }
        isRemovable = $isRem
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
    hardware: staticInfo.hardware,
  };
}

export async function isRunningAsAdmin(): Promise<boolean> {
  const info = await getStaticInfo();
  return info.isAdmin;
}
