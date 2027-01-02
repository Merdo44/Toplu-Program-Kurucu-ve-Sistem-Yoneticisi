import { app, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { cleanSelectedCategories } from './cleanerService';
import { getDiskHealthList } from './diskHealthService';
import { backupDrivers, getSystemDrivers } from './driverService';
import { getSensorSnapshot } from './monitorService';
import { getPrivacyState } from './privacyService';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';
import { getSystemTelemetry } from './systemService';

export interface FileLockerEntry {
  pid: number;
  processName: string;
  appName: string;
  exePath: string;
}

export interface ContextMenuItem {
  id: string;
  name: string;
  scope: 'Dosya (*)' | 'Klasör' | 'Masaüstü / Arka Plan';
  regPath: string;
  command: string;
  enabled: boolean;
}

export interface ContextMenuState {
  win11ClassicEnabled: boolean;
  items: ContextMenuItem[];
}

export interface FullBackupResult {
  success: boolean;
  bundleDir: string;
  appCount: number;
  hasDriverBackup: boolean;
  error?: string;
}

export interface FullRestoreResult {
  success: boolean;
  settings?: Record<string, unknown>;
  installedAppIds?: string[];
  privacyToggles?: Array<{ id: string; enabled: boolean }>;
  hasDriverBackup?: boolean;
  bundleDir?: string;
  error?: string;
}

const LOCK_HUNTER_CS = `
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class SmpLockFinder {
  [StructLayout(LayoutKind.Sequential)]
  struct RM_UNIQUE_PROCESS {
    public int dwProcessId;
    public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime;
  }

  const int RmRebootReasonNone = 0;
  const int CCH_RM_MAX_APP_NAME = 255;
  const int CCH_RM_MAX_SVC_NAME = 63;

  enum RM_APP_TYPE {
    RmUnknownApp = 0,
    RmMainWindow = 1,
    RmOtherWindow = 2,
    RmService = 3,
    RmExplorer = 4,
    RmConsole = 5,
    RmCritical = 1000
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_APP_NAME + 1)]
    public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = CCH_RM_MAX_SVC_NAME + 1)]
    public string strServiceShortName;
    public RM_APP_TYPE ApplicationType;
    public uint AppStatus;
    public uint TSSessionId;
    [MarshalAs(UnmanagedType.Bool)]
    public bool bRestartable;
  }

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, string strSessionKey);

  [DllImport("rstrtmgr.dll")]
  static extern int RmEndSession(uint pSessionHandle);

  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)]
  static extern int RmRegisterResources(uint pSessionHandle, uint nFiles, string[] rgsFilenames, uint nApplications, [In] RM_UNIQUE_PROCESS[] rgApplications, uint nServices, string[] rgsServiceNames);

  [DllImport("rstrtmgr.dll")]
  static extern int RmGetList(uint dwSessionHandle, out uint pnProcInfoNeeded, ref uint pnProcInfo, [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint lpdwRebootReasons);

  public class Locker {
    public int pid { get; set; }
    public string processName { get; set; }
    public string appName { get; set; }
    public string exePath { get; set; }
  }

  public static Locker[] WhoIsLocking(string filePath) {
    List<Locker> list = new List<Locker>();
    uint handle;
    string key = Guid.NewGuid().ToString();
    int res = RmStartSession(out handle, 0, key);
    if (res != 0) return list.ToArray();

    try {
      uint pnProcInfoNeeded = 0, pnProcInfo = 0, lpdwRebootReasons = RmRebootReasonNone;
      string[] resources = new string[] { filePath };
      res = RmRegisterResources(handle, (uint)resources.Length, resources, 0, null, 0, null);
      if (res != 0) return list.ToArray();

      res = RmGetList(handle, out pnProcInfoNeeded, ref pnProcInfo, null, ref lpdwRebootReasons);
      if (res == 234) { // ERROR_MORE_DATA
        RM_PROCESS_INFO[] processInfo = new RM_PROCESS_INFO[pnProcInfoNeeded];
        pnProcInfo = pnProcInfoNeeded;
        res = RmGetList(handle, out pnProcInfoNeeded, ref pnProcInfo, processInfo, ref lpdwRebootReasons);
        if (res == 0) {
          for (int i = 0; i < pnProcInfo; i++) {
            int pid = processInfo[i].Process.dwProcessId;
            string pName = processInfo[i].strAppName;
            string exe = "";
            try {
              Process p = Process.GetProcessById(pid);
              pName = p.ProcessName;
              try { exe = p.MainModule.FileName; } catch {}
            } catch {}
            list.Add(new Locker {
              pid = pid,
              processName = pName ?? "",
              appName = processInfo[i].strAppName ?? "",
              exePath = exe
            });
          }
        }
      }
    } finally {
      RmEndSession(handle);
    }
    return list.ToArray();
  }
}
`;

export async function findFileLockers(targetPath: string): Promise<FileLockerEntry[]> {
  if (!targetPath || !fs.existsSync(targetPath)) return [];
  const tmpFile = path.join(os.tmpdir(), `smp-lockfinder-${Date.now()}.ps1`);
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
${LOCK_HUNTER_CS}
'@
$res = [SmpLockFinder]::WhoIsLocking('${escapePsString(targetPath)}')
if ($res) { @($res) | ConvertTo-Json -Compress } else { '[]' }
`;
  try {
    fs.writeFileSync(tmpFile, '\uFEFF' + script, 'utf8');
    const res = await runPowerShell(`& '${tmpFile.replace(/'/g, "''")}'`, { timeoutMs: 15000 });
    const parsed = parsePsJson<FileLockerEntry[] | FileLockerEntry | null>(res.stdout, []);
    return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  } catch {
    return [];
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {}
  }
}

const CLASSIC_MENU_KEY =
  'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32';

export async function getContextMenuState(): Promise<ContextMenuState> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $classic = Test-Path -LiteralPath '${CLASSIC_MENU_KEY}'
    $scopes = @(
      @{ label = 'Dosya (*)'; path = 'Registry::HKEY_CLASSES_ROOT\\*\\shell' },
      @{ label = 'Klasör'; path = 'Registry::HKEY_CLASSES_ROOT\\Directory\\shell' },
      @{ label = 'Masaüstü / Arka Plan'; path = 'Registry::HKEY_CLASSES_ROOT\\Directory\\Background\\shell' }
    )
    $items = @()
    foreach ($sc in $scopes) {
      if (-not (Test-Path -LiteralPath $sc.path)) { continue }
      Get-ChildItem -LiteralPath $sc.path -ErrorAction SilentlyContinue | Select-Object -First 18 | ForEach-Object {
        $p = $_.PSPath
        $props = Get-ItemProperty -LiteralPath $p -ErrorAction SilentlyContinue
        $cmdKey = Join-Path $p 'command'
        $cmdVal = ''
        if (Test-Path -LiteralPath $cmdKey) {
          $cp = Get-ItemProperty -LiteralPath $cmdKey -ErrorAction SilentlyContinue
          if ($cp.'(default)') { $cmdVal = [string]$cp.'(default)' }
        }
        $display = if ($props.MUIVerb) { [string]$props.MUIVerb } elseif ($props.'(default)') { [string]$props.'(default)' } else { [string]$_.PSChildName }
        if ($display.StartsWith('@')) { $display = [string]$_.PSChildName }
        $disabled = ($null -ne $props.LegacyDisable)
        $items += [PSCustomObject]@{
          id = "$($sc.label)|$($_.PSChildName)"
          name = $display
          scope = $sc.label
          regPath = $p -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', 'Registry::'
          command = $cmdVal
          enabled = (-not $disabled)
        }
      }
    }
    [PSCustomObject]@{
      win11ClassicEnabled = [bool]$classic
      items = @($items)
    } | ConvertTo-Json -Depth 3 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<ContextMenuState>(res.stdout, {
    win11ClassicEnabled: false,
    items: [],
  });
  return {
    win11ClassicEnabled: Boolean(parsed.win11ClassicEnabled),
    items: Array.isArray(parsed.items) ? parsed.items : [],
  };
}

export async function setWin11ClassicMenu(
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  const regKey = 'HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}';
  const script = enabled
    ? `
      try {
        reg.exe add "${regKey}\\InprocServer32" /f /ve | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "reg add failed" }
        Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 450
        Start-Process explorer.exe
        Write-Output 'OK'
      } catch { Write-Output "ERR:$($_.Exception.Message)" }
    `
    : `
      try {
        reg.exe delete "${regKey}" /f 2>$null | Out-Null
        Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 450
        Start-Process explorer.exe
        Write-Output 'OK'
      } catch { Write-Output "ERR:$($_.Exception.Message)" }
    `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  if (res.stdout.includes('OK')) return { success: true };
  return { success: false, error: res.stdout.replace(/^ERR:/, '').trim() || 'Değiştirilemedi.' };
}

export async function toggleContextMenuItem(
  regPath: string,
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  if (!regPath || !/^Registry::HKEY_CLASSES_ROOT\\(\*|Directory\\Background|Directory)\\shell\\/i.test(regPath)) {
    return { success: false, error: 'Geçersiz kayıt defteri yolu.' };
  }
  const safePath = escapePsString(regPath);
  const script = enabled
    ? `
      try {
        Remove-ItemProperty -LiteralPath '${safePath}' -Name 'LegacyDisable' -ErrorAction SilentlyContinue
        Write-Output 'OK'
      } catch { Write-Output "ERR:$($_.Exception.Message)" }
    `
    : `
      try {
        New-ItemProperty -LiteralPath '${safePath}' -Name 'LegacyDisable' -Value '' -PropertyType String -Force -ErrorAction Stop | Out-Null
        Write-Output 'OK'
      } catch { Write-Output "ERR:$($_.Exception.Message)" }
    `;
  const res = await runPowerShell(script, { timeoutMs: 8000 });
  if (res.stdout.includes('OK')) return { success: true };
  return { success: false, error: 'Yönetici yetkisi gerekli.' };
}

function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BiosInfo {
  manufacturer: string;
  product: string;
  biosVersion: string;
  biosDate: string;
  supportUrl: string;
}

export async function getBiosInfo(): Promise<BiosInfo> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $bb = Get-CimInstance Win32_BaseBoard | Select-Object -First 1 Manufacturer,Product
    $b = Get-CimInstance Win32_BIOS | Select-Object -First 1 SMBIOSBIOSVersion,ReleaseDate
    [PSCustomObject]@{
      manufacturer = [string]$bb.Manufacturer
      product = [string]$bb.Product
      biosVersion = [string]$b.SMBIOSBIOSVersion
      biosDate = if ($b.ReleaseDate) { ([datetime]$b.ReleaseDate).ToString('yyyy-MM-dd') } else { '' }
    } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 10000 });
  const parsed = parsePsJson<Partial<BiosInfo>>(res.stdout, {});
  const manufacturer = (parsed.manufacturer || 'Bilinmiyor').trim();
  const product = (parsed.product || 'Bilinmiyor').trim();
  const biosVersion = (parsed.biosVersion || '—').trim();
  const biosDate = (parsed.biosDate || '—').trim();
  const lower = `${manufacturer} ${product}`.toLowerCase();
  const q = encodeURIComponent(`${product} BIOS download`);
  let supportUrl = `https://www.google.com/search?q=${q}`;
  if (lower.includes('msi') || lower.includes('micro-star')) {
    supportUrl = `https://www.msi.com/search/${encodeURIComponent(product)}`;
  } else if (lower.includes('asus')) {
    supportUrl = `https://www.asus.com/support/download-center/`;
  } else if (lower.includes('gigabyte')) {
    supportUrl = `https://www.gigabyte.com/Support/Motherboard`;
  } else if (lower.includes('asrock')) {
    supportUrl = `https://www.asrock.com/support/index.asp`;
  } else if (lower.includes('lenovo')) {
    supportUrl = `https://pcsupport.lenovo.com/`;
  } else if (lower.includes('hp') || lower.includes('hewlett')) {
    supportUrl = `https://support.hp.com/drivers`;
  } else if (lower.includes('dell')) {
    supportUrl = `https://www.dell.com/support/home/`;
  }
  return { manufacturer, product, biosVersion, biosDate, supportUrl };
}

export async function generateHtmlSystemReport(
  destPath: string
): Promise<{ success: boolean; filePath?: string; error?: string }> {
  try {
    const [tel, disks, sensors, privacy, drivers, bios] = await Promise.all([
      getSystemTelemetry(),
      getDiskHealthList(),
      getSensorSnapshot(),
      getPrivacyState(),
      getSystemDrivers(),
      getBiosInfo(),
    ]);

    const fmtGb = (b: number) => `${(b / 1073741824).toFixed(1)} GB`;
    const nowStr = new Date().toLocaleString('tr-TR');
    const ramModules = Array.isArray(tel.hardware?.ramSticks) ? tel.hardware.ramSticks : [];
    const topDrivers = drivers.slice(0, 20);

    const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<title>System Manager Pro v5.9.2 — Detaylı Sistem Raporu</title>
<style>
  body { font-family: 'Segoe UI', system-ui, sans-serif; background:#18181b; color:#fafafa; margin:0; padding:32px; }
  .wrap { max-width:1040px; margin:0 auto; }
  h1 { margin:0 0 4px; font-size:26px; color:#38bdf8; }
  .sub { color:#a1a1aa; font-size:13px; margin-bottom:24px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:16px; margin-bottom:20px; }
  .card { background:#1f1f23; border:1px solid #27272a; border-radius:14px; padding:16px; margin-bottom:16px; }
  .card h2 { margin:0 0 10px; font-size:14px; color:#60a5fa; text-transform:uppercase; letter-spacing:.04em; }
  table { width:100%; border-collapse:collapse; font-size:12px; }
  th, td { text-align:left; padding:7px 8px; border-bottom:1px solid #27272a; }
  th { color:#a1a1aa; font-weight:600; }
  .ok { color:#34d399; font-weight:600; }
  .warn { color:#fbbf24; font-weight:600; }
  .mono { font-family: Consolas, monospace; }
  @media print { body { background:#fff; color:#111; } .card { background:#fafafa; border-color:#d4d4d8; break-inside:avoid; } h1, .card h2 { color:#18181b; } }
</style>
</head>
<body>
<div class="wrap">
  <h1>System Manager Pro v5.9.2 — Detaylı Sistem Raporu</h1>
  <div class="sub">Bilgisayar: <strong>${escapeHtml(tel.hostname)}</strong> · Oluşturulma: ${escapeHtml(nowStr)} · PDF için <strong>Ctrl + P → PDF olarak kaydet</strong></div>
  <div class="grid">
    <div class="card">
      <h2>İşletim Sistemi & Anakart / BIOS</h2>
      <table>
        <tr><th>OS</th><td>${escapeHtml(tel.osName)} (Build ${escapeHtml(tel.osBuild)})</td></tr>
        <tr><th>Anakart</th><td>${escapeHtml(bios.manufacturer)} ${escapeHtml(bios.product)}</td></tr>
        <tr><th>BIOS</th><td class="mono">${escapeHtml(bios.biosVersion)} (${escapeHtml(bios.biosDate)})</td></tr>
        <tr><th>İşlemci</th><td>${escapeHtml(sensors.cpuModel)}</td></tr>
        <tr><th>Çekirdek / Saat</th><td>${sensors.cpuPhysicalCores}C / ${sensors.cpuLogicalCores}T · ${sensors.cpuClockMhz} MHz</td></tr>
        <tr><th>CPU Güç</th><td>${sensors.cpuPowerWatts} W / ${sensors.cpuMaxTdpWatts} W</td></tr>
      </table>
    </div>
    <div class="card">
      <h2>Bellek & Ekran Kartı</h2>
      <table>
        <tr><th>RAM</th><td>${fmtGb(tel.ramUsedBytes)} / ${fmtGb(tel.ramTotalBytes)} (%${tel.ramUsedPercent})</td></tr>
        <tr><th>RAM Modülleri</th><td>${ramModules.length > 0 ? ramModules.map((m) => `${Math.round(m.capacityBytes / 1073741824)} GB ${m.ddrType} ${m.speedMhz} MHz`).join(' + ') : '—'}</td></tr>
        <tr><th>GPU</th><td>${escapeHtml(sensors.gpu?.name || tel.gpuName)}</td></tr>
        <tr><th>GPU Sıcaklık / Güç</th><td>${sensors.gpu ? `${sensors.gpu.tempC} °C · ${sensors.gpu.powerWatts} W / ${sensors.gpu.powerLimitWatts} W` : '—'}</td></tr>
        <tr><th>VRAM</th><td>${sensors.gpu ? `${(sensors.gpu.vramUsedMb / 1024).toFixed(1)} / ${(sensors.gpu.vramTotalMb / 1024).toFixed(0)} GB` : '—'}</td></tr>
        <tr><th>Sürücü Sayısı</th><td>${drivers.length} imzalı sürücü</td></tr>
      </table>
    </div>
    <div class="card">
      <h2>Gizlilik & Ağ</h2>
      <table>
        <tr><th>Gizlilik Skoru</th><td class="${privacy.scorePercent >= 60 ? 'ok' : 'warn'}">%${privacy.scorePercent}</td></tr>
        <tr><th>Bağlantı</th><td>${escapeHtml(tel.peripherals?.networkInfo?.connectionType || '—')}</td></tr>
        <tr><th>IPv4</th><td class="mono">${escapeHtml(tel.peripherals?.networkInfo?.ipAddress || '—')}</td></tr>
        <tr><th>Modem</th><td class="mono">${escapeHtml(tel.peripherals?.networkInfo?.gateway || '—')}</td></tr>
        <tr><th>Çalışma Süresi</th><td>${Math.floor(tel.uptimeSeconds / 3600)} sa ${Math.floor((tel.uptimeSeconds % 3600) / 60)} dk</td></tr>
      </table>
    </div>
  </div>
  <div class="card">
    <h2>Depolama & S.M.A.R.T. Sağlığı</h2>
    <table>
      <tr><th>Model</th><th>Harf</th><th>Boyut</th><th>Sağlık</th><th>Sıcaklık</th><th>Çalışma Saati</th></tr>
      ${disks
        .map(
          (d) =>
            `<tr><td>${escapeHtml(d.model)}</td><td>${escapeHtml(d.driveLetters)}</td><td>${escapeHtml(d.sizeGbFormatted)}</td><td class="ok">${d.healthPercent !== null ? `%${d.healthPercent}` : escapeHtml(d.healthLabel)}</td><td>${d.temperatureC !== null ? `${d.temperatureC} °C` : '—'}</td><td class="mono">${d.powerOnHours !== null ? `${d.powerOnHours} sa` : '—'}</td></tr>`
        )
        .join('')}
    </table>
  </div>
  <div class="card">
    <h2>Öne Çıkan Donanım Sürücüleri (İlk ${topDrivers.length} / ${drivers.length})</h2>
    <table>
      <tr><th>Cihaz</th><th>Sınıf</th><th>Üretici</th><th>Sürüm</th></tr>
      ${topDrivers
        .map(
          (dr) =>
            `<tr><td>${escapeHtml(dr.deviceName)}</td><td>${escapeHtml(dr.deviceClass)}</td><td>${escapeHtml(dr.manufacturer)}</td><td class="mono">${escapeHtml(dr.driverVersion)}</td></tr>`
        )
        .join('')}
    </table>
  </div>
</div>
</body>
</html>`;

    fs.writeFileSync(destPath, html, 'utf8');
    await shell.openPath(destPath);
    return { success: true, filePath: destPath };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function createFullBackupBundle(
  destDir: string,
  settings: Record<string, unknown>,
  installedAppIds: string[],
  includeDrivers: boolean
): Promise<FullBackupResult> {
  if (!destDir || !fs.existsSync(destDir)) {
    return { success: false, bundleDir: destDir, appCount: 0, hasDriverBackup: false, error: 'Geçerli bir klasör seçin.' };
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  const bundleDir = path.join(destDir, `SMP-FullBackup-${dateStamp}`);
  try {
    if (!/^[A-Za-z]:\\?$/.test(bundleDir) && !fs.existsSync(bundleDir)) {
      fs.mkdirSync(bundleDir, { recursive: true });
    }
    const privacy = await getPrivacyState();
    const manifest = {
      createdAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      settings,
      installedAppIds,
      privacyToggles: privacy.toggles.map((t) => ({ id: t.id, enabled: t.enabled })),
    };
    fs.writeFileSync(path.join(bundleDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    // Best-effort winget export
    const exportPath = path.join(bundleDir, 'winget-packages.json');
    await runPowerShell(
      `winget export -o '${escapePsString(exportPath)}' --accept-source-agreements --disable-interactivity`,
      { timeoutMs: 45000 }
    );

    let hasDriverBackup = false;
    if (includeDrivers) {
      const dr = await backupDrivers(bundleDir, () => {});
      hasDriverBackup = dr.success;
    }

    return {
      success: true,
      bundleDir,
      appCount: installedAppIds.length,
      hasDriverBackup,
    };
  } catch (err) {
    return {
      success: false,
      bundleDir,
      appCount: 0,
      hasDriverBackup: false,
      error: (err as Error).message,
    };
  }
}

export async function restoreFullBackupBundle(sourceDir: string): Promise<FullRestoreResult> {
  const manifestPath = path.join(sourceDir || '', 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { success: false, error: 'Seçilen klasörde manifest.json yedek dosyası bulunamadı.' };
  }
  try {
    const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      settings?: Record<string, unknown>;
      installedAppIds?: string[];
      privacyToggles?: Array<{ id: string; enabled: boolean }>;
    };
    let hasDriverBackup = false;
    try {
      hasDriverBackup = fs
        .readdirSync(sourceDir, { withFileTypes: true })
        .some((e) => e.isDirectory() && e.name.startsWith('SMP-DriverBackup-'));
    } catch {}
    return {
      success: true,
      settings: data.settings,
      installedAppIds: Array.isArray(data.installedAppIds) ? data.installedAppIds : [],
      privacyToggles: Array.isArray(data.privacyToggles) ? data.privacyToggles : [],
      hasDriverBackup,
      bundleDir: sourceDir,
    };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function runAutoMaintenanceNow(opts: {
  cleanTemp: boolean;
}): Promise<{ success: boolean; freedBytes: number; ranAt: string }> {
  let freedBytes = 0;
  if (opts.cleanTemp) {
    const res = await cleanSelectedCategories(['user-temp', 'thumbnails']);
    freedBytes = res.freedBytes || 0;
  }
  return {
    success: true,
    freedBytes,
    ranAt: new Date().toISOString(),
  };
}
