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

export interface MonitorDetail {
  name: string;
  width: number;
  height: number;
  refreshRate: number;
  isPrimary: boolean;
}

export interface ConnectedPeripherals {
  monitors: string[];
  monitorDetails?: MonitorDetail[];
  keyboards: string[];
  mice: string[];
  gamepads: string[];
  audioDevices: string[];
  networkInfo: {
    connectionType: string;
    adapter: string;
    ipAddress: string;
    subnetMask: string;
    gateway: string;
    dnsServers: string[];
    dhcpServer: string;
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

const PERIPHERALS_TTL_MS = 2_500;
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
        memoryType = $ddr
        slot = if ($_.DeviceLocator) { $_.DeviceLocator.Trim() } else { '' }
        partNumber = if ($_.PartNumber) { $_.PartNumber.Trim() } else { '' }
      }
    })
    $physDisks = @(Get-PhysicalDisk -ErrorAction SilentlyContinue)
    $disksModels = @(Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue | ForEach-Object {
      $m = if ($_.Model) { $_.Model.Trim() } else { '' }
      $iface = if ($_.InterfaceType) { $_.InterfaceType.Trim() } else { '' }
      $pd = $physDisks | Where-Object { $_.FriendlyName -and $m -and ($_.FriendlyName -eq $m -or $m -like "*$($_.FriendlyName)*") } | Select-Object -First 1
      $mediaType = if ($pd -and $pd.MediaType -and $pd.MediaType -ne 'Unspecified') { [string]$pd.MediaType } else { '' }
      $busType = if ($pd -and $pd.BusType) { [string]$pd.BusType } else { $iface }
      [PSCustomObject]@{
        model = $m
        sizeBytes = [double]$_.Size
        interfaceType = $iface
        mediaType = $mediaType
        busType = $busType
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

const MONITOR_BRAND_MAP: Record<string, string> = {
  AUS: 'ASUS',
  MSI: 'MSI',
  DEL: 'Dell',
  SAM: 'Samsung',
  GSM: 'LG',
  AOC: 'AOC',
  BNQ: 'BenQ',
  ACR: 'Acer',
  GIG: 'Gigabyte',
  LEN: 'Lenovo',
  HWP: 'HP',
  PHL: 'Philips',
  VSC: 'ViewSonic',
};

const GENERIC_PERIPHERAL_NOISE = [
  /^HID uyumlu/i,
  /^HID-uyumlu/i,
  /^HID-compliant/i,
  /^HID Klavye/i,
  /^HID Keyboard/i,
  /^USB Giriş Aygıtı/i,
  /^USB Input Device/i,
  /^USB Composite Device/i,
  /^USB Bileşik Aygıt/i,
  /^Generic /i,
  /^Microsoft Akış/i,
  /^NVIDIA Virtual Audio/i,
  /^NVIDIA High Definition/i,
  /^SteelSeries Sonar Virtual/i,
];

const BRAND_DEVICE_EXCLUDE = /Root Hub|USB Hub|Generic USB|Composite|Host Controller|Ethernet Controller|Network Controller|Storage Controller|SMBus|DRAM|LPC|PCI|Memory|SPI|flash|RAID|AHCI|SATA|NVMe|System|Virtual|Bluetooth|Wireless Receiver|Audio|Microphone|Headset|Arctis|Nova Pro|Quadcast|Sonar|RGB|LED|Lighting|AURA|Mystic Light/i;
const KEYBOARD_MODEL_MATCH = /Apex|Keyboard|Klavye|Wooting|Keychron|K70|K65|K95|Huntsman|BlackWidow|DeathStalker|G915|G815|G715|G413|G513|Alloy|Ornata|Strafe|GMMK|Ducky|Rk\d|Akko/i;
const MOUSE_MODEL_MATCH = /Mouse|Fare|Superlight|DeathAdder|Viper|Basilisk|Rival|Aerox|Prime|Model O|Model D|Pulsar|Zowie|Lamzu|Finalmouse|G502|G305|G703|G903|G Pro|Mamba|Naga|Kone|Glorious|Pulsefire|Scimitar|Harpoon|Dark Core|Nightsword|Scyrox|Sora|Ninjutso|Hitscan|Maya|OP1|Beast X|Xlite|X2|G-Wolves|VGN|VXE|MCHOSE|WLMOUSE|Zaopin|Ajazz|Darmoshark|8K Dongle|4K Dongle/i;
const GAMEPAD_MATCH = /Xbox|DualSense|DualShock|Gamepad|Controller|8BitDo|Switch Pro|Joystick|PlayStation/i;
const GAMEPAD_EXCLUDE = /Host Controller|Ethernet Controller|Network Controller|Storage Controller|SMBus|DRAM|LPC|PCI|Memory|Audio|SPI|flash|RAID|AHCI|SATA|NVMe|Virtual Gamepad Emulation|HID-compliant system controller|HID uyumlu sistem denetleyicisi/i;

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

function addUnique(target: string[], item: string): void {
  const lower = item.toLowerCase();
  if (!target.some((t) => t.toLowerCase() === lower)) {
    target.push(item);
  }
}

async function getPeripherals(): Promise<ConnectedPeripherals> {
  const now = Date.now();
  if (peripheralsCache && peripheralsCache.expiresAt > now) {
    return peripheralsCache.data;
  }

  const script = `
    $monitors = @(Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue | ForEach-Object {
      $mfr = if ($_.ManufacturerName) { (($_.ManufacturerName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join '').Trim() } else { '' }
      $name = if ($_.UserFriendlyName) { (($_.UserFriendlyName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join '').Trim() } else { '' }
      if ($name -or $mfr) {
        [PSCustomObject]@{ mfr = $mfr; name = $name }
      }
    })

    $usbBusReported = @(Get-PnpDevice -Status OK -Class Mouse,Keyboard,HIDClass -ErrorAction SilentlyContinue |
      Where-Object { $_.InstanceId -match '^USB\\\\VID_' } |
      ForEach-Object {
        $prop = Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc' -ErrorAction SilentlyContinue
        $desc = if ($prop -and $prop.Data) { ([string]$prop.Data).Trim() } else { '' }
        if ($desc) {
          [PSCustomObject]@{
            name = $desc
            pnpClass = [string]$_.Class
          }
        }
      } | Sort-Object name, pnpClass -Unique)

    $brandPattern = 'SteelSeries|Logitech|Razer|Corsair|HyperX|Wooting|Keychron|ASUS|ROG|MSI|Glorious|Pulsar|Zowie|Lamzu|Finalmouse|Redragon|Scyrox|Ninjutso|Apex|G Pro|Superlight|DeathAdder|Viper|Basilisk|K70|Huntsman|BlackWidow|Xbox|DualSense|DualShock|PlayStation|8BitDo|Switch Pro|Gamepad|Controller'
    $pnp = @(Get-CimInstance Win32_PnPEntity -Filter "Status='OK'" -ErrorAction SilentlyContinue | Where-Object { $_.Name })
    $keyboards = @($pnp | Where-Object { $_.PNPClass -eq 'Keyboard' } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $mice = @($pnp | Where-Object { $_.PNPClass -eq 'Mouse' } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $audioDevices = @($pnp | Where-Object { $_.PNPClass -in @('AudioEndpoint', 'MEDIA') } | ForEach-Object { $_.Name.Trim() } | Select-Object -Unique)
    $brandedPeripherals = @($pnp | Where-Object {
      $_.PNPClass -in @('HIDClass', 'Keyboard', 'Mouse', 'USB') -and $_.Name -match $brandPattern
    } | ForEach-Object {
      [PSCustomObject]@{
        name = $_.Name.Trim()
        pnpClass = [string]$_.PNPClass
      }
    } | Sort-Object name, pnpClass -Unique)
    $gamepadCandidates = @($pnp | ForEach-Object { $_.Name.Trim() } | Where-Object { $_ -match 'Xbox|DualSense|DualShock|Gamepad|Controller|8BitDo|Switch Pro|Joystick|PlayStation' } | Select-Object -Unique)

    $net = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue | Where-Object { $_.DefaultIPGateway } | Select-Object -First 1
    if (-not $net) {
      $net = Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction SilentlyContinue | Select-Object -First 1
    }
    $adapter = if ($net -and $net.Description) { $net.Description.Trim() } else { '' }
    $gateway = if ($net -and $net.DefaultIPGateway -and $net.DefaultIPGateway.Count -gt 0) { [string]$net.DefaultIPGateway[0] } else { '' }
    $ipAddress = ''
    $subnetMask = ''
    if ($net -and $net.IPAddress) {
      for ($i = 0; $i -lt $net.IPAddress.Count; $i++) {
        $candIp = [string]$net.IPAddress[$i]
        if ($candIp -match '^\\d{1,3}(\\.\\d{1,3}){3}$') {
          $ipAddress = $candIp
          if ($net.IPSubnet -and $i -lt $net.IPSubnet.Count) {
            $subnetMask = [string]$net.IPSubnet[$i]
          }
          break
        }
      }
    }
    $dnsServers = @()
    if ($net -and $net.DNSServerSearchOrder) {
      $dnsServers = @($net.DNSServerSearchOrder | ForEach-Object { [string]$_ } | Where-Object { $_ -and $_.Trim().Length -gt 0 } | Select-Object -Unique)
    }
    $dhcpServer = if ($net -and $net.DHCPServer) { [string]$net.DHCPServer } else { '' }

    $wifiSsid = ''
    try {
      $wlan = netsh wlan show interfaces 2>$null
      if ($wlan) {
        $m = $wlan | Select-String '^\\s*SSID\\s*:\\s*(.+)$' | Select-Object -First 1
        if ($m) { $wifiSsid = $m.Matches[0].Groups[1].Value.Trim() }
      }
    } catch {}

    $connectionType = if ($wifiSsid -or $adapter -match 'Wi-?Fi|Wireless|WLAN|802\\.11') { 'Wi-Fi' } else { 'Kablolu (Ethernet)' }

    [PSCustomObject]@{
      monitors = $monitors
      usbBusReported = $usbBusReported
      keyboards = $keyboards
      mice = $mice
      brandedPeripherals = $brandedPeripherals
      gamepadCandidates = $gamepadCandidates
      audioDevices = $audioDevices
      networkInfo = [PSCustomObject]@{
        connectionType = $connectionType
        adapter = $adapter
        ipAddress = $ipAddress
        subnetMask = $subnetMask
        gateway = $gateway
        dnsServers = $dnsServers
        dhcpServer = $dhcpServer
        wifiSsid = $wifiSsid
      }
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const raw = parsePsJson<{
    monitors?: Array<{ mfr?: string; name?: string } | string> | { mfr?: string; name?: string } | string | null;
    usbBusReported?: Array<{ name?: string; pnpClass?: string }> | { name?: string; pnpClass?: string } | null;
    keyboards?: string[] | string | null;
    mice?: string[] | string | null;
    brandedPeripherals?: Array<{ name?: string; pnpClass?: string }> | { name?: string; pnpClass?: string } | null;
    gamepadCandidates?: string[] | string | null;
    audioDevices?: string[] | string | null;
    networkInfo?: {
      connectionType?: string;
      adapter?: string;
      ipAddress?: string;
      subnetMask?: string;
      gateway?: string;
      dnsServers?: string[] | string | null;
      dhcpServer?: string;
      wifiSsid?: string;
    };
  }>(res.stdout, {});

  const rawMonitors = Array.isArray(raw.monitors) ? raw.monitors : raw.monitors ? [raw.monitors] : [];
  const monitors: string[] = [];
  for (const entry of rawMonitors) {
    if (typeof entry === 'string') {
      const t = entry.trim();
      if (t) addUnique(monitors, t);
      continue;
    }
    const rawMfr = (entry?.mfr || '').trim().toUpperCase();
    const mappedBrand = MONITOR_BRAND_MAP[rawMfr] || rawMfr;
    const modelName = (entry?.name || '').trim();
    if (!modelName) {
      if (mappedBrand) addUnique(monitors, mappedBrand);
      continue;
    }
    const full =
      mappedBrand && !modelName.toLowerCase().includes(mappedBrand.toLowerCase())
        ? `${mappedBrand} ${modelName}`
        : modelName;
    addUnique(monitors, full);
  }

  const keyboards = normalizeStringList(raw.keyboards);
  const mice = normalizeStringList(raw.mice);
  const audioDevices = normalizeStringList(raw.audioDevices);
  const gamepads = normalizeStringList(raw.gamepadCandidates).filter(
    (name) => GAMEPAD_MATCH.test(name) && !GAMEPAD_EXCLUDE.test(name)
  );

  const classifyPeripheralList = (
    list: Array<{ name?: string; pnpClass?: string }> | { name?: string; pnpClass?: string } | null | undefined
  ) => {
    const items = Array.isArray(list) ? list : list ? [list] : [];
    for (const entry of items) {
      const name = (entry?.name || '').trim();
      if (!name) continue;
      if (GENERIC_PERIPHERAL_NOISE.some((re) => re.test(name))) continue;
      if (BRAND_DEVICE_EXCLUDE.test(name)) continue;

      if (GAMEPAD_MATCH.test(name) && !GAMEPAD_EXCLUDE.test(name)) {
        addUnique(gamepads, name);
        continue;
      }
      if (entry?.pnpClass === 'Keyboard' || KEYBOARD_MODEL_MATCH.test(name)) {
        addUnique(keyboards, name);
        continue;
      }
      if (entry?.pnpClass === 'Mouse' || MOUSE_MODEL_MATCH.test(name)) {
        addUnique(mice, name);
        continue;
      }
    }
  };

  classifyPeripheralList(raw.usbBusReported);
  classifyPeripheralList(raw.brandedPeripherals);

  const rawDns = raw.networkInfo?.dnsServers;
  const dnsServers = (Array.isArray(rawDns) ? rawDns : rawDns ? [rawDns] : [])
    .map((d) => (typeof d === 'string' ? d.trim() : ''))
    .filter(Boolean);
  const adapter = (raw.networkInfo?.adapter || '').trim();
  const wifiSsid = (raw.networkInfo?.wifiSsid || '').trim();
  const connectionType =
    (raw.networkInfo?.connectionType || '').trim() ||
    (wifiSsid || /wi-?fi|wireless|wlan|802\.11/i.test(adapter) ? 'Wi-Fi' : 'Kablolu (Ethernet)');

  const data: ConnectedPeripherals = {
    monitors,
    keyboards: keyboards.length > 0 ? keyboards : ['Standart Klavye'],
    mice: mice.length > 0 ? mice : ['Standart Fare'],
    gamepads,
    audioDevices,
    networkInfo: {
      connectionType,
      adapter,
      ipAddress: (raw.networkInfo?.ipAddress || '').trim(),
      subnetMask: (raw.networkInfo?.subnetMask || '').trim(),
      gateway: (raw.networkInfo?.gateway || '').trim(),
      dnsServers,
      dhcpServer: (raw.networkInfo?.dhcpServer || '').trim(),
      wifiSsid,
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
