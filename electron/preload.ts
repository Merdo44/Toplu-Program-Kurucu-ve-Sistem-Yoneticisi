import { contextBridge, ipcRenderer } from 'electron';

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizeChanged: (cb: (isMax: boolean) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
      ipcRenderer.on('window:maximizeChanged', handler);
      return () => ipcRenderer.removeListener('window:maximizeChanged', handler);
    },
  },
  system: {
    telemetry: () => ipcRenderer.invoke('system:telemetry'),
    openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
    relaunchAdmin: () => ipcRenderer.invoke('system:relaunchAdmin'),
    selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (next: Record<string, unknown>) => ipcRenderer.invoke('settings:save', next),
  },
  profile: {
    export: (data: unknown) => ipcRenderer.invoke('profile:export', data),
    import: () => ipcRenderer.invoke('profile:import'),
  },
  winget: {
    open: (name:string) => ipcRenderer.invoke('winget:open',name),
    status: () => ipcRenderer.invoke('winget:status'),
    versions: (id: string) => ipcRenderer.invoke('winget:versions', id),
    batch: (operation: 'install' | 'upgrade' | 'uninstall', items: unknown[]) =>
      ipcRenderer.invoke('winget:batch', operation, items),
    cancel: () => ipcRenderer.invoke('winget:cancel'),
    onProgress: (cb: (ev: unknown) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: unknown) => cb(ev);
      ipcRenderer.on('winget:progress', handler);
      return () => ipcRenderer.removeListener('winget:progress', handler);
    },
  },
  cleaner: {
    scan: () => ipcRenderer.invoke('cleaner:scan'),
    clean: (ids: string[]) => ipcRenderer.invoke('cleaner:clean', ids),
    scanLargeFiles: (minSizeMb?: number) => ipcRenderer.invoke('cleaner:scanLargeFiles', minSizeMb),
    scanTreemap: (rootPath: string) => ipcRenderer.invoke('cleaner:scanTreemap', rootPath),
    revealFile: (filePath: string) => ipcRenderer.invoke('cleaner:revealFile', filePath),
    trashFile: (filePath: string) => ipcRenderer.invoke('cleaner:trashFile', filePath),
  },
  monitor: {
    sensors: () => ipcRenderer.invoke('monitor:sensors'),
    processes: () => ipcRenderer.invoke('monitor:processes'),
    killProcess: (pid: number) => ipcRenderer.invoke('monitor:killProcess', pid),
    cleanRam: () => ipcRenderer.invoke('monitor:cleanRam'),
  },
  privacy: {
    state: () => ipcRenderer.invoke('privacy:state'),
    setToggle: (id: string, enabled: boolean) => ipcRenderer.invoke('privacy:setToggle', id, enabled),
    applyProfile: (profile: 'recommended' | 'default') =>
      ipcRenderer.invoke('privacy:applyProfile', profile),
    setService: (name: string, action: 'start' | 'stop' | 'disable' | 'manual' | 'auto') =>
      ipcRenderer.invoke('privacy:setService', name, action),
  },
  app: {
    checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
    releases: () => ipcRenderer.invoke('app:releases'),
    downloadRelease: (downloadUrl: string, fileName: string) =>
      ipcRenderer.invoke('app:downloadRelease', downloadUrl, fileName),
    pauseUpdateDownload: () => ipcRenderer.invoke('app:pauseUpdateDownload'),
    cancelUpdateDownload: () => ipcRenderer.invoke('app:cancelUpdateDownload'),
    onDownloadProgress: (cb: (ev: unknown) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: unknown) => cb(ev);
      ipcRenderer.on('app:downloadProgress', handler);
      return () => ipcRenderer.removeListener('app:downloadProgress', handler);
    },
  },
  optimizer: {
    state: () => ipcRenderer.invoke('optimizer:state'),
    setPowerPlan: (mode: 'ultimate' | 'high' | 'balanced' | 'saver') =>
      ipcRenderer.invoke('optimizer:setPowerPlan', mode),
    setPowerCustom: (
      key: 'screenTimeoutMin' | 'sleepTimeoutMin' | 'minCpuPercent' | 'usbSelectiveSuspend',
      value: number | boolean
    ) => ipcRenderer.invoke('optimizer:setPowerCustom', key, value),
    setTweak: (id: string, enabled: boolean) =>
      ipcRenderer.invoke('optimizer:setTweak', id, enabled),
    setGameGpu: (exePath: string, profile: 'default' | 'eco' | 'high') =>
      ipcRenderer.invoke('optimizer:setGameGpu', exePath, profile),
    pickAndAddGame: () => ipcRenderer.invoke('optimizer:pickAndAddGame'),
    removeCustomGame: (id: string) => ipcRenderer.invoke('optimizer:removeCustomGame', id),
    clearNvidiaCache: () => ipcRenderer.invoke('optimizer:clearNvidiaCache'),
    openNvidiaPanel: () => ipcRenderer.invoke('optimizer:openNvidiaPanel'),
    openNvidiaApp: () => ipcRenderer.invoke('optimizer:openNvidiaApp'),
    setNvidia3D: (patch: Record<string, unknown>) => ipcRenderer.invoke('optimizer:setNvidia3D', patch),
  },
  network: {
    state: () => ipcRenderer.invoke('network:state'),
    setDns: (
      adapterName: string,
      preset:
        | 'auto'
        | 'cloudflare'
        | 'cloudflareFamily'
        | 'google'
        | 'adguard'
        | 'opendns'
        | 'quad9'
        | 'yandex'
    ) => ipcRenderer.invoke('network:setDns', adapterName, preset),
    pingSuite: () => ipcRenderer.invoke('network:pingSuite'),
    speedTest: () => ipcRenderer.invoke('network:speedTest'),
    onSpeedProgress: (cb: (ev: unknown) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: unknown) => cb(ev);
      ipcRenderer.on('network:speedProgress', handler);
      return () => ipcRenderer.removeListener('network:speedProgress', handler);
    },
    diagnose: () => ipcRenderer.invoke('network:diagnose'),
    connections: () => ipcRenderer.invoke('network:connections'),
    openRestoreUi: () => ipcRenderer.invoke('network:openRestoreUi'),
    runRepair: (tool: 'flushdns' | 'winsock' | 'sfc' | 'dism' | 'restorePoint') =>
      ipcRenderer.invoke('network:runRepair', tool),
    onLog: (cb: (line: string) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, line: string) => cb(line);
      ipcRenderer.on('network:log', handler);
      return () => ipcRenderer.removeListener('network:log', handler);
    },
  },
  defender: {
    status: () => ipcRenderer.invoke('defender:status'),
    updateSignatures: () => ipcRenderer.invoke('defender:updateSignatures'),
    scan: (scanType: 'QuickScan' | 'FullScan' | 'CustomScan', customPath?: string) =>
      ipcRenderer.invoke('defender:scan', scanType, customPath),
    cancel: () => ipcRenderer.invoke('defender:cancel'),
    setRealTime: (enabled: boolean) => ipcRenderer.invoke('defender:setRealTime', enabled),
    setSetting: (setting: 'realTime' | 'ransomware' | 'cloud' | 'samples' | 'pua', enabled: boolean) =>
      ipcRenderer.invoke('defender:setSetting', setting, enabled),
    openSecurity: (section?: 'home' | 'history' | 'virus' | 'ransomware' | 'appbrowser') =>
      ipcRenderer.invoke('defender:openSecurity', section),
    onLog: (cb: (line: string) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, line: string) => cb(line);
      ipcRenderer.on('defender:log', handler);
      return () => ipcRenderer.removeListener('defender:log', handler);
    },
  },
  icon: {
    getFileIcon: (filePath: string) => ipcRenderer.invoke('icon:getFileIcon', filePath),
  },
  diskHealth: {
    list: () => ipcRenderer.invoke('diskHealth:list'),
    export: (content: string, ext: 'txt' | 'json') =>
      ipcRenderer.invoke('diskHealth:export', content, ext),
  },
  drivers: {
    list: () => ipcRenderer.invoke('drivers:list'),
    checkUpdates: () => ipcRenderer.invoke('drivers:checkUpdates'),
    installUpdates: (updateIds: string[]) => ipcRenderer.invoke('drivers:installUpdates', updateIds),
    backup: (destDir: string) => ipcRenderer.invoke('drivers:backup', destDir),
    restore: (sourceDir: string) => ipcRenderer.invoke('drivers:restore', sourceDir),
    openOptionalUpdates: () => ipcRenderer.invoke('drivers:openOptionalUpdates'),
    onLog: (cb: (line: string) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, line: string) => cb(line);
      ipcRenderer.on('drivers:log', handler);
      return () => ipcRenderer.removeListener('drivers:log', handler);
    },
    export: (content: string, ext: 'json' | 'csv') => ipcRenderer.invoke('drivers:export', content, ext),
  },
  startup: {
    list: () => ipcRenderer.invoke('startup:list'),
    toggle: (item: unknown, enabled: boolean) => ipcRenderer.invoke('startup:toggle', item, enabled),
  },
  uninstaller: {
    list: () => ipcRenderer.invoke('uninstaller:list'),
    scanLeftovers: (name: string, publisher: string, installLocation: string) =>
      ipcRenderer.invoke('uninstaller:scanLeftovers', name, publisher, installLocation),
    uninstall: (program: unknown) => ipcRenderer.invoke('uninstaller:uninstall', program),
    deleteLeftovers: (items: unknown[]) => ipcRenderer.invoke('uninstaller:deleteLeftovers', items),
  },
  usb: {
    protectionStatus: () => ipcRenderer.invoke('usb:protectionStatus'),
    openAutoPlay: () => ipcRenderer.invoke('usb:openAutoPlay'),
    list: () => ipcRenderer.invoke('usb:list'),
    latestVentoy: () => ipcRenderer.invoke('usb:latestVentoy'),
    launchVentoy: () => ipcRenderer.invoke('usb:launchVentoy'),
    installVentoy: (options: unknown) => ipcRenderer.invoke('usb:installVentoy', options),
    downloadWindowsTool: (osVersion: 'win11' | 'win10') =>
      ipcRenderer.invoke('usb:downloadWindowsTool', osVersion),
    pauseIsoDownload: () => ipcRenderer.invoke('usb:pauseIsoDownload'),
    resumeIsoCopy: () => ipcRenderer.invoke('usb:resumeIsoCopy'),
    cancelIsoDownload: () => ipcRenderer.invoke('usb:cancelIsoDownload'),
    onVentoyProgress: (cb: (ev: { percent: number; status: string }) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: { percent: number; status: string }) => cb(ev);
      ipcRenderer.on('usb:ventoyProgress', handler);
      return () => ipcRenderer.removeListener('usb:ventoyProgress', handler);
    },
    pickIso: () => ipcRenderer.invoke('usb:pickIso'),
    copyIso: (isoPath: string, targetDriveLetter: string) =>
      ipcRenderer.invoke('usb:copyIso', isoPath, targetDriveLetter),
    copyIsoMulti: (isoPath: string, targetDriveLetters: string[]) =>
      ipcRenderer.invoke('usb:copyIsoMulti', isoPath, targetDriveLetters),
    listWinReleases: (winVer: '11' | '10') => ipcRenderer.invoke('usb:listWinReleases', winVer),
    listOtherOsIsos: (os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint') =>
      ipcRenderer.invoke('usb:listOtherOsIsos', os),
    repairDrive: (diskNumber: number) => ipcRenderer.invoke('usb:repairDrive', diskNumber),
    uninstallVentoy: (diskNumbers: number[], backupAndRestore = true, label: string, deviceIds: string[]) =>
      ipcRenderer.invoke('usb:uninstallVentoy', diskNumbers, backupAndRestore, label, deviceIds),
    downloadWinIso: (opts: unknown) => ipcRenderer.invoke('usb:downloadWinIso', opts),
    downloadDirectIsoUrl: (opts: unknown) => ipcRenderer.invoke('usb:downloadDirectIsoUrl', opts),
    onIsoProgress: (cb: (ev: unknown) => void) => {
      const handler = (_e: Electron.IpcRendererEvent, ev: unknown) => cb(ev);
      ipcRenderer.on('usb:isoProgress', handler);
      return () => ipcRenderer.removeListener('usb:isoProgress', handler);
    },
    openOsPage: (osVersion: 'win11' | 'win10' | 'ubuntu' | 'mint') =>
      ipcRenderer.invoke('usb:openOsPage', osVersion),
    openMct: (osVersion: 'win11' | 'win10') => ipcRenderer.invoke('usb:openMct', osVersion),
    readVentoyConfig: (driveLetter: string) => ipcRenderer.invoke('usb:readVentoyConfig', driveLetter),
    loadVentoyPreset: () => ipcRenderer.invoke('usb:loadVentoyPreset'),
    listUsbIsos: (driveLetter: string) => ipcRenderer.invoke('usb:listUsbIsos', driveLetter),
    saveVentoyConfig: (driveLetters: string[], cfg: unknown, deviceIds: string[]) =>
      ipcRenderer.invoke('usb:saveVentoyConfig', driveLetters, cfg, deviceIds),
    openVentoyJson: (driveLetter: string) => ipcRenderer.invoke('usb:openVentoyJson', driveLetter),
    pickImage: () => ipcRenderer.invoke('usb:pickImage'),
  },
  toolkit: {
    pickLockedFile: () => ipcRenderer.invoke('toolkit:pickLockedFile'),
    findLockers: (targetPath: string) => ipcRenderer.invoke('toolkit:findLockers', targetPath),
    contextMenuState: () => ipcRenderer.invoke('toolkit:contextMenuState'),
    setClassicMenu: (enabled: boolean) => ipcRenderer.invoke('toolkit:setClassicMenu', enabled),
    toggleContextItem: (regPath: string, enabled: boolean) =>
      ipcRenderer.invoke('toolkit:toggleContextItem', regPath, enabled),
    exportHtmlReport: () => ipcRenderer.invoke('toolkit:exportHtmlReport'),
    biosInfo: () => ipcRenderer.invoke('toolkit:biosInfo'),
    createFullBackup: (includeDrivers: boolean, installedAppIds: string[]) =>
      ipcRenderer.invoke('toolkit:createFullBackup', includeDrivers, installedAppIds),
    restoreFullBackup: () => ipcRenderer.invoke('toolkit:restoreFullBackup'),
    runMaintenance: () => ipcRenderer.invoke('toolkit:runMaintenance'),
  },
  battery: {
    state: (forceRefresh?: boolean) => ipcRenderer.invoke('battery:state', Boolean(forceRefresh)),
    install: () => ipcRenderer.invoke('battery:install'),
    startTaskbar: () => ipcRenderer.invoke('battery:startTaskbar'),
    stopTaskbar: () => ipcRenderer.invoke('battery:stopTaskbar'),
    setAutoStart: (enabled: boolean) => ipcRenderer.invoke('battery:setAutoStart', Boolean(enabled)),
    reportDevice: () => ipcRenderer.invoke('battery:reportDevice'),
    getSettings: () => ipcRenderer.invoke('battery:getSettings'),
    saveSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke('battery:saveSettings', patch),
  },
};

contextBridge.exposeInMainWorld('smp', api);
export type SmpApi = typeof api;
