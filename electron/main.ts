import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  screen,
  shell,
  Tray,
} from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { openStartApp } from './services/startApps';
import { escapePsString, runPowerShell, sanitizeIconFilePath } from './services/psRunner';
import {
  BatchItemInput,
  cancelBatchOperation,
  getAppVersions,
  getInstalledAndUpgradable,
  runBatchOperation,
} from './services/wingetService';
import { getSystemTelemetry, isRunningAsAdmin, MonitorDetail } from './services/systemService';
import {
  cleanSelectedCategories,
  scanCleanerCategories,
  scanLargeFiles,
  scanTreemapFolder,
} from './services/cleanerService';
import {
  cleanStandbyMemory,
  getProcessList,
  getSensorSnapshot,
  killProcess,
} from './services/monitorService';
import {
  applyPrivacyProfile,
  getPrivacyState,
  setPrivacyToggle,
  setServiceState,
} from './services/privacyService';
import {
  addCustomGame,
  clearNvidiaShaderCache,
  getOptimizerState,
  Nvidia3DSettings,
  openNvidiaApp,
  openNvidiaControlPanel,
  removeCustomGame,
  setGameGpuPreference,
  setNvidia3DSettings,
  setPowerCustomSetting,
  setPowerPlan,
  setWindowsTweak,
} from './services/optimizerService';
import {
  DnsPreset,
  getActiveConnections,
  getNetworkAndRepairState,
  openSystemRestoreUi,
  RepairTool,
  runPingSuite,
  runRepairTool,
  runSpeedTest,
  runSystemDiagnostics,
  setDnsPreset,
} from './services/networkService';
import {
  cancelDefenderScan,
  DefenderSettingKey,
  getDefenderStatus,
  openWindowsSecurity,
  setDefenderSetting,
  setRealTimeProtection,
  startDefenderScan,
  updateDefenderSignatures,
} from './services/defenderService';
import {
  backupDrivers,
  getDriverHealthAndUpdates,
  getSystemDrivers,
  installDriverUpdates,
  openWindowsOptionalUpdates,
  restoreDrivers,
} from './services/driverService';
import { getStartupItems, StartupItem, toggleStartupItem } from './services/startupService';
import { getDiskHealthList } from './services/diskHealthService';
import {
  cancelUpdateDownload,
  downloadAndInstallRelease,
  getReleasesHistory,
  pauseUpdateDownload,
} from './services/updaterService';
import {
  copyIsoToMultipleUsbs,
  copyIsoToUsb,
  DirectWinIsoOptions,
  downloadAndLaunchVentoy,
  downloadMicrosoftTool,
  downloadWindowsDirectIso,
  cancelIsoDownload,
  downloadDirectIsoUrl,
  downloadWindowsOfficialTool,
  getLatestVentoy,
  installVentoyToDrives,
  isUsbOperationActive,
  listOtherOsIsos,
  listUsbDrives,
  usbProtectionStatus,
  listWindowsIsoReleases,
  openMicrosoftMct,
  openVentoyJson,
  pauseIsoDownload,
  resumeIsoCopy,
  listUsbIsos,
  loadVentoyPreset,
  readVentoyConfig,
  repairUsbDrive,
  saveVentoyConfig,
  uninstallVentoyFromDrives,
  VentoyConfigOptions,
  VentoyInstallOptions,
} from './services/usbService';
import {
  createFullBackupBundle,
  findFileLockers,
  generateHtmlSystemReport,
  getBiosInfo,
  getContextMenuState,
  restoreFullBackupBundle,
  runAutoMaintenanceNow,
  setWin11ClassicMenu,
  toggleContextMenuItem,
} from './services/toolkitService';
import {
  deleteLeftoverItems,
  getInstalledPrograms,
  InstalledProgram,
  LeftoverItem,
  runProgramUninstall,
  scanProgramLeftovers,
} from './services/uninstallerService';
import {
  findInstalledBatteryHub,
  getWirelessBatterySettings,
  getWirelessBatteryState,
  installOrUpdateBatteryHub,
  openBatteryHubDeviceReport,
  saveWirelessBatterySettings,
  setWirelessBatteryAutoStart,
  startWirelessBatteryTaskbar,
  stopWirelessBatteryTaskbar,
  WirelessBatterySettings,
} from './services/wirelessBatteryService';

// Match the installed Start menu shortcut, including when launched via electron.exe.
const windowsAppId = 'com.merdo44.systemmanagerpro';
const productName = 'System Manager Pro';
if (process.platform === 'win32') app.setAppUserModelId(windowsAppId);

app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'UseEcoQoSForBackgroundProcess,CalculateNativeWinOcclusion');

const RUNNING_ARCH: 'x64' | 'x86' | 'arm64' =
  process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'x64' : 'x86';

process.on('uncaughtException', (err) => {
  console.error('[main] uncaughtException:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[main] unhandledRejection:', reason);
});

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app-logo',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

interface UserSettings {
  theme: 'dark' | 'light';
  uiStyle?: 'minimal' | 'classic';
  defaultSource: 'winget' | 'msstore';
  defaultArch: '' | 'x64' | 'x86' | 'arm64';
  createDesktopShortcut: boolean;
  alwaysRunAsAdmin: boolean;
  adminPromptDismissed: boolean;
  language: 'tr' | 'en';
  minimizeToTray: boolean;
  isoSpeedLimitMBps?: number;
  autoMaintenance: {
    enabled: boolean;
    intervalDays: number;
    cleanTemp: boolean;
    checkUpdates: boolean;
    lastRunAt?: string;
  };
}

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  uiStyle: 'minimal',
  defaultSource: 'winget',
  defaultArch: RUNNING_ARCH,
  createDesktopShortcut: true,
  alwaysRunAsAdmin: false,
  adminPromptDismissed: false,
  language: 'tr',
  minimizeToTray: false,
  isoSpeedLimitMBps: 0,
  autoMaintenance: {
    enabled: false,
    intervalDays: 7,
    cleanTemp: true,
    checkUpdates: true,
  },
};

let mainWindow: BrowserWindow | null = null;
let appTray: Tray | null = null;
let isQuitting = false;
const ICON_CACHE_LIMIT = 400;
const iconCache = new Map<string, string | null>();

function setIconCache(key: string, value: string | null): void {
  if (iconCache.has(key)) {
    iconCache.delete(key);
  } else if (iconCache.size >= ICON_CACHE_LIMIT) {
    const oldestKey = iconCache.keys().next().value;
    if (oldestKey !== undefined) iconCache.delete(oldestKey);
  }
  iconCache.set(key, value);
}

function getAppIconPath(): string | undefined {
  const fileName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const baseDir = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(app.getAppPath(), 'assets');
  const candidate = path.join(baseDir, fileName);
  if (fs.existsSync(candidate)) return candidate;
  const fallback = path.join(baseDir, 'icon.png');
  return fs.existsSync(fallback) ? fallback : undefined;
}

function getLogosDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'logolar');
  }
  return path.join(app.getAppPath(), 'logolar');
}

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings(): UserSettings {
  try {
    const p = getSettingsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {}
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(next: Partial<UserSettings>): UserSettings {
  const merged = { ...loadSettings(), ...next };
  try {
    fs.writeFileSync(getSettingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  } catch {}
  return merged;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    title: productName,
    width: 1360,
    height: 840,
    minWidth: 1120,
    minHeight: 700,
    frame: false,
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden' as const } : {}),
    backgroundColor: '#18181b',
    icon: getAppIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  if (process.platform === 'win32') {
    const executable = '"' + process.execPath + '"';
    mainWindow.setAppDetails({
      appId: windowsAppId,
      appIconPath: getAppIconPath() || process.execPath,
      appIconIndex: 0,
      relaunchDisplayName: productName,
      relaunchCommand: app.isPackaged ? executable : executable + ' "' + app.getAppPath() + '"',
    });
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximizeChanged', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximizeChanged', false);
  });
  mainWindow.on('close', (e) => {
    if (!isQuitting && loadSettings().minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[renderer] render-process-gone:', details);
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || '';
  if (devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow?.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

  // System
  ipcMain.handle('system:telemetry', async () => {
    const telemetry = await getSystemTelemetry();
    if (telemetry.peripherals) {
      try {
        const displays = screen.getAllDisplays();
        const primaryId = screen.getPrimaryDisplay().id;
        const wmiMonitors = telemetry.peripherals!.monitors;
        const usedIndices = new Set<number>();

        const matchedNames: Array<string | null> = displays.map((d) => {
          const label = (d.label || '').trim().toLowerCase();
          if (!label) return null;
          for (let j = 0; j < wmiMonitors.length; j++) {
            if (usedIndices.has(j)) continue;
            const wmiName = wmiMonitors[j].trim();
            const wmiLower = wmiName.toLowerCase();
            if (!wmiLower) continue;
            if (
              wmiLower.includes(label) ||
              label.includes(wmiLower) ||
              label.split(/\s+/).some((tok) => tok.length >= 5 && wmiLower.includes(tok)) ||
              wmiLower.split(/\s+/).some((tok) => tok.length >= 5 && label.includes(tok))
            ) {
              usedIndices.add(j);
              return wmiName;
            }
          }
          return null;
        });

        const monitorDetails: MonitorDetail[] = displays
          .map((d, i) => {
            let name = matchedNames[i];
            if (!name) {
              const unusedIdx = wmiMonitors.findIndex((_m, j) => !usedIndices.has(j));
              if (unusedIdx !== -1) {
                usedIndices.add(unusedIdx);
                name = wmiMonitors[unusedIdx];
              }
            }
            return {
              name: name || d.label || 'Monitör',
              width: Math.round(d.size.width * d.scaleFactor),
              height: Math.round(d.size.height * d.scaleFactor),
              refreshRate: Math.round(d.displayFrequency || 0),
              isPrimary: d.id === primaryId,
            };
          })
          .sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0));
        telemetry.peripherals.monitorDetails = monitorDetails;
      } catch {}
    }
    return telemetry;
  });
  ipcMain.handle('system:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
      return true;
    }
    return false;
  });
  ipcMain.handle('system:relaunchAdmin', async () => {
    return relaunchAsAdmin();
  });
  ipcMain.handle('dialog:selectFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  // Settings
  ipcMain.handle('settings:load', () => loadSettings());
  ipcMain.handle('settings:save', (_e, next: Partial<UserSettings>) => saveSettings(next));

  // Profiles
  ipcMain.handle('profile:export', async (_e, data: unknown) => {
    if (!mainWindow) return { saved: false };
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Kurulum Profilini Dışa Aktar',
      defaultPath: 'system-manager-profil.json',
      filters: [{ name: 'JSON Profil', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2), 'utf8');
    return { saved: true, path: res.filePath };
  });
  ipcMain.handle('profile:import', async () => {
    if (!mainWindow) return { loaded: false };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Kurulum Profili İçe Aktar',
      filters: [{ name: 'JSON Profil', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return { loaded: false };
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      return { loaded: true, data: parsed, path: res.filePaths[0] };
    } catch (err) {
      return { loaded: false, error: (err as Error).message };
    }
  });

  // WinGet
  ipcMain.handle('winget:open', (_e, name:string) => openStartApp(name));
  ipcMain.handle('winget:status', async () => {
    const status=await getInstalledAndUpgradable();
    const hub=findInstalledBatteryHub();
    return {...status,batteryHubPortable:Boolean(hub.exePath),batteryHubVersion:hub.version ?? undefined};
  });
  ipcMain.handle('winget:versions', (_e, id: string) => getAppVersions(id));
  ipcMain.handle(
    'winget:batch',
    (_e, operation: 'install' | 'upgrade' | 'uninstall', items: BatchItemInput[]) =>
      runBatchOperation(operation, items, (ev) => {
        mainWindow?.webContents.send('winget:progress', ev);
      })
  );
  ipcMain.handle('winget:cancel', () => {
    cancelBatchOperation();
    return true;
  });

  // Cleaner
  ipcMain.handle('cleaner:scan', () => scanCleanerCategories());
  ipcMain.handle('cleaner:clean', (_e, ids: string[]) => cleanSelectedCategories(ids));
  ipcMain.handle('cleaner:scanLargeFiles', (_e, minSizeMb?: number) =>
    scanLargeFiles(typeof minSizeMb === 'number' ? minSizeMb : 100)
  );
  ipcMain.handle('cleaner:scanTreemap', (_e, rootPath: string) => scanTreemapFolder(rootPath));

  // Monitor (Sensors, Processes & RAM Cleaner)
  ipcMain.handle('monitor:sensors', () => getSensorSnapshot());
  ipcMain.handle('monitor:processes', () => getProcessList());
  ipcMain.handle('monitor:killProcess', (_e, pid: number) => killProcess(pid));
  ipcMain.handle('monitor:cleanRam', () => cleanStandbyMemory());

  // Privacy & Windows Services
  ipcMain.handle('privacy:state', () => getPrivacyState());
  ipcMain.handle('privacy:setToggle', (_e, id: string, enabled: boolean) =>
    setPrivacyToggle(id, Boolean(enabled))
  );
  ipcMain.handle('privacy:applyProfile', (_e, profile: 'recommended' | 'default') =>
    applyPrivacyProfile(profile === 'default' ? 'default' : 'recommended')
  );
  ipcMain.handle(
    'privacy:setService',
    (_e, name: string, action: 'start' | 'stop' | 'disable' | 'manual' | 'auto') =>
      setServiceState(name, action)
  );
  ipcMain.handle('cleaner:revealFile', (_e, filePath: string) => {
    if (typeof filePath === 'string' && filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    return false;
  });
  ipcMain.handle('cleaner:trashFile', async (_e, filePath: string) => {
    try {
      if (typeof filePath !== 'string' || !filePath || !fs.existsSync(filePath)) {
        return { success: false, error: 'Dosya bulunamadı.' };
      }
      const norm = path.resolve(filePath).toLowerCase();
      if (
        norm.startsWith('c:\\windows\\') ||
        norm.startsWith('c:\\program files\\') ||
        norm.startsWith('c:\\program files (x86)\\')
      ) {
        return { success: false, error: 'Sistem klasöründeki dosyalar güvenlik nedeniyle silinemez.' };
      }
      await shell.trashItem(filePath);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  // App Update Checker (GitHub Releases)
  ipcMain.handle('app:checkUpdate', async () => {
    const currentVersion = app.getVersion();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        'https://api.github.com/repos/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest',
        {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'System-Manager-Pro' },
        }
      );
      clearTimeout(timer);
      if (!res.ok) {
        return { hasUpdate: false, currentVersion, latestVersion: currentVersion, releaseUrl: '' };
      }
      const data = (await res.json()) as { tag_name?: string; html_url?: string };
      const latestRaw = String(data.tag_name || '').replace(/^v/i, '').trim();
      const parseVer = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);
      const curP = parseVer(currentVersion);
      const latP = parseVer(latestRaw);
      let hasUpdate = false;
      for (let i = 0; i < 3; i++) {
        if ((latP[i] || 0) > (curP[i] || 0)) {
          hasUpdate = true;
          break;
        }
        if ((latP[i] || 0) < (curP[i] || 0)) break;
      }
      return {
        hasUpdate,
        currentVersion,
        latestVersion: latestRaw || currentVersion,
        releaseUrl:
          data.html_url ||
          'https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest',
      };
    } catch {
      return { hasUpdate: false, currentVersion, latestVersion: currentVersion, releaseUrl: '' };
    }
  });
  ipcMain.handle('app:releases', () => getReleasesHistory(app.getVersion()));
  ipcMain.handle('app:downloadRelease', async (_e, downloadUrl: string, fileName: string) => {
    const result = await downloadAndInstallRelease(downloadUrl, fileName, (ev) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:downloadProgress', ev);
    });
    if (result.success && result.launched && result.isInstaller && app.isPackaged && process.platform === 'win32') {
      isQuitting = true;
      setImmediate(() => app.quit());
    }
    return result;
  });
  ipcMain.handle('app:pauseUpdateDownload', () => pauseUpdateDownload());
  ipcMain.handle('app:cancelUpdateDownload', () => cancelUpdateDownload());


  // Optimizer
  ipcMain.handle('optimizer:state', () => getOptimizerState());
  ipcMain.handle('optimizer:setPowerPlan', (_e, mode: 'ultimate' | 'high' | 'balanced' | 'saver') =>
    setPowerPlan(mode)
  );
  ipcMain.handle(
    'optimizer:setPowerCustom',
    (
      _e,
      key: 'screenTimeoutMin' | 'sleepTimeoutMin' | 'minCpuPercent' | 'usbSelectiveSuspend',
      value: number | boolean
    ) => setPowerCustomSetting(key, value)
  );
  ipcMain.handle('optimizer:setTweak', (_e, id: string, enabled: boolean) =>
    setWindowsTweak(id, Boolean(enabled))
  );
  ipcMain.handle('optimizer:setGameGpu', (_e, exePath: string, profile: 'default' | 'eco' | 'high') =>
    setGameGpuPreference(exePath, profile)
  );
  ipcMain.handle('optimizer:pickAndAddGame', async () => {
    if (!mainWindow) return { success: false, error: 'Pencere hazır değil.' };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Oyun Yürütülebilir Dosyasını Seç (.exe)',
      filters: [{ name: 'Uygulama / Oyun', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) {
      return { success: false, cancelled: true };
    }
    return addCustomGame(res.filePaths[0]);
  });
  ipcMain.handle('optimizer:removeCustomGame', (_e, id: string) => removeCustomGame(id));
  ipcMain.handle('optimizer:clearNvidiaCache', () => clearNvidiaShaderCache());
  ipcMain.handle('optimizer:openNvidiaPanel', () => openNvidiaControlPanel());
  ipcMain.handle('optimizer:openNvidiaApp', () => openNvidiaApp());
  ipcMain.handle('optimizer:setNvidia3D', (_e, patch: Partial<Nvidia3DSettings>) =>
    setNvidia3DSettings(patch)
  );

  // Network & Repair
  ipcMain.handle('network:state', () => getNetworkAndRepairState());
  ipcMain.handle('network:setDns', (_e, adapterName: string, preset: DnsPreset) =>
    setDnsPreset(adapterName, preset)
  );
  ipcMain.handle('network:pingSuite', () => runPingSuite());
  ipcMain.handle('network:speedTest', () =>
    runSpeedTest((ev) => mainWindow?.webContents.send('network:speedProgress', ev))
  );
  ipcMain.handle('network:diagnose', () => runSystemDiagnostics());
  ipcMain.handle('network:connections', () => getActiveConnections());
  ipcMain.handle('network:openRestoreUi', () => openSystemRestoreUi());
  ipcMain.handle('network:runRepair', (_e, tool: RepairTool) =>
    runRepairTool(tool, (line) => mainWindow?.webContents.send('network:log', line))
  );

  // Defender
  ipcMain.handle('defender:status', () => getDefenderStatus());
  ipcMain.handle('defender:updateSignatures', () =>
    updateDefenderSignatures((line) => mainWindow?.webContents.send('defender:log', line))
  );
  ipcMain.handle(
    'defender:scan',
    (_e, scanType: 'QuickScan' | 'FullScan' | 'CustomScan', customPath?: string) =>
      startDefenderScan(scanType, customPath, (line) =>
        mainWindow?.webContents.send('defender:log', line)
      )
  );
  ipcMain.handle('defender:cancel', () => {
    cancelDefenderScan();
    return true;
  });
  ipcMain.handle('defender:setRealTime', (_e, enabled: boolean) =>
    setRealTimeProtection(Boolean(enabled))
  );
  ipcMain.handle('defender:setSetting', (_e, setting: DefenderSettingKey, enabled: boolean) =>
    setDefenderSetting(setting, Boolean(enabled))
  );
  ipcMain.handle(
    'defender:openSecurity',
    (_e, section?: 'home' | 'history' | 'virus' | 'ransomware' | 'appbrowser') => openWindowsSecurity(section)
  );

  // Native icon extraction
  const extractIconViaPowerShell = async (targetPath: string): Promise<string | null> => {
    const escaped = escapePsString(targetPath);
    const script = `
      try {
        Add-Type -AssemblyName System.Drawing -ErrorAction Stop
        $icon = [System.Drawing.Icon]::ExtractAssociatedIcon('${escaped}')
        if ($null -eq $icon) { exit 0 }
        $bmp = $icon.ToBitmap()
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $b64 = [Convert]::ToBase64String($ms.ToArray())
        $ms.Dispose()
        $bmp.Dispose()
        $icon.Dispose()
        Write-Output "data:image/png;base64,$b64"
      } catch {
        exit 0
      }
    `;
    const res = await runPowerShell(script, { timeoutMs: 4000 });
    const out = res.stdout.trim();
    return out.startsWith('data:image/png;base64,') ? out : null;
  };

  ipcMain.handle('icon:getFileIcon', async (_e, filePath: string) => {
    try {
      const cleanPath = sanitizeIconFilePath(filePath);
      if (!cleanPath) return null;
      const cacheKey = cleanPath.toLowerCase();
      if (iconCache.has(cacheKey)) {
        return iconCache.get(cacheKey) ?? null;
      }
      if (!fs.existsSync(cleanPath)) {
        setIconCache(cacheKey, null);
        return null;
      }
      const stat = fs.statSync(cleanPath);
      if (stat.isDirectory()) {
        setIconCache(cacheKey, null);
        return null;
      }
      const lower = cleanPath.toLowerCase();
      let img = nativeImage.createEmpty();

      if (lower.endsWith('.ico') || lower.endsWith('.png')) {
        img = nativeImage.createFromPath(cleanPath);
      } else if (lower.endsWith('.exe')) {
        const dir = path.dirname(cleanPath);
        const base = path.basename(cleanPath, path.extname(cleanPath));
        const siblingCandidates = [
          path.join(dir, 'icon.ico'),
          path.join(dir, `${base}.ico`),
        ];
        for (const candidate of siblingCandidates) {
          if (fs.existsSync(candidate)) {
            const loaded = nativeImage.createFromPath(candidate);
            if (!loaded.isEmpty()) {
              img = loaded;
              break;
            }
          }
        }
        if (img.isEmpty()) {
          img = await app.getFileIcon(cleanPath, { size: 'large' });
        }
      }

      if (img.isEmpty() && !lower.endsWith('.ico') && !lower.endsWith('.png')) {
        img = await app.getFileIcon(cleanPath, { size: 'large' });
      }

      let dataUrl: string | null = !img.isEmpty() ? img.toDataURL() : null;
      if (!dataUrl && process.platform === 'win32' && lower.endsWith('.exe')) {
        dataUrl = await extractIconViaPowerShell(cleanPath);
      }

      setIconCache(cacheKey, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  });

  // Disk Health (CrystalDiskInfo-style S.M.A.R.T.)
  ipcMain.handle('diskHealth:list', () => getDiskHealthList());
  ipcMain.handle('diskHealth:export', async (_e, content: string, ext: 'txt' | 'json') => {
    if (!mainWindow) return { saved: false };
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Disk Sağlığı Raporunu Dışa Aktar',
      defaultPath: `disk-sagligi-rapor.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, content, 'utf8');
    return { saved: true, path: res.filePath };
  });

  // Drivers
  ipcMain.handle('drivers:list', () => getSystemDrivers());
  ipcMain.handle('drivers:checkUpdates', () => getDriverHealthAndUpdates());
  ipcMain.handle('drivers:installUpdates', (_e, updateIds: string[]) =>
    installDriverUpdates(updateIds, (line) => mainWindow?.webContents.send('drivers:log', line))
  );
  ipcMain.handle('drivers:backup', (_e, destDir: string) =>
    backupDrivers(destDir, (line) => mainWindow?.webContents.send('drivers:log', line))
  );
  ipcMain.handle('drivers:restore', (_e, sourceDir: string) =>
    restoreDrivers(sourceDir, (line) => mainWindow?.webContents.send('drivers:log', line))
  );
  ipcMain.handle('drivers:openOptionalUpdates', () => openWindowsOptionalUpdates());
  ipcMain.handle('drivers:export', async (_e, content: string, ext: 'json' | 'csv') => {
    if (!mainWindow) return { saved: false };
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Sürücü Envanterini Dışa Aktar',
      defaultPath: `suruculer.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (res.canceled || !res.filePath) return { saved: false };
    fs.writeFileSync(res.filePath, content, 'utf8');
    return { saved: true, path: res.filePath };
  });

  // Startup
  ipcMain.handle('startup:list', () => getStartupItems());
  ipcMain.handle('startup:toggle', (_e, item: StartupItem, enabled: boolean) =>
    toggleStartupItem(item, enabled)
  );

  // Deep Uninstaller
  ipcMain.handle('uninstaller:list', () => getInstalledPrograms());
  ipcMain.handle(
    'uninstaller:scanLeftovers',
    (_e, name: string, publisher: string, installLocation: string) =>
      scanProgramLeftovers(name, publisher, installLocation)
  );
  ipcMain.handle('uninstaller:uninstall', (_e, program: InstalledProgram) =>
    runProgramUninstall(program)
  );
  ipcMain.handle('uninstaller:deleteLeftovers', (_e, items: LeftoverItem[]) =>
    deleteLeftoverItems(items)
  );

  // USB & Ventoy / Windows ISO Center
  ipcMain.handle('usb:protectionStatus', usbProtectionStatus);
  ipcMain.handle('usb:openAutoPlay', () => shell.openExternal('ms-settings:autoplay').then(() => true, () => false));
  ipcMain.handle('usb:list', () => listUsbDrives());
  ipcMain.handle('usb:latestVentoy', () => getLatestVentoy());
  ipcMain.handle('usb:launchVentoy', () =>
    downloadAndLaunchVentoy((ev) => mainWindow?.webContents.send('usb:ventoyProgress', ev))
  );
  ipcMain.handle('usb:installVentoy', (_e, options: VentoyInstallOptions) =>
    installVentoyToDrives(options, (ev) => mainWindow?.webContents.send('usb:ventoyProgress', ev))
  );
  ipcMain.handle('usb:downloadWindowsTool', (_e, osVersion: 'win11' | 'win10') =>
    downloadWindowsOfficialTool(osVersion, (ev) => mainWindow?.webContents.send('usb:isoProgress', ev))
  );
  ipcMain.handle('usb:pauseIsoDownload', () => pauseIsoDownload());
  ipcMain.handle('usb:resumeIsoCopy', () => resumeIsoCopy());
  ipcMain.handle('usb:cancelIsoDownload', () => cancelIsoDownload());
  ipcMain.handle('usb:copyIsoMulti', (_e, isoPath: string, targetDriveLetters: string[]) =>
    copyIsoToMultipleUsbs(isoPath, targetDriveLetters, (ev) =>
      mainWindow?.webContents.send('usb:isoProgress', ev)
    )
  );
  ipcMain.handle('usb:listWinReleases', (_e, winVer: '11' | '10') =>
    listWindowsIsoReleases(winVer === '10' ? '10' : '11')
  );
  ipcMain.handle('usb:repairDrive', (_e, diskNumber: number) => repairUsbDrive(diskNumber));
  ipcMain.handle('usb:uninstallVentoy', (_e, diskNumbers: number[], backupAndRestore = true, label: string, deviceIds: string[]) =>
    uninstallVentoyFromDrives(diskNumbers, backupAndRestore !== false, (ev) =>
      mainWindow?.webContents.send('usb:ventoyProgress', ev), label, deviceIds
    )
  );
  ipcMain.handle('usb:downloadWinIso', (_e, opts: DirectWinIsoOptions) =>
    downloadWindowsDirectIso(opts, (ev) => mainWindow?.webContents.send('usb:isoProgress', ev))
  );
  ipcMain.handle('usb:listOtherOsIsos', (_e, os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint') =>
    listOtherOsIsos(os)
  );
  ipcMain.handle(
    'usb:downloadDirectIsoUrl',
    (
      _e,
      opts: {
        url: string;
        fileName?: string;
        copyToUsbLetters?: string[];
        directToUsb?: boolean;
        customDownloadDir?: string;
        maxSpeedMBps?: number;
      }
    ) =>
      downloadDirectIsoUrl(opts, (ev) => mainWindow?.webContents.send('usb:isoProgress', ev))
  );
  ipcMain.handle('usb:pickIso', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'ISO Dosyası Seç',
      filters: [{ name: 'Disk İmajı (*.iso)', extensions: ['iso'] }],
      properties: ['openFile'],
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });
  ipcMain.handle('usb:copyIso', (_e, isoPath: string, targetDriveLetter: string) =>
    copyIsoToUsb(isoPath, targetDriveLetter, (ev) => mainWindow?.webContents.send('usb:isoProgress', ev))
  );
  ipcMain.handle('usb:openOsPage', (_e, osVersion: 'win11' | 'win10' | 'ubuntu' | 'mint') =>
    downloadMicrosoftTool(osVersion)
  );
  ipcMain.handle('usb:openMct', (_e, osVersion: 'win11' | 'win10') => openMicrosoftMct(osVersion));
  ipcMain.handle('usb:readVentoyConfig', (_e, driveLetter: string) => readVentoyConfig(driveLetter));
  ipcMain.handle('usb:loadVentoyPreset', () => loadVentoyPreset());
  ipcMain.handle('usb:listUsbIsos', (_e, driveLetter: string) => listUsbIsos(driveLetter));
  ipcMain.handle('usb:saveVentoyConfig', (_e, driveLetters: string[], cfg: VentoyConfigOptions, deviceIds: string[]) =>
    saveVentoyConfig(driveLetters, cfg, deviceIds)
  );
  ipcMain.handle('usb:openVentoyJson', (_e, driveLetter: string) => openVentoyJson(driveLetter));
  ipcMain.handle('usb:pickImage', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Ventoy Arka Plan Görseli Seç',
      filters: [{ name: 'Görsel (*.png, *.jpg, *.jpeg)', extensions: ['png', 'jpg', 'jpeg'] }],
      properties: ['openFile'],
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });

  // Toolkit (LockHunter, Context Menu, HTML Report, Full Backup, Auto-Maintenance)
  ipcMain.handle('toolkit:pickLockedFile', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Kilitli Dosya Seç',
      properties: ['openFile'],
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });
  ipcMain.handle('toolkit:findLockers', (_e, targetPath: string) => findFileLockers(targetPath));
  ipcMain.handle('toolkit:contextMenuState', () => getContextMenuState());
  ipcMain.handle('toolkit:setClassicMenu', (_e, enabled: boolean) => setWin11ClassicMenu(Boolean(enabled)));
  ipcMain.handle('toolkit:toggleContextItem', (_e, regPath: string, enabled: boolean) =>
    toggleContextMenuItem(regPath, Boolean(enabled))
  );
  ipcMain.handle('toolkit:exportHtmlReport', async () => {
    if (!mainWindow) return { success: false, cancelled: true };
    const dateStamp = new Date().toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Detaylı Sistem Raporu Kaydet',
      defaultPath: `SystemManagerPro-Rapor-${dateStamp}.html`,
      filters: [{ name: 'HTML Rapor', extensions: ['html'] }],
    });
    if (res.canceled || !res.filePath) return { success: false, cancelled: true };
    return generateHtmlSystemReport(res.filePath);
  });
  ipcMain.handle('toolkit:biosInfo', () => getBiosInfo());
  ipcMain.handle(
    'toolkit:createFullBackup',
    async (_e, includeDrivers: boolean, installedAppIds: string[]) => {
      if (!mainWindow) return { success: false, bundleDir: '', appCount: 0, hasDriverBackup: false, cancelled: true };
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Tam Yedekleme Klasörü Seç',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) {
        return { success: false, bundleDir: '', appCount: 0, hasDriverBackup: false, cancelled: true };
      }
      return createFullBackupBundle(
        res.filePaths[0],
        loadSettings() as unknown as Record<string, unknown>,
        Array.isArray(installedAppIds) ? installedAppIds : [],
        Boolean(includeDrivers)
      );
    }
  );
  ipcMain.handle('toolkit:restoreFullBackup', async () => {
    if (!mainWindow) return { success: false, cancelled: true };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'SMP Tam Yedek Klasörünü Seç (manifest.json içeren)',
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return { success: false, cancelled: true };
    return restoreFullBackupBundle(res.filePaths[0]);
  });
  ipcMain.handle('toolkit:runMaintenance', async () => {
    const s = loadSettings();
    const result = await runAutoMaintenanceNow({ cleanTemp: s.autoMaintenance?.cleanTemp ?? true });
    saveSettings({
      autoMaintenance: {
        ...(s.autoMaintenance || DEFAULT_SETTINGS.autoMaintenance),
        lastRunAt: result.ranAt,
      },
    });
    return result;
  });

  // Wireless Device Battery Monitor (BatteryHub companion engine)
  ipcMain.handle('battery:state', (_e, forceRefresh?: boolean) =>
    getWirelessBatteryState(Boolean(forceRefresh))
  );
  ipcMain.handle('battery:install', () => installOrUpdateBatteryHub());
  ipcMain.handle('battery:startTaskbar', () => startWirelessBatteryTaskbar());
  ipcMain.handle('battery:stopTaskbar', () => stopWirelessBatteryTaskbar());
  ipcMain.handle('battery:setAutoStart', (_e, enabled: boolean) =>
    setWirelessBatteryAutoStart(Boolean(enabled))
  );
  ipcMain.handle('battery:reportDevice', () => openBatteryHubDeviceReport());
  ipcMain.handle('battery:getSettings', () => getWirelessBatterySettings());
  ipcMain.handle('battery:saveSettings', (_e, patch: Partial<WirelessBatterySettings>) =>
    saveWirelessBatterySettings(patch)
  );
}

function setupSystemTray(): void {
  try {
    const iconPath = getAppIconPath();
    if (!iconPath) return;
    appTray = new Tray(iconPath);
    appTray.setToolTip('System Manager Pro');
    const menu = Menu.buildFromTemplate([
      {
        label: "System Manager Pro'yu Aç",
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          } else {
            createWindow();
          }
        },
      },
      {
        label: 'Standart RAM Temizleyici',
        click: async () => {
          try {
            const res = await cleanStandbyMemory();
            const mb = Math.round((res.freedBytes || 0) / 1048576);
            if (Notification.isSupported()) {
              new Notification({
                title: 'Standart RAM Temizleyici',
                body: `${mb} MB bellek boşaltıldı.`,
              }).show();
            }
          } catch {}
        },
      },
      { type: 'separator' },
      {
        label: 'Çıkış',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    appTray.setContextMenu(menu);
    appTray.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) mainWindow.focus();
        else mainWindow.show();
      }
    });
  } catch {}
}

async function relaunchAsAdmin(): Promise<boolean> {
  const exe = process.execPath.replace(/'/g, "''");
  const args = app.isPackaged ? '' : `-ArgumentList '${app.getAppPath().replace(/'/g, "''")}'`;
  const res = await runPowerShell(
    `try { Start-Process -FilePath '${exe}' ${args} -Verb RunAs -ErrorAction Stop; Write-Output 'OK' } catch { Write-Output 'CANCELLED' }`
  );
  if (res.stdout.includes('OK')) {
    isQuitting = true;
    app.quit();
    return true;
  }
  return false;
}

function setupLocalBuildAutoReload(): void {
  if (app.isPackaged || process.env.VITE_DEV_SERVER_URL) return;
  const appRoot = app.getAppPath();
  const frontendFile = path.join(appRoot, 'dist', 'index.html');
  const backendDir = path.join(appRoot, 'dist-electron');

  const hashFile = (p: string): string => {
    try {
      if (fs.existsSync(p)) {
        return crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex');
      }
    } catch {}
    return '';
  };

  const snapshotBackend = (): string => {
    const parts: string[] = [];
    const check = (p: string) => {
      const h = hashFile(p);
      if (h) parts.push(`${path.basename(p)}:${h}`);
    };
    check(path.join(backendDir, 'main.js'));
    check(path.join(backendDir, 'preload.js'));
    const servicesDir = path.join(backendDir, 'services');
    try {
      if (fs.existsSync(servicesDir)) {
        for (const f of fs.readdirSync(servicesDir).sort()) {
          if (f.endsWith('.js')) check(path.join(servicesDir, f));
        }
      }
    } catch {}
    return parts.join('|');
  };

  const getFrontendSig = (): string => {
    const parts: string[] = [];
    const idxHash = hashFile(frontendFile);
    if (idxHash) parts.push(`index.html:${idxHash}`);
    const assetsDir = path.join(appRoot, 'dist', 'assets');
    try {
      if (fs.existsSync(assetsDir)) {
        for (const f of fs.readdirSync(assetsDir).sort()) {
          const h = hashFile(path.join(assetsDir, f));
          if (h) parts.push(`${f}:${h}`);
        }
      }
    } catch {}
    return parts.join('|');
  };

  let lastBackendSig = snapshotBackend();
  let lastFrontendSig = getFrontendSig();
  let relaunchTimer: NodeJS.Timeout | null = null;
  let reloadTimer: NodeJS.Timeout | null = null;

  const scheduleRelaunch = () => {
    if (relaunchTimer) clearTimeout(relaunchTimer);
    relaunchTimer = setTimeout(() => {
      if (isUsbOperationActive()) {
        scheduleRelaunch();
        return;
      }
      app.relaunch({ execPath: process.execPath, args: [app.getAppPath()] });
      isQuitting = true;
      app.exit(0);
    }, 1500);
  };

  const timer = setInterval(() => {
    const nextBackend = snapshotBackend();
    if (nextBackend && nextBackend !== lastBackendSig) {
      lastBackendSig = nextBackend;
      scheduleRelaunch();
      return;
    }

    const nextFrontend = getFrontendSig();
    if (nextFrontend && nextFrontend !== lastFrontendSig) {
      lastFrontendSig = nextFrontend;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reloadIgnoringCache();
        }
      }, 800);
    }
  }, 1800);

  app.on('before-quit', () => {
    clearInterval(timer);
    if (relaunchTimer) clearTimeout(relaunchTimer);
    if (reloadTimer) clearTimeout(reloadTimer);
  });
}

app.whenReady().then(async () => {
  const settings = loadSettings();
  const hasRemoteDebug = process.argv.some((arg) => arg.startsWith('--remote-debugging-port'));
  if (settings.alwaysRunAsAdmin === true && !hasRemoteDebug && process.platform === 'win32') {
    try {
      const admin = await isRunningAsAdmin();
      if (!admin) {
        const launched = await relaunchAsAdmin();
        if (launched) return;
      }
    } catch {}
  }

  const logosDir = path.resolve(getLogosDir());
  protocol.registerFileProtocol('app-logo', (request, callback) => {
    try {
      const stripped = request.url.replace(/^app-logo:\/\/+/i, '').split(/[?#]/)[0].replace(/\/+$/, '');
      let rawName = stripped;
      try {
        rawName = decodeURIComponent(stripped);
      } catch {
        rawName = stripped;
      }
      const safeName = path.basename(rawName);
      if (!safeName || safeName === '.' || safeName === '..') {
        callback({ error: -6 });
        return;
      }
      const fullPath = path.resolve(logosDir, safeName);
      if (!fullPath.startsWith(logosDir + path.sep)) {
        callback({ error: -6 });
        return;
      }
      if (fs.existsSync(fullPath)) {
        callback({ path: fullPath });
      } else {
        callback({ error: -6 });
      }
    } catch {
      callback({ error: -6 });
    }
  });

  registerIpcHandlers();
  createWindow();
  setupSystemTray();
  setupLocalBuildAutoReload();
  if (process.platform === 'win32') {
    isRunningAsAdmin()
      .then((admin) => {
        if (admin) {
          return runPowerShell(
            "Start-Service -Name 'ShellHWDetection' -ErrorAction SilentlyContinue",
            { timeoutMs: 5000 }
          );
        }
        return undefined;
      })
      .catch(() => {});
  }

  app.on('before-quit', () => {
    isQuitting = true;
  });

  // Auto-maintenance background check (runs 15s after launch if interval elapsed)
  setTimeout(async () => {
    const s = loadSettings();
    if (!s.autoMaintenance?.enabled) return;
    const last = s.autoMaintenance.lastRunAt ? Date.parse(s.autoMaintenance.lastRunAt) : 0;
    const dueMs = (s.autoMaintenance.intervalDays || 7) * 86400 * 1000;
    if (Date.now() - last >= dueMs) {
      try {
        const res = await runAutoMaintenanceNow({ cleanTemp: s.autoMaintenance.cleanTemp });
        saveSettings({
          autoMaintenance: { ...s.autoMaintenance, lastRunAt: res.ranAt },
        });
        if (Notification.isSupported() && res.freedBytes > 0) {
          new Notification({
            title: 'Otomatik Bakım Tamamlandı',
            body: `${Math.round(res.freedBytes / 1048576)} MB geçici dosya temizlendi.`,
          }).show();
        }
      } catch {}
    }
  }, 15000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
