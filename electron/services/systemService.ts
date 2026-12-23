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
  biosVersion: string;
  biosDate: string;
  displaySummary: string;
  networkAdapter: string;
  coolingDevices: string[];
}

export interface ConnectedPeripherals {
  monitors: string[];
  keyboards: string[];
  mice: string[];
  gamepads: string[];
  audioDevices: string[];
  networkInfo: {
    adapter: string;
    gateway: string;
    wifiSsid: string;
  };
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
  peripherals?: ConnectedPeripherals;
}

const PERIPHERALS_TTL_MS = 10_000;
let peripheralsCache: { data: ConnectedPeripherals; expiresAt: number } | null = null;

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

function normalizeMotherboardBrand(manufacturer: string, product: string): string {
  let brand = (manufacturer || '').trim();
  const brandRules: Array<[RegExp, string]> = [
    [/^Micro-Star International.*$/i, 'MSI'],
    [/^ASUSTeK.*$/i, 'ASUS'],
    [/^Gigabyte Technology.*$/i, 'Gigabyte'],
    [/^ASRock.*$/i, 'ASRock'],
    [/^Hewlett-Packard$/i, 'HP'],
    [/^Dell Inc\.?$/i, 'Dell'],
    [/^LENOVO$/i, 'Lenovo'],
  ];
  for (const [pattern, normalized] of brandRules) {
    if (pattern.test(brand)) {
      brand = normalized;
      break;
    }
  }
  const cleanProduct = (product || '').trim().replace(/\s*\([^)]*\)\s*$/, '').trim();
  return [brand, cleanProduct].filter(Boolean).join(' ').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

async function getStaticInfo() {
  if (staticInfoCache) return staticInfoCache;
  const script = `
    $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    $gpuObj = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -First 1
    $gpu = if ($gpuObj) { $gpuObj.Name } else { $null }
    $displaySummary = if ($gpuObj -and $gpuObj.CurrentHorizontalResolution -and $gpuObj.CurrentVerticalResolution) {
      if ($gpuObj.CurrentRefreshRate -and $gpuObj.CurrentRefreshRate -gt 0) {
        "$($gpuObj.CurrentHorizontalResolution)×$($gpuObj.CurrentVerticalResolution) @ $($gpuObj.CurrentRefreshRate) Hz"
      } else {
        "$($gpuObj.CurrentHorizontalResolution)×$($gpuObj.CurrentVerticalResolution)"
      }
    } else { '' }
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $bb = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue | Select-Object -First 1
    $mbManufacturer = if ($bb -and $bb.Manufacturer) { $bb.Manufacturer.Trim() } else { '' }
    $mbProduct = if ($bb -and $bb.Product) { $bb.Product.Trim() } else { '' }
    $bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue | Select-Object -First 1
    $biosVersion = if ($bios -and $bios.SMBIOSBIOSVersion) { $bios.SMBIOSBIOSVersion.Trim() } else { '' }
    $biosDate = if ($bios -and $bios.ReleaseDate) { try { $bios.ReleaseDate.ToString('yyyy-MM-dd') } catch { '' } } else { '' }
    $net = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue | Select-Object -First 1
    $networkAdapter = if ($net -and $net.Description) { $net.Description.Trim() } else { '' }
    $coolingPattern = 'NZXT|Kraken|Corsair|H100|H115|H150|Commander|CoreLiquid|Ryujin|Ryuo|Galahad|L-Connect|DeepCool|Arctic|Asetek|Cooler Master|Thermaltake|Hydro'
    $coolingDevices = @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -and $_.Name -match $coolingPattern } |
      ForEach-Object { $_.Name.Trim() } |
      Select-Object -Unique)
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
      mbManufacturer = $mbManufacturer
      mbProduct = $mbProduct
      biosVersion = $biosVersion
      biosDate = $biosDate
      displaySummary = $displaySummary
      networkAdapter = $networkAdapter
      coolingDevices = $coolingDevices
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
    mbManufacturer?: string;
    mbProduct?: string;
    biosVersion?: string;
    biosDate?: string;
    displaySummary?: string;
    networkAdapter?: string;
    coolingDevices?: string[] | string | null;
    ramSticks?: RamStickInfo[] | RamStickInfo | null;
    storageModels?: StorageModelInfo[] | StorageModelInfo | null;
  }>(res.stdout, {
    osName: `Windows ${os.release()}`,
    osBuild: '',
    gpuName: 'Bilinmiyor',
    isAdmin: false,
    mbManufacturer: '',
    mbProduct: '',
    biosVersion: '',
    biosDate: '',
    displaySummary: '',
    networkAdapter: '',
    coolingDevices: [],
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
  const coolingDevices = Array.isArray(raw.coolingDevices)
    ? raw.coolingDevices.filter(Boolean)
    : raw.coolingDevices
      ? [raw.coolingDevices]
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
      motherboard: normalizeMotherboardBrand(raw.mbManufacturer || '', raw.mbProduct || ''),
      ramSummary: summaryParts.join(' · '),
      ramSticks,
      storageModels,
      biosVersion: raw.biosVersion || '',
      biosDate: raw.biosDate || '',
      displaySummary: raw.displaySummary || '',
      networkAdapter: raw.networkAdapter || '',
      coolingDevices,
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

const GENERIC_PERIPHERAL_NOISE = [
  /^HID uyumlu/i,
  /^HID-compliant/i,
  /^USB Giriş Aygıtı/i,
  /^USB Input Device/i,
  /^Generic /i,
  /^Microsoft Akış/i,
  /^NVIDIA Virtual Audio/i,
  /^NVIDIA High Definition/i,
  /^SteelSeries Sonar Virtual/i,
];

const GAMEPAD_MATCH = /Xbox|DualSense|DualShock|Gamepad|Controller|8BitDo|Joystick|PlayStation/i;
const GAMEPAD_EXCLUDE = /Host Controller|Ethernet Controller|Storage Controller|SMBus|DRAM|LPC|PCI|Memory|Audio|SPI|flash|RAID|AHCI|SATA|NVMe|Virtual Gamepad Emulation/i;

function normalizeStringList(value: string[] | string | null | undefined): string[] {
  const arr = Array.isArray(value) ? value : value ? [value] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (GENERIC_PERIPHERAL_NOISE.some((re) => re.test(trimmed))) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

async function getPeripherals(): Promise<ConnectedPeripherals> {
  const now = Date.now();
  if (peripheralsCache && peripheralsCache.expiresAt > now) {
    return peripheralsCache.data;
  }

  const script = `
    $monitors = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue | ForEach-Object {
      if ($_.UserFriendlyName) {
        $name = ($_.UserFriendlyName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join ''
        if ($name) { $name.Trim() }
      }
    } | Where-Object { $_ } | Select-Object -Unique)

    $pnp = @(Get-CimInstance Win32_PnPEntity -Filter "Status='OK'" -ErrorAction SilentlyContinue | Where-Object { $_.Name })
    $keyboards = @($pnp | Where-Object { $_.PNPClass -eq 'Keyboard' } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $mice = @($pnp | Where-Object { $_.PNPClass -eq 'Mouse' } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $audioDevices = @($pnp | Where-Object { $_.PNPClass -in @('AudioEndpoint', 'MEDIA') } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $gamepadCandidates = @($pnp | ForEach-Object { $_.Name.Trim() } | Where-Object { $_ -match 'Xbox|DualSense|DualShock|Gamepad|Controller|8BitDo|Joystick|PlayStation' } | Select-Object -Unique)

    $net = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue | Where-Object { $_.DefaultIPGateway } | Select-Object -First 1
    if (-not $net) {
      $net = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue | Select-Object -First 1
    }
    $adapter = if ($net -and $net.Description) { $net.Description.Trim() } else { '' }
    $gateway = if ($net -and $net.DefaultIPGateway -and $net.DefaultIPGateway.Count -gt 0) { [string]$net.DefaultIPGateway[0] } else { '' }

    $wifiSsid = ''
    try {
      $wlan = netsh wlan show interfaces 2>$null
      if ($wlan) {
        $m = $wlan | Select-String '^\\s*SSID\\s*:\\s*(.+)$' | Select-Object -First 1
        if ($m) { $wifiSsid = $m.Matches[0].Groups[1].Value.Trim() }
      }
    } catch {}

    [PSCustomObject]@{
      monitors = $monitors
      keyboards = $keyboards
      mice = $mice
      gamepadCandidates = $gamepadCandidates
      audioDevices = $audioDevices
      networkInfo = [PSCustomObject]@{
        adapter = $adapter
        gateway = $gateway
        wifiSsid = $wifiSsid
      }
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const raw = parsePsJson<{
    monitors?: string[] | string | null;
    keyboards?: string[] | string | null;
    mice?: string[] | string | null;
    gamepadCandidates?: string[] | string | null;
    audioDevices?: string[] | string | null;
    networkInfo?: {
      adapter?: string;
      gateway?: string;
      wifiSsid?: string;
    };
  }>(res.stdout, {});

  const monitors = (Array.isArray(raw.monitors) ? raw.monitors : raw.monitors ? [raw.monitors] : [])
    .map((m) => (typeof m === 'string' ? m.trim() : ''))
    .filter(Boolean);
  const keyboards = normalizeStringList(raw.keyboards);
  const mice = normalizeStringList(raw.mice);
  const audioDevices = normalizeStringList(raw.audioDevices);
  const gamepads = normalizeStringList(raw.gamepadCandidates).filter(
    (name) => GAMEPAD_MATCH.test(name) && !GAMEPAD_EXCLUDE.test(name)
  );

  const data: ConnectedPeripherals = {
    monitors,
    keyboards: keyboards.length > 0 ? keyboards : ['Standart Klavye'],
    mice: mice.length > 0 ? mice : ['Standart Fare'],
    gamepads,
    audioDevices,
    networkInfo: {
      adapter: (raw.networkInfo?.adapter || '').trim(),
      gateway: (raw.networkInfo?.gateway || '').trim(),
      wifiSsid: (raw.networkInfo?.wifiSsid || '').trim(),
    },
  };

  peripheralsCache = { data, expiresAt: Date.now() + PERIPHERALS_TTL_MS };
  return data;
}

export async function getSystemTelemetry(): Promise<SystemTelemetry> {
  const [cpuUsagePercent, staticInfo, disks, peripherals] = await Promise.all([
    sampleCpuUsage(),
    getStaticInfo(),
    getDisks(),
    getPeripherals(),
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
    peripherals,
  };
}

export async function isRunningAsAdmin(): Promise<boolean> {
  const info = await getStaticInfo();
  return info.isAdmin;
}
