import { spawn } from 'child_process';
import { app, powerSaveBlocker, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface UsbDriveInfo {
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

function ensureDirSync(dir: string): void {
  const clean = String(dir || '').trim();
  if (!clean || /^[A-Za-z]:\\?$/.test(clean)) return;
  if (!fs.existsSync(clean)) {
    fs.mkdirSync(clean, { recursive: true });
  }
}

async function safeUnlinkWithRetry(filePath: string): Promise<void> {
  if (!filePath || !fs.existsSync(filePath)) return;
  for (let i = 0; i < 5; i++) {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES') return;
      await new Promise((r) => setTimeout(r, 120));
    }
  }
}

let activeIsoAbort: AbortController | null = null;
let activeIsoAbortMode: 'none' | 'pause' | 'cancel' = 'none';
let activeCopyController: {
  pause: () => boolean;
  resume: () => boolean;
  isPaused: () => boolean;
} | null = null;
let activeUsbOpCount = 0;

export function isUsbOperationActive(): boolean {
  return activeUsbOpCount > 0;
}

async function applyUsbVolumeLabel(
  driveLetter: string,
  desiredLabel: string,
  fileSystem: string
): Promise<boolean> {
  const cleanLetter = driveLetter.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);
  if (!cleanLetter) return false;
  const maxLen = String(fileSystem || '').toUpperCase() === 'NTFS' ? 32 : 11;
  const safeLabel = desiredLabel
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '')
    .trim()
    .slice(0, maxLen)
    .trim();
  if (!safeLabel) return false;
  const escapedLabel = escapePsString(safeLabel);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
    const res = await runPowerShell(
      `
      $ErrorActionPreference = 'SilentlyContinue'
      $vol = Get-Volume -DriveLetter '${cleanLetter}' -ErrorAction SilentlyContinue
      if ($vol -and $vol.FileSystemLabel -ceq '${escapedLabel}') { Write-Output 'OK'; exit 0 }
      try { Set-Volume -DriveLetter '${cleanLetter}' -NewFileSystemLabel '${escapedLabel}' -ErrorAction Stop } catch {}
      $vol = Get-Volume -DriveLetter '${cleanLetter}' -ErrorAction SilentlyContinue
      if ($vol -and $vol.FileSystemLabel -ceq '${escapedLabel}') { Write-Output 'OK'; exit 0 }
      try { [System.IO.DriveInfo]::new('${cleanLetter}').VolumeLabel = '${escapedLabel}' } catch {}
      $vol = Get-Volume -DriveLetter '${cleanLetter}' -ErrorAction SilentlyContinue
      if ($vol -and $vol.FileSystemLabel -ceq '${escapedLabel}') { Write-Output 'OK'; exit 0 }
      try { & "$env:SystemRoot\\System32\\label.exe" '${cleanLetter}:' '${escapedLabel}' 2>$null | Out-Null } catch {}
      $vol = Get-Volume -DriveLetter '${cleanLetter}' -ErrorAction SilentlyContinue
      if ($vol -and $vol.FileSystemLabel -ceq '${escapedLabel}') { Write-Output 'OK' }
      `,
      { timeoutMs: 10000 }
    );
    if (res.stdout.includes('OK')) return true;
  }
  return false;
}

function beginHighThroughputMode(): () => void {
  let blockerId: number | null = null;
  try {
    blockerId = powerSaveBlocker.start('prevent-app-suspension');
  } catch {}
  try {
    os.setPriority(process.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
  } catch {}
  return () => {
    try {
      os.setPriority(process.pid, os.constants.priority.PRIORITY_NORMAL);
    } catch {}
    if (blockerId !== null) {
      try {
        powerSaveBlocker.stop(blockerId);
      } catch {}
    }
  };
}

function getActiveAbortMode(): 'none' | 'pause' | 'cancel' {
  return activeIsoAbortMode;
}

export function pauseIsoDownload(): boolean {
  if (activeCopyController) {
    return activeCopyController.pause();
  }
  if (activeIsoAbort) {
    activeIsoAbortMode = 'pause';
    try {
      activeIsoAbort.abort();
    } catch {}
    return true;
  }
  return false;
}

export function resumeIsoCopy(): boolean {
  if (activeCopyController) {
    return activeCopyController.resume();
  }
  return false;
}

export function cancelIsoDownload(): boolean {
  if (activeCopyController) {
    activeCopyController.resume();
  }
  if (activeIsoAbort) {
    activeIsoAbortMode = 'cancel';
    try {
      activeIsoAbort.abort();
    } catch {}
    return true;
  }
  return false;
}

function createSpeedTracker(totalBytes: number) {
  const startedAt = Date.now();
  let lastBytes = 0;
  let lastTime = startedAt;
  let smoothedSpeed = 0;

  return (copiedBytes: number) => {
    const now = Date.now();
    const dt = Math.max(0.05, (now - lastTime) / 1000);
    const db = Math.max(0, copiedBytes - lastBytes);
    const instant = db / dt;
    smoothedSpeed = smoothedSpeed === 0 ? instant : smoothedSpeed * 0.65 + instant * 0.35;
    lastBytes = copiedBytes;
    lastTime = now;
    const elapsedSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
    const etaSeconds =
      totalBytes > 0 && smoothedSpeed > 1024
        ? Math.max(0, Math.round((totalBytes - copiedBytes) / smoothedSpeed))
        : undefined;
    return {
      speedBytesPerSec: Math.max(0, Math.round(smoothedSpeed)),
      elapsedSeconds,
      etaSeconds,
    };
  };
}

function getVentoyBaseDir(): string {
  const local = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  return path.join(local, 'SystemManagerPro', 'Ventoy');
}

function findVentoyExe(dir: string): string | null {
  if (!dir || !fs.existsSync(dir)) return null;
  const direct = path.join(dir, 'Ventoy2Disk.exe');
  if (fs.existsSync(direct)) return direct;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const nested = path.join(dir, entry.name, 'Ventoy2Disk.exe');
        if (fs.existsSync(nested)) return nested;
      }
    }
  } catch {}
  return null;
}

export async function listUsbDrives(): Promise<UsbDriveInfo[]> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $disks = @(Get-Disk | Where-Object { $_.BusType -eq 'USB' })
    $out = @()
    foreach ($d in $disks) {
      $parts = @(Get-Partition -DiskNumber $d.Number)
      $letters = @()
      $free = 0
      $hasVentoy = $false
      $ventoyVer = ''
      $fs = ''
      $volLabel = ''
      foreach ($p in $parts) {
        if ($p.DriveLetter) {
          $dl = "$($p.DriveLetter):"
          $vol = Get-Volume -DriveLetter $p.DriveLetter -ErrorAction SilentlyContinue
          $isVtoyEfi = $vol -and ($vol.FileSystemLabel -eq 'VTOYEFI')
          if (-not $isVtoyEfi) {
            $letters += $dl
          }
          if ($vol) {
            if (-not $isVtoyEfi -and $vol.SizeRemaining) { $free += [int64]$vol.SizeRemaining }
            if ($isVtoyEfi) {
              $hasVentoy = $true
              if ($vol.Path) {
                $grub = Join-Path $vol.Path 'grub\\grub.cfg'
                if (Test-Path -LiteralPath $grub) {
                  $mVer = Select-String -LiteralPath $grub -Pattern 'VENTOY_VERSION="([^"]+)"' -ErrorAction SilentlyContinue | Select-Object -First 1
                  if ($mVer -and $mVer.Matches.Count -gt 0) { $ventoyVer = $mVer.Matches[0].Groups[1].Value }
                }
              }
            }
            if (-not $fs -and $vol.FileSystem -and -not $isVtoyEfi) {
              $fs = [string]$vol.FileSystem
            }
            if (-not $volLabel -and -not $isVtoyEfi -and $vol.FileSystemLabel) {
              $volLabel = [string]$vol.FileSystemLabel
            }
          }
        } else {
          $vol = Get-Volume -Partition $p -ErrorAction SilentlyContinue
          if ($vol -and ($vol.FileSystemLabel -eq 'VTOYEFI')) {
            $hasVentoy = $true
            if ($vol.Path) {
              $grub = Join-Path $vol.Path 'grub\\grub.cfg'
              if (Test-Path -LiteralPath $grub) {
                $mVer = Select-String -LiteralPath $grub -Pattern 'VENTOY_VERSION="([^"]+)"' -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($mVer -and $mVer.Matches.Count -gt 0) { $ventoyVer = $mVer.Matches[0].Groups[1].Value }
              }
            }
          }
        }
      }
      $out += [PSCustomObject]@{
        diskNumber = [int]$d.Number
        model = [string]$d.FriendlyName
        volumeLabel = [string]$volLabel
        sizeBytes = [int64]$d.Size
        partitionStyle = [string]$d.PartitionStyle
        driveLetters = @($letters)
        hasVentoy = [bool]$hasVentoy
        ventoyVersion = [string]$ventoyVer
        freeBytes = [int64]$free
        fileSystem = [string]$fs
        partitionCount = [int]$parts.Count
      }
    }
    @($out) | ConvertTo-Json -Depth 3 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<UsbDriveInfo[] | UsbDriveInfo | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return arr.map((d) => {
    const fsUpper = String(d.fileSystem || '').toUpperCase();
    const partCount = Number(d.partitionCount) || 0;
    return {
      ...d,
      driveLetters: Array.isArray(d.driveLetters) ? d.driveLetters : d.driveLetters ? [String(d.driveLetters)] : [],
      ventoyVersion: d.ventoyVersion ? String(d.ventoyVersion).trim() : undefined,
      fileSystem: d.fileSystem || '',
      partitionCount: partCount,
      canNonDestructive:
        !d.hasVentoy &&
        partCount === 1 &&
        fsUpper === 'NTFS' &&
        (Number(d.freeBytes) || 0) >= 64 * 1024 * 1024,
    };
  });
}

export async function getLatestVentoy(): Promise<VentoyReleaseInfo> {
  const fallback: VentoyReleaseInfo = {
    tagName: 'v1.1.19',
    version: '1.1.19',
    assetName: '',
    downloadUrl: '',
    size: 0,
    htmlUrl: 'https://github.com/ventoy/Ventoy/releases/latest',
    localExtractedDir: null,
  };

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch('https://api.github.com/repos/ventoy/Ventoy/releases/latest', {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'System-Manager-Pro',
        Accept: 'application/vnd.github+json',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
    };
    const tagName = String(data.tag_name || fallback.tagName);
    const version = tagName.replace(/^v/i, '').trim();
    const winAsset = (Array.isArray(data.assets) ? data.assets : []).find(
      (a) => a && typeof a.name === 'string' && /windows\.zip$/i.test(a.name)
    );
    const verDir = path.join(getVentoyBaseDir(), version);
    const localExe = findVentoyExe(verDir);

    return {
      tagName,
      version,
      assetName: winAsset?.name || '',
      downloadUrl: winAsset?.browser_download_url || '',
      size: Number(winAsset?.size) || 0,
      htmlUrl: data.html_url || fallback.htmlUrl,
      localExtractedDir: localExe ? path.dirname(localExe) : null,
    };
  } catch {
    return fallback;
  }
}

function isAllowedVentoyUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com') {
      return u.pathname.startsWith('/ventoy/Ventoy/releases/download/');
    }
    return host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export async function downloadAndLaunchVentoy(
  onProgress: (ev: { percent: number; status: string }) => void
): Promise<{ success: boolean; version?: string; exePath?: string; error?: string }> {
  const info = await getLatestVentoy();
  const verDir = path.join(getVentoyBaseDir(), info.version);
  let exePath = findVentoyExe(verDir);

  if (!exePath) {
    if (!info.downloadUrl || !isAllowedVentoyUrl(info.downloadUrl)) {
      return { success: false, error: 'Resmi Ventoy indirme bağlantısı doğrulanamadı.' };
    }

    ensureDirSync(verDir);
    const zipPath = path.join(getVentoyBaseDir(), path.basename(info.assetName || `ventoy-${info.version}-windows.zip`));

    onProgress({ percent: 0, status: 'İndiriliyor...' });
    const res = await fetch(info.downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      return { success: false, error: `Ventoy indirilemedi (HTTP ${res.status}).` };
    }

    const total = Number(res.headers.get('content-length')) || info.size || 0;
    const reader = res.body.getReader();
    const out = fs.createWriteStream(zipPath);
    let received = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          received += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 120) {
            lastEmit = now;
            const pct = total > 0 ? Math.min(90, Math.round((received / total) * 90)) : 50;
            onProgress({ percent: pct, status: 'Ventoy indiriliyor...' });
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        out.once('error', reject);
        out.end(() => resolve());
      });
    }

    onProgress({ percent: 94, status: 'Arşiv çıkartılıyor...' });
    const extractRes = await runPowerShell(
      `Expand-Archive -LiteralPath '${escapePsString(zipPath)}' -DestinationPath '${escapePsString(verDir)}' -Force -ErrorAction Stop; Write-Output 'OK'`,
      { timeoutMs: 60000 }
    );
    if (!extractRes.stdout.includes('OK')) {
      return { success: false, error: 'Ventoy arşivi çıkartılamadı.' };
    }

    exePath = findVentoyExe(verDir);
    if (!exePath) {
      return { success: false, error: 'Ventoy2Disk.exe bulunamadı.' };
    }
  }

  onProgress({ percent: 98, status: 'Ventoy2Disk.exe başlatılıyor...' });
  const launchRes = await runPowerShell(
    `Start-Process -FilePath '${escapePsString(exePath)}' -WorkingDirectory '${escapePsString(path.dirname(exePath))}' -Verb RunAs; Write-Output 'OK'`,
    { timeoutMs: 15000 }
  );

  onProgress({ percent: 100, status: 'Tamamlandı' });
  if (!launchRes.stdout.includes('OK')) {
    return {
      success: false,
      version: info.version,
      exePath,
      error: 'Ventoy yönetici olarak başlatılamadı (UAC iptal edilmiş olabilir).',
    };
  }
  return { success: true, version: info.version, exePath };
}

export async function copyIsoToUsb(
  isoPath: string,
  targetDriveLetter: string,
  onProgress: (ev: IsoCopyProgress) => void
): Promise<{ success: boolean; destPath?: string; cancelled?: boolean; error?: string }> {
  if (!isoPath || !fs.existsSync(isoPath)) {
    return { success: false, error: 'Seçilen ISO dosyası bulunamadı.' };
  }
  const cleanLetter = targetDriveLetter.trim().replace(/[\\/]+$/, '').toUpperCase();
  if (!/^[A-Z]:$/.test(cleanLetter)) {
    return { success: false, error: 'Geçersiz USB sürücü harfi.' };
  }
  const rootDir = `${cleanLetter}\\`;
  if (!fs.existsSync(rootDir)) {
    return { success: false, error: `${cleanLetter} sürücüsü bulunamadı.` };
  }

  const fileName = path.basename(isoPath);
  const destPath = path.join(rootDir, fileName);
  const stat = fs.statSync(isoPath);
  const totalBytes = stat.size;

  const CHUNK_SIZE = 2 * 1024 * 1024;
  let copiedBytes = 0;
  let lastEmit = 0;
  const ctrl = new AbortController();
  activeIsoAbort = ctrl;
  activeIsoAbortMode = 'none';
  const track = createSpeedTracker(totalBytes);
  const stopBoost = beginHighThroughputMode();
  activeUsbOpCount++;

  let paused = false;
  let readStream: fs.ReadStream | null = null;
  let writeStream: fs.WriteStream | null = null;
  const copyCtrl = {
    pause: () => {
      if (paused || !readStream || ctrl.signal.aborted) return false;
      paused = true;
      try {
        readStream.pause();
      } catch {}
      const pct = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
      const stats = track(copiedBytes);
      onProgress({
        fileName,
        percent: pct,
        copiedBytes,
        totalBytes,
        status: 'paused',
        phase: 'usb-write',
        targetLabel: cleanLetter,
        ...stats,
        speedBytesPerSec: 0,
      });
      return true;
    },
    resume: () => {
      if (!paused || !readStream || ctrl.signal.aborted) return false;
      paused = false;
      const pct = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
      onProgress({
        fileName,
        percent: pct,
        copiedBytes,
        totalBytes,
        status: 'copying',
        phase: 'usb-write',
        targetLabel: cleanLetter,
      });
      try {
        readStream.resume();
      } catch {}
      return true;
    },
    isPaused: () => paused,
  };
  activeCopyController = copyCtrl;

  try {
    onProgress({ fileName, percent: 0, copiedBytes: 0, totalBytes, status: 'copying', phase: 'usb-write', targetLabel: cleanLetter, elapsedSeconds: 0 });
    await new Promise<void>((resolve, reject) => {
      const read = fs.createReadStream(isoPath, { highWaterMark: CHUNK_SIZE });
      const write = fs.createWriteStream(destPath);
      readStream = read;
      writeStream = write;
      const onAbort = () => {
        paused = false;
        read.destroy(new Error('ABORTED_BY_USER'));
        write.destroy();
      };
      ctrl.signal.addEventListener('abort', onAbort, { once: true });
      read.on('data', (chunk) => {
        if (paused) return;
        copiedBytes += chunk.length;
        const now = Date.now();
        if (now - lastEmit >= 180) {
          lastEmit = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
          const stats = track(copiedBytes);
          onProgress({ fileName, percent: pct, copiedBytes, totalBytes, status: 'copying', phase: 'usb-write', targetLabel: cleanLetter, ...stats });
        }
      });
      read.on('error', reject);
      write.on('error', reject);
      write.on('finish', () => {
        ctrl.signal.removeEventListener('abort', onAbort);
        resolve();
      });
      read.pipe(write);
    });
    const stats = track(totalBytes);
    onProgress({ fileName, percent: 100, copiedBytes: totalBytes, totalBytes, status: 'done', phase: 'usb-write', targetLabel: cleanLetter, ...stats });
    return { success: true, destPath };
  } catch (err) {
    if (ctrl.signal.aborted || (err as Error).message === 'ABORTED_BY_USER') {
      if (writeStream) {
        await new Promise<void>((resolve) => {
          const ws = writeStream as fs.WriteStream;
          if (ws.closed || ws.destroyed) return resolve();
          const t = setTimeout(() => resolve(), 1200);
          ws.once('close', () => {
            clearTimeout(t);
            resolve();
          });
          try { ws.destroy(); } catch { clearTimeout(t); resolve(); }
        });
      }
      await safeUnlinkWithRetry(destPath);
      onProgress({ fileName, percent: 0, copiedBytes, totalBytes, status: 'cancelled', phase: 'usb-write', targetLabel: cleanLetter });
      return { success: false, cancelled: true, error: 'Kopyalama kullanıcı tarafından durduruldu.' };
    }
    const msg = (err as Error).message || 'ISO kopyalama başarısız.';
    onProgress({ fileName, percent: 0, copiedBytes, totalBytes, status: 'error', phase: 'usb-write', targetLabel: cleanLetter, error: msg });
    return { success: false, error: msg };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
    stopBoost();
    if (activeCopyController === copyCtrl) activeCopyController = null;
    if (activeIsoAbort === ctrl) {
      activeIsoAbort = null;
      activeIsoAbortMode = 'none';
    }
  }
}

export async function downloadMicrosoftTool(
  osVersion: 'win11' | 'win10' | 'ubuntu' | 'mint'
): Promise<{ success: boolean; openedUrl: string }> {
  const urlMap: Record<typeof osVersion, string> = {
    win11: 'https://www.microsoft.com/tr-tr/software-download/windows11',
    win10: 'https://www.microsoft.com/tr-tr/software-download/windows10',
    ubuntu: 'https://ubuntu.com/download/desktop',
    mint: 'https://linuxmint.com/download.php',
  };
  const openedUrl = urlMap[osVersion];
  try {
    await shell.openExternal(openedUrl);
    return { success: true, openedUrl };
  } catch {
    return { success: false, openedUrl };
  }
}

export async function openMicrosoftMct(
  osVersion: 'win11' | 'win10'
): Promise<{ success: boolean; openedUrl: string }> {
  const url =
    osVersion === 'win11'
      ? 'https://go.microsoft.com/fwlink/?linkid=2156295'
      : 'https://go.microsoft.com/fwlink/?LinkId=2265055';
  try {
    await shell.openExternal(url);
    return { success: true, openedUrl: url };
  } catch {
    return { success: false, openedUrl: url };
  }
}

export interface VentoyInstallOptions {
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

export async function ensureVentoyDownloaded(
  onProgress: (ev: { percent: number; status: string }) => void
): Promise<{ success: boolean; version?: string; exePath?: string; error?: string }> {
  const info = await getLatestVentoy();
  const verDir = path.join(getVentoyBaseDir(), info.version);
  let exePath = findVentoyExe(verDir);

  if (exePath) {
    return { success: true, version: info.version, exePath };
  }

  if (!info.downloadUrl || !isAllowedVentoyUrl(info.downloadUrl)) {
    return { success: false, error: 'Resmi Ventoy indirme bağlantısı doğrulanamadı.' };
  }

  ensureDirSync(verDir);
  const zipPath = path.join(
    getVentoyBaseDir(),
    path.basename(info.assetName || `ventoy-${info.version}-windows.zip`)
  );

  onProgress({ percent: 0, status: `Ventoy ${info.tagName} indiriliyor...` });
  const res = await fetch(info.downloadUrl, {
    redirect: 'follow',
    headers: { 'User-Agent': 'System-Manager-Pro' },
  });
  if (!res.ok || !res.body) {
    return { success: false, error: `Ventoy indirilemedi (HTTP ${res.status}).` };
  }

  const total = Number(res.headers.get('content-length')) || info.size || 0;
  const reader = res.body.getReader();
  const out = fs.createWriteStream(zipPath);
  let received = 0;
  let lastEmit = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        out.write(Buffer.from(value));
        received += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 120) {
          lastEmit = now;
          const pct = total > 0 ? Math.min(88, Math.round((received / total) * 88)) : 45;
          onProgress({ percent: pct, status: `Ventoy ${info.tagName} indiriliyor...` });
        }
      }
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });
  }

  onProgress({ percent: 92, status: 'Ventoy arşivi çıkartılıyor...' });
  const extractRes = await runPowerShell(
    `Expand-Archive -LiteralPath '${escapePsString(zipPath)}' -DestinationPath '${escapePsString(verDir)}' -Force -ErrorAction Stop; Write-Output 'OK'`,
    { timeoutMs: 60000 }
  );
  if (!extractRes.stdout.includes('OK')) {
    return { success: false, error: 'Ventoy arşivi çıkartılamadı.' };
  }

  exePath = findVentoyExe(verDir);
  if (!exePath) {
    return { success: false, error: 'Ventoy2Disk.exe bulunamadı.' };
  }
  return { success: true, version: info.version, exePath };
}

async function measureUsbUsedBytes(
  driveLetter: string,
  excludeVentoyDir = false
): Promise<{ bytes: number; fileCount: number }> {
  const clean = driveLetter.replace(/[\\/]+$/, '');
  const excludePattern = excludeVentoyDir
    ? '\\\\(System Volume Information|\\$RECYCLE\\.BIN|ventoy)(\\\\|$)'
    : '\\\\(System Volume Information|\\$RECYCLE\\.BIN)(\\\\|$)';
  const ps = `
    $ErrorActionPreference = 'SilentlyContinue'
    $root = '${escapePsString(clean)}\\'
    $items = @(Get-ChildItem -LiteralPath $root -Force -Recurse -File | Where-Object { $_.FullName -notmatch '${excludePattern}' })
    $sum = [int64]0
    foreach ($it in $items) { $sum += [int64]$it.Length }
    [PSCustomObject]@{ bytes = $sum; fileCount = [int]$items.Count } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(ps, { timeoutMs: 30000 });
  const parsed = parsePsJson<{ bytes?: number; fileCount?: number } | null>(res.stdout, null);
  return {
    bytes: Math.max(0, Number(parsed?.bytes) || 0),
    fileCount: Math.max(0, Number(parsed?.fileCount) || 0),
  };
}

function runRobocopy(
  srcDir: string,
  dstDir: string,
  extraExcludeDirs: string[] = []
): Promise<{ ok: boolean; exitCode: number }> {
  return new Promise((resolve) => {
    try {
      ensureDirSync(dstDir);
    } catch {}
    const proc = spawn(
      'robocopy.exe',
      [
        srcDir,
        dstDir,
        '/E',
        '/R:2',
        '/W:1',
        '/MT:8',
        '/NFL',
        '/NDL',
        '/NP',
        '/XD',
        'System Volume Information',
        '$RECYCLE.BIN',
        ...extraExcludeDirs,
      ],
      { windowsHide: true, stdio: 'ignore' }
    );
    proc.on('error', () => resolve({ ok: false, exitCode: 16 }));
    proc.on('close', (code) => {
      const ec = typeof code === 'number' ? code : 16;
      resolve({ ok: ec < 8, exitCode: ec });
    });
  });
}

export async function installVentoyToDrives(
  options: VentoyInstallOptions,
  onProgress: (ev: { percent: number; status: string }) => void
): Promise<{
  success: boolean;
  succeeded: number[];
  failed: Array<{ diskNumber: number; error: string }>;
}> {
  const succeeded: number[] = [];
  const failed: Array<{ diskNumber: number; error: string }> = [];

  if (!Array.isArray(options.diskNumbers) || options.diskNumbers.length === 0) {
    return { success: false, succeeded, failed: [{ diskNumber: -1, error: 'En az bir USB bellek seçin.' }] };
  }

  activeUsbOpCount++;
  try {

  // Safety check: ONLY allow live USB bus drives!
  const usbDrives = await listUsbDrives();
  const validUsbSet = new Set(usbDrives.map((d) => d.diskNumber));

  const dl = await ensureVentoyDownloaded((ev) =>
    onProgress({ percent: Math.round(ev.percent * 0.25), status: ev.status })
  );
  if (!dl.success || !dl.exePath) {
    return {
      success: false,
      succeeded,
      failed: [{ diskNumber: -1, error: dl.error || 'Ventoy hazırlanamadı.' }],
    };
  }

  const exePath = dl.exePath;
  const workDir = path.dirname(exePath);
  const doneFile = path.join(workDir, 'cli_done.txt');
  const pctFile = path.join(workDir, 'cli_percent.txt');
  const logFile = path.join(workDir, 'cli_log.txt');

  const totalDrives = options.diskNumbers.length;

  // Best-effort temporary Defender process exclusion, real-time pause, and ShellHWDetection pause (prevents Windows Format/Parameter popups; always restored in finally)
  let defenderWasPaused = false;
  let exclusionAdded = false;
  let shwWasStopped = false;
  try {
    const defRes = await runPowerShell(
      `
      $ErrorActionPreference = 'SilentlyContinue'
      $st = Get-MpComputerStatus
      $wasOn = [bool]$st.RealTimeProtectionEnabled
      $tamper = [bool]$st.IsTamperProtected
      Add-MpPreference -ExclusionProcess 'Ventoy2Disk.exe' -ErrorAction SilentlyContinue
      $excl = '1'
      $paused = '0'
      if ($wasOn -and -not $tamper) {
        Set-MpPreference -DisableRealtimeMonitoring $true -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 300
        $after = Get-MpComputerStatus
        if (-not $after.RealTimeProtectionEnabled) { $paused = '1' }
      }
      $shwStopped = '0'
      $shw = Get-Service -Name 'ShellHWDetection' -ErrorAction SilentlyContinue
      if ($shw -and $shw.Status -eq 'Running') {
        Stop-Service -Name 'ShellHWDetection' -Force -ErrorAction SilentlyContinue
        $shwStopped = '1'
      }
      Write-Output "EXCL:$excl PAUSED:$paused SHW:$shwStopped"
      `,
      { timeoutMs: 15000 }
    );
    exclusionAdded = defRes.stdout.includes('EXCL:1');
    defenderWasPaused = defRes.stdout.includes('PAUSED:1');
    shwWasStopped = defRes.stdout.includes('SHW:1');
  } catch {}

  try {
    for (let i = 0; i < totalDrives; i++) {
    const diskNum = Math.floor(Number(options.diskNumbers[i]));
    if (!validUsbSet.has(diskNum)) {
      failed.push({ diskNumber: diskNum, error: `Disk #${diskNum} bir USB bellek değil (güvenlik engeli).` });
      continue;
    }

    // Clean stale CLI tracking files
    for (const f of [doneFile, pctFile, logFile]) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {}
    }

    const driveInfo = usbDrives.find((d) => d.diskNumber === diskNum);
    const originalLabel = driveInfo?.volumeLabel || '';
    if (!driveInfo || driveInfo.sizeBytes <= 0) {
      failed.push({
        diskNumber: diskNum,
        error: "USB bellek 'Medya Yok / 0 GB' durumuna düşmüş (USB denetleyicisi kilitlendi veya gevşek temas). Flash belleği bilgisayardan çıkarıp 5 saniye bekleyin ve başka bir USB portuna takın.",
      });
      continue;
    }
    const autoUpgradeExisting =
      options.mode === 'install' &&
      !options.backupAndRestore &&
      options.nonDestructive &&
      Boolean(driveInfo?.hasVentoy);
    const effectiveCliMode: 'install' | 'update' =
      options.mode === 'update' || autoUpgradeExisting ? 'update' : 'install';
    const wantBackupRestore = effectiveCliMode === 'install' && Boolean(options.backupAndRestore);

    if (effectiveCliMode === 'install' && !wantBackupRestore && options.nonDestructive && !driveInfo?.canNonDestructive) {
      failed.push({
        diskNumber: diskNum,
        error: `Tahribatsız kurulum bu USB'de desteklenmiyor (mevcut: ${driveInfo?.fileSystem || 'Ham'} · ${driveInfo?.partitionCount || 0} bölüm). Ventoy sadece tek bölümlü NTFS disklerde verileri koruyarak kurulabilir; yedekleyip temiz kurun.`,
      });
      continue;
    }

    const basePct = 25 + Math.round((i / totalDrives) * 75);
    const slicePct = Math.round(75 / totalDrives);

    // Optional automatic backup before clean install so files survive ANY format change (FAT32/exFAT/NTFS)
    let backupDir = '';
    const srcLetter = driveInfo?.driveLetters?.[0];
    if (wantBackupRestore && srcLetter) {
      onProgress({
        percent: basePct,
        status: `USB #${diskNum} (${i + 1}/${totalDrives}) dosyalar taranıyor...`,
      });
      const stats = await measureUsbUsedBytes(srcLetter);
      if (stats.fileCount > 0) {
        const tmpRoot = os.tmpdir();
        let freeBytes = 0;
        try {
          const sf = fs.statfsSync(tmpRoot);
          freeBytes = Number(sf.bavail) * Number(sf.bsize);
        } catch {
          const psFree = await runPowerShell(
            `$d = Get-PSDrive -Name '${tmpRoot.slice(0, 1)}' -ErrorAction SilentlyContinue; if ($d) { [int64]$d.Free } else { 0 }`,
            { timeoutMs: 8000 }
          );
          freeBytes = Math.max(0, Number(psFree.stdout.trim()) || 0);
        }
        const neededBytes = stats.bytes + 512 * 1024 * 1024;
        if (freeBytes > 0 && freeBytes < neededBytes) {
          const needGb = (neededBytes / 1073741824).toFixed(1);
          const availGb = (freeBytes / 1073741824).toFixed(1);
          failed.push({
            diskNumber: diskNum,
            error: `Bilgisayar diskinde USB yedeği için yeterli boş alan yok (gerekli: ${needGb} GB, boş: ${availGb} GB). Güvenlik için USB'ye dokunulmadı.`,
          });
          continue;
        }
        backupDir = path.join(tmpRoot, 'SystemManagerPro-UsbBackup', `disk-${diskNum}-${Date.now()}`);
        onProgress({
          percent: basePct,
          status: `USB #${diskNum} (${i + 1}/${totalDrives}) ${stats.fileCount} dosya geçici olarak yedekleniyor...`,
        });
        const copyRes = await runRobocopy(`${srcLetter}\\`, backupDir);
        if (!copyRes.ok) {
          try {
            fs.rmSync(backupDir, { recursive: true, force: true });
          } catch {}
          backupDir = '';
          failed.push({
            diskNumber: diskNum,
            error: `USB dosyaları yedeklenemedi (Robocopy kodu: ${copyRes.exitCode}). Güvenlik için USB'ye dokunulmadı.`,
          });
          continue;
        }
      }
    }

    const args: string[] = [
      'VTOYCLI',
      effectiveCliMode === 'update' ? '/U' : '/I',
      `/PhyDrive:${diskNum}`,
    ];
    if (effectiveCliMode === 'install') {
      const useGpt =
        !wantBackupRestore && options.nonDestructive
          ? driveInfo?.partitionStyle === 'GPT'
          : options.partitionStyle === 'GPT';
      if (useGpt) args.push('/GPT');
      if (!options.secureBoot) args.push('/NOSB');
      if (options.fileSystem && ['EXFAT', 'NTFS', 'FAT32'].includes(options.fileSystem)) {
        args.push(`/FS:${options.fileSystem}`);
      }
      if (!wantBackupRestore && options.nonDestructive) args.push('/NonDest');
    }

    const argListPs = args.map((a) => `'${a}'`).join(',');
    const preferredLetter = (srcLetter || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);

    // Detach drive letters before clean /I install so Windows Explorer cannot lock the volume or show "D: erişilemiyor / Parametre hatalı"
    if (effectiveCliMode === 'install' && (wantBackupRestore || !options.nonDestructive)) {
      await runPowerShell(
        `Get-Partition -DiskNumber ${diskNum} -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | ForEach-Object { $ap = "$($_.DriveLetter):\\"; Remove-PartitionAccessPath -DiskNumber ${diskNum} -PartitionNumber $_.PartitionNumber -AccessPath $ap -ErrorAction SilentlyContinue }`,
        { timeoutMs: 8000 }
      ).catch(() => {});
      await new Promise((r) => setTimeout(r, 300));
    }

    onProgress({
      percent: basePct,
      status: `USB #${diskNum} (${i + 1}/${totalDrives}) ${
        autoUpgradeExisting
          ? 'güncelleniyor (mevcut Ventoy algılandı, veriler korunuyor)'
          : effectiveCliMode === 'update'
            ? 'güncelleniyor'
            : wantBackupRestore
              ? 'temiz Ventoy (NTFS) kuruluyor'
              : 'hazırlanıyor'
      }...`,
    });

    const runVentoyOnce = async (attempt: number): Promise<{ code: string | null; rawLog: string }> => {
      for (const f of [doneFile, pctFile, logFile]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }

      const launchRes = await runPowerShell(
        `Start-Process -FilePath '${escapePsString(exePath)}' -ArgumentList @(${argListPs}) -WorkingDirectory '${escapePsString(workDir)}' -Verb RunAs -ErrorAction Stop; Write-Output 'STARTED'`,
        { timeoutMs: 20000 }
      );
      if (!launchRes.stdout.includes('STARTED')) {
        return {
          code: 'LAUNCH_FAILED',
          rawLog: (launchRes.stderr || launchRes.stdout || 'UAC iptal edildi veya Ventoy başlatılamadı.').trim(),
        };
      }

      const startMs = Date.now();
      let code: string | null = null;
      while (Date.now() - startMs < 180000) {
        await new Promise((r) => setTimeout(r, 350));
        try {
          if (fs.existsSync(pctFile)) {
            const pRaw = parseInt(fs.readFileSync(pctFile, 'utf8').trim(), 10);
            if (Number.isFinite(pRaw)) {
              onProgress({
                percent: Math.min(99, basePct + Math.round((Math.min(100, Math.max(0, pRaw)) / 100) * slicePct)),
                status: `USB #${diskNum} (${i + 1}/${totalDrives})${attempt > 1 ? ' · Tekrar deneniyor' : ''} hazırlanıyor · %${pRaw}`,
              });
            }
          }
          if (fs.existsSync(doneFile)) {
            code = fs.readFileSync(doneFile, 'utf8').trim();
            break;
          }
        } catch {}
      }

      let rawLog = '';
      try {
        if (fs.existsSync(logFile)) rawLog = fs.readFileSync(logFile, 'utf8').trim();
      } catch {}
      return { code, rawLog };
    };

    let attemptRes = await runVentoyOnce(1);
    let resultCode = attemptRes.code;

    // Auto-retry once if a transient Windows PnP / Defender lock (ErrCode:5) occurred
    if (
      resultCode !== '0' &&
      /ErrCode:5|\bcode:5\b|write error|accessing \\Device\\Harddisk/i.test(attemptRes.rawLog)
    ) {
      onProgress({
        percent: basePct,
        status: `USB #${diskNum}: Disk kilidi algılandı, otomatik tekrar deneniyor...`,
      });
      await new Promise((r) => setTimeout(r, 1500));
      attemptRes = await runVentoyOnce(2);
      resultCode = attemptRes.code;
    }

    if (resultCode === '0') {
      succeeded.push(diskNum);
      // Wait for Windows to mount the formatted Ventoy partition, assign a drive letter if missing, and run independent post-install steps
      await new Promise((r) => setTimeout(r, 2000));
      try {
        await runPowerShell(
          `
          $p1 = Get-Partition -DiskNumber ${diskNum} -ErrorAction SilentlyContinue | Where-Object { $_.PartitionNumber -eq 1 } | Select-Object -First 1
          if ($p1 -and -not $p1.DriveLetter) {
            Add-PartitionAccessPath -DiskNumber ${diskNum} -PartitionNumber 1 -AssignDriveLetter -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 300
            $p1 = Get-Partition -DiskNumber ${diskNum} -PartitionNumber 1 -ErrorAction SilentlyContinue
          }
          if ($p1 -and -not $p1.DriveLetter) {
            $used = @((Get-Volume -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | ForEach-Object { [string]$_.DriveLetter.ToString().ToUpper() }) + (Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue | ForEach-Object { $_.Name.ToUpper() })) | Select-Object -Unique
            $pick = $null
            if ('${preferredLetter}' -and ($used -notcontains '${preferredLetter}')) {
              $pick = '${preferredLetter}'
            } else {
              foreach ($c in [char[]](68..90)) {
                $s = [string]$c
                if ($used -notcontains $s) { $pick = $s; break }
              }
            }
            if ($pick) {
              $curDisk = Get-Disk -Number ${diskNum} -ErrorAction SilentlyContinue
              if ($curDisk -and $curDisk.PartitionStyle -eq 'GPT') {
                Set-Partition -DiskNumber ${diskNum} -PartitionNumber 1 -NoDefaultDriveLetter $false -ErrorAction SilentlyContinue
              }
              Set-Partition -DiskNumber ${diskNum} -PartitionNumber 1 -NewDriveLetter $pick -ErrorAction SilentlyContinue
            }
          }
          Get-Partition -DiskNumber ${diskNum} -ErrorAction SilentlyContinue | Where-Object { $_.PartitionNumber -eq 2 -and $_.DriveLetter } | ForEach-Object {
            $vol = Get-Volume -Partition $_ -ErrorAction SilentlyContinue
            if ($vol -and ($vol.FileSystemLabel -eq 'VTOYEFI' -or $_.Size -le 64MB)) {
              $ap = "$($_.DriveLetter):\\"
              Remove-PartitionAccessPath -DiskNumber ${diskNum} -PartitionNumber $_.PartitionNumber -AccessPath $ap -ErrorAction SilentlyContinue
            }
          }
          `,
          { timeoutMs: 15000 }
        );
      } catch {}

      let letter = '';
      let targetFs = options.fileSystem || 'NTFS';
      for (let retry = 0; retry < 5; retry++) {
        if (retry > 0) await new Promise((r) => setTimeout(r, 1000));
        try {
          const refreshed = await listUsbDrives();
          const target = refreshed.find((d) => d.diskNumber === diskNum);
          const candidate = target?.driveLetters?.[0] || '';
          if (candidate && fs.existsSync(`${candidate}\\`)) {
            letter = candidate;
            if (target?.fileSystem) targetFs = target.fileSystem as 'NTFS' | 'EXFAT' | 'FAT32';
            break;
          }
        } catch {}
      }

      if (letter) {
        if (backupDir && fs.existsSync(backupDir)) {
          try {
            onProgress({
              percent: 94,
              status: `USB #${diskNum} (${i + 1}/${totalDrives}) yedeklenen dosyalar geri yükleniyor...`,
            });
            const restoreRes = await runRobocopy(backupDir, `${letter}\\`);
            if (restoreRes.ok) {
              try {
                fs.rmSync(backupDir, { recursive: true, force: true });
              } catch {}
            } else {
              failed.push({
                diskNumber: diskNum,
                error: `Ventoy kuruldu ancak dosyalar tam geri yüklenemedi (Robocopy kodu: ${restoreRes.exitCode}). Yedeğiniz güvende: ${backupDir}`,
              });
            }
          } catch {
            failed.push({
              diskNumber: diskNum,
              error: `Ventoy kuruldu ancak geri yükleme sırasında hata oluştu. Yedeğiniz güvende: ${backupDir}`,
            });
          }
        }

        const rawLabel =
          typeof options.volumeLabel === 'string' && options.volumeLabel.trim()
            ? options.volumeLabel.trim()
            : originalLabel;
        if (rawLabel) {
          try {
            await applyUsbVolumeLabel(letter, rawLabel, targetFs);
          } catch {}
        }

        try {
          const ventoyJsonDir = path.join(`${letter}\\`, 'ventoy');
          const ventoyJsonPath = path.join(ventoyJsonDir, 'ventoy.json');
          ensureDirSync(ventoyJsonDir);
          let existingCfg: Record<string, unknown> = {};
          if (effectiveCliMode === 'update' && fs.existsSync(ventoyJsonPath)) {
            try {
              existingCfg = JSON.parse(fs.readFileSync(ventoyJsonPath, 'utf8')) as Record<string, unknown>;
            } catch {}
          }
          const cfg: Record<string, unknown> = {
            ...existingCfg,
            control: [
              { VTOY_WIN11_BYPASS_CHECK: options.bypassWin11Check ? '1' : '0' },
              { VTOY_WIN11_BYPASS_NRO: options.bypassWin11Nro ? '1' : '0' },
              { VTOY_MENU_LANGUAGE: options.menuLanguage === 'en_US' ? 'en_US' : 'tr_TR' },
            ],
          };
          const autoInst = applyWin11AutoInstall(`${letter}\\`, ventoyJsonDir, options.bypassWin11Nro, options.win11LocalAccountName);
          if (autoInst.length > 0) cfg.auto_install = autoInst;
          else if (effectiveCliMode === 'update' && 'auto_install' in cfg && !options.bypassWin11Nro && !options.win11LocalAccountName) {
            delete cfg.auto_install;
          }
          fs.writeFileSync(ventoyJsonPath, JSON.stringify(cfg, null, 2), 'utf8');
          writePortableVentoyEditor(ventoyJsonDir);
        } catch {}
      }
    } else {
      let detail = 'Zaman aşımı veya yönetici izni (UAC) iptal edildi.';
      try {
        if (fs.existsSync(logFile)) {
          const rawLog = fs.readFileSync(logFile, 'utf8').trim();
          const logLines = rawLog.split(/\r?\n/);
          detail = logLines.slice(-3).join(' · ') || detail;
          if (/ErrCode:5|\bcode:5\b|write error/i.test(rawLog)) {
            detail =
              "Windows Defender (Denetimli Klasör Erişimi / Gerçek Zamanlı Koruma) veya açık bir klasör penceresi USB diske yazmayı engelledi (ErrCode:5). Açık USB pencerelerini kapatıp Windows Güvenliği'nden geçici izin vererek tekrar deneyin.";
          } else if (/Part Resize PreCheck Failed|NonDestInstall\s*\[FAILED\]/i.test(rawLog)) {
            detail =
              "Tahribatsız kurulum bu USB'de yapılamadı (gizli VTOYEFI bölümü hâlâ mevcut, birden fazla bölüm var veya yeterli boş alan yok). Verileri silmeden güncellemek için 'Güncelle'yi seçin; sıfırdan temiz kurulum için 'Verileri korumaya çalış (Tahribatsız kurulum)' tikini kaldırıp tekrar deneyin.";
          } else if (/Ventoy CLI FAILED/i.test(rawLog)) {
            detail =
              "Ventoy kurulumu tamamlanamadı. USB belleği çıkarıp tekrar takın; sıfırdan kurulum için 'Tahribatsız kurulum' tikini kaldırıp tekrar deneyin.";
          }
        }
      } catch {}
      if (backupDir && fs.existsSync(backupDir)) {
        detail += ` (Yedeklenen dosyalarınız güvende: ${backupDir})`;
      }
      failed.push({ diskNumber: diskNum, error: detail });
    }
  }
  } finally {
    if (exclusionAdded || defenderWasPaused || shwWasStopped) {
      await runPowerShell(
        `
        $ErrorActionPreference = 'SilentlyContinue'
        ${exclusionAdded ? "Remove-MpPreference -ExclusionProcess 'Ventoy2Disk.exe' -ErrorAction SilentlyContinue" : ''}
        ${defenderWasPaused ? 'Set-MpPreference -DisableRealtimeMonitoring $false -ErrorAction SilentlyContinue' : ''}
        ${shwWasStopped ? "Start-Sleep -Milliseconds 400; Start-Service -Name 'ShellHWDetection' -ErrorAction SilentlyContinue" : ''}
        `,
        { timeoutMs: 10000 }
      ).catch(() => {});
    }
  }

  if (failed.length > 0 && succeeded.length === 0) {
    onProgress({ percent: 0, status: 'Hata: Kurulum başarısız oldu' });
  } else if (failed.length > 0) {
    onProgress({ percent: 100, status: `Kısmi başarı (${succeeded.length} başarılı, ${failed.length} hatalı)` });
  } else {
    onProgress({ percent: 100, status: 'Tamamlandı' });
  }
  return { success: succeeded.length > 0 && failed.length === 0, succeeded, failed };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
  }
}

async function silentResetUsbToSinglePartition(
  diskNumber: number,
  volumeLabel = '',
  preferredLetter = '',
  fileSystem: 'NTFS' | 'exFAT' | 'FAT32' = 'NTFS'
): Promise<{ success: boolean; driveLetter?: string; error?: string }> {
  const n = Math.floor(Number(diskNumber));
  const maxLabelLen = fileSystem === 'NTFS' ? 32 : 11;
  const cleanedLabel = volumeLabel
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '')
    .trim()
    .slice(0, maxLabelLen)
    .trim();
  const safeLabel = escapePsString(cleanedLabel);
  const labelArg = cleanedLabel ? `-NewFileSystemLabel '${safeLabel}'` : '';
  const pref = preferredLetter.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);
  const script = `
    $ErrorActionPreference = 'Stop'
    $shwWasRunning = $false
    try {
      $preDisk = Get-Disk -Number ${n} -ErrorAction SilentlyContinue
      if (-not $preDisk -or $preDisk.OperationalStatus -eq 'No Media' -or $preDisk.Size -le 0) {
        Write-Output "ERR:USB bellek 'Medya Yok / 0 GB' durumuna düşmüş (USB denetleyicisi kilitlendi veya gevşek temas). Flash belleği bilgisayardan çıkarıp 5 saniye bekleyin ve başka bir USB portuna takın."
        exit 0
      }
      $shw = Get-Service -Name 'ShellHWDetection' -ErrorAction SilentlyContinue
      if ($shw -and $shw.Status -eq 'Running') {
        Stop-Service -Name 'ShellHWDetection' -Force -ErrorAction SilentlyContinue
        $shwWasRunning = $true
        Start-Sleep -Milliseconds 250
      }
      Get-Partition -DiskNumber ${n} -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | ForEach-Object {
        $ap = "$($_.DriveLetter):\\"
        Remove-PartitionAccessPath -DiskNumber ${n} -PartitionNumber $_.PartitionNumber -AccessPath $ap -ErrorAction SilentlyContinue
      }
      Start-Sleep -Milliseconds 300
      Clear-Disk -Number ${n} -RemoveData -RemoveOEM -Confirm:$false -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 700
      $disk = Get-Disk -Number ${n}
      if ($disk.PartitionStyle -eq 'RAW') {
        Initialize-Disk -Number ${n} -PartitionStyle MBR -ErrorAction Stop | Out-Null
      }
      $part = New-Partition -DiskNumber ${n} -UseMaximumSize -ErrorAction Stop
      Format-Volume -Partition $part -FileSystem ${fileSystem} ${labelArg} -Confirm:$false -Force -ErrorAction Stop | Out-Null
      Start-Sleep -Milliseconds 300
      $part = Get-Partition -DiskNumber ${n} -PartitionNumber $part.PartitionNumber -ErrorAction Stop
      if (-not $part.DriveLetter) {
        $used = @((Get-Volume -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter } | ForEach-Object { [string]$_.DriveLetter.ToString().ToUpper() }) + (Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue | ForEach-Object { $_.Name.ToUpper() })) | Select-Object -Unique
        $pick = $null
        if ('${pref}' -and ($used -notcontains '${pref}')) {
          $pick = '${pref}'
        } else {
          foreach ($c in [char[]](68..90)) {
            $s = [string]$c
            if ($used -notcontains $s) { $pick = $s; break }
          }
        }
        if (-not $pick) { throw 'Boş sürücü harfi bulunamadı.' }
        $curDisk = Get-Disk -Number ${n}
        if ($curDisk.PartitionStyle -eq 'GPT') {
          Set-Partition -DiskNumber ${n} -PartitionNumber $part.PartitionNumber -NoDefaultDriveLetter $false -ErrorAction SilentlyContinue
        }
        Set-Partition -DiskNumber ${n} -PartitionNumber $part.PartitionNumber -NewDriveLetter $pick -ErrorAction Stop
        Start-Sleep -Milliseconds 350
        $part = Get-Partition -DiskNumber ${n} -PartitionNumber $part.PartitionNumber -ErrorAction Stop
      }
      if (-not $part.DriveLetter) {
        throw 'Bölüm biçimlendirildi ancak sürücü harfi atanamadı.'
      }
      Write-Output "OK:$($part.DriveLetter):"
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    } finally {
      if ($shwWasRunning) {
        Start-Sleep -Milliseconds 400
        Start-Service -Name 'ShellHWDetection' -ErrorAction SilentlyContinue
      }
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 55000 });
  const okMatch = res.stdout.match(/OK:([A-Z]:)/i);
  if (okMatch) {
    return { success: true, driveLetter: okMatch[1].toUpperCase() };
  }
  const errMatch = res.stdout.match(/ERR:(.+)/);
  return {
    success: false,
    error: errMatch ? errMatch[1].trim() : res.stderr || 'USB bellek sıfırlanamadı (Yönetici izni gerekli).',
  };
}

function normalizeResetFileSystem(
  rawFs: string | undefined,
  sizeBytes: number
): 'NTFS' | 'exFAT' | 'FAT32' {
  const upper = String(rawFs || '').toUpperCase();
  if (upper === 'EXFAT') return 'exFAT';
  if (upper === 'FAT32' && sizeBytes > 0 && sizeBytes <= 32 * 1024 * 1024 * 1024) return 'FAT32';
  return 'NTFS';
}

export async function repairUsbDrive(
  diskNumber: number
): Promise<{ success: boolean; driveLetter?: string; error?: string }> {
  const n = Math.floor(Number(diskNumber));
  if (!Number.isFinite(n) || n < 0) {
    return { success: false, error: 'Geçersiz disk numarası.' };
  }
  const usbDrives = await listUsbDrives();
  const driveInfo = usbDrives.find((d) => d.diskNumber === n);
  if (!driveInfo) {
    return { success: false, error: `Disk #${n} bir USB bellek değil (güvenlik engeli).` };
  }
  if (driveInfo.sizeBytes <= 0) {
    return {
      success: false,
      error: "USB bellek 'Medya Yok / 0 GB' durumuna düşmüş (USB denetleyicisi kilitlendi veya gevşek temas). Flash belleği bilgisayardan çıkarıp 5 saniye bekleyin ve başka bir USB portuna takın.",
    };
  }
  const preferredLetter = (driveInfo.driveLetters?.[0] || '').replace(':', '');
  const preservedLabel = driveInfo.volumeLabel || 'USB_DISK';
  const preservedFs = normalizeResetFileSystem(driveInfo.fileSystem, driveInfo.sizeBytes);
  activeUsbOpCount++;
  try {
    return await silentResetUsbToSinglePartition(n, preservedLabel, preferredLetter, preservedFs);
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
  }
}

export async function uninstallVentoyFromDrives(
  diskNumbers: number[],
  backupAndRestore: boolean,
  onProgress: (ev: { percent: number; status: string }) => void
): Promise<{
  success: boolean;
  succeeded: number[];
  failed: Array<{ diskNumber: number; error: string }>;
  restoredFiles: number;
}> {
  const succeeded: number[] = [];
  const failed: Array<{ diskNumber: number; error: string }> = [];
  let restoredFiles = 0;

  if (!Array.isArray(diskNumbers) || diskNumbers.length === 0) {
    return {
      success: false,
      succeeded,
      failed: [{ diskNumber: -1, error: 'En az bir USB bellek seçin.' }],
      restoredFiles: 0,
    };
  }

  activeUsbOpCount++;
  try {
  const usbDrives = await listUsbDrives();
  const validUsbSet = new Set(usbDrives.map((d) => d.diskNumber));
  const totalDrives = diskNumbers.length;

  for (let i = 0; i < totalDrives; i++) {
    const diskNum = Math.floor(Number(diskNumbers[i]));
    if (!validUsbSet.has(diskNum)) {
      failed.push({ diskNumber: diskNum, error: `Disk #${diskNum} bir USB bellek değil (güvenlik engeli).` });
      continue;
    }

    const driveInfo = usbDrives.find((d) => d.diskNumber === diskNum);
    const basePct = Math.round((i / totalDrives) * 100);
    const slicePct = Math.round(100 / totalDrives);

    let backupDir = '';
    let backedUpCount = 0;
    const srcLetter = driveInfo?.driveLetters?.[0];

    if (backupAndRestore && srcLetter) {
      onProgress({
        percent: basePct,
        status: `USB #${diskNum} (${i + 1}/${totalDrives}) dosyalar taranıyor...`,
      });
      const stats = await measureUsbUsedBytes(srcLetter, true);
      if (stats.fileCount > 0) {
        const tmpRoot = os.tmpdir();
        let freeBytes = 0;
        try {
          const sf = fs.statfsSync(tmpRoot);
          freeBytes = Number(sf.bavail) * Number(sf.bsize);
        } catch {
          const psFree = await runPowerShell(
            `$d = Get-PSDrive -Name '${tmpRoot.slice(0, 1)}' -ErrorAction SilentlyContinue; if ($d) { [int64]$d.Free } else { 0 }`,
            { timeoutMs: 8000 }
          );
          freeBytes = Math.max(0, Number(psFree.stdout.trim()) || 0);
        }
        const neededBytes = stats.bytes + 512 * 1024 * 1024;
        if (freeBytes > 0 && freeBytes < neededBytes) {
          const needGb = (neededBytes / 1073741824).toFixed(1);
          const availGb = (freeBytes / 1073741824).toFixed(1);
          failed.push({
            diskNumber: diskNum,
            error: `Bilgisayar diskinde USB yedeği için yeterli boş alan yok (gerekli: ${needGb} GB, boş: ${availGb} GB). Güvenlik için USB'ye dokunulmadı.`,
          });
          continue;
        }
        backupDir = path.join(tmpRoot, 'SystemManagerPro-UsbBackup', `uninstall-disk-${diskNum}-${Date.now()}`);
        onProgress({
          percent: basePct + Math.round(slicePct * 0.15),
          status: `USB #${diskNum} (${i + 1}/${totalDrives}) ${stats.fileCount} dosya yedekleniyor...`,
        });
        const copyRes = await runRobocopy(`${srcLetter}\\`, backupDir, ['ventoy']);
        if (!copyRes.ok) {
          try {
            fs.rmSync(backupDir, { recursive: true, force: true });
          } catch {}
          backupDir = '';
          failed.push({
            diskNumber: diskNum,
            error: `USB dosyaları yedeklenemedi (Robocopy kodu: ${copyRes.exitCode}). Güvenlik için USB'ye dokunulmadı.`,
          });
          continue;
        }
        backedUpCount = stats.fileCount;
      }
    }

    const preservedLabel = driveInfo?.volumeLabel ?? '';
    const preservedFs = normalizeResetFileSystem(driveInfo?.fileSystem, driveInfo?.sizeBytes || 0);
    const preferredLetter = srcLetter ? srcLetter.replace(':', '') : '';

    onProgress({
      percent: basePct + Math.round(slicePct * 0.45),
      status: `USB #${diskNum} (${i + 1}/${totalDrives}) Ventoy sessizce kaldırılıyor (${preservedFs})...`,
    });
    const resetRes = await silentResetUsbToSinglePartition(
      diskNum,
      preservedLabel,
      preferredLetter,
      preservedFs
    );
    if (!resetRes.success || !resetRes.driveLetter) {
      let detail = resetRes.error || 'Ventoy kaldırılamadı.';
      if (backupDir && fs.existsSync(backupDir)) {
        detail += ` (Yedeklenen dosyalarınız güvende: ${backupDir})`;
      }
      failed.push({ diskNumber: diskNum, error: detail });
      continue;
    }

    if (backupDir && fs.existsSync(backupDir)) {
      await new Promise((r) => setTimeout(r, 800));
      onProgress({
        percent: basePct + Math.round(slicePct * 0.75),
        status: `USB #${diskNum} (${i + 1}/${totalDrives}) yedeklenen dosyalar geri yükleniyor...`,
      });
      const restoreRes = await runRobocopy(backupDir, `${resetRes.driveLetter}\\`);
      if (restoreRes.ok) {
        try {
          fs.rmSync(backupDir, { recursive: true, force: true });
        } catch {}
        restoredFiles += backedUpCount;
        succeeded.push(diskNum);
      } else {
        failed.push({
          diskNumber: diskNum,
          error: `Ventoy kaldırıldı ancak dosyalar tam geri yüklenemedi (Robocopy kodu: ${restoreRes.exitCode}). Yedeğiniz güvende: ${backupDir}`,
        });
      }
    } else {
      succeeded.push(diskNum);
    }
  }

  if (failed.length > 0 && succeeded.length === 0) {
    onProgress({ percent: 0, status: 'Hata: Kaldırma başarısız oldu' });
  } else if (failed.length > 0) {
    onProgress({ percent: 100, status: `Kısmi başarı (${succeeded.length} başarılı, ${failed.length} hatalı)` });
  } else {
    onProgress({ percent: 100, status: 'Tamamlandı' });
  }
  return { success: succeeded.length > 0 && failed.length === 0, succeeded, failed, restoredFiles };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
  }
}

export async function downloadWindowsOfficialTool(
  osVersion: 'win11' | 'win10',
  onProgress: (ev: IsoCopyProgress) => void
): Promise<{ success: boolean; filePath?: string; error?: string }> {
  const url =
    osVersion === 'win11'
      ? 'https://go.microsoft.com/fwlink/?linkid=2156295'
      : 'https://go.microsoft.com/fwlink/?LinkId=2265055';
  const fileName =
    osVersion === 'win11' ? 'Windows11-Resmi-ISO-Araci.exe' : 'Windows10-Resmi-ISO-Araci.exe';
  const downloadsDir = path.join(process.env.USERPROFILE || '', 'Downloads');
  const destPath = path.join(downloadsDir, fileName);
  const ctrl = new AbortController();
  activeIsoAbort = ctrl;
  const stopBoost = beginHighThroughputMode();
  activeUsbOpCount++;

  try {
    ensureDirSync(downloadsDir);
    onProgress({ fileName, percent: 0, copiedBytes: 0, totalBytes: 0, status: 'copying', elapsedSeconds: 0 });

    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      return { success: false, error: `Microsoft indirme hatası: HTTP ${res.status}` };
    }

    const total = Number(res.headers.get('content-length')) || 0;
    const track = createSpeedTracker(total);
    const reader = res.body.getReader();
    const out = fs.createWriteStream(destPath);
    let received = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          received += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 160) {
            lastEmit = now;
            const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 50;
            const stats = track(received);
            onProgress({ fileName, percent: pct, copiedBytes: received, totalBytes: total, status: 'copying', ...stats });
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        out.once('error', reject);
        out.end(() => resolve());
      });
    }

    const finalStats = track(total || received);
    onProgress({ fileName, percent: 100, copiedBytes: total || received, totalBytes: total || received, status: 'done', ...finalStats });
    const openErr = await shell.openPath(destPath);
    if (openErr) {
      shell.showItemInFolder(destPath);
    }
    return { success: true, filePath: destPath };
  } catch (err) {
    if (ctrl.signal.aborted || (err as Error).name === 'AbortError') {
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
      onProgress({ fileName, percent: 0, copiedBytes: 0, totalBytes: 0, status: 'cancelled' });
      return { success: false, error: 'İndirme kullanıcı tarafından durduruldu.' };
    }
    const msg = (err as Error).message || 'İndirme başarısız.';
    onProgress({ fileName, percent: 0, copiedBytes: 0, totalBytes: 0, status: 'error', error: msg });
    return { success: false, error: msg };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
    stopBoost();
    if (activeIsoAbort === ctrl) activeIsoAbort = null;
  }
}

export async function copyIsoToMultipleUsbs(
  isoPath: string,
  targetDriveLetters: string[],
  onProgress: (ev: IsoCopyProgress) => void
): Promise<{
  success: boolean;
  cancelled?: boolean;
  copied: string[];
  failed: Array<{ drive: string; error: string }>;
}> {
  const copied: string[] = [];
  const failed: Array<{ drive: string; error: string }> = [];
  let cancelled = false;
  const letters = Array.from(new Set(targetDriveLetters.filter(Boolean)));
  const fileName = path.basename(isoPath || 'image.iso');
  activeUsbOpCount++;
  try {

  for (let i = 0; i < letters.length; i++) {
    const drive = letters[i];
    const r = await copyIsoToUsb(isoPath, drive, (ev) => {
      const overallPct = Math.round(((i + ev.percent / 100) / Math.max(1, letters.length)) * 100);
      onProgress({
        ...ev,
        fileName: `[${i + 1}/${letters.length} · ${drive}] ${fileName}`,
        percent: overallPct,
      });
    });
    if (r.success) copied.push(drive);
    else {
      if (r.cancelled || (r.error || '').includes('kullanıcı tarafından durduruldu')) {
        cancelled = true;
        break;
      }
      failed.push({ drive, error: r.error || 'Kopyalanamadı' });
    }
  }
  return { success: !cancelled && copied.length > 0 && failed.length === 0, cancelled, copied, failed };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
  }
}

function getFidoScriptPath(): string {
  const local = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  return path.join(local, 'SystemManagerPro', 'Tools', 'Fido.ps1');
}

async function ensureFidoScript(): Promise<string> {
  const fidoPath = getFidoScriptPath();
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  try {
    if (fs.existsSync(fidoPath)) {
      const st = fs.statSync(fidoPath);
      if (Date.now() - st.mtimeMs < maxAgeMs && st.size > 10000) {
        return fidoPath;
      }
    }
  } catch {}

  ensureDirSync(path.dirname(fidoPath));
  const res = await fetch('https://raw.githubusercontent.com/pbatard/Fido/master/Fido.ps1', {
    headers: { 'User-Agent': 'System-Manager-Pro' },
  });
  if (!res.ok) {
    throw new Error(`Fido betiği indirilemedi (HTTP ${res.status}).`);
  }
  const content = await res.text();
  if (!content || content.length < 10000) {
    throw new Error('İndirilen Fido betiği geçersiz.');
  }
  fs.writeFileSync(fidoPath, content, 'utf8');
  return fidoPath;
}

export async function listWindowsIsoReleases(winVer: '11' | '10'): Promise<string[]> {
  try {
    const fidoPath = await ensureFidoScript();
    const res = await runPowerShell(
      `& '${escapePsString(fidoPath)}' -Win ${winVer} -Rel List`,
      { timeoutMs: 25000 }
    );
    const lines = res.stdout.replace(/\r/g, '').split('\n');
    const releases: string[] = [];
    for (const line of lines) {
      const m = line.match(/^\s*-\s+(.+)$/);
      if (m && m[1]?.trim()) {
        releases.push(m[1].trim());
      }
    }
    return releases;
  } catch {
    return [];
  }
}

export interface DirectWinIsoOptions {
  winVer: '11' | '10';
  release: string;
  lang: string;
  arch: 'x64' | 'ARM64';
  copyToUsbLetters?: string[];
}

const fidoUrlCache = new Map<string, { url: string; at: number }>();

export async function downloadWindowsDirectIso(
  opts: DirectWinIsoOptions,
  onProgress: (ev: IsoCopyProgress) => void
): Promise<{ success: boolean; filePath?: string; copiedDrives?: string[]; paused?: boolean; error?: string }> {
  const ctrl = new AbortController();
  activeIsoAbort = ctrl;
  activeIsoAbortMode = 'none';
  const stopBoost = beginHighThroughputMode();
  activeUsbOpCount++;
  let destPath = '';
  let safeFileName = 'Windows ISO';
  let copiedBytes = 0;
  let totalBytes = 0;
  try {
    const fidoPath = await ensureFidoScript();
    const relToken =
      !opts.release || opts.release === 'Latest'
        ? 'Latest'
        : opts.release.trim().split(/\s+/)[0] || 'Latest';
    const safeLang = (opts.lang || 'Turkish').replace(/[^A-Za-z0-9 ()-]/g, '');
    const safeArch = opts.arch === 'ARM64' ? 'ARM64' : 'x64';
    const cacheKey = `${opts.winVer}|${relToken}|${safeLang}|${safeArch}`;

    onProgress({
      fileName: `Windows ${opts.winVer} (${relToken} · ${safeLang}) indirme bağlantısı alınıyor...`,
      percent: 0,
      copiedBytes: 0,
      totalBytes: 0,
      status: 'copying',
    });

    let directUrl: string | undefined;
    const cached = fidoUrlCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) {
      directUrl = cached.url;
    } else {
      const urlRes = await runPowerShell(
        `& '${escapePsString(fidoPath)}' -Win ${opts.winVer} -Rel '${escapePsString(relToken)}' -Lang '${escapePsString(safeLang)}' -Arch ${safeArch} -GetUrl`,
        { timeoutMs: 35000 }
      );
      const combined = `${urlRes.stdout}\n${urlRes.stderr}`;
      if (/Sentinel marked this request as rejected/i.test(combined)) {
        return {
          success: false,
          error:
            "Microsoft bu IP adresinden gelen otomatik ISO isteklerini geçici olarak sınırlandırdı (Sentinel). Yanındaki 'Resmi Microsoft Sayfasından İndir' butonuyla tarayıcıdan 1 tıkla indirebilirsiniz.",
        };
      }
      directUrl = urlRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => /^https:\/\//i.test(l));
      if (directUrl) {
        fidoUrlCache.set(cacheKey, { url: directUrl, at: Date.now() });
      }
    }

    if (!directUrl) {
      return {
        success: false,
        error:
          "Microsoft resmi ISO bağlantısı alınamadı. Yanındaki 'Resmi Microsoft Sayfasından İndir' butonunu kullanabilirsiniz.",
      };
    }

    const parsedUrl = new URL(directUrl);
    if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.toLowerCase().endsWith('.microsoft.com')) {
      return { success: false, error: 'İndirme bağlantısı Microsoft alan adına ait değil.' };
    }

    const rawFileName = path.basename(parsedUrl.pathname) || `Windows${opts.winVer}_${safeArch}.iso`;
    safeFileName = rawFileName.replace(/[<>:"/\\|?*]+/g, '_');
    const downloadsDir = path.join(process.env.USERPROFILE || '', 'Downloads');
    ensureDirSync(downloadsDir);
    destPath = path.join(downloadsDir, safeFileName);

    const res = await fetch(directUrl, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      return { success: false, error: `ISO indirilemedi (HTTP ${res.status}).` };
    }

    totalBytes = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const out = fs.createWriteStream(destPath);
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          copiedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 180) {
            lastEmit = now;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
            onProgress({
              fileName: safeFileName,
              percent,
              copiedBytes,
              totalBytes,
              status: 'copying',
            });
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        out.once('error', reject);
        out.end(() => resolve());
      });
    }

    onProgress({
      fileName: safeFileName,
      percent: 100,
      copiedBytes: totalBytes || copiedBytes,
      totalBytes: totalBytes || copiedBytes,
      status: 'done',
    });

    let copiedDrives: string[] = [];
    if (Array.isArray(opts.copyToUsbLetters) && opts.copyToUsbLetters.length > 0) {
      const cp = await copyIsoToMultipleUsbs(destPath, opts.copyToUsbLetters, onProgress);
      copiedDrives = cp.copied;
    } else {
      shell.showItemInFolder(destPath);
    }

    return { success: true, filePath: destPath, copiedDrives };
  } catch (err) {
    if (ctrl.signal.aborted || (err as Error).name === 'AbortError') {
      if (getActiveAbortMode() === 'pause') {
        const percent = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
        onProgress({ fileName: safeFileName, percent, copiedBytes, totalBytes, status: 'paused' });
        return { success: false, paused: true, error: 'İndirme duraklatıldı.' };
      }
      try { if (destPath && fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch {}
      onProgress({ fileName: safeFileName, percent: 0, copiedBytes, totalBytes, status: 'cancelled' });
      return { success: false, error: 'İndirme kullanıcı tarafından iptal edildi.' };
    }
    const msg = (err as Error).message || 'Windows ISO indirilemedi.';
    onProgress({ fileName: safeFileName, percent: 0, copiedBytes, totalBytes, status: 'error', error: msg });
    return { success: false, error: msg };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
    stopBoost();
    if (activeIsoAbort === ctrl) {
      activeIsoAbort = null;
      activeIsoAbortMode = 'none';
    }
  }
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

function formatIsoSizeMb(bytes: number): string | undefined {
  if (!Number.isFinite(bytes) || bytes <= 0) return undefined;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 10000): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'System-Manager-Pro', Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function sortIsoOptions(list: OsIsoOption[]): OsIsoOption[] {
  const langRank = (lang: string): number => {
    if (/türkçe|turkish/i.test(lang)) return 0;
    if (/çoklu dil/i.test(lang)) return 1;
    return 2;
  };
  const verRank = (v: string): number => {
    const u = v.toUpperCase();
    if (u.includes('26H2')) return 100;
    if (u.includes('26H1')) return 98;
    if (u.includes('25H2')) return 95;
    if (u.includes('24H2')) return 90;
    if (u.includes('23H2')) return 85;
    if (u.includes('22H2')) return 80;
    if (u.includes('LTSC 2021')) return 78;
    if (u.includes('21H2')) return 75;
    if (u.includes('21H1')) return 70;
    if (u.includes('SP3')) return 30;
    if (u.includes('SP2')) return 20;
    if (u.includes('SP1')) return 10;
    const num = parseFloat(u);
    return Number.isFinite(num) ? num : 0;
  };
  const archRank = (arch: string): number => {
    if (arch === 'x64') return 0;
    if (arch === 'x86/x64') return 1;
    if (arch === 'x86') return 2;
    if (arch === 'ARM64') return 3;
    return 4;
  };
  return [...list].sort((a, b) => {
    const vr = verRank(b.version) - verRank(a.version);
    if (vr !== 0) return vr;
    const lr = langRank(a.lang) - langRank(b.lang);
    if (lr !== 0) return lr;
    return archRank(a.arch) - archRank(b.arch);
  });
}

export async function listOtherOsIsos(
  os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint'
): Promise<OsIsoOption[]> {
  const raw = await listOtherOsIsosRaw(os);
  return sortIsoOptions(raw);
}

async function listOtherOsIsosRaw(
  os: 'win11' | 'win10' | 'win7' | 'winxp' | 'ubuntu' | 'mint'
): Promise<OsIsoOption[]> {
  if (os === 'win11' || os === 'win10') {
    const items =
      os === 'win11'
        ? [
            { id: 'windows-11-26h2-turkish-iso', defaultLang: 'Türkçe', labelHint: 'Windows 11 26H2' },
            { id: 'windows-11-26h2-from-microsoft', defaultLang: 'English', labelHint: 'Windows 11 26H2' },
            { id: 'win1126h2_10.0.26300.9457', defaultLang: 'English', labelHint: 'Windows 11 26H2 (Build 26300)' },
            { id: 'windows-11-25h2-turkish-iso', defaultLang: 'Türkçe', labelHint: 'Windows 11 25H2' },
            { id: 'windows11pro-24h2-x64-turkish', defaultLang: 'Türkçe', labelHint: 'Windows 11 Pro 24H2' },
            { id: 'windows-11-23h2-turkish-iso', defaultLang: 'Türkçe', labelHint: 'Windows 11 23H2' },
            { id: 'windows-11-22h2-turkish-iso', defaultLang: 'Türkçe', labelHint: 'Windows 11 22H2' },
            { id: 'windows-11-24h2-iso_202501', defaultLang: 'English', labelHint: 'Windows 11 24H2' },
            { id: 'win-11-23h2', defaultLang: 'English', labelHint: 'Windows 11 23H2' },
          ]
        : [
            { id: 'windows-10-2022-update-turkish-x64', defaultLang: 'Türkçe', labelHint: 'Windows 10 22H2' },
            { id: 'Windows10EnterpriseLTSC2021Turkishx64', defaultLang: 'Türkçe', labelHint: 'Windows 10 LTSC 2021' },
            { id: 'win-10-21-h-1-turkish-x-64', defaultLang: 'Türkçe', labelHint: 'Windows 10 21H1' },
            { id: 'en-us_windows_10_consumer_editions_version_22h2_updated_feb_2023_x64_dvd_c29e4bb3', defaultLang: 'English', labelHint: 'Windows 10 22H2' },
          ];

    const settled = await Promise.all(
      items.map(async (it) => {
        const meta = await fetchJsonWithTimeout<{ result?: Array<{ name?: string; size?: string | number }> }>(
          `https://archive.org/metadata/${encodeURIComponent(it.id)}/files`,
          9000
        );
        const files = (meta?.result || []).filter((f) => f?.name && /\.iso$/i.test(f.name));
        return files.slice(0, 2).map((f): OsIsoOption => {
          const name = String(f.name);
          const verMatch = `${it.id} ${name}`.match(/(26h2|25h2|24h2|23h2|22h2|21h2|21h1|ltsc\s*2021)/i);
          const version = verMatch ? verMatch[1].toUpperCase().replace(/\s+/g, ' ') : os === 'win11' ? 'Win 11' : 'Win 10';
          const isArm = /arm64|aarch64/i.test(name);
          const isX86 = !isArm && /x86|x32|32bit/i.test(name) && !/x64|64bit|amd64/i.test(name);
          const arch = isArm ? 'ARM64' : isX86 ? 'x86' : 'x64';
          const lang = /turkish|turkce|\btr[-_]/i.test(`${it.id} ${name}`) ? 'Türkçe' : it.defaultLang;
          const sizeText = formatIsoSizeMb(Number(f.size));
          return {
            id: `${os}-${it.id}-${name}`,
            label: `${it.labelHint} · ${name.replace(/\.iso$/i, '')} (${arch}${sizeText ? ` · ${sizeText}` : ''})`,
            version,
            lang,
            arch,
            sizeText,
            downloadUrl: `https://archive.org/download/${encodeURIComponent(it.id)}/${encodeURIComponent(name)}`,
            source: 'archive.org',
          };
        });
      })
    );

    const flat = settled.flat();
    if (flat.length > 0) return flat.slice(0, 12);

    return os === 'win11'
      ? [
          {
            id: 'win11-fallback-23h2-tr',
            label: 'Windows 11 23H2 (Türkçe · x64)',
            version: '23H2',
            lang: 'Türkçe',
            arch: 'x64',
            downloadUrl: 'https://archive.org/download/windows-11-23h2-turkish-iso/Win11_23H2_Turkish_x64v2.iso',
            source: 'archive.org',
          },
        ]
      : [
          {
            id: 'win10-fallback-22h2-tr',
            label: 'Windows 10 22H2 (Türkçe · x64)',
            version: '22H2',
            lang: 'Türkçe',
            arch: 'x64',
            downloadUrl: 'https://archive.org/download/windows-10-2022-update-turkish-x64/Win10_22H2_Turkish_x64.iso',
            source: 'archive.org',
          },
        ];
  }

  if (os === 'ubuntu') {
    const results: OsIsoOption[] = [];
    for (const branch of ['24.04', '22.04'] as const) {
      const html = await fetchTextWithTimeout(`https://releases.ubuntu.com/${branch}/`, 9000);
      if (!html) continue;
      const matches = Array.from(
        new Set(html.match(/ubuntu-\d{2}\.\d{2}(?:\.\d+)?-desktop-amd64\.iso/g) || [])
      ).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const fileName of matches.slice(0, 3)) {
        const verMatch = fileName.match(/ubuntu-([\d.]+)-desktop/);
        const version = verMatch ? verMatch[1] : branch;
        results.push({
          id: `ubuntu-${fileName}`,
          label: `Ubuntu ${version} LTS Desktop (x64)`,
          version,
          lang: 'Çoklu Dil (Türkçe dahil)',
          arch: 'x64',
          downloadUrl: `https://releases.ubuntu.com/${branch}/${fileName}`,
          source: 'releases.ubuntu.com',
        });
      }
    }
    if (results.length === 0) {
      return [
        {
          id: 'ubuntu-24.04.4',
          label: 'Ubuntu 24.04.4 LTS Desktop (x64)',
          version: '24.04.4',
          lang: 'Çoklu Dil (Türkçe dahil)',
          arch: 'x64',
          downloadUrl: 'https://releases.ubuntu.com/24.04/ubuntu-24.04.4-desktop-amd64.iso',
          source: 'releases.ubuntu.com',
        },
        {
          id: 'ubuntu-22.04.5',
          label: 'Ubuntu 22.04.5 LTS Desktop (x64)',
          version: '22.04.5',
          lang: 'Çoklu Dil (Türkçe dahil)',
          arch: 'x64',
          downloadUrl: 'https://releases.ubuntu.com/22.04/ubuntu-22.04.5-desktop-amd64.iso',
          source: 'releases.ubuntu.com',
        },
      ];
    }
    return results;
  }

  if (os === 'mint') {
    const results: OsIsoOption[] = [];
    const indexHtml = await fetchTextWithTimeout('https://mirrors.kernel.org/linuxmint/stable/', 9000);
    const vers = indexHtml
      ? Array.from(new Set(Array.from(indexHtml.matchAll(/href="(2[12](?:\.\d+)?)\/"/g)).map((m) => m[1])))
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
          .slice(0, 3)
      : [];
    for (const ver of vers) {
      const html = await fetchTextWithTimeout(`https://mirrors.kernel.org/linuxmint/stable/${ver}/`, 9000);
      if (!html) continue;
      const isos = Array.from(
        new Set(html.match(/linuxmint-[\d.]+-(?:cinnamon|mate|xfce)-64bit\.iso/g) || [])
      );
      for (const fileName of isos) {
        const edMatch = fileName.match(/-(cinnamon|mate|xfce)-/);
        const ed = edMatch ? edMatch[1].charAt(0).toUpperCase() + edMatch[1].slice(1) : 'Cinnamon';
        results.push({
          id: `mint-${fileName}`,
          label: `Linux Mint ${ver} ${ed} (x64)`,
          version: ver,
          lang: 'Çoklu Dil (Türkçe dahil)',
          arch: 'x64',
          downloadUrl: `https://mirrors.kernel.org/linuxmint/stable/${ver}/${fileName}`,
          source: 'mirrors.kernel.org',
        });
      }
    }
    if (results.length === 0) {
      return (['cinnamon', 'mate', 'xfce'] as const).map((ed) => {
        const title = ed.charAt(0).toUpperCase() + ed.slice(1);
        return {
          id: `mint-22.3-${ed}`,
          label: `Linux Mint 22.3 ${title} (x64)`,
          version: '22.3',
          lang: 'Çoklu Dil (Türkçe dahil)',
          arch: 'x64',
          downloadUrl: `https://mirrors.kernel.org/linuxmint/stable/22.3/linuxmint-22.3-${ed}-64bit.iso`,
          source: 'mirrors.kernel.org',
        };
      });
    }
    return results;
  }

  if (os === 'win7') {
    const results: OsIsoOption[] = [];
    const seen = new Set<string>();
    const addArchiveItem = async (identifier: string, defaultLang: string, maxFiles = 4) => {
      const meta = await fetchJsonWithTimeout<{ result?: Array<{ name?: string; size?: string | number }> }>(
        `https://archive.org/metadata/${encodeURIComponent(identifier)}/files`,
        10000
      );
      const files = (meta?.result || []).filter((f) => f?.name && /\.iso$/i.test(f.name));
      for (const f of files.slice(0, maxFiles)) {
        const name = String(f.name);
        if (seen.has(name)) continue;
        seen.add(name);
        const isX64 = /x64|64bit|amd64/i.test(name);
        const isX86 = /x86|x32|32bit/i.test(name);
        const arch = isX64 && isX86 ? 'x86/x64' : isX64 ? 'x64' : isX86 ? 'x86' : 'x64';
        const lang = /\btr\b|turkish|tr_/i.test(name) ? 'Türkçe' : defaultLang;
        const sizeText = formatIsoSizeMb(Number(f.size));
        results.push({
          id: `win7-${identifier}-${name}`,
          label: `${name.replace(/\.iso$/i, '')} (${arch}${sizeText ? ` · ${sizeText}` : ''})`,
          version: /sp1/i.test(name) ? 'SP1' : 'Win 7',
          lang,
          arch,
          sizeText,
          downloadUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(name)}`,
          source: 'archive.org',
        });
      }
    };

    const trSearch = await fetchJsonWithTimeout<{
      response?: { docs?: Array<{ identifier?: string }> };
    }>(
      'https://archive.org/advancedsearch.php?q=title:(%22windows+7%22+AND+(turkish+OR+turkce))+AND+mediatype:software&fl[]=identifier&sort[]=downloads+desc&rows=2&output=json',
      9000
    );
    const trIds = (trSearch?.response?.docs || []).map((d) => d.identifier).filter(Boolean) as string[];
    for (const id of trIds) {
      await addArchiveItem(id, 'Türkçe', 2);
    }
    await addArchiveItem('en_windows_7_ultimate_with_sp1_x64_dvd_u_677332_202006', 'English', 2);
    await addArchiveItem('win7-ult-sp1-english', 'English', 4);

    if (results.length === 0) {
      return [
        {
          id: 'win7-fallback-ult-x64',
          label: 'Windows 7 Ultimate SP1 (English · x64)',
          version: 'SP1',
          lang: 'English',
          arch: 'x64',
          downloadUrl:
            'https://archive.org/download/en_windows_7_ultimate_with_sp1_x64_dvd_u_677332_202006/en_windows_7_ultimate_with_sp1_x64_dvd_u_677332.iso',
          source: 'archive.org',
        },
      ];
    }
    return results.slice(0, 12);
  }

  // winxp
  const xpId = 'windows-xp-all-sp-msdn-iso-files-en-de-ru-tr-x86-x64';
  const meta = await fetchJsonWithTimeout<{ result?: Array<{ name?: string; size?: string | number }> }>(
    `https://archive.org/metadata/${xpId}/files`,
    10000
  );
  const allIsos = (meta?.result || []).filter((f) => f?.name && /\.iso$/i.test(f.name));
  const trIsos = allIsos.filter((f) => /^tr_/i.test(String(f.name)));
  const enIsos = allIsos.filter(
    (f) => /^en_/i.test(String(f.name)) && /sp3|sp2/i.test(String(f.name))
  );
  const curated = [...trIsos, ...enIsos].slice(0, 12);

  if (curated.length === 0) {
    return [
      {
        id: 'winxp-fallback-pro-sp3',
        label: 'Windows XP Professional SP3 VL (English · x86)',
        version: 'SP3',
        lang: 'English',
        arch: 'x86',
        downloadUrl: `https://archive.org/download/${xpId}/en_windows_xp_professional_with_service_pack_3_x86_cd_vl_x14-73974.iso`,
        source: 'archive.org',
      },
      {
        id: 'winxp-fallback-pro-x64-sp2',
        label: 'Windows XP Professional SP2 VL (English · x64)',
        version: 'SP2',
        lang: 'English',
        arch: 'x64',
        downloadUrl: `https://archive.org/download/${xpId}/en_win_xp_pro_x64_with_sp2_vl_x13-41611.iso`,
        source: 'archive.org',
      },
    ];
  }

  return curated.map((f) => {
    const name = String(f.name);
    const isTr = /^tr_/i.test(name);
    const isX64 = /x64/i.test(name);
    const verMatch = name.match(/sp(\d)|service_pack_(\d)/i);
    const version = verMatch ? `SP${verMatch[1] || verMatch[2]}` : 'XP';
    const sizeText = formatIsoSizeMb(Number(f.size));
    return {
      id: `winxp-${name}`,
      label: `${name.replace(/\.iso$/i, '')} (${isTr ? 'TR' : 'EN'} · ${isX64 ? 'x64' : 'x86'}${sizeText ? ` · ${sizeText}` : ''})`,
      version,
      lang: isTr ? 'Türkçe' : 'English',
      arch: isX64 ? 'x64' : 'x86',
      sizeText,
      downloadUrl: `https://archive.org/download/${xpId}/${encodeURIComponent(name)}`,
      source: 'archive.org',
    };
  });
}

function isAllowedDirectIsoUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'releases.ubuntu.com' ||
      h === 'mirrors.kernel.org' ||
      h === 'archive.org' ||
      h.endsWith('.archive.org') ||
      h.endsWith('.microsoft.com')
    );
  } catch {
    return false;
  }
}

export async function downloadDirectIsoUrl(
  opts: {
    url: string;
    fileName?: string;
    copyToUsbLetters?: string[];
    directToUsb?: boolean;
    customDownloadDir?: string;
    maxSpeedMBps?: number;
  },
  onProgress: (ev: IsoCopyProgress) => void
): Promise<{ success: boolean; paused?: boolean; filePath?: string; copiedDrives?: string[]; error?: string }> {
  const ctrl = new AbortController();
  activeIsoAbort = ctrl;
  activeIsoAbortMode = 'none';
  const stopBoost = beginHighThroughputMode();
  activeUsbOpCount++;
  let safeFileName = opts?.fileName || 'ISO';
  let destPath = '';
  let partPath = '';
  let statePath = '';
  let copiedBytes = 0;
  let totalBytes = 0;

  const validLetters = Array.isArray(opts?.copyToUsbLetters)
    ? Array.from(
        new Set(
          opts.copyToUsbLetters
            .map((l) => String(l || '').trim().replace(/[\\/]+$/, '').toUpperCase())
            .filter((l) => /^[A-Z]:$/.test(l) && fs.existsSync(`${l}\\`))
        )
      )
    : [];
  const writeDirectToFirstUsb = Boolean(opts?.directToUsb && validLetters.length > 0);
  const customDirRaw = typeof opts?.customDownloadDir === 'string' ? opts.customDownloadDir.trim() : '';
  const useCustomDir = !writeDirectToFirstUsb && customDirRaw.length > 0 && path.isAbsolute(customDirRaw);
  const targetDir = writeDirectToFirstUsb
    ? `${validLetters[0]}\\`
    : useCustomDir
      ? customDirRaw
      : path.join(process.env.USERPROFILE || '', 'Downloads');
  const targetLabel = writeDirectToFirstUsb
    ? validLetters[0]
    : useCustomDir
      ? path.basename(targetDir) || targetDir
      : 'İndirilenler';
  const remainingUsbLetters = writeDirectToFirstUsb ? validLetters.slice(1) : validLetters;

  try {
    if (!opts?.url || !isAllowedDirectIsoUrl(opts.url)) {
      return { success: false, error: 'İndirme bağlantısı güvenilir alan adı listesinde değil.' };
    }
    const parsedUrl = new URL(opts.url);
    const rawName = opts.fileName || decodeURIComponent(path.basename(parsedUrl.pathname)) || 'system.iso';
    safeFileName = rawName.replace(/[<>:"/\\|?*]+/g, '_');
    ensureDirSync(targetDir);
    destPath = path.join(targetDir, safeFileName);
    partPath = `${destPath}.part`;
    statePath = `${destPath}.smpstate.json`;

    onProgress({
      fileName: safeFileName,
      percent: 0,
      copiedBytes: 0,
      totalBytes: 0,
      status: 'copying',
      phase: 'download',
      targetLabel,
      elapsedSeconds: 0,
    });

    // Probe HEAD for total size & HTTP Range support
    let headTotal = 0;
    let supportsRanges = false;
    let finalUrl = opts.url;
    try {
      const headRes = await fetch(opts.url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'System-Manager-Pro' },
      });
      if (headRes.ok) {
        finalUrl = headRes.url || opts.url;
        headTotal = Number(headRes.headers.get('content-length')) || 0;
        supportsRanges = (headRes.headers.get('accept-ranges') || '').toLowerCase().includes('bytes');
      }
    } catch {}

    const MIN_PARALLEL_BYTES = 10 * 1024 * 1024;
    if (supportsRanges && headTotal >= MIN_PARALLEL_BYTES && !ctrl.signal.aborted) {
      totalBytes = headTotal;
      const CONCURRENCY = 16;
      const maxSpeedBytesPerSec =
        opts.maxSpeedMBps && opts.maxSpeedMBps > 0 ? opts.maxSpeedMBps * 1024 * 1024 : 0;

      interface ChunkState {
        start: number;
        end: number;
        current: number;
      }

      let chunks: ChunkState[] = [];
      let resumed = false;
      try {
        if (fs.existsSync(statePath) && fs.existsSync(partPath)) {
          const saved = JSON.parse(fs.readFileSync(statePath, 'utf8')) as {
            url?: string;
            totalBytes?: number;
            chunks?: ChunkState[];
          };
          if (saved.url === opts.url && saved.totalBytes === totalBytes && Array.isArray(saved.chunks) && saved.chunks.length > 0) {
            chunks = saved.chunks;
            copiedBytes = chunks.reduce((acc, c) => acc + Math.max(0, c.current - c.start), 0);
            resumed = true;
          }
        }
      } catch {}

      if (!resumed) {
        const chunkSize = Math.ceil(totalBytes / CONCURRENCY);
        chunks = [];
        for (let i = 0; i < CONCURRENCY; i++) {
          const start = i * chunkSize;
          if (start >= totalBytes) break;
          const end = Math.min(totalBytes - 1, start + chunkSize - 1);
          chunks.push({ start, end, current: start });
        }
      }

      const activeWorkersCount = Math.max(1, chunks.filter((c) => c.current <= c.end).length);
      const perWorkerMaxBps = maxSpeedBytesPerSec > 0 ? maxSpeedBytesPerSec / activeWorkersCount : 0;

      const persistState = () => {
        try {
          fs.writeFileSync(statePath, JSON.stringify({ url: opts.url, totalBytes, chunks }), 'utf8');
        } catch {}
      };

      const track = createSpeedTracker(totalBytes);
      const fd = fs.openSync(partPath, resumed ? 'r+' : 'w');
      let lastEmit = 0;
      let lastSave = Date.now();

      const downloadRange = async (chunk: ChunkState) => {
        if (chunk.current > chunk.end) return;
        const start = chunk.current;
        const end = chunk.end;
        const res = await fetch(finalUrl, {
          redirect: 'follow',
          signal: ctrl.signal,
          headers: {
            Range: `bytes=${start}-${end}`,
            'User-Agent': 'System-Manager-Pro',
          },
        });
        if (res.status !== 206) {
          throw new Error(`HTTP ${res.status}`);
        }
        if (!res.body) throw new Error('Boş yanıt akışı');
        const reader = res.body.getReader();
        let workerStart = Date.now();
        let workerBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            const buf = Buffer.from(value);
            fs.writeSync(fd, buf, 0, buf.length, chunk.current);
            chunk.current += buf.length;
            copiedBytes += buf.length;
            workerBytes += buf.length;

            if (perWorkerMaxBps > 0) {
              const elapsedSec = (Date.now() - workerStart) / 1000;
              const expectedSec = workerBytes / perWorkerMaxBps;
              if (expectedSec > elapsedSec) {
                const waitMs = Math.min(2000, Math.round((expectedSec - elapsedSec) * 1000));
                if (waitMs > 5) await new Promise((r) => setTimeout(r, waitMs));
              }
            }

            const now = Date.now();
            if (now - lastSave >= 1000) {
              lastSave = now;
              persistState();
            }
            if (now - lastEmit >= 200) {
              lastEmit = now;
              const percent = Math.min(99, Math.round((copiedBytes / totalBytes) * 100));
              const stats = track(copiedBytes);
              onProgress({
                fileName: safeFileName,
                percent,
                copiedBytes,
                totalBytes,
                status: 'copying',
                phase: 'download',
                targetLabel,
                ...stats,
              });
            }
          }
        }
      };

      let parallelFailed = false;
      try {
        await Promise.all(chunks.map((c) => downloadRange(c)));
      } catch (err) {
        if (ctrl.signal.aborted || (err as Error).name === 'AbortError') {
          persistState();
          throw err;
        }
        parallelFailed = true;
      } finally {
        try { fs.closeSync(fd); } catch {}
      }

      if (!parallelFailed) {
        try {
          if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        } catch {}
        fs.renameSync(partPath, destPath);
        try {
          if (fs.existsSync(statePath)) fs.unlinkSync(statePath);
        } catch {}

        const finalStats = track(totalBytes);
        onProgress({
          fileName: safeFileName,
          percent: 100,
          copiedBytes: totalBytes,
          totalBytes,
          status: 'done',
          phase: 'download',
          targetLabel,
          ...finalStats,
        });
        let copiedDrives: string[] = writeDirectToFirstUsb ? [validLetters[0]] : [];
        if (remainingUsbLetters.length > 0) {
          const cp = await copyIsoToMultipleUsbs(destPath, remainingUsbLetters, onProgress);
          copiedDrives = [...copiedDrives, ...cp.copied];
        } else {
          shell.showItemInFolder(destPath);
        }
        return { success: true, filePath: destPath, copiedDrives };
      }

      copiedBytes = 0;
      try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
      try { if (fs.existsSync(statePath)) fs.unlinkSync(statePath); } catch {}
    }

    const res = await fetch(opts.url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      return { success: false, error: `ISO indirilemedi (HTTP ${res.status}).` };
    }

    totalBytes = Number(res.headers.get('content-length')) || 0;
    const track = createSpeedTracker(totalBytes);
    const reader = res.body.getReader();
    const out = fs.createWriteStream(destPath);
    let lastEmit = 0;
    const maxBps = opts.maxSpeedMBps && opts.maxSpeedMBps > 0 ? opts.maxSpeedMBps * 1024 * 1024 : 0;
    const sStart = Date.now();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          copiedBytes += value.byteLength;
          if (maxBps > 0) {
            const elapsedSec = (Date.now() - sStart) / 1000;
            const expectedSec = copiedBytes / maxBps;
            if (expectedSec > elapsedSec) {
              const waitMs = Math.min(2000, Math.round((expectedSec - elapsedSec) * 1000));
              if (waitMs > 5) await new Promise((r) => setTimeout(r, waitMs));
            }
          }
          const now = Date.now();
          if (now - lastEmit >= 200) {
            lastEmit = now;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
            const stats = track(copiedBytes);
            onProgress({
              fileName: safeFileName,
              percent,
              copiedBytes,
              totalBytes,
              status: 'copying',
              ...stats,
            });
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        out.once('error', reject);
        out.end(() => resolve());
      });
    }

    const finalStats = track(totalBytes || copiedBytes);
    onProgress({
      fileName: safeFileName,
      percent: 100,
      copiedBytes: totalBytes || copiedBytes,
      totalBytes: totalBytes || copiedBytes,
      status: 'done',
      phase: 'download',
      targetLabel,
      ...finalStats,
    });

    let copiedDrives: string[] = writeDirectToFirstUsb ? [validLetters[0]] : [];
    if (remainingUsbLetters.length > 0) {
      const cp = await copyIsoToMultipleUsbs(destPath, remainingUsbLetters, onProgress);
      copiedDrives = [...copiedDrives, ...cp.copied];
    } else {
      shell.showItemInFolder(destPath);
    }

    return { success: true, filePath: destPath, copiedDrives };
  } catch (err) {
    if (ctrl.signal.aborted || (err as Error).name === 'AbortError') {
      if (getActiveAbortMode() === 'pause') {
        const pct = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
        onProgress({
          fileName: safeFileName,
          percent: pct,
          copiedBytes,
          totalBytes,
          status: 'paused',
        });
        return { success: false, paused: true, error: 'İndirme duraklatıldı.' };
      }
      await safeUnlinkWithRetry(destPath);
      await safeUnlinkWithRetry(partPath);
      await safeUnlinkWithRetry(statePath);
      onProgress({
        fileName: safeFileName,
        percent: 0,
        copiedBytes,
        totalBytes,
        status: 'cancelled',
      });
      return { success: false, error: 'İndirme kullanıcı tarafından iptal edildi.' };
    }
    const msg = (err as Error).message || 'ISO indirilemedi.';
    onProgress({ fileName: safeFileName, percent: 0, copiedBytes: 0, totalBytes: 0, status: 'error', error: msg });
    return { success: false, error: msg };
  } finally {
    activeUsbOpCount = Math.max(0, activeUsbOpCount - 1);
    stopBoost();
    if (activeIsoAbort === ctrl) {
      activeIsoAbort = null;
      activeIsoAbortMode = 'none';
    }
  }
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

const DEFAULT_VENTOY_CONFIG: VentoyConfigOptions = {
  menuLanguage: 'tr_TR',
  bypassWin11Check: true,
  bypassWin11Nro: false,
  win11LocalAccountName: '',
  secondaryBootMenu: false,
  menuTimeoutSec: 0,
  defaultSearchRoot: '',
  defaultImage: '',
  displayMode: 'GUI',
  gfxMode: '1920x1080',
  menuTitle: 'System Manager Pro Boot',
  subtitleText: 'Multi-Boot Kurulum Menüsü',
  bgColor: '#0f172a',
  titleColor: '#e2e8f0',
  accentColor: '#38bdf8',
  itemColor: '#cbd5e1',
  selectedItemColor: '#ffffff',
  backgroundImagePath: '',
  menuAliases: [],
};

function getVentoyPresetPath(): string {
  return path.join(app.getPath('userData'), 'ventoy-preset.json');
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

export async function loadVentoyPreset(): Promise<VentoyConfigOptions> {
  try {
    const p = getVentoyPresetPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Partial<VentoyConfigOptions>;
      return {
        ...DEFAULT_VENTOY_CONFIG,
        ...parsed,
        bgColor: sanitizeHexColor(parsed.bgColor, DEFAULT_VENTOY_CONFIG.bgColor),
        titleColor: sanitizeHexColor(parsed.titleColor, DEFAULT_VENTOY_CONFIG.titleColor),
        accentColor: sanitizeHexColor(parsed.accentColor, DEFAULT_VENTOY_CONFIG.accentColor),
        itemColor: sanitizeHexColor(parsed.itemColor, DEFAULT_VENTOY_CONFIG.itemColor),
        selectedItemColor: sanitizeHexColor(parsed.selectedItemColor, DEFAULT_VENTOY_CONFIG.selectedItemColor),
        menuAliases: Array.isArray(parsed.menuAliases) ? parsed.menuAliases : [],
      };
    }
  } catch {}
  return { ...DEFAULT_VENTOY_CONFIG };
}

export async function listUsbIsos(driveLetter: string): Promise<string[]> {
  const clean = String(driveLetter || '').trim().replace(/[\\/]+$/, '').toUpperCase();
  if (!/^[A-Z]:$/.test(clean) || !fs.existsSync(`${clean}\\`)) return [];
  const results: string[] = [];
  const root = `${clean}\\`;
  const walk = (dir: string, depth: number) => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('$') || entry.name === 'System Volume Information' || entry.name.toLowerCase() === 'ventoy') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.(iso|img|wim|efi|vhd|vhdx)$/i.test(entry.name)) {
        const rel = '/' + path.relative(root, full).replace(/\\/g, '/');
        results.push(rel);
      }
    }
  };
  walk(root, 0);
  return results.sort((a, b) => a.localeCompare(b));
}

export async function readVentoyConfig(driveLetter: string): Promise<VentoyConfigOptions> {
  const clean = String(driveLetter || '').trim().replace(/[\\/]+$/, '').toUpperCase();
  if (!/^[A-Z]:$/.test(clean)) return loadVentoyPreset();
  const jsonPath = path.join(`${clean}\\`, 'ventoy', 'ventoy.json');
  try {
    if (!fs.existsSync(jsonPath)) return loadVentoyPreset();
    const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as {
      control?: Array<Record<string, string>>;
      theme?: Record<string, unknown>;
      menu_alias?: Array<{ image?: string; alias?: string }>;
    };
    const ctrlMap = new Map<string, string>();
    for (const entry of Array.isArray(raw.control) ? raw.control : []) {
      if (entry && typeof entry === 'object') {
        for (const [k, v] of Object.entries(entry)) {
          ctrlMap.set(k, String(v));
        }
      }
    }
    const theme = raw.theme && typeof raw.theme === 'object' ? raw.theme : {};
    const gfxRaw = String(theme.gfxmode || '1920x1080');
    const gfxMode: VentoyConfigOptions['gfxMode'] =
      gfxRaw === '1280x720' || gfxRaw === '1024x768' || gfxRaw === 'max' ? gfxRaw : '1920x1080';
    const dmRaw = String(theme.display_mode || 'GUI').toUpperCase();
    const langRaw = ctrlMap.get('VTOY_MENU_LANGUAGE') || 'tr_TR';

    let menuTitle = DEFAULT_VENTOY_CONFIG.menuTitle;
    let subtitleText = DEFAULT_VENTOY_CONFIG.subtitleText;
    let bgColor = DEFAULT_VENTOY_CONFIG.bgColor;
    let titleColor = DEFAULT_VENTOY_CONFIG.titleColor;
    let accentColor = DEFAULT_VENTOY_CONFIG.accentColor;
    let itemColor = DEFAULT_VENTOY_CONFIG.itemColor;
    let selectedItemColor = DEFAULT_VENTOY_CONFIG.selectedItemColor;

    const themeTxtPath = path.join(`${clean}\\`, 'ventoy', 'theme', 'theme.txt');
    if (fs.existsSync(themeTxtPath)) {
      const txt = fs.readFileSync(themeTxtPath, 'utf8');
      const mTitle = txt.match(/title-text:\s*"([^"]*)"/);
      if (mTitle) menuTitle = mTitle[1];
      const mTitleCol = txt.match(/title-color:\s*"(#[0-9a-fA-F]{6})"/);
      if (mTitleCol) titleColor = mTitleCol[1].toLowerCase();
      const mBg = txt.match(/desktop-color:\s*"(#[0-9a-fA-F]{6})"/);
      if (mBg) bgColor = mBg[1].toLowerCase();
      const mItem = txt.match(/item_color\s*=\s*"(#[0-9a-fA-F]{6})"/);
      if (mItem) itemColor = mItem[1].toLowerCase();
      const mSel = txt.match(/selected_item_color\s*=\s*"(#[0-9a-fA-F]{6})"/);
      if (mSel) selectedItemColor = mSel[1].toLowerCase();
      const mSub = txt.match(/top\s*=\s*8%[\s\S]*?color\s*=\s*"(#[0-9a-fA-F]{6})"[\s\S]*?text\s*=\s*"([^"]*)"/);
      if (mSub) {
        accentColor = mSub[1].toLowerCase();
        subtitleText = mSub[2];
      }
    }

    let backgroundImagePath = '';
    const themeDir = path.join(`${clean}\\`, 'ventoy', 'theme');
    if (fs.existsSync(themeDir)) {
      for (const ext of ['png', 'jpg', 'jpeg']) {
        const candidate = path.join(themeDir, `bg.${ext}`);
        if (fs.existsSync(candidate)) {
          backgroundImagePath = candidate;
          break;
        }
      }
    }

    const menuAliases: VentoyMenuAlias[] = (Array.isArray(raw.menu_alias) ? raw.menu_alias : [])
      .filter((a) => a && typeof a.image === 'string' && typeof a.alias === 'string')
      .map((a) => ({ image: String(a.image), alias: String(a.alias) }));

    let win11LocalAccountName = '';
    const unattendPath = path.join(`${clean}\\`, 'ventoy', 'smp-win11-local.xml');
    if (fs.existsSync(unattendPath)) {
      const xmlText = fs.readFileSync(unattendPath, 'utf8');
      const mUser = xmlText.match(/<Name>([^<]+)<\/Name>/i);
      if (mUser) win11LocalAccountName = mUser[1].trim();
    }

    return {
      menuLanguage: langRaw === 'en_US' ? 'en_US' : 'tr_TR',
      bypassWin11Check: (ctrlMap.get('VTOY_WIN11_BYPASS_CHECK') ?? '1') === '1',
      bypassWin11Nro: (ctrlMap.get('VTOY_WIN11_BYPASS_NRO') ?? '0') === '1',
      win11LocalAccountName,
      secondaryBootMenu: (ctrlMap.get('VTOY_SECONDARY_BOOT_MENU') ?? '0') === '1',
      menuTimeoutSec: Math.max(0, parseInt(ctrlMap.get('VTOY_MENU_TIMEOUT') || '0', 10) || 0),
      defaultSearchRoot: ctrlMap.get('VTOY_DEFAULT_SEARCH_ROOT') || '',
      defaultImage: ctrlMap.get('VTOY_DEFAULT_IMAGE') || '',
      displayMode: dmRaw === 'CLI' ? 'CLI' : 'GUI',
      gfxMode,
      menuTitle,
      subtitleText,
      bgColor,
      titleColor,
      accentColor,
      itemColor,
      selectedItemColor,
      backgroundImagePath,
      menuAliases,
    };
  } catch {
    return loadVentoyPreset();
  }
}

export async function saveVentoyConfig(
  driveLetters: string[],
  cfg: VentoyConfigOptions
): Promise<{ success: boolean; savedDrives: string[]; error?: string }> {
  const savedDrives: string[] = [];
  const bgColor = sanitizeHexColor(cfg.bgColor, DEFAULT_VENTOY_CONFIG.bgColor);
  const titleColor = sanitizeHexColor(cfg.titleColor, DEFAULT_VENTOY_CONFIG.titleColor);
  const accentColor = sanitizeHexColor(cfg.accentColor, DEFAULT_VENTOY_CONFIG.accentColor);
  const itemColor = sanitizeHexColor(cfg.itemColor, DEFAULT_VENTOY_CONFIG.itemColor);
  const selectedItemColor = sanitizeHexColor(cfg.selectedItemColor, DEFAULT_VENTOY_CONFIG.selectedItemColor);

  // Mirror preset inside the app's userData folder so settings persist even without a USB inserted
  try {
    fs.writeFileSync(
      getVentoyPresetPath(),
      JSON.stringify(
        {
          ...cfg,
          bgColor,
          titleColor,
          accentColor,
          itemColor,
          selectedItemColor,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {}

  const cleanLetters = Array.from(
    new Set(
      (Array.isArray(driveLetters) ? driveLetters : [])
        .map((l) => String(l || '').trim().replace(/[\\/]+$/, '').toUpperCase())
        .filter((l) => /^[A-Z]:$/.test(l) && fs.existsSync(`${l}\\`))
    )
  );
  if (cleanLetters.length === 0) {
    return { success: false, savedDrives, error: 'Sürücü harfi olan bir Ventoy USB bellek seçin.' };
  }

  try {
    for (const letter of cleanLetters) {
      const ventoyDir = path.join(`${letter}\\`, 'ventoy');
      ensureDirSync(ventoyDir);

      const control: Array<Record<string, string>> = [
        { VTOY_WIN11_BYPASS_CHECK: cfg.bypassWin11Check ? '1' : '0' },
        { VTOY_WIN11_BYPASS_NRO: cfg.bypassWin11Nro ? '1' : '0' },
        { VTOY_MENU_LANGUAGE: cfg.menuLanguage === 'en_US' ? 'en_US' : 'tr_TR' },
        { VTOY_SECONDARY_BOOT_MENU: cfg.secondaryBootMenu ? '1' : '0' },
      ];
      if (cfg.menuTimeoutSec > 0) {
        control.push({ VTOY_MENU_TIMEOUT: String(Math.floor(cfg.menuTimeoutSec)) });
      }
      if (cfg.defaultSearchRoot.trim()) {
        const root = cfg.defaultSearchRoot.trim().startsWith('/')
          ? cfg.defaultSearchRoot.trim()
          : `/${cfg.defaultSearchRoot.trim()}`;
        control.push({ VTOY_DEFAULT_SEARCH_ROOT: root });
      }
      if (cfg.defaultImage.trim()) {
        const img = cfg.defaultImage.trim().startsWith('/')
          ? cfg.defaultImage.trim()
          : `/${cfg.defaultImage.trim()}`;
        control.push({ VTOY_DEFAULT_IMAGE: img });
      }

      const themeObj: Record<string, string> = {
        gfxmode: cfg.gfxMode || '1920x1080',
        display_mode: cfg.displayMode === 'CLI' ? 'CLI' : 'GUI',
      };

      const hasBg = Boolean(cfg.backgroundImagePath && fs.existsSync(cfg.backgroundImagePath));
      const themeDir = path.join(ventoyDir, 'theme');
      ensureDirSync(themeDir);
      let bgFileName = '';
      if (hasBg) {
        const ext = path.extname(cfg.backgroundImagePath).replace('.', '').toLowerCase() || 'png';
        const safeExt = ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'png';
        bgFileName = `bg.${safeExt}`;
        const destBg = path.join(themeDir, bgFileName);
        if (path.resolve(cfg.backgroundImagePath) !== path.resolve(destBg)) {
          fs.copyFileSync(cfg.backgroundImagePath, destBg);
        }
      }
      const safeTitle = (cfg.menuTitle || 'System Manager Pro Boot').replace(/"/g, '').trim();
      const safeSubtitle = (cfg.subtitleText || '').replace(/"/g, '').trim();
      const themeLines = [
        `title-text: "${safeTitle}"`,
        `title-color: "${titleColor}"`,
        bgFileName ? `desktop-image: "${bgFileName}"` : `desktop-color: "${bgColor}"`,
      ];
      if (safeSubtitle) {
        themeLines.push(
          ``,
          `+ label {`,
          `    left = 0%`,
          `    top = 8%`,
          `    width = 100%`,
          `    align = "center"`,
          `    color = "${accentColor}"`,
          `    text = "${safeSubtitle}"`,
          `}`
        );
      }
      themeLines.push(
        ``,
        `+ boot_menu {`,
        `    left = 15%`,
        `    top = 22%`,
        `    width = 70%`,
        `    height = 58%`,
        `    item_color = "${itemColor}"`,
        `    selected_item_color = "${selectedItemColor}"`,
        `    item_height = 32`,
        `    item_spacing = 6`,
        `}`,
        ``,
        `+ label {`,
        `    left = 0%`,
        `    top = 92%`,
        `    width = 100%`,
        `    align = "center"`,
        `    color = "${accentColor}"`,
        `    text = "@VTOY_HOTKEY_TIP@"`,
        `}`
      );
      fs.writeFileSync(path.join(themeDir, 'theme.txt'), themeLines.join('\n'), 'utf8');
      themeObj.file = '/ventoy/theme/theme.txt';

      const cleanAliases = (Array.isArray(cfg.menuAliases) ? cfg.menuAliases : [])
        .filter((a) => a && a.image.trim() && a.alias.trim())
        .map((a) => ({
          image: a.image.trim().startsWith('/') ? a.image.trim() : `/${a.image.trim()}`,
          alias: a.alias.trim(),
        }));

      const payload: Record<string, unknown> = { control, theme: themeObj };
      if (cleanAliases.length > 0) {
        payload.menu_alias = cleanAliases;
      }
      const autoInst = applyWin11AutoInstall(`${letter}\\`, ventoyDir, cfg.bypassWin11Nro, cfg.win11LocalAccountName);
      if (autoInst.length > 0) {
        payload.auto_install = autoInst;
      }
      fs.writeFileSync(path.join(ventoyDir, 'ventoy.json'), JSON.stringify(payload, null, 2), 'utf8');
      writePortableVentoyEditor(ventoyDir);
      savedDrives.push(letter);
    }
    return { success: savedDrives.length > 0, savedDrives };
  } catch (err) {
    return {
      success: false,
      savedDrives,
      error: (err as Error).message || 'ventoy.json kaydedilemedi.',
    };
  }
}

function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function applyWin11AutoInstall(
  usbRoot: string,
  ventoyDir: string,
  enabled: boolean,
  rawName?: string
): Array<{ image: string; template: string }> {
  const xmlPath = path.join(ventoyDir, 'smp-win11-local.xml');
  const cleanName = String(rawName || '')
    .replace(/[\\/:*?"<>|\[\];,+=]/g, '')
    .trim()
    .slice(0, 20);
  if (!enabled || !cleanName) {
    try {
      if (fs.existsSync(xmlPath)) fs.unlinkSync(xmlPath);
    } catch {}
    return [];
  }
  const safeXmlName = escapeXmlText(cleanName);
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend">
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens>
        <HideLocalAccountScreen>true</HideLocalAccountScreen>
        <HideWirelessSetupInOOBE>false</HideWirelessSetupInOOBE>
        <ProtectYourPC>3</ProtectYourPC>
      </OOBE>
      <UserAccounts>
        <LocalAccounts>
          <LocalAccount wcm:action="add" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
            <Name>${safeXmlName}</Name>
            <DisplayName>${safeXmlName}</DisplayName>
            <Group>Administrators</Group>
            <Password>
              <Value></Value>
              <PlainText>true</PlainText>
            </Password>
          </LocalAccount>
        </LocalAccounts>
      </UserAccounts>
    </component>
  </settings>
</unattend>
`;
  fs.writeFileSync(xmlPath, xml, 'utf8');
  const entries: Array<{ image: string; template: string }> = [];
  try {
    const files = fs.readdirSync(usbRoot);
    for (const f of files) {
      if (/\.iso$/i.test(f) && /win(?:dows)?[_\s-]*11/i.test(f)) {
        entries.push({ image: `/${f}`, template: '/ventoy/smp-win11-local.xml' });
      }
    }
  } catch {}
  return entries;
}

export function writePortableVentoyEditor(ventoyDir: string): void {
  try {
    ensureDirSync(ventoyDir);
    const bat = [
      '@echo off',
      'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "Start-Process powershell.exe -ArgumentList \'-NoProfile\',\'-STA\',\'-ExecutionPolicy\',\'Bypass\',\'-WindowStyle\',\'Hidden\',\'-File\',\'%~dp0Ventoy-Ayar-Duzenleyici.ps1\' -WindowStyle Hidden"',
      'exit /b',
      '',
    ].join('\r\n');
    const ps1 = `Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms, System.Drawing

$ventoyDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$usbRoot   = Split-Path -Parent $ventoyDir
$jsonPath  = Join-Path $ventoyDir 'ventoy.json'
$themeDir  = Join-Path $ventoyDir 'theme'
$themeTxt  = Join-Path $themeDir 'theme.txt'
$xmlPath   = Join-Path $ventoyDir 'smp-win11-local.xml'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$script:state = @{
  lang = 'tr_TR'
  gfx = '1920x1080'
  mode = 'GUI'
  title = 'System Manager Pro Boot'
  sub = 'Multi-Boot Kurulum Menüsü'
  bgCol = '#0f172a'
  titleCol = '#e2e8f0'
  accCol = '#38bdf8'
  itemCol = '#cbd5e1'
  selCol = '#ffffff'
  bypassChk = $true
  bypassNro = $false
  localName = ''
  bgImg = ''
}
$script:aliases = @{}

if (Test-Path $jsonPath) {
  try {
    $j = Get-Content $jsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($c in @($j.control)) {
      if ($c.VTOY_MENU_LANGUAGE) { $script:state.lang = [string]$c.VTOY_MENU_LANGUAGE }
      if ($null -ne $c.VTOY_WIN11_BYPASS_CHECK) { $script:state.bypassChk = ([string]$c.VTOY_WIN11_BYPASS_CHECK -eq '1') }
      if ($null -ne $c.VTOY_WIN11_BYPASS_NRO) { $script:state.bypassNro = ([string]$c.VTOY_WIN11_BYPASS_NRO -eq '1') }
    }
    if ($j.theme.gfxmode) { $script:state.gfx = [string]$j.theme.gfxmode }
    if ($j.theme.display_mode) { $script:state.mode = [string]$j.theme.display_mode }
    foreach ($a in @($j.menu_alias)) { if ($a.image -and $a.alias) { $script:aliases[[string]$a.image] = [string]$a.alias } }
  } catch {}
}
if (Test-Path $themeTxt) {
  $t = Get-Content $themeTxt -Raw -Encoding UTF8
  if ($t -match 'title-text:\\s*"([^"]*)"') { $script:state.title = $Matches[1] }
  if ($t -match 'title-color:\\s*"(#[0-9a-fA-F]{6})"') { $script:state.titleCol = $Matches[1] }
  if ($t -match 'desktop-color:\\s*"(#[0-9a-fA-F]{6})"') { $script:state.bgCol = $Matches[1] }
  if ($t -match 'item_color\\s*=\\s*"(#[0-9a-fA-F]{6})"') { $script:state.itemCol = $Matches[1] }
  if ($t -match 'selected_item_color\\s*=\\s*"(#[0-9a-fA-F]{6})"') { $script:state.selCol = $Matches[1] }
  if ($t -match 'top\\s*=\\s*8%[\\s\\S]*?color\\s*=\\s*"(#[0-9a-fA-F]{6})"[\\s\\S]*?text\\s*=\\s*"([^"]*)"') { $script:state.accCol = $Matches[1]; $script:state.sub = $Matches[2] }
}
if (Test-Path $xmlPath) {
  try {
    $xt = Get-Content $xmlPath -Raw -Encoding UTF8
    if ($xt -match '<Name>([^<]+)</Name>') { $script:state.localName = $Matches[1].Trim() }
  } catch {}
}
foreach ($e in @('png','jpg','jpeg')) {
  $cand = Join-Path $themeDir "bg.$e"
  if (Test-Path $cand) { $script:state.bgImg = $cand; break }
}

function ConvertTo-Brush([string]$hex, [string]$fallback) {
  try {
    return (New-Object System.Windows.Media.BrushConverter).ConvertFromString($hex)
  } catch {
    return (New-Object System.Windows.Media.BrushConverter).ConvertFromString($fallback)
  }
}

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Ventoy Ayar Düzenleyici — System Manager Pro"
        Width="860" Height="740" MinWidth="780" MinHeight="640"
        WindowStartupLocation="CenterScreen"
        Background="#0B0F1A" Foreground="#E2E8F0"
        FontFamily="Segoe UI" FontSize="12">
  <Window.Resources>
    <Style TargetType="TextBox">
      <Setter Property="Background" Value="#0F172A"/>
      <Setter Property="Foreground" Value="#F8FAFC"/>
      <Setter Property="BorderBrush" Value="#334155"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="9,6"/>
      <Setter Property="CaretBrush" Value="#38BDF8"/>
    </Style>
    <Style TargetType="ComboBox">
      <Setter Property="Background" Value="#0F172A"/>
      <Setter Property="Foreground" Value="#0F172A"/>
      <Setter Property="BorderBrush" Value="#334155"/>
      <Setter Property="Padding" Value="8,5"/>
    </Style>
    <Style TargetType="CheckBox">
      <Setter Property="Foreground" Value="#E2E8F0"/>
      <Setter Property="FontSize" Value="12"/>
    </Style>
    <Style x:Key="CardBorder" TargetType="Border">
      <Setter Property="Background" Value="#111827"/>
      <Setter Property="BorderBrush" Value="#1F2937"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="CornerRadius" Value="14"/>
      <Setter Property="Padding" Value="16"/>
    </Style>
    <Style x:Key="SecondaryBtn" TargetType="Button">
      <Setter Property="Background" Value="#1E293B"/>
      <Setter Property="Foreground" Value="#E2E8F0"/>
      <Setter Property="BorderBrush" Value="#334155"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="12,6"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="9" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>

  <Grid Margin="18">
    <Grid.RowDefinitions>
      <RowDefinition Height="Auto"/>
      <RowDefinition Height="*"/>
      <RowDefinition Height="Auto"/>
    </Grid.RowDefinitions>

    <!-- Header -->
    <DockPanel Grid.Row="0" Margin="0,0,0,14">
      <StackPanel DockPanel.Dock="Left">
        <TextBlock Text="Ventoy Ayar Düzenleyici" FontSize="20" FontWeight="Bold" Foreground="#F8FAFC"/>
        <TextBlock Text="System Manager Pro · Görsel USB tema, renk paleti ve menü ayarları" FontSize="11" Foreground="#94A3B8" Margin="0,2,0,0"/>
      </StackPanel>
      <Border DockPanel.Dock="Right" HorizontalAlignment="Right" VerticalAlignment="Center" Background="#0EA5E922" BorderBrush="#38BDF855" BorderThickness="1" CornerRadius="99" Padding="10,4">
        <TextBlock x:Name="UsbBadge" Text="USB" FontSize="11" FontWeight="SemiBold" Foreground="#7DD3FC"/>
      </Border>
    </DockPanel>

    <!-- Scrollable Body -->
    <ScrollViewer Grid.Row="1" VerticalScrollBarVisibility="Auto" Padding="0,0,6,0">
      <StackPanel>

        <!-- Live Preview Card -->
        <Border Style="{StaticResource CardBorder}" Margin="0,0,0,12" Padding="12">
          <StackPanel>
            <DockPanel Margin="0,0,0,8">
              <TextBlock Text="CANLI ÖNYÜKLEME ÖNİZLEMESİ" FontSize="10" FontWeight="Bold" Foreground="#94A3B8" DockPanel.Dock="Left"/>
              <TextBlock x:Name="PrevMeta" Text="GUI · 1920x1080 · tr_TR" FontSize="10" FontFamily="Consolas" Foreground="#94A3B8" HorizontalAlignment="Right"/>
            </DockPanel>
            <Border x:Name="PrevBox" CornerRadius="10" BorderBrush="#334155" BorderThickness="1" Height="156" ClipToBounds="True">
              <Grid>
                <Image x:Name="PrevBgImg" Stretch="UniformToFill" Opacity="0.72"/>
                <StackPanel VerticalAlignment="Center" Margin="22,10">
                  <TextBlock x:Name="PrevTitle" Text="System Manager Pro Boot" FontSize="16" FontWeight="Bold" HorizontalAlignment="Center"/>
                  <TextBlock x:Name="PrevSub" Text="Multi-Boot Kurulum Menüsü" FontSize="11" HorizontalAlignment="Center" Margin="0,2,0,10"/>
                  <Border Background="#FFFFFF1A" CornerRadius="6" Padding="12,5" Margin="40,0,40,3">
                    <TextBlock x:Name="PrevItem0" Text="▸ Windows 11 26H2 Türkçe" FontFamily="Consolas" FontSize="11.5" FontWeight="Bold"/>
                  </Border>
                  <Border Padding="12,4" Margin="40,0,40,0">
                    <TextBlock x:Name="PrevItem1" Text="  Windows 7 SP1 Türkçe" FontFamily="Consolas" FontSize="11"/>
                  </Border>
                  <TextBlock x:Name="PrevHint" Text="F2: Gözat  ·  F6: Araçlar  ·  Enter: Başlat" FontSize="9.5" HorizontalAlignment="Center" Margin="0,8,0,0" Opacity="0.85"/>
                </StackPanel>
              </Grid>
            </Border>
          </StackPanel>
        </Border>

        <!-- 2-Column Main Settings -->
        <Grid Margin="0,0,0,12">
          <Grid.ColumnDefinitions>
            <ColumnDefinition Width="1.25*"/>
            <ColumnDefinition Width="12"/>
            <ColumnDefinition Width="1*"/>
          </Grid.ColumnDefinitions>

          <!-- General Card -->
          <Border Grid.Column="0" Style="{StaticResource CardBorder}">
            <StackPanel>
              <TextBlock Text="Genel Ayarlar" FontSize="13" FontWeight="Bold" Foreground="#F8FAFC" Margin="0,0,0,10"/>
              <Grid Margin="0,0,0,10">
                <Grid.ColumnDefinitions>
                  <ColumnDefinition Width="*"/>
                  <ColumnDefinition Width="10"/>
                  <ColumnDefinition Width="*"/>
                </Grid.ColumnDefinitions>
                <StackPanel Grid.Column="0">
                  <TextBlock Text="Menü Dili" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
                  <ComboBox x:Name="CbLang" Height="32"/>
                </StackPanel>
                <StackPanel Grid.Column="2">
                  <TextBlock Text="Çözünürlük" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
                  <ComboBox x:Name="CbGfx" Height="32"/>
                </StackPanel>
              </Grid>

              <TextBlock Text="Menü Başlığı" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
              <TextBox x:Name="TbTitle" Margin="0,0,0,10"/>

              <TextBlock Text="Alt Yazı" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
              <TextBox x:Name="TbSub" Margin="0,0,0,10"/>

              <TextBlock Text="Arka Plan Resmi (Opsiyonel)" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
              <Grid>
                <Grid.ColumnDefinitions>
                  <ColumnDefinition Width="*"/>
                  <ColumnDefinition Width="Auto"/>
                  <ColumnDefinition Width="Auto"/>
                </Grid.ColumnDefinitions>
                <TextBox x:Name="TbImg" Grid.Column="0" IsReadOnly="True" Foreground="#CBD5E1"/>
                <Button x:Name="BtnImg" Grid.Column="1" Content="Seç..." Style="{StaticResource SecondaryBtn}" Margin="6,0,0,0"/>
                <Button x:Name="BtnImgClear" Grid.Column="2" Content="Temizle" Style="{StaticResource SecondaryBtn}" Margin="6,0,0,0"/>
              </Grid>
            </StackPanel>
          </Border>

          <!-- Clickable Color Palette Card -->
          <Border Grid.Column="2" Style="{StaticResource CardBorder}">
            <StackPanel>
              <TextBlock Text="Renk Paleti" FontSize="13" FontWeight="Bold" Foreground="#F8FAFC" Margin="0,0,0,2"/>
              <TextBlock Text="Rengi değiştirmek için kutuya tıklayın" FontSize="10.5" Foreground="#94A3B8" Margin="0,0,0,10"/>
              <StackPanel x:Name="ColorPanel"/>
            </StackPanel>
          </Border>
        </Grid>

        <!-- Windows 11 Options Card -->
        <Border Style="{StaticResource CardBorder}" Margin="0,0,0,12">
          <StackPanel>
            <TextBlock Text="Windows 11 Kurulum Seçenekleri" FontSize="13" FontWeight="Bold" Foreground="#F8FAFC" Margin="0,0,0,10"/>
            <CheckBox x:Name="CkBypass" Content="Win 11 TPM 2.0 / Secure Boot / 4 GB RAM kontrolünü atla" Margin="0,0,0,8"/>
            <CheckBox x:Name="CkNro" Content="Win 11 Microsoft hesabı zorunluluğunu atla (Yerel hesap)"/>
            <StackPanel Margin="22,8,0,0">
              <TextBlock Text="Yerel Hesap Adı (Opsiyonel · Önceden Belirle)" FontSize="11" Foreground="#94A3B8" Margin="0,0,0,4"/>
              <TextBox x:Name="TbLocalUser" MaxLength="20"/>
              <TextBlock Text="Üstteki yerel hesap kutusu işaretliyken bir ad yazarsanız Win 11 kurulumunda şifresiz yerel hesap otomatik oluşturulur." FontSize="10" Foreground="#64748B" Margin="0,4,0,0" TextWrapping="Wrap"/>
            </StackPanel>
          </StackPanel>
        </Border>

        <!-- ISO Aliases Card -->
        <Border Style="{StaticResource CardBorder}" Margin="0,0,0,6">
          <StackPanel>
            <TextBlock Text="ISO Görünen Adları (menu_alias)" FontSize="13" FontWeight="Bold" Foreground="#F8FAFC" Margin="0,0,0,2"/>
            <TextBlock Text="Flash bellekteki .ISO dosyalarına önyükleme menüsünde görünecek sade isimler verin" FontSize="10.5" Foreground="#94A3B8" Margin="0,0,0,10"/>
            <StackPanel x:Name="IsoRowsPanel"/>
          </StackPanel>
        </Border>

      </StackPanel>
    </ScrollViewer>

    <!-- Footer Save Bar -->
    <Grid Grid.Row="2" Margin="0,12,0,0">
      <Grid.ColumnDefinitions>
        <ColumnDefinition Width="*"/>
        <ColumnDefinition Width="Auto"/>
      </Grid.ColumnDefinitions>
      <TextBlock x:Name="StatusText" Grid.Column="0" VerticalAlignment="Center" FontSize="11.5" Foreground="#34D399" Text=""/>
      <Button x:Name="BtnSave" Grid.Column="1" Content="Ayarları USB Belleğe Kaydet" Height="40" Padding="24,0" FontSize="13" FontWeight="Bold" Foreground="White" Cursor="Hand" BorderThickness="0">
        <Button.Template>
          <ControlTemplate TargetType="Button">
            <Border CornerRadius="10" Padding="{TemplateBinding Padding}">
              <Border.Background>
                <LinearGradientBrush StartPoint="0,0" EndPoint="1,0">
                  <GradientStop Color="#06B6D4" Offset="0"/>
                  <GradientStop Color="#2563EB" Offset="1"/>
                </LinearGradientBrush>
              </Border.Background>
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
          </ControlTemplate>
        </Button.Template>
      </Button>
    </Grid>
  </Grid>
</Window>
"@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$win = [Windows.Markup.XamlReader]::Load($reader)

$usbBadge     = $win.FindName('UsbBadge')
$prevMeta     = $win.FindName('PrevMeta')
$prevBox      = $win.FindName('PrevBox')
$prevBgImg    = $win.FindName('PrevBgImg')
$prevTitle    = $win.FindName('PrevTitle')
$prevSub      = $win.FindName('PrevSub')
$prevItem0    = $win.FindName('PrevItem0')
$prevItem1    = $win.FindName('PrevItem1')
$prevHint     = $win.FindName('PrevHint')
$cbLang       = $win.FindName('CbLang')
$cbGfx        = $win.FindName('CbGfx')
$tbTitle      = $win.FindName('TbTitle')
$tbSub        = $win.FindName('TbSub')
$tbImg        = $win.FindName('TbImg')
$btnImg       = $win.FindName('BtnImg')
$btnImgClear  = $win.FindName('BtnImgClear')
$colorPanel   = $win.FindName('ColorPanel')
$ckBypass     = $win.FindName('CkBypass')
$ckNro        = $win.FindName('CkNro')
$tbLocalUser  = $win.FindName('TbLocalUser')
$isoRowsPanel = $win.FindName('IsoRowsPanel')
$statusText   = $win.FindName('StatusText')
$btnSave      = $win.FindName('BtnSave')

$usbBadge.Text = "USB: $usbRoot"
@('tr_TR', 'en_US') | ForEach-Object { [void]$cbLang.Items.Add($_) }
$cbLang.SelectedItem = if ($script:state.lang -eq 'en_US') { 'en_US' } else { 'tr_TR' }
@('1920x1080', '1280x720', '1024x768', 'max') | ForEach-Object { [void]$cbGfx.Items.Add($_) }
$cbGfx.SelectedItem = if (@('1920x1080', '1280x720', '1024x768', 'max') -contains $script:state.gfx) { $script:state.gfx } else { '1920x1080' }

$tbTitle.Text = $script:state.title
$tbSub.Text = $script:state.sub
$tbImg.Text = $script:state.bgImg
$ckBypass.IsChecked = [bool]$script:state.bypassChk
$ckNro.IsChecked = [bool]$script:state.bypassNro
$tbLocalUser.Text = $script:state.localName

$script:isoInputs = @()
$isoFiles = @(Get-ChildItem -Path $usbRoot -Filter '*.iso' -File -ErrorAction SilentlyContinue)
if ($isoFiles.Count -eq 0) {
  $emptyLbl = New-Object System.Windows.Controls.TextBlock
  $emptyLbl.Text = 'USB kök dizininde henüz .ISO dosyası bulunamadı.'
  $emptyLbl.Foreground = ConvertTo-Brush '#64748B' '#64748B'
  $emptyLbl.FontStyle = 'Italic'
  [void]$isoRowsPanel.Children.Add($emptyLbl)
} else {
  foreach ($iso in $isoFiles) {
    $rel = '/' + $iso.Name
    $rowGrid = New-Object System.Windows.Controls.Grid
    $rowGrid.Margin = New-Object System.Windows.Thickness(0, 0, 0, 6)
    $c0 = New-Object System.Windows.Controls.ColumnDefinition; $c0.Width = New-Object System.Windows.GridLength(270)
    $c1 = New-Object System.Windows.Controls.ColumnDefinition; $c1.Width = New-Object System.Windows.GridLength(1, [System.Windows.GridUnitType]::Star)
    [void]$rowGrid.ColumnDefinitions.Add($c0)
    [void]$rowGrid.ColumnDefinitions.Add($c1)

    $lbl = New-Object System.Windows.Controls.TextBlock
    $lbl.Text = $rel
    $lbl.FontFamily = New-Object System.Windows.Media.FontFamily('Consolas')
    $lbl.FontSize = 11
    $lbl.Foreground = ConvertTo-Brush '#94A3B8' '#94A3B8'
    $lbl.VerticalAlignment = 'Center'
    $lbl.TextTrimming = 'CharacterEllipsis'
    $lbl.ToolTip = $rel
    [System.Windows.Controls.Grid]::SetColumn($lbl, 0)

    $tb = New-Object System.Windows.Controls.TextBox
    $tb.Text = if ($script:aliases.ContainsKey($rel)) { $script:aliases[$rel] } else { '' }
    $tb.Background = ConvertTo-Brush '#0F172A' '#0F172A'
    $tb.Foreground = ConvertTo-Brush '#F8FAFC' '#F8FAFC'
    $tb.BorderBrush = ConvertTo-Brush '#334155' '#334155'
    $tb.Padding = New-Object System.Windows.Thickness(8, 5, 8, 5)
    $tb.Margin = New-Object System.Windows.Thickness(10, 0, 0, 0)
    [System.Windows.Controls.Grid]::SetColumn($tb, 1)

    [void]$rowGrid.Children.Add($lbl)
    [void]$rowGrid.Children.Add($tb)
    [void]$isoRowsPanel.Children.Add($rowGrid)
    $script:isoInputs += @{ Image = $rel; TextBox = $tb }
  }
}

$script:updatePreview = {
  $prevMeta.Text = "$($script:state.mode) · $($cbGfx.SelectedItem) · $($cbLang.SelectedItem)"
  $prevBox.Background = ConvertTo-Brush $script:state.bgCol '#0f172a'
  $prevTitle.Text = if ($tbTitle.Text.Trim()) { $tbTitle.Text } else { 'System Manager Pro Boot' }
  $prevTitle.Foreground = ConvertTo-Brush $script:state.titleCol '#e2e8f0'
  $prevSub.Text = $tbSub.Text
  $prevSub.Visibility = if ($tbSub.Text.Trim()) { 'Visible' } else { 'Collapsed' }
  $prevSub.Foreground = ConvertTo-Brush $script:state.accCol '#38bdf8'
  $prevHint.Foreground = ConvertTo-Brush $script:state.accCol '#38bdf8'
  $prevItem0.Foreground = ConvertTo-Brush $script:state.selCol '#ffffff'
  $prevItem1.Foreground = ConvertTo-Brush $script:state.itemCol '#cbd5e1'

  if ($script:isoInputs.Count -gt 0) {
    $d0 = if ($script:isoInputs[0].TextBox.Text.Trim()) { $script:isoInputs[0].TextBox.Text.Trim() } else { [System.IO.Path]::GetFileName($script:isoInputs[0].Image) }
    $prevItem0.Text = "▸ $d0"
    if ($script:isoInputs.Count -gt 1) {
      $d1 = if ($script:isoInputs[1].TextBox.Text.Trim()) { $script:isoInputs[1].TextBox.Text.Trim() } else { [System.IO.Path]::GetFileName($script:isoInputs[1].Image) }
      $prevItem1.Text = "  $d1"
      $prevItem1.Visibility = 'Visible'
    } else {
      $prevItem1.Visibility = 'Collapsed'
    }
  } else {
    $prevItem0.Text = '▸ Windows11_26H2_TR.iso'
    $prevItem1.Text = '  Windows7_SP1_TR.iso'
  }

  if ($tbImg.Text -and (Test-Path $tbImg.Text)) {
    try {
      $bi = New-Object System.Windows.Media.Imaging.BitmapImage
      $bi.BeginInit()
      $bi.CacheOption = 'OnLoad'
      $bi.UriSource = New-Object System.Uri($tbImg.Text)
      $bi.EndInit()
      $prevBgImg.Source = $bi
      $prevBgImg.Visibility = 'Visible'
    } catch { $prevBgImg.Visibility = 'Collapsed' }
  } else {
    $prevBgImg.Source = $null
    $prevBgImg.Visibility = 'Collapsed'
  }
}

$colorDefs = @(
  @{ Key = 'bgCol';    Label = 'Arka Plan' },
  @{ Key = 'titleCol'; Label = 'Başlık Yazısı' },
  @{ Key = 'accCol';   Label = 'Vurgu / Alt Yazı' },
  @{ Key = 'itemCol';  Label = 'Menü Yazısı' },
  @{ Key = 'selCol';   Label = 'Seçili Satır' }
)

foreach ($cd in $colorDefs) {
  $btn = New-Object System.Windows.Controls.Button
  $btn.Margin = New-Object System.Windows.Thickness(0, 0, 0, 7)
  $btn.Cursor = 'Hand'
  $btn.BorderThickness = New-Object System.Windows.Thickness(1)
  $btn.BorderBrush = ConvertTo-Brush '#334155' '#334155'
  $btn.Background = ConvertTo-Brush '#0F172A' '#0F172A'
  $btn.HorizontalContentAlignment = 'Stretch'
  $btn.Padding = New-Object System.Windows.Thickness(9, 6, 9, 6)

  $g = New-Object System.Windows.Controls.Grid
  $gc0 = New-Object System.Windows.Controls.ColumnDefinition; $gc0.Width = New-Object System.Windows.GridLength(30)
  $gc1 = New-Object System.Windows.Controls.ColumnDefinition; $gc1.Width = New-Object System.Windows.GridLength(1, [System.Windows.GridUnitType]::Star)
  $gc2 = New-Object System.Windows.Controls.ColumnDefinition; $gc2.Width = [System.Windows.GridLength]::Auto
  [void]$g.ColumnDefinitions.Add($gc0)
  [void]$g.ColumnDefinitions.Add($gc1)
  [void]$g.ColumnDefinitions.Add($gc2)

  $sw = New-Object System.Windows.Controls.Border
  $sw.Width = 22; $sw.Height = 22
  $sw.CornerRadius = New-Object System.Windows.CornerRadius(6)
  $sw.BorderThickness = New-Object System.Windows.Thickness(1)
  $sw.BorderBrush = ConvertTo-Brush '#FFFFFF44' '#FFFFFF44'
  $sw.Background = ConvertTo-Brush $script:state[$cd.Key] '#0f172a'
  [System.Windows.Controls.Grid]::SetColumn($sw, 0)

  $tl = New-Object System.Windows.Controls.TextBlock
  $tl.Text = $cd.Label
  $tl.Foreground = ConvertTo-Brush '#E2E8F0' '#E2E8F0'
  $tl.VerticalAlignment = 'Center'
  $tl.Margin = New-Object System.Windows.Thickness(4, 0, 0, 0)
  [System.Windows.Controls.Grid]::SetColumn($tl, 1)

  $hx = New-Object System.Windows.Controls.TextBlock
  $hx.Text = $script:state[$cd.Key].ToUpper()
  $hx.FontFamily = New-Object System.Windows.Media.FontFamily('Consolas')
  $hx.FontSize = 11
  $hx.Foreground = ConvertTo-Brush '#94A3B8' '#94A3B8'
  $hx.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($hx, 2)

  [void]$g.Children.Add($sw)
  [void]$g.Children.Add($tl)
  [void]$g.Children.Add($hx)
  $btn.Content = $g

  $keyCap = $cd.Key
  $swCap = $sw
  $hxCap = $hx
  $btn.Add_Click({
    $dlg = New-Object System.Windows.Forms.ColorDialog
    $dlg.FullOpen = $true
    try {
      $dlg.Color = [System.Drawing.ColorTranslator]::FromHtml($script:state[$keyCap])
    } catch {}
    if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
      $hex = ('#{0:X2}{1:X2}{2:X2}' -f $dlg.Color.R, $dlg.Color.G, $dlg.Color.B).ToLower()
      $script:state[$keyCap] = $hex
      $swCap.Background = ConvertTo-Brush $hex '#0f172a'
      $hxCap.Text = $hex.ToUpper()
      & $script:updatePreview
    }
  }.GetNewClosure())

  [void]$colorPanel.Children.Add($btn)
}

$tbTitle.Add_TextChanged($script:updatePreview)
$tbSub.Add_TextChanged($script:updatePreview)
$cbLang.Add_SelectionChanged($script:updatePreview)
$cbGfx.Add_SelectionChanged($script:updatePreview)
foreach ($row in $script:isoInputs) { $row.TextBox.Add_TextChanged($script:updatePreview) }

$btnImg.Add_Click({
  $ofd = New-Object System.Windows.Forms.OpenFileDialog
  $ofd.Filter = 'Görsel (*.png;*.jpg;*.jpeg)|*.png;*.jpg;*.jpeg'
  if ($ofd.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    $tbImg.Text = $ofd.FileName
    & $script:updatePreview
  }
})
$btnImgClear.Add_Click({
  $tbImg.Text = ''
  & $script:updatePreview
})

$btnSave.Add_Click({
  New-Item -ItemType Directory -Force -Path $themeDir | Out-Null
  $bgFile = ''
  if ($tbImg.Text -and (Test-Path $tbImg.Text)) {
    $ext = [System.IO.Path]::GetExtension($tbImg.Text).TrimStart('.').ToLower()
    $bgFile = if ($ext -eq 'jpg' -or $ext -eq 'jpeg') { 'bg.jpg' } else { 'bg.png' }
    $dest = Join-Path $themeDir $bgFile
    if ([System.IO.Path]::GetFullPath($tbImg.Text) -ne [System.IO.Path]::GetFullPath($dest)) {
      Copy-Item -Force $tbImg.Text $dest
    }
  }
  $safeTitle = ($tbTitle.Text -replace '"', '').Trim()
  $safeSub = ($tbSub.Text -replace '"', '').Trim()
  $tLines = @(
    "title-text: \`"$safeTitle\`"",
    "title-color: \`"$($script:state.titleCol)\`"",
    $(if ($bgFile) { "desktop-image: \`"$bgFile\`"" } else { "desktop-color: \`"$($script:state.bgCol)\`"" }),
    "+ label { left = 0%; top = 8%; width = 100%; align = \`"center\`"; color = \`"$($script:state.accCol)\`"; text = \`"$safeSub\`" }",
    "+ boot_menu { left = 15%; top = 22%; width = 70%; height = 58%; item_color = \`"$($script:state.itemCol)\`"; selected_item_color = \`"$($script:state.selCol)\`"; item_height = 32; item_spacing = 6 }",
    "+ label { left = 0%; top = 92%; width = 100%; align = \`"center\`"; color = \`"$($script:state.accCol)\`"; text = \`"@VTOY_HOTKEY_TIP@\`" }"
  )
  [System.IO.File]::WriteAllText($themeTxt, ($tLines -join "\`n"), $utf8NoBom)

  $aliasArr = @()
  foreach ($row in $script:isoInputs) {
    $al = $row.TextBox.Text.Trim()
    if ($al) { $aliasArr += @{ image = $row.Image; alias = $al } }
  }
  $obj = @{
    control = @(
      @{ VTOY_WIN11_BYPASS_CHECK = $(if ($ckBypass.IsChecked) { '1' } else { '0' }) },
      @{ VTOY_WIN11_BYPASS_NRO = $(if ($ckNro.IsChecked) { '1' } else { '0' }) },
      @{ VTOY_MENU_LANGUAGE = [string]$cbLang.SelectedItem }
    )
    theme = @{ file = '/ventoy/theme/theme.txt'; gfxmode = [string]$cbGfx.SelectedItem; display_mode = $script:state.mode }
  }
  if ($aliasArr.Count -gt 0) { $obj['menu_alias'] = $aliasArr }

  $cleanLocal = ($tbLocalUser.Text -replace '[\\\\/:*?"<>|\\[\\];,+=]', '').Trim()
  if ($ckNro.IsChecked -and $cleanLocal) {
    $safeName = [System.Security.SecurityElement]::Escape($cleanLocal)
    $xml = @"
<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend">
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-Shell-Setup" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS">
      <OOBE>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens>
        <HideLocalAccountScreen>true</HideLocalAccountScreen>
        <HideWirelessSetupInOOBE>false</HideWirelessSetupInOOBE>
        <ProtectYourPC>3</ProtectYourPC>
      </OOBE>
      <UserAccounts>
        <LocalAccounts>
          <LocalAccount wcm:action="add" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
            <Name>$safeName</Name>
            <DisplayName>$safeName</DisplayName>
            <Group>Administrators</Group>
            <Password>
              <Value></Value>
              <PlainText>true</PlainText>
            </Password>
          </LocalAccount>
        </LocalAccounts>
      </UserAccounts>
    </component>
  </settings>
</unattend>
"@
    [System.IO.File]::WriteAllText($xmlPath, $xml, $utf8NoBom)
    $autoArr = @()
    foreach ($iso in @(Get-ChildItem -Path $usbRoot -Filter '*.iso' -File -ErrorAction SilentlyContinue)) {
      if ($iso.Name -match 'win(?:dows)?[_\\s-]*11') {
        $autoArr += @{ image = '/' + $iso.Name; template = '/ventoy/smp-win11-local.xml' }
      }
    }
    if ($autoArr.Count -gt 0) { $obj['auto_install'] = $autoArr }
  } elseif (Test-Path $xmlPath) {
    Remove-Item -LiteralPath $xmlPath -Force -ErrorAction SilentlyContinue
  }

  [System.IO.File]::WriteAllText($jsonPath, ($obj | ConvertTo-Json -Depth 6), $utf8NoBom)
  $statusText.Text = "✓ Kaydedildi ($(Get-Date -Format 'HH:mm:ss')) — ventoy.json ve theme.txt güncellendi"
})

& $script:updatePreview
[void]$win.ShowDialog()
`;
    fs.writeFileSync(path.join(ventoyDir, 'Ventoy-Ayar-Duzenleyici.bat'), bat, 'utf8');
    // UTF-8 BOM ensures Windows PowerShell 5.1 renders all Turkish characters cleanly
    fs.writeFileSync(path.join(ventoyDir, 'Ventoy-Ayar-Duzenleyici.ps1'), '\uFEFF' + ps1, 'utf8');
  } catch {}
}

export async function openVentoyJson(driveLetter: string): Promise<boolean> {
  const clean = String(driveLetter || '').trim().replace(/[\\/]+$/, '').toUpperCase();
  if (!/^[A-Z]:$/.test(clean)) return false;
  const jsonPath = path.join(`${clean}\\`, 'ventoy', 'ventoy.json');
  if (!fs.existsSync(jsonPath)) return false;
  const err = await shell.openPath(jsonPath);
  if (err) {
    shell.showItemInFolder(jsonPath);
  }
  return true;
}
