export type AppCategory =
  | 'Browsers'
  | 'Games'
  | 'Dev'
  | 'Hardware'
  | 'Security'
  | 'Tools'
  | 'Runtimes';

export interface CatalogApp {
  id: string;
  name: string;
  category: AppCategory;
  wingetId: string;
  storeId: string;
  normalId: string;
  hasDual: boolean;
  storeOnly: boolean;
  downloadUrl: string;
  exePath: string;
  registryName: string;
  serviceName: string;
  slug: string;
  domain: string;
  iconUrl: string;
  localLogo: string | null;
  description: string;
  details: string;
  publisher: string;
  officialUrl: string;
  features: string[];
}

export interface QueueItem {
  app: CatalogApp;
  source: 'winget' | 'msstore';
  version?: string;
}

export interface AutoMaintenanceSettings {
  enabled: boolean;
  intervalDays: number;
  cleanTemp: boolean;
  checkUpdates: boolean;
  lastRunAt?: string;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  uiStyle?: 'minimal' | 'classic';
  defaultSource: 'winget' | 'msstore';
  defaultArch: '' | 'x64' | 'x86' | 'arm64';
  createDesktopShortcut: boolean;
  alwaysRunAsAdmin?: boolean;
  adminPromptDismissed?: boolean;
  language?: 'tr' | 'en';
  minimizeToTray?: boolean;
  isoSpeedLimitMBps?: number;
  autoMaintenance?: AutoMaintenanceSettings;
}

export interface InstalledStatusResult {
  installedVersions?: Record<string,string>;
  availableVersions?: Record<string,string>;
  registryVersions?: Record<string,string>;
  launchNames?: string[];
  batteryHubVersion?: string;
  batteryHubPortable?: boolean;
  installedIds: string[];
  installedNames: string[];
  upgradableIds: string[];
  checkedAt: string;
}

export type BatchItemState =
  | 'pending'
  | 'downloading'
  | 'installing'
  | 'done'
  | 'warning'
  | 'error';

export interface BatchLogEntry {
  en: string;
  tr: string;
}

export interface BatchOutcomeItem {
  id?: string;
  name: string;
  reason?: string;
  exitCode?: number | string;
  percent?: number;
}

export interface BatchSummary {
  operation: 'install' | 'upgrade' | 'uninstall';
  cancelled: boolean;
  succeeded: BatchOutcomeItem[];
  warnings: BatchOutcomeItem[];
  failed: BatchOutcomeItem[];
  finishedAt: string;
}

export interface BatchProgressEvent {
  operation: 'install' | 'upgrade' | 'uninstall';
  status:
    | 'running'
    | 'item-start'
    | 'item-progress'
    | 'item-log'
    | 'item-done'
    | 'item-warning'
    | 'item-error'
    | 'done'
    | 'cancelled';
  currentIndex: number;
  total: number;
  itemName?: string;
  itemId?: string;
  itemState?: BatchItemState;
  itemPercent?: number;
  percent: number;
  line?: string;
  lineTr?: string;
  reason?: string;
  exitCode?: number | string;
  succeeded?: string[];
  warnings?: Array<{ id?: string; name: string; reason: string; exitCode?: number | string }>;
  failed?: Array<{ id?: string; name: string; reason: string; exitCode?: number | string }>;
}

export interface DiskInfo {
  drive: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  isRemovable?: boolean;
}

export interface RamStickInfo {
  manufacturer: string;
  partNumber?: string;
  capacityBytes: number;
  speedMhz: number;
  memoryType: string;
  slot: string;
}

export interface StorageModelInfo {
  model: string;
  sizeBytes: number;
  mediaType?: string;
  busType?: string;
}

export interface HardwareSpecs {
  motherboard: string;
  ramSummary: string;
  ramSticks: RamStickInfo[];
  storageModels: StorageModelInfo[];
  biosVersion?: string;
  biosDate?: string;
  displaySummary?: string;
  networkAdapter?: string;
  coolingDevices?: string[];
}

export interface MonitorDetail {
  name: string;
  width: number;
  height: number;
  refreshRate: number;
  isPrimary: boolean;
}

export interface PeripheralNetworkInfo {
  adapter?: string;
  gateway?: string;
  gatewayIp?: string;
  wifiSsid?: string;
  ipAddress?: string;
  connectionType?: string;
  subnetMask?: string;
  dnsServers?: string[];
  dhcpServer?: string;
}

export interface ConnectedPeripherals {
  monitors?: string[];
  monitorDetails?: MonitorDetail[];
  keyboards?: string[];
  mice?: string[];
  gamepads?: string[];
  audioDevices?: string[];
  networkInfo?: PeripheralNetworkInfo;
  network?: PeripheralNetworkInfo;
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
  hardware?: HardwareSpecs;
  peripherals?: ConnectedPeripherals;
}

export interface CleanerCategoryResult {
  id: string;
  name: string;
  description: string;
  bytes: number;
  items: number;
  requiresAdmin: boolean;
  safety: 'safe' | 'conditional';
}

export interface CleanerFolderEntry {
  name: string;
  path: string;
  bytes: number;
  drive?: string;
}

export interface CleanerSystemFileEntry {
  name: string;
  path: string;
  bytes: number;
}

export interface CleanerScanReport {
  categories: CleanerCategoryResult[];
  topFolders: CleanerFolderEntry[];
  systemFiles: CleanerSystemFileEntry[];
  wuActiveWarning: boolean;
}

export interface CleanExecutionResult {
  freedBytes: number;
  categories: Array<{ id: string; name: string; freedBytes: number; deletedItems: number }>;
}

export interface DefenderStatus {
  available: boolean;
  realTimeProtectionEnabled: boolean;
  antivirusEnabled: boolean;
  isTamperProtected?: boolean;
  signatureVersion: string;
  signatureLastUpdated: string;
  quickScanAgeDays: number;
  fullScanAgeDays: number;
  engineVersion: string;
  controlledFolderAccess?: boolean;
  cloudProtection?: boolean;
  sampleSubmission?: boolean;
  puaProtection?: boolean;
}

export interface DriverEntry {
  deviceName: string;
  deviceClass: string;
  manufacturer: string;
  driverProvider: string;
  driverVersion: string;
  driverDate: string;
  infName: string;
  isSigned: boolean;
}

export interface PendingDriverUpdate {
  id: string;
  title: string;
  version?: string;
  provider?: string;
  sizeBytes?: number;
  driverClass?: string;
  driverDate?: string;
  description?: string;
}

export interface DriverProblemDevice {
  deviceName: string;
  deviceClass?: string;
  status?: string;
  errorCode?: number;
  instanceId?: string;
}

export interface DriverBiosInfo {
  vendor?: string;
  version?: string;
  releaseDate?: string;
  ageYears?: number;
  isOutdated?: boolean;
}

export interface DriverUpdateReport {
  checkedAt: string;
  pendingUpdates: PendingDriverUpdate[];
  problemDevices?: DriverProblemDevice[];
  bios?: DriverBiosInfo;
  error?: string;
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  location: 'HKCU' | 'HKLM' | 'HKLM32' | 'FolderUser' | 'FolderCommon' | 'UWP' | 'Task';
  locationLabel: string;
  enabled: boolean;
  registryName?: string;
  registryPath?: string;
  taskPath?: string;
  exePath?: string;
  isUpdaterOrMaintenance?: boolean;
}

export interface InstalledProgram {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  installLocation: string;
  uninstallString: string;
  quietUninstallString: string;
  estimatedSizeKb: number;
  registryKey: string;
  displayIcon?: string;
  exePath?: string;
  installedAtMs?: number;
  installDate?: string;
}

export interface LeftoverItem {
  type: 'file' | 'folder' | 'registry';
  path: string;
  sizeBytes: number;
}

export interface SmartAttribute {
  id: string;
  name: string;
  status: 'good' | 'caution' | 'bad' | 'unknown';
  current?: number;
  worst?: number;
  threshold?: number;
  rawHex: string;
  rawDec: string;
  humanValue?: string;
}

export interface DiskHealthInfo {
  diskNumber: number;
  model: string;
  sizeBytes: number;
  sizeGbFormatted: string;
  driveLetters: string;
  healthStatus: 'good' | 'caution' | 'bad' | 'unknown';
  healthLabel: string;
  healthPercent: number | null;
  temperatureC: number | null;
  firmware: string;
  serialNumber: string;
  interfaceType: string;
  transferMode: string;
  standard: string;
  features: string;
  totalHostReadsGb: number | null;
  totalHostWritesGb: number | null;
  rotationRate: string;
  powerOnCount: number | null;
  powerOnHours: number | null;
  smartProtocol: 'nvme' | 'ata' | 'none';
  attributes: SmartAttribute[];
  note?: string;
}

export type LargeFileCategory = 'junk' | 'installer' | 'media' | 'game' | 'other';

export interface LargeFileEntry {
  name: string;
  path: string;
  sizeBytes: number;
  drive: string;
  modifiedAt: string;
  category: LargeFileCategory;
  gameName?: string;
}

export interface HardwareProfile {
  formFactor: 'desktop' | 'laptop';
  hasBattery: boolean;
  onAcPower: boolean;
  batteryPercent: number | null;
  cpuModel: string;
  cpuCores: number;
  gpuName: string;
  ramTotalGb: number;
  recommendedPlan: 'ultimate' | 'high' | 'balanced' | 'saver';
  recommendationText: string;
}

export interface PowerPlanInfo {
  guid: string;
  name: string;
  active: boolean;
  mode: 'ultimate' | 'high' | 'balanced' | 'saver' | 'custom';
}

export interface WindowsTweakItem {
  id: string;
  title: string;
  description: string;
  category: 'gaming' | 'privacy' | 'ui';
  enabled: boolean;
  requiresAdmin: boolean;
  requiresReboot?: boolean;
}

export interface DetectedGame {
  id: string;
  name: string;
  launcher: 'Steam' | 'Epic Games' | 'EA / Ubisoft / Rockstar' | 'Xbox / GOG' | 'Özel (.exe)' | 'Xbox / Other';
  installDir: string;
  exePath: string;
  gpuProfile: 'default' | 'eco' | 'high';
  isCustom?: boolean;
}

export interface PowerCustomSettings {
  screenTimeoutMin: number;
  sleepTimeoutMin: number;
  minCpuPercent: number;
  usbSelectiveSuspend: boolean;
}

export interface Nvidia3DSettings {
  powerMode: 'normal' | 'maxPerf' | 'optimal';
  textureQuality: 'highPerf' | 'perf' | 'quality' | 'highQuality';
  lowLatency: 'off' | 'on' | 'ultra';
  vsync: 'app' | 'off' | 'on' | 'fast';
  maxFps: number;
}

export interface NvidiaGpuInfo {
  detected: boolean;
  name: string;
  driverVersion: string;
  tempC: number;
  fanPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  powerWatts: number;
  pState: string;
  shaderCacheMb: number;
  settings3d?: Nvidia3DSettings;
}

export interface OptimizerState {
  profile: HardwareProfile;
  powerPlans: PowerPlanInfo[];
  powerCustom: PowerCustomSettings;
  nvidia: NvidiaGpuInfo | null;
  tweaks: WindowsTweakItem[];
  games: DetectedGame[];
}

export type DnsPreset =
  | 'auto'
  | 'cloudflare'
  | 'cloudflareFamily'
  | 'google'
  | 'adguard'
  | 'opendns'
  | 'quad9'
  | 'yandex';
export type RepairTool = 'flushdns' | 'winsock' | 'sfc' | 'dism' | 'restorePoint';

export interface DnsStatus {
  adapterName: string;
  interfaceDescription: string;
  dnsServers: string[];
  activePreset: DnsPreset | 'custom';
}

export interface PingTargetResult {
  id: string;
  label: string;
  host: string;
  group: 'dns' | 'game';
  avgMs: number | null;
  status: 'good' | 'fair' | 'high' | 'offline';
}

export interface RestorePointInfo {
  sequenceNumber: number;
  description: string;
  creationTime: string;
}

export interface NetworkAndRepairState {
  dns: DnsStatus;
  restorePoints: RestorePointInfo[];
}

export interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number | null;
  jitterMs?: number | null;
  publicIp: string;
  isp: string;
  city: string;
  testedAt: string;
}

export interface SpeedTestProgressEvent {
  phase: 'ip' | 'ping' | 'download' | 'upload' | 'done';
  progressPercent?: number;
  currentMbps: number;
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number | null;
  jitterMs: number | null;
  publicIp: string;
  isp: string;
  city: string;
}

export interface DiagnosticFinding {
  id: string;
  severity: 'ok' | 'warning' | 'error';
  title: string;
  detail: string;
  recommendedTool?: RepairTool;
  actionLabel?: string;
}

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
}

export interface ReleaseAssetInfo {
  name: string;
  size: number;
  downloadUrl: string;
  arch: 'x64' | 'x86' | 'arm64' | 'other';
  kind: 'setup' | 'portable' | 'zip' | 'dmg' | 'other';
}

export interface ReleaseEntry {
  tagName: string;
  version: string;
  name: string;
  body: string;
  publishedAt: string;
  htmlUrl: string;
  isCurrent: boolean;
  isLatest: boolean;
  assets: ReleaseAssetInfo[];
}

export interface ReleasesReport {
  currentVersion: string;
  platform: string;
  currentArch: 'x64' | 'x86' | 'arm64';
  latestVersion: string;
  hasUpdate: boolean;
  releases: ReleaseEntry[];
  error?: string;
}

export interface UpdateDownloadProgress {
  fileName: string;
  downloadUrl?: string;
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec?: number;
  elapsedSec?: number;
  etaSec?: number;
  status: 'downloading' | 'paused' | 'cancelled' | 'launching' | 'done' | 'error';
  error?: string;
}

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

export interface BiosInfo {
  manufacturer: string;
  product: string;
  biosVersion: string;
  biosDate: string;
  supportUrl: string;
}

export interface RamCleanResult {
  success: boolean;
  beforeUsedBytes: number;
  afterUsedBytes: number;
  freedBytes: number;
  trimmedProcesses: number;
  error?: string;
}

export interface TreemapNode {
  name: string;
  path: string;
  bytes: number;
  isFileGroup?: boolean;
}

export interface TcpConnectionEntry {
  pid: number;
  processName: string;
  exePath: string;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number;
  state: string;
}

export interface PrivacyToggleItem {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
  requiresAdmin: boolean;
}

export interface ManagedServiceItem {
  name: string;
  displayName: string;
  description: string;
  status: 'Running' | 'Stopped' | 'Unknown';
  startType: 'Automatic' | 'Manual' | 'Disabled' | 'Unknown';
  safety: 'safe' | 'caution';
}

export interface PrivacyAndServicesState {
  toggles: PrivacyToggleItem[];
  services: ManagedServiceItem[];
  scorePercent: number;
}

export interface DriverBackupResult {
  success: boolean;
  count: number;
  totalBytes: number;
  destDir: string;
  error?: string;
}

export interface DriverRestoreResult {
  success: boolean;
  message: string;
  error?: string;
}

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

export interface UsbDriveInfo {
  deviceId?: string;
  diskNumber: number;
  model: string;
  volumeLabel?: string;
  sizeBytes: number;
  partitionStyle: string;
  driveLetters: string[];
  hasVentoy: boolean;
  ventoyVersion?: string;
  freeBytes: number;
  fileSystem?: string;
  partitionCount?: number;
  canNonDestructive?: boolean;
}

export interface VentoyReleaseInfo {
  tagName: string;
  version: string;
  assetName: string;
  downloadUrl: string;
  size: number;
  htmlUrl: string;
  localExtractedDir: string | null;
}

export interface DirectWinIsoOptions {
  winVer: '11' | '10';
  release: string;
  lang: string;
  arch: 'x64' | 'ARM64';
  copyToUsbLetters?: string[];
}

export interface OsIsoOption {
  id: string;
  label: string;
  version: string;
  lang: string;
  arch: string;
  sizeText?: string;
  downloadUrl: string;
  source: string;
}

export interface VentoyMenuAlias {
  image: string;
  alias: string;
}

export interface VentoyConfigOptions {
  menuLanguage: 'tr_TR' | 'en_US';
  bypassWin11Check: boolean;
  bypassWin11Nro: boolean;
  win11LocalAccountName?: string;
  secondaryBootMenu: boolean;
  menuTimeoutSec: number;
  defaultSearchRoot: string;
  defaultImage: string;
  displayMode: 'GUI' | 'CLI';
  gfxMode: '1920x1080' | '1280x720' | '1024x768' | 'max';
  menuTitle: string;
  subtitleText: string;
  bgColor: string;
  titleColor: string;
  accentColor: string;
  itemColor: string;
  selectedItemColor: string;
  backgroundImagePath: string;
  menuAliases: VentoyMenuAlias[];
}

export interface VentoyInstallOptions {
  deviceIds: string[];
  diskNumbers: number[];
  mode: 'install' | 'update';
  partitionStyle: 'GPT' | 'MBR';
  fileSystem: 'EXFAT' | 'NTFS' | 'FAT32';
  secureBoot: boolean;
  nonDestructive: boolean;
  backupAndRestore?: boolean;
  bypassWin11Check: boolean;
  bypassWin11Nro: boolean;
  win11LocalAccountName?: string;
  menuLanguage?: 'tr_TR' | 'en_US';
  volumeLabel?: string;
}

export interface IsoCopyProgress {
  fileName: string;
  percent: number;
  copiedBytes: number;
  totalBytes: number;
  status: 'copying' | 'paused' | 'done' | 'error' | 'cancelled';
  phase?: 'download' | 'usb-write';
  targetLabel?: string;
  speedBytesPerSec?: number;
  elapsedSeconds?: number;
  etaSeconds?: number;
  error?: string;
}

export interface FileLockerEntry {
  pid: number;
  processName: string;
  appName: string;
  exePath: string;
}

export interface ContextMenuItem {
  id: string;
  name: string;
  scope: string;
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

export const PAGE_IDS = [
  'dashboard', 'catalog', 'uninstaller', 'cleaner', 'diskHealth', 'monitor', 'optimizer', 'network', 'repair', 'security', 'privacy', 'drivers', 'startup', 'usb', 'toolkit', 'settings',
] as const;
export type PageId = typeof PAGE_IDS[number];

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

declare global {
  interface Window {
    smp?: {
      window: {
        minimize: () => Promise<void>;
        maximize: () => Promise<boolean>;
        close: () => Promise<void>;
        isMaximized: () => Promise<boolean>;
        onMaximizeChanged: (cb: (isMax: boolean) => void) => () => void;
      };
      system: {
        telemetry: () => Promise<SystemTelemetry>;
        openExternal: (url: string) => Promise<boolean>;
        relaunchAdmin: () => Promise<boolean>;
        selectFolder: () => Promise<string | null>;
      };
      settings: {
        load: () => Promise<UserSettings>;
        save: (next: Partial<UserSettings>) => Promise<UserSettings>;
      };
      profile: {
        export: (data: unknown) => Promise<{ saved: boolean; path?: string }>;
        import: () => Promise<{ loaded: boolean; data?: unknown; path?: string; error?: string }>;
      };
      winget: {
        status: () => Promise<InstalledStatusResult>;
        open: (name:string) => Promise<boolean>;
        versions: (id: string) => Promise<string[]>;
        batch: (
          operation: 'install' | 'upgrade' | 'uninstall',
          items: unknown[]
        ) => Promise<{
          succeeded: string[];
          failed: Array<{ name: string; reason: string }>;
          cancelled: boolean;
        }>;
        cancel: () => Promise<boolean>;
        onProgress: (cb: (ev: BatchProgressEvent) => void) => () => void;
      };
      icon: {
        getFileIcon: (filePath: string) => Promise<string | null>;
      };
      cleaner: {
        scan: () => Promise<CleanerScanReport>;
        clean: (ids: string[]) => Promise<CleanExecutionResult>;
        scanLargeFiles: (minSizeMb?: number) => Promise<LargeFileEntry[]>;
        scanTreemap: (rootPath: string) => Promise<TreemapNode[]>;
        revealFile: (filePath: string) => Promise<boolean>;
        trashFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
      };
      monitor: {
        sensors: () => Promise<SensorSnapshot>;
        processes: () => Promise<ProcessEntry[]>;
        killProcess: (pid: number) => Promise<{ success: boolean; error?: string }>;
        cleanRam: () => Promise<RamCleanResult>;
      };
      privacy: {
        state: () => Promise<PrivacyAndServicesState>;
        setToggle: (id: string, enabled: boolean) => Promise<{ success: boolean; error?: string }>;
        applyProfile: (profile: 'recommended' | 'default') => Promise<{
          success: boolean;
          applied: number;
          failed: number;
          state: PrivacyAndServicesState;
        }>;
        setService: (
          name: string,
          action: 'start' | 'stop' | 'disable' | 'manual' | 'auto'
        ) => Promise<{ success: boolean; error?: string }>;
      };
      app: {
        checkUpdate: () => Promise<AppUpdateInfo>;
        releases: () => Promise<ReleasesReport>;
        downloadRelease: (
          downloadUrl: string,
          fileName: string
        ) => Promise<{
          success: boolean;
          filePath?: string;
          launched?: boolean;
          isInstaller?: boolean;
          paused?: boolean;
          cancelled?: boolean;
          error?: string;
        }>;
        pauseUpdateDownload: () => Promise<{ paused: boolean }>;
        cancelUpdateDownload: () => Promise<{ cancelled: boolean }>;
        onDownloadProgress: (cb: (ev: UpdateDownloadProgress) => void) => () => void;
      };
      optimizer: {
        state: () => Promise<OptimizerState>;
        setPowerPlan: (mode: 'ultimate' | 'high' | 'balanced' | 'saver') => Promise<{ success: boolean; message: string }>;
        setPowerCustom: (
          key: 'screenTimeoutMin' | 'sleepTimeoutMin' | 'minCpuPercent' | 'usbSelectiveSuspend',
          value: number | boolean
        ) => Promise<{ success: boolean; error?: string }>;
        setTweak: (id: string, enabled: boolean) => Promise<{ success: boolean; error?: string; requiresReboot?: boolean }>;
        setGameGpu: (exePath: string, profile: 'default' | 'eco' | 'high') => Promise<{ success: boolean; error?: string }>;
        pickAndAddGame: () => Promise<{ success: boolean; cancelled?: boolean; error?: string }>;
        removeCustomGame: (id: string) => Promise<{ success: boolean }>;
        clearNvidiaCache: () => Promise<{ success: boolean; freedMb: number; removed: number; skipped: number }>;
        openNvidiaPanel: () => Promise<boolean>;
        openNvidiaApp: () => Promise<boolean>;
        setNvidia3D: (
          patch: Partial<Nvidia3DSettings>
        ) => Promise<{ success: boolean; settings3d?: Nvidia3DSettings; error?: string }>;
      };
      network: {
        state: () => Promise<NetworkAndRepairState>;
        setDns: (adapterName: string, preset: DnsPreset) => Promise<{ success: boolean; error?: string }>;
        pingSuite: () => Promise<PingTargetResult[]>;
        speedTest: () => Promise<SpeedTestResult>;
        onSpeedProgress: (cb: (ev: SpeedTestProgressEvent) => void) => () => void;
        diagnose: () => Promise<DiagnosticFinding[]>;
        connections: () => Promise<TcpConnectionEntry[]>;
        openRestoreUi: () => Promise<boolean>;
        runRepair: (tool: RepairTool) => Promise<{ success: boolean; message: string }>;
        onLog: (cb: (line: string) => void) => () => void;
      };
      defender: {
        status: () => Promise<DefenderStatus>;
        updateSignatures: () => Promise<boolean>;
        setRealTime: (enabled: boolean) => Promise<{
          success: boolean;
          actualValue?: boolean;
          blockedByTamperProtection?: boolean;
          error?: string;
        }>;
        setSetting: (
          setting: 'realTime' | 'ransomware' | 'cloud' | 'samples' | 'pua',
          enabled: boolean
        ) => Promise<{
          success: boolean;
          actualValue?: boolean;
          blockedByTamperProtection?: boolean;
          error?: string;
        }>;
        openSecurity: (section?: 'home' | 'history' | 'virus' | 'ransomware' | 'appbrowser') =>
          Promise<boolean>;
        scan: (
          scanType: 'QuickScan' | 'FullScan' | 'CustomScan',
          customPath?: string
        ) => Promise<{ success: boolean; cancelled: boolean; threatsFound: number }>;
        cancel: () => Promise<boolean>;
        onLog: (cb: (line: string) => void) => () => void;
      };
      diskHealth: {
        list: () => Promise<DiskHealthInfo[]>;
        export: (content: string, ext: 'txt' | 'json') => Promise<{ saved: boolean; path?: string }>;
      };
      drivers: {
        list: () => Promise<DriverEntry[]>;
        export: (content: string, ext: 'json' | 'csv') => Promise<{ saved: boolean; path?: string }>;
        checkUpdates: () => Promise<DriverUpdateReport>;
        installUpdates: (ids: string[]) => Promise<{ success: boolean; installedCount: number; message?: string; failed?: string[] }>;
        backup: (destDir: string) => Promise<DriverBackupResult>;
        restore: (sourceDir: string) => Promise<DriverRestoreResult>;
        openOptionalUpdates: () => Promise<boolean>;
        onLog: (cb: (line: string) => void) => () => void;
      };
      startup: {
        list: () => Promise<StartupItem[]>;
        toggle: (item: StartupItem, enabled: boolean) => Promise<{ success: boolean; error?: string }>;
      };
      uninstaller: {
        list: () => Promise<InstalledProgram[]>;
        scanLeftovers: (name: string, publisher: string, installLocation: string) => Promise<LeftoverItem[]>;
        uninstall: (program: InstalledProgram) => Promise<{ success: boolean; message: string }>;
        deleteLeftovers: (items: LeftoverItem[]) => Promise<{ deletedCount: number; freedBytes: number }>;
      };
      usb: {
        protectionStatus: () => Promise<'controlled-access' | 'not-blocking' | 'unverified'>;
        openAutoPlay: () => Promise<boolean>;
        list: () => Promise<UsbDriveInfo[]>;
        latestVentoy: () => Promise<VentoyReleaseInfo>;
        launchVentoy: () => Promise<{ success: boolean; version?: string; exePath?: string; error?: string }>;
        installVentoy: (options: VentoyInstallOptions) => Promise<{
          success: boolean;
          succeeded: number[];
          warnings?: string[];
          preflight?: 'controlled-access' | 'unverified';
          failed: Array<{ diskNumber: number; error: string }>;
        }>;
        downloadWindowsTool: (osVersion: 'win11' | 'win10') => Promise<{
          success: boolean;
          filePath?: string;
          error?: string;
        }>;
        pauseIsoDownload: () => Promise<boolean>;
        resumeIsoCopy: () => Promise<boolean>;
        cancelIsoDownload: () => Promise<boolean>;
        onVentoyProgress: (cb: (ev: { percent: number; status: string }) => void) => () => void;
        pickIso: () => Promise<string | null>;
        copyIso: (isoPath: string, targetDriveLetter: string) => Promise<{ success: boolean; destPath?: string; cancelled?: boolean; error?: string }>;
        copyIsoMulti: (isoPath: string, targetDriveLetters: string[]) => Promise<{
          success: boolean;
          cancelled?: boolean;
          copied: string[];
          failed: Array<{ drive: string; error: string }>;
        }>;
        listWinReleases: (winVer: '11' | '10') => Promise<string[]>;
        listOtherOsIsos: (os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint') => Promise<OsIsoOption[]>;
        repairDrive: (diskNumber: number) => Promise<{
          success: boolean;
          driveLetter?: string;
          error?: string;
        }>;
        uninstallVentoy: (
          diskNumbers: number[],
          backupAndRestore: boolean,
          label: string,
          deviceIds: string[]
        ) => Promise<{
          warnings?: string[];
          success: boolean;
          succeeded: number[];
          failed: Array<{ diskNumber: number; error: string }>;
          restoredFiles: number;
        }>;
        downloadWinIso: (opts: DirectWinIsoOptions) => Promise<{
          success: boolean;
          filePath?: string;
          copiedDrives?: string[];
          error?: string;
        }>;
        downloadDirectIsoUrl: (opts: {
          url: string;
          fileName?: string;
          copyToUsbLetters?: string[];
          directToUsb?: boolean;
          customDownloadDir?: string;
          maxSpeedMBps?: number;
        }) => Promise<{
          success: boolean;
          paused?: boolean;
          filePath?: string;
          copiedDrives?: string[];
          error?: string;
        }>;
        onIsoProgress: (cb: (ev: IsoCopyProgress) => void) => () => void;
        openOsPage: (osVersion: 'win11' | 'win10' | 'ubuntu' | 'mint') => Promise<{ success: boolean; openedUrl: string }>;
        openMct: (osVersion: 'win11' | 'win10') => Promise<{ success: boolean; openedUrl: string }>;
        readVentoyConfig: (driveLetter: string) => Promise<VentoyConfigOptions>;
        loadVentoyPreset: () => Promise<VentoyConfigOptions>;
        listUsbIsos: (driveLetter: string) => Promise<string[]>;
        saveVentoyConfig: (
          driveLetters: string[],
          cfg: VentoyConfigOptions,
          deviceIds: string[]
        ) => Promise<{ success: boolean; savedDrives: string[]; error?: string }>;
        openVentoyJson: (driveLetter: string) => Promise<boolean>;
        pickImage: () => Promise<string | null>;
      };
      toolkit: {
        pickLockedFile: () => Promise<string | null>;
        findLockers: (targetPath: string) => Promise<FileLockerEntry[]>;
        contextMenuState: () => Promise<ContextMenuState>;
        setClassicMenu: (enabled: boolean) => Promise<{ success: boolean; error?: string }>;
        toggleContextItem: (regPath: string, enabled: boolean) => Promise<{ success: boolean; error?: string }>;
        exportHtmlReport: () => Promise<{ success: boolean; cancelled?: boolean; filePath?: string; error?: string }>;
        biosInfo: () => Promise<BiosInfo>;
        createFullBackup: (includeDrivers: boolean, installedAppIds: string[]) => Promise<FullBackupResult & { cancelled?: boolean }>;
        restoreFullBackup: () => Promise<FullRestoreResult & { cancelled?: boolean }>;
        runMaintenance: () => Promise<{ success: boolean; freedBytes: number; ranAt: string }>;
      };
      battery: {
        state: (forceRefresh?: boolean) => Promise<WirelessBatteryState>;
        install: () => Promise<{ success: boolean; version?: string; exePath?: string; error?: string }>;
        startTaskbar: () => Promise<WirelessBatteryState>;
        stopTaskbar: () => Promise<WirelessBatteryState>;
        setAutoStart: (enabled: boolean) => Promise<{ success: boolean; autoStartWithWindows: boolean; error?: string }>;
        reportDevice: () => Promise<boolean>;
        getSettings: () => Promise<WirelessBatterySettings>;
        saveSettings: (patch: Partial<WirelessBatterySettings>) => Promise<{
          success: boolean;
          settings: WirelessBatterySettings;
          restarted: boolean;
          error?: string;
        }>;
      };
    };
  }
}
