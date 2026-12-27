import { execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface WirelessBatteryDevice {
  key: string;
  name: string;
  via: string;
  kind: 'headset' | 'mouse' | 'keyboard' | 'controller' | 'earbuds' | 'speaker' | 'other';
  percent: number | null;
  level: string;
  detail: string;
  charging: boolean;
  asleep: boolean;
  connected: boolean;
  millivolts: number | null;
}

export interface WirelessBatteryState {
  installed: boolean;
  installedVersion: string | null;
  latestVersion: string | null;
  hasUpdate: boolean;
  exePath: string | null;
  taskbarRunning: boolean;
  legacyRunning: boolean;
  autoStartWithWindows: boolean;
  source: 'status-json' | 'cli-json' | 'windows-bt' | 'none';
  devices: WirelessBatteryDevice[];
  updatedAt: string;
  error?: string;
}

const FALLBACK_VERSION = '1.1.5';
const FALLBACK_ZIP_URL =
  'https://github.com/krisgfx9/Wireless-Device-Battery-Monitor/releases/download/v1.1.5/BatteryHub-1.1.5-portable.zip';
const RELEASES_API_URL =
  'https://api.github.com/repos/krisgfx9/Wireless-Device-Battery-Monitor/releases/latest';
const RUN_VALUE_NAME = 'SystemManagerPro-BatteryHub';

let latestReleaseCache: { version: string | null; downloadUrl: string; checkedAt: number } | null = null;
const RELEASE_CACHE_TTL_MS = 30 * 60 * 1000;

async function getLatestBatteryHubRelease(
  forceRefresh = false
): Promise<{ version: string | null; downloadUrl: string }> {
  if (!forceRefresh && latestReleaseCache && Date.now() - latestReleaseCache.checkedAt < RELEASE_CACHE_TTL_MS) {
    return { version: latestReleaseCache.version, downloadUrl: latestReleaseCache.downloadUrl };
  }
  let version: string | null = null;
  let downloadUrl = FALLBACK_ZIP_URL;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(RELEASES_API_URL, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'System-Manager-Pro' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          tag_name?: string;
          assets?: Array<{ name?: string; browser_download_url?: string }>;
        };
        if (data.tag_name) {
          const v = String(data.tag_name).replace(/^v/i, '').trim();
          if (v) version = v;
        }
        const assets = Array.isArray(data.assets) ? data.assets : [];
        const picked =
          assets.find((a) => /BatteryHub-.*-portable\.zip$/i.test(String(a.name || ''))) ||
          assets.find((a) => /portable.*\.zip$/i.test(String(a.name || '')));
        if (picked?.browser_download_url && isAllowedGithubUrl(picked.browser_download_url)) {
          downloadUrl = picked.browser_download_url;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {}
  if (version) {
    latestReleaseCache = { version, downloadUrl, checkedAt: Date.now() };
  }
  return { version, downloadUrl };
}

function getBatteryHubBaseDir(): string {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'SystemManagerPro', 'BatteryHub');
}

function getStatusJsonPaths(): string[] {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [
    path.join(local, 'WirelessBattery', 'status.json'),
    path.join(local, 'BatteryHub', 'status.json'),
  ];
}

function isAllowedGithubUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    return (
      u.hostname === 'github.com' ||
      u.hostname === 'objects.githubusercontent.com' ||
      u.hostname.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function compareVersionsDesc(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function findExeInDir(dir: string, depth = 0): string | null {
  if (!dir || depth > 2 || !fs.existsSync(dir)) return null;
  for (const exeName of ['BatteryHub.exe', 'WirelessBattery.exe']) {
    const direct = path.join(dir, exeName);
    if (fs.existsSync(direct)) return direct;
  }
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const nested = findExeInDir(path.join(dir, entry.name), depth + 1);
        if (nested) return nested;
      }
    }
  } catch {}
  return null;
}

function findInstalledBatteryHub(): { exePath: string | null; version: string | null } {
  const baseDir = getBatteryHubBaseDir();
  if (!fs.existsSync(baseDir)) return { exePath: null, version: null };

  const versionDirs: Array<{ ver: string; exe: string }> = [];
  try {
    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (!/^\d+\.\d+/.test(entry.name)) continue;
      const exe = findExeInDir(path.join(baseDir, entry.name));
      if (exe) versionDirs.push({ ver: entry.name, exe });
    }
  } catch {}

  if (versionDirs.length > 0) {
    versionDirs.sort((a, b) => compareVersionsDesc(a.ver, b.ver));
    return { exePath: versionDirs[0].exe, version: versionDirs[0].ver };
  }

  const rootExe = findExeInDir(baseDir);
  if (rootExe) return { exePath: rootExe, version: null };
  return { exePath: null, version: null };
}

function normalizeKind(raw: unknown, name: string): WirelessBatteryDevice['kind'] {
  const k = String(raw || '').toLowerCase();
  const n = name.toLowerCase();
  if (k.includes('headset') || k.includes('headphone') || /headset|arctis|nova|cloud|barracuda|blackshark|hs\d|g\s?pro\s?x/.test(n)) {
    return 'headset';
  }
  if (k.includes('mouse') || /mouse|viper|deathadder|superlight|basilisk|g\d{3}|model\s?[od]|pulsar|kysona|mchose/.test(n)) {
    return 'mouse';
  }
  if (k.includes('keyboard') || /keyboard|apex|huntsman|blackwidow|g915|g715|keychron|nuphy/.test(n)) {
    return 'keyboard';
  }
  if (k.includes('controller') || k.includes('gamepad') || /dualsense|dualshock|xbox|controller|gamepad/.test(n)) {
    return 'controller';
  }
  if (k.includes('earbud') || k.includes('buds') || k.includes('airpod') || /airpods|buds|ear\b/.test(n)) {
    return 'earbuds';
  }
  if (k.includes('speaker') || /speaker|flip|charge\s?\d|boom/.test(n)) {
    return 'speaker';
  }
  return 'other';
}

function normalizeDevices(raw: unknown): WirelessBatteryDevice[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === 'object' && Array.isArray((raw as { devices?: unknown[] }).devices)) {
    list = (raw as { devices: unknown[] }).devices;
  }
  const out: WirelessBatteryDevice[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name || obj.label || 'Kablosuz Cihaz').trim();
    const rawPct = obj.percent;
    const pct =
      rawPct === null || rawPct === undefined || rawPct === '' || Number.isNaN(Number(rawPct))
        ? null
        : Math.min(100, Math.max(0, Math.round(Number(rawPct))));
    const rawMv = obj.millivolts;
    const mv =
      rawMv === null || rawMv === undefined || Number.isNaN(Number(rawMv)) || Number(rawMv) <= 0
        ? null
        : Math.round(Number(rawMv));
    out.push({
      key: String(obj.key || `${name}-${out.length}`),
      name,
      via: String(obj.via || '').trim(),
      kind: normalizeKind(obj.kind, name),
      percent: pct,
      level: String(obj.level || '').trim(),
      detail: String(obj.detail || '').trim(),
      charging: Boolean(obj.charging),
      asleep: Boolean(obj.asleep),
      connected: obj.connected === undefined ? true : Boolean(obj.connected),
      millivolts: mv,
    });
  }
  return out;
}

function runBatteryHubJson(exePath: string): Promise<WirelessBatteryDevice[] | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        exePath,
        ['--json'],
        { windowsHide: true, timeout: 12000, cwd: path.dirname(exePath), maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          if (err && !stdout) return resolve(null);
          const trimmed = String(stdout || '').trim();
          if (!trimmed) return resolve([]);
          try {
            const parsed = JSON.parse(trimmed);
            resolve(normalizeDevices(parsed));
          } catch {
            const idx = trimmed.indexOf('[');
            const end = trimmed.lastIndexOf(']');
            if (idx >= 0 && end > idx) {
              try {
                return resolve(normalizeDevices(JSON.parse(trimmed.slice(idx, end + 1))));
              } catch {}
            }
            resolve(null);
          }
        }
      );
    } catch {
      resolve(null);
    }
  });
}

async function queryRuntimeAndBluetooth(): Promise<{
  taskbarRunning: boolean;
  legacyRunning: boolean;
  autoStartWithWindows: boolean;
  btDevices: WirelessBatteryDevice[];
}> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $bh = [bool](Get-Process -Name 'BatteryHub' -ErrorAction SilentlyContinue)
    $old = [bool](Get-Process -Name 'WirelessBattery' -ErrorAction SilentlyContinue)
    $runProps = Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue
    $auto = [bool]($runProps -and ($runProps.'${RUN_VALUE_NAME}' -or $runProps.'BatteryHub' -or $runProps.'WirelessBattery'))
    $btList = @()
    $devs = Get-PnpDevice -Class Bluetooth -Status OK -ErrorAction SilentlyContinue
    foreach ($d in $devs) {
      $prop = Get-PnpDeviceProperty -InstanceId $d.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue
      if ($prop -and $null -ne $prop.Data) {
        $btList += [PSCustomObject]@{
          key = [string]$d.InstanceId
          name = [string]$d.FriendlyName
          via = 'Bluetooth'
          kind = 'other'
          percent = [int]$prop.Data
          level = ''
          detail = 'Windows Bluetooth Pil API'
          charging = $false
          asleep = $false
          connected = $true
          millivolts = $null
        }
      }
    }
    [PSCustomObject]@{
      taskbarRunning = $bh
      legacyRunning = $old
      autoStartWithWindows = $auto
      btDevices = @($btList)
    } | ConvertTo-Json -Depth 4 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 8000 });
  const parsed = parsePsJson<{
    taskbarRunning?: boolean;
    legacyRunning?: boolean;
    autoStartWithWindows?: boolean;
    btDevices?: unknown[];
  } | null>(res.stdout, null);
  return {
    taskbarRunning: Boolean(parsed?.taskbarRunning),
    legacyRunning: Boolean(parsed?.legacyRunning),
    autoStartWithWindows: Boolean(parsed?.autoStartWithWindows),
    btDevices: normalizeDevices(parsed?.btDevices || []),
  };
}

export async function getWirelessBatteryState(
  forceCliRefresh = false
): Promise<WirelessBatteryState> {
  const { exePath, version } = findInstalledBatteryHub();
  const [runtime, latest] = await Promise.all([
    queryRuntimeAndBluetooth(),
    getLatestBatteryHubRelease(forceCliRefresh),
  ]);
  const hasUpdate = Boolean(
    exePath && version && latest.version && compareVersionsDesc(version, latest.version) > 0
  );
  const updatedAt = new Date().toISOString();

  // 1. Prefer live status.json while BatteryHub or legacy WirelessBattery is running
  if (!forceCliRefresh && (runtime.taskbarRunning || runtime.legacyRunning)) {
    for (const p of getStatusJsonPaths()) {
      try {
        if (!fs.existsSync(p)) continue;
        const st = fs.statSync(p);
        if (Date.now() - st.mtimeMs < 180000) {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
          return {
            installed: Boolean(exePath),
            installedVersion: version,
            latestVersion: latest.version,
            hasUpdate,
            exePath,
            taskbarRunning: runtime.taskbarRunning,
            legacyRunning: runtime.legacyRunning,
            autoStartWithWindows: runtime.autoStartWithWindows,
            source: 'status-json',
            devices: normalizeDevices(parsed),
            updatedAt,
          };
        }
      } catch {}
    }
  }

  // 2. Fall back to CLI --json query when BatteryHub.exe is installed
  if (exePath) {
    const cliDevices = await runBatteryHubJson(exePath);
    if (cliDevices !== null) {
      return {
        installed: true,
        installedVersion: version,
        latestVersion: latest.version,
        hasUpdate,
        exePath,
        taskbarRunning: runtime.taskbarRunning,
        legacyRunning: runtime.legacyRunning,
        autoStartWithWindows: runtime.autoStartWithWindows,
        source: 'cli-json',
        devices: cliDevices.length > 0 ? cliDevices : runtime.btDevices,
        updatedAt,
      };
    }
  }

  // 3. Final fallback: Windows native Bluetooth battery levels
  return {
    installed: Boolean(exePath),
    installedVersion: version,
    latestVersion: latest.version,
    hasUpdate,
    exePath,
    taskbarRunning: runtime.taskbarRunning,
    legacyRunning: runtime.legacyRunning,
    autoStartWithWindows: runtime.autoStartWithWindows,
    source: runtime.btDevices.length > 0 ? 'windows-bt' : 'none',
    devices: runtime.btDevices,
    updatedAt,
  };
}

export async function installOrUpdateBatteryHub(): Promise<{
  success: boolean;
  version?: string;
  exePath?: string;
  error?: string;
}> {
  const preRuntime = await queryRuntimeAndBluetooth();
  const wasRunning = preRuntime.taskbarRunning || preRuntime.legacyRunning;
  const hadAutoStart = preRuntime.autoStartWithWindows;

  const latest = await getLatestBatteryHubRelease(true);
  const version = latest.version || FALLBACK_VERSION;
  const downloadUrl = latest.downloadUrl || FALLBACK_ZIP_URL;

  if (!isAllowedGithubUrl(downloadUrl)) {
    return { success: false, error: 'İzin verilmeyen indirme adresi.' };
  }

  const baseDir = getBatteryHubBaseDir();
  const safeVer = version.replace(/[^0-9A-Za-z._-]/g, '') || FALLBACK_VERSION;
  const verDir = path.join(baseDir, safeVer);
  const zipPath = path.join(baseDir, `BatteryHub-${safeVer}-portable.zip`);

  try {
    fs.mkdirSync(baseDir, { recursive: true });
    const res = await fetch(downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      return { success: false, error: `BatteryHub indirilemedi: HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(zipPath, buf);

    // Stop any running BatteryHub / legacy WirelessBattery so in-place upgrades never hit file locks
    const existing = findInstalledBatteryHub();
    if (existing.exePath) {
      await new Promise<void>((resolve) => {
        try {
          execFile(existing.exePath!, ['--quit'], { windowsHide: true, timeout: 3000 }, () => resolve());
        } catch {
          resolve();
        }
      });
    }
    await runPowerShell(
      "Get-Process -Name 'BatteryHub','WirelessBattery' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
      { timeoutMs: 5000 }
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 350));

    fs.mkdirSync(verDir, { recursive: true });
    const ex = await runPowerShell(
      `Expand-Archive -LiteralPath '${escapePsString(zipPath)}' -DestinationPath '${escapePsString(verDir)}' -Force -ErrorAction Stop; Write-Output 'OK'`,
      { timeoutMs: 45000 }
    );
    if (!ex.stdout.includes('OK')) {
      return { success: false, error: ex.stderr || 'BatteryHub arşivi çıkartılamadı.' };
    }

    try {
      if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    } catch {}

    const exePath = findExeInDir(verDir);
    if (!exePath) {
      return { success: false, error: 'Arşiv içinde BatteryHub.exe bulunamadı.' };
    }

    // Best-effort cleanup of older version directories
    try {
      for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (entry.name === safeVer) continue;
        if (!/^\d+\.\d+/.test(entry.name)) continue;
        try {
          fs.rmSync(path.join(baseDir, entry.name), { recursive: true, force: true });
        } catch {}
      }
    } catch {}

    // Keep autostart pointing to the newly installed version
    if (hadAutoStart) {
      await setWirelessBatteryAutoStart(true).catch(() => {});
    }

    // Automatically relaunch the new executable if the tray strip was running
    if (wasRunning) {
      try {
        const child = spawn(exePath, [], {
          cwd: path.dirname(exePath),
          detached: true,
          windowsHide: true,
          stdio: 'ignore',
        });
        child.on('error', () => {});
        child.unref();
        await new Promise((r) => setTimeout(r, 1200));
      } catch {}
    }

    return { success: true, version: safeVer, exePath };
  } catch (err) {
    return { success: false, error: (err as Error).message || 'BatteryHub kurulamadı.' };
  }
}

export async function startWirelessBatteryTaskbar(): Promise<WirelessBatteryState> {
  let { exePath } = findInstalledBatteryHub();
  if (!exePath) {
    const inst = await installOrUpdateBatteryHub();
    if (!inst.success || !inst.exePath) {
      const st = await getWirelessBatteryState(false);
      return { ...st, error: inst.error || 'BatteryHub kurulamadı.' };
    }
    exePath = inst.exePath;
  }

  // Close existing BatteryHub or legacy WirelessBattery so there is never a duplicate taskbar strip
  await new Promise<void>((resolve) => {
    try {
      execFile(exePath!, ['--quit'], { windowsHide: true, timeout: 3000 }, () => resolve());
    } catch {
      resolve();
    }
  });
  await runPowerShell(
    "Get-Process -Name 'BatteryHub','WirelessBattery' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
    { timeoutMs: 5000 }
  ).catch(() => {});
  await new Promise((r) => setTimeout(r, 300));

  try {
    const child = spawn(exePath, [], {
      cwd: path.dirname(exePath),
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.on('error', () => {});
    child.unref();
  } catch (err) {
    const st = await getWirelessBatteryState(false);
    return { ...st, error: (err as Error).message || 'BatteryHub başlatılamadı.' };
  }

  await new Promise((r) => setTimeout(r, 1800));
  return getWirelessBatteryState(false);
}

export async function stopWirelessBatteryTaskbar(): Promise<WirelessBatteryState> {
  const { exePath } = findInstalledBatteryHub();
  if (exePath) {
    await new Promise<void>((resolve) => {
      try {
        execFile(exePath, ['--quit'], { windowsHide: true, timeout: 4000 }, () => resolve());
      } catch {
        resolve();
      }
    });
  }
  await runPowerShell(
    "Get-Process -Name 'BatteryHub','WirelessBattery' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
    { timeoutMs: 5000 }
  ).catch(() => {});
  await new Promise((r) => setTimeout(r, 350));
  return getWirelessBatteryState(false);
}

export async function setWirelessBatteryAutoStart(
  enabled: boolean
): Promise<{ success: boolean; autoStartWithWindows: boolean; error?: string }> {
  const runPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  if (enabled) {
    let { exePath } = findInstalledBatteryHub();
    if (!exePath) {
      const inst = await installOrUpdateBatteryHub();
      if (!inst.success || !inst.exePath) {
        return { success: false, autoStartWithWindows: false, error: inst.error || 'BatteryHub kurulamadı.' };
      }
      exePath = inst.exePath;
    }
    const regVal = `"${escapePsString(exePath)}"`;
    const res = await runPowerShell(
      `
      $ErrorActionPreference = 'Stop'
      try {
        Remove-ItemProperty -LiteralPath '${runPath}' -Name 'WirelessBattery' -ErrorAction SilentlyContinue
        Remove-ItemProperty -LiteralPath '${runPath}' -Name 'BatteryHub' -ErrorAction SilentlyContinue
        Set-ItemProperty -LiteralPath '${runPath}' -Name '${RUN_VALUE_NAME}' -Value '${regVal}' -Type String -ErrorAction Stop
        Write-Output 'OK'
      } catch {
        Write-Output "ERR:$($_.Exception.Message)"
      }
      `,
      { timeoutMs: 8000 }
    );
    if (!res.stdout.includes('OK')) {
      return { success: false, autoStartWithWindows: false, error: res.stdout || res.stderr || 'Başlangıç kaydı eklenemedi.' };
    }
    return { success: true, autoStartWithWindows: true };
  }

  await runPowerShell(
    `Remove-ItemProperty -LiteralPath '${runPath}' -Name '${RUN_VALUE_NAME}','WirelessBattery','BatteryHub' -ErrorAction SilentlyContinue`,
    { timeoutMs: 8000 }
  ).catch(() => {});
  return { success: true, autoStartWithWindows: false };
}

export async function openBatteryHubDeviceReport(): Promise<boolean> {
  const { exePath } = findInstalledBatteryHub();
  if (!exePath) return false;
  try {
    const child = spawn(exePath, ['--report'], {
      cwd: path.dirname(exePath),
      detached: true,
      windowsHide: false,
      stdio: 'ignore',
    });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export interface WirelessBatterySettings {
  taskbarWidget: boolean;
  widgetStyle: 0 | 1 | 2 | 3;
  showPercentSign: boolean;
  showLevelBar: boolean;
  brandColors: boolean;
  otherTaskbars: boolean;
  smallTaskbarIcons: boolean;
  moveToTrayWhenEmpty: boolean;
  taskbarOffset: number;
  defaultAlertThreshold: number;
  chargedAlert: boolean;
  chargeLimitAlert: number;
  pollIntervalSeconds: number;
  idleAwarePolling: boolean;
  dimSleepingDevices: boolean;
  keepMouseLastKnown: boolean;
  recordBatteryHistory: boolean;
  idleControllerDisconnectMinutes: number;
  gameOverlay: boolean;
  overlayNames: boolean;
  overlayLowOnly: boolean;
}

const DEFAULT_BATTERY_SETTINGS: WirelessBatterySettings = {
  taskbarWidget: true,
  widgetStyle: 0,
  showPercentSign: true,
  showLevelBar: false,
  brandColors: false,
  otherTaskbars: true,
  smallTaskbarIcons: false,
  moveToTrayWhenEmpty: false,
  taskbarOffset: 0,
  defaultAlertThreshold: 20,
  chargedAlert: true,
  chargeLimitAlert: 0,
  pollIntervalSeconds: 60,
  idleAwarePolling: false,
  dimSleepingDevices: true,
  keepMouseLastKnown: false,
  recordBatteryHistory: true,
  idleControllerDisconnectMinutes: 0,
  gameOverlay: false,
  overlayNames: false,
  overlayLowOnly: false,
};

function toSignedInt32(val: unknown, fallback: number): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.trunc(n);
  return i > 2147483647 ? i - 4294967296 : i;
}

function toBoolSetting(val: unknown, fallback: boolean): boolean {
  if (val === null || val === undefined || val === '') return fallback;
  return Number(val) !== 0;
}

export async function getWirelessBatterySettings(): Promise<WirelessBatterySettings> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $p = Get-ItemProperty -LiteralPath 'HKCU:\\Software\\WirelessBattery' -ErrorAction SilentlyContinue
    if (-not $p) { Write-Output '{}'; exit 0 }
    [PSCustomObject]@{
      TaskbarWidget = $p.TaskbarWidget
      WidgetStyle = $p.WidgetStyle
      ShowPercentSign = $p.ShowPercentSign
      ShowLevelBar = $p.ShowLevelBar
      BrandColors = $p.BrandColors
      OtherTaskbars = $p.OtherTaskbars
      SmallTaskbarIcons = $p.SmallTaskbarIcons
      MoveToTrayWhenEmpty = $p.MoveToTrayWhenEmpty
      TaskbarOffset = $p.TaskbarOffset
      DefaultAlertThreshold = $p.DefaultAlertThreshold
      ChargedAlert = $p.ChargedAlert
      ChargeLimitAlert = $p.ChargeLimitAlert
      PollIntervalSeconds = $p.PollIntervalSeconds
      IdleAwarePolling = $p.IdleAwarePolling
      DimSleepingDevices = $p.DimSleepingDevices
      KeepMouseLastKnown = $p.KeepMouseLastKnown
      RecordBatteryHistory = $p.RecordBatteryHistory
      IdleControllerDisconnectMinutes = $p.IdleControllerDisconnectMinutes
      KrispyGameOverlay = $p.KrispyGameOverlay
      BatteryHubOverlayNames = $p.BatteryHubOverlayNames
      BatteryHubOverlayLowOnly = $p.BatteryHubOverlayLowOnly
    } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 8000 });
  const raw = parsePsJson<Record<string, unknown>>(res.stdout, {});
  const d = DEFAULT_BATTERY_SETTINGS;
  const styleNum = toSignedInt32(raw.WidgetStyle, d.widgetStyle);
  const widgetStyle = ([0, 1, 2, 3].includes(styleNum) ? styleNum : 0) as 0 | 1 | 2 | 3;
  return {
    taskbarWidget: toBoolSetting(raw.TaskbarWidget, d.taskbarWidget),
    widgetStyle,
    showPercentSign: toBoolSetting(raw.ShowPercentSign, d.showPercentSign),
    showLevelBar: toBoolSetting(raw.ShowLevelBar, d.showLevelBar),
    brandColors: toBoolSetting(raw.BrandColors, d.brandColors),
    otherTaskbars: toBoolSetting(raw.OtherTaskbars, d.otherTaskbars),
    smallTaskbarIcons: toBoolSetting(raw.SmallTaskbarIcons, d.smallTaskbarIcons),
    moveToTrayWhenEmpty: toBoolSetting(raw.MoveToTrayWhenEmpty, d.moveToTrayWhenEmpty),
    taskbarOffset: Math.max(-200, Math.min(400, toSignedInt32(raw.TaskbarOffset, d.taskbarOffset))),
    defaultAlertThreshold: toSignedInt32(raw.DefaultAlertThreshold, d.defaultAlertThreshold),
    chargedAlert: toBoolSetting(raw.ChargedAlert, d.chargedAlert),
    chargeLimitAlert: Math.max(0, Math.min(100, toSignedInt32(raw.ChargeLimitAlert, d.chargeLimitAlert))),
    pollIntervalSeconds: Math.max(10, Math.min(600, toSignedInt32(raw.PollIntervalSeconds, d.pollIntervalSeconds))),
    idleAwarePolling: toBoolSetting(raw.IdleAwarePolling, d.idleAwarePolling),
    dimSleepingDevices: toBoolSetting(raw.DimSleepingDevices, d.dimSleepingDevices),
    keepMouseLastKnown: toBoolSetting(raw.KeepMouseLastKnown, d.keepMouseLastKnown),
    recordBatteryHistory: toBoolSetting(raw.RecordBatteryHistory, d.recordBatteryHistory),
    idleControllerDisconnectMinutes: Math.max(
      0,
      Math.min(180, toSignedInt32(raw.IdleControllerDisconnectMinutes, d.idleControllerDisconnectMinutes))
    ),
    gameOverlay: toBoolSetting(raw.KrispyGameOverlay, d.gameOverlay),
    overlayNames: toBoolSetting(raw.BatteryHubOverlayNames, d.overlayNames),
    overlayLowOnly: toBoolSetting(raw.BatteryHubOverlayLowOnly, d.overlayLowOnly),
  };
}

export async function saveWirelessBatterySettings(
  patch: Partial<WirelessBatterySettings>
): Promise<{ success: boolean; settings: WirelessBatterySettings; restarted: boolean; error?: string }> {
  const cmds: string[] = [
    "$ErrorActionPreference = 'Stop'",
    "$k = 'HKCU:\\Software\\WirelessBattery'",
    'if (-not (Test-Path -LiteralPath $k)) { New-Item -Path $k -Force | Out-Null }',
  ];

  const addDword = (name: string, val: number) => {
    const intVal = Math.trunc(val);
    if (intVal < 0) {
      cmds.push(
        `$u = [BitConverter]::ToUInt32([BitConverter]::GetBytes([int32](${intVal})), 0); New-ItemProperty -LiteralPath $k -Name '${name}' -Value $u -PropertyType DWord -Force | Out-Null`
      );
    } else {
      cmds.push(
        `New-ItemProperty -LiteralPath $k -Name '${name}' -Value ([uint32]${intVal}) -PropertyType DWord -Force | Out-Null`
      );
    }
  };
  const addBool = (name: string, val: boolean) => addDword(name, val ? 1 : 0);

  if (patch.taskbarWidget !== undefined) addBool('TaskbarWidget', Boolean(patch.taskbarWidget));
  if (patch.widgetStyle !== undefined) {
    const s = Math.max(0, Math.min(3, Math.trunc(Number(patch.widgetStyle) || 0)));
    addDword('WidgetStyle', s);
  }
  if (patch.showPercentSign !== undefined) addBool('ShowPercentSign', Boolean(patch.showPercentSign));
  if (patch.showLevelBar !== undefined) addBool('ShowLevelBar', Boolean(patch.showLevelBar));
  if (patch.brandColors !== undefined) addBool('BrandColors', Boolean(patch.brandColors));
  if (patch.otherTaskbars !== undefined) addBool('OtherTaskbars', Boolean(patch.otherTaskbars));
  if (patch.smallTaskbarIcons !== undefined) addBool('SmallTaskbarIcons', Boolean(patch.smallTaskbarIcons));
  if (patch.moveToTrayWhenEmpty !== undefined) addBool('MoveToTrayWhenEmpty', Boolean(patch.moveToTrayWhenEmpty));
  if (patch.taskbarOffset !== undefined) {
    const off = Math.max(-200, Math.min(400, Math.trunc(Number(patch.taskbarOffset) || 0)));
    if (off === 0) {
      cmds.push("Remove-ItemProperty -LiteralPath $k -Name 'TaskbarOffset' -ErrorAction SilentlyContinue");
    } else {
      addDword('TaskbarOffset', off);
    }
  }
  if (patch.defaultAlertThreshold !== undefined) {
    const rawT = Math.trunc(Number(patch.defaultAlertThreshold));
    if (rawT === -1) {
      addDword('DefaultAlertThreshold', -1);
    } else {
      const clamped = Math.max(5, Math.min(50, rawT || 20));
      if (clamped === 20) {
        cmds.push("Remove-ItemProperty -LiteralPath $k -Name 'DefaultAlertThreshold' -ErrorAction SilentlyContinue");
      } else {
        addDword('DefaultAlertThreshold', clamped);
      }
    }
  }
  if (patch.chargedAlert !== undefined) addBool('ChargedAlert', Boolean(patch.chargedAlert));
  if (patch.chargeLimitAlert !== undefined) {
    const rawC = Math.trunc(Number(patch.chargeLimitAlert) || 0);
    const clampedC = rawC <= 0 ? 0 : Math.max(50, Math.min(100, rawC));
    addDword('ChargeLimitAlert', clampedC);
  }
  if (patch.pollIntervalSeconds !== undefined) {
    const poll = Math.max(10, Math.min(600, Math.trunc(Number(patch.pollIntervalSeconds) || 60)));
    addDword('PollIntervalSeconds', poll);
  }
  if (patch.idleAwarePolling !== undefined) addBool('IdleAwarePolling', Boolean(patch.idleAwarePolling));
  if (patch.dimSleepingDevices !== undefined) addBool('DimSleepingDevices', Boolean(patch.dimSleepingDevices));
  if (patch.keepMouseLastKnown !== undefined) addBool('KeepMouseLastKnown', Boolean(patch.keepMouseLastKnown));
  if (patch.recordBatteryHistory !== undefined) addBool('RecordBatteryHistory', Boolean(patch.recordBatteryHistory));
  if (patch.idleControllerDisconnectMinutes !== undefined) {
    const mins = Math.max(0, Math.min(180, Math.trunc(Number(patch.idleControllerDisconnectMinutes) || 0)));
    addDword('IdleControllerDisconnectMinutes', mins);
  }
  if (patch.gameOverlay !== undefined) addBool('KrispyGameOverlay', Boolean(patch.gameOverlay));
  if (patch.overlayNames !== undefined) addBool('BatteryHubOverlayNames', Boolean(patch.overlayNames));
  if (patch.overlayLowOnly !== undefined) addBool('BatteryHubOverlayLowOnly', Boolean(patch.overlayLowOnly));

  cmds.push("Write-Output 'OK'");
  const writeRes = await runPowerShell(cmds.join('\n'), { timeoutMs: 8000 });
  if (!writeRes.stdout.includes('OK')) {
    const current = await getWirelessBatterySettings();
    return {
      success: false,
      settings: current,
      restarted: false,
      error: writeRes.stderr || writeRes.stdout || 'BatteryHub ayarları kaydedilemedi.',
    };
  }

  let restarted = false;
  const runtime = await queryRuntimeAndBluetooth();
  const { exePath } = findInstalledBatteryHub();
  if ((runtime.taskbarRunning || runtime.legacyRunning) && exePath) {
    await new Promise<void>((resolve) => {
      try {
        execFile(exePath, ['--quit'], { windowsHide: true, timeout: 3000 }, () => resolve());
      } catch {
        resolve();
      }
    });
    await runPowerShell(
      "Get-Process -Name 'BatteryHub','WirelessBattery' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
      { timeoutMs: 5000 }
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, 350));
    try {
      const child = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
      });
      child.on('error', () => {});
      child.unref();
      restarted = true;
      await new Promise((r) => setTimeout(r, 900));
    } catch {}
  }

  const settings = await getWirelessBatterySettings();
  return { success: true, settings, restarted };
}
