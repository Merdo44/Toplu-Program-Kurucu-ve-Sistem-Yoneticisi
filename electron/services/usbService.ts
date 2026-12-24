import { shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface UsbDriveInfo {
  diskNumber: number;
  model: string;
  sizeBytes: number;
  partitionStyle: string;
  driveLetters: string[];
  hasVentoy: boolean;
  freeBytes: number;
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
  status: 'copying' | 'done' | 'error';
  error?: string;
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
      foreach ($p in $parts) {
        if ($p.DriveLetter) {
          $dl = "$($p.DriveLetter):"
          $letters += $dl
          $vol = Get-Volume -DriveLetter $p.DriveLetter -ErrorAction SilentlyContinue
          if ($vol) {
            if ($vol.SizeRemaining) { $free += [int64]$vol.SizeRemaining }
            if ($vol.FileSystemLabel -match 'VTOYEFI|Ventoy') { $hasVentoy = $true }
          }
        } else {
          $vol = Get-Volume -Partition $p -ErrorAction SilentlyContinue
          if ($vol -and $vol.FileSystemLabel -match 'VTOYEFI|Ventoy') { $hasVentoy = $true }
        }
      }
      $out += [PSCustomObject]@{
        diskNumber = [int]$d.Number
        model = [string]$d.FriendlyName
        sizeBytes = [int64]$d.Size
        partitionStyle = [string]$d.PartitionStyle
        driveLetters = @($letters)
        hasVentoy = [bool]$hasVentoy
        freeBytes = [int64]$free
      }
    }
    @($out) | ConvertTo-Json -Depth 3 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<UsbDriveInfo[] | UsbDriveInfo | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return arr.map((d) => ({
    ...d,
    driveLetters: Array.isArray(d.driveLetters) ? d.driveLetters : d.driveLetters ? [String(d.driveLetters)] : [],
  }));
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

    fs.mkdirSync(verDir, { recursive: true });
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
        out.end(() => resolve());
        out.on('error', reject);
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
): Promise<{ success: boolean; destPath?: string; error?: string }> {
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

  try {
    onProgress({ fileName, percent: 0, copiedBytes: 0, totalBytes, status: 'copying' });
    await new Promise<void>((resolve, reject) => {
      const read = fs.createReadStream(isoPath, { highWaterMark: CHUNK_SIZE });
      const write = fs.createWriteStream(destPath);
      read.on('data', (chunk) => {
        copiedBytes += chunk.length;
        const now = Date.now();
        if (now - lastEmit >= 150) {
          lastEmit = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((copiedBytes / totalBytes) * 100)) : 0;
          onProgress({ fileName, percent: pct, copiedBytes, totalBytes, status: 'copying' });
        }
      });
      read.on('error', reject);
      write.on('error', reject);
      write.on('finish', () => resolve());
      read.pipe(write);
    });
    onProgress({ fileName, percent: 100, copiedBytes: totalBytes, totalBytes, status: 'done' });
    return { success: true, destPath };
  } catch (err) {
    const msg = (err as Error).message || 'ISO kopyalama başarısız.';
    onProgress({ fileName, percent: 0, copiedBytes, totalBytes, status: 'error', error: msg });
    return { success: false, error: msg };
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
