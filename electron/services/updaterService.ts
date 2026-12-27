import { spawn } from 'child_process';
import { app, powerSaveBlocker, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DESKTOP_ICON_CSHARP } from './wingetService';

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
  currentArch: 'x64' | 'x86';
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

let activeUpdateAbort: AbortController | null = null;
let activeUpdateAbortMode: 'pause' | 'cancel' | null = null;

function getActiveUpdateAbortMode(): 'pause' | 'cancel' | null {
  return activeUpdateAbortMode;
}

export function pauseUpdateDownload(): { paused: boolean } {
  if (!activeUpdateAbort) return { paused: false };
  activeUpdateAbortMode = 'pause';
  activeUpdateAbort.abort();
  return { paused: true };
}

export function cancelUpdateDownload(): { cancelled: boolean } {
  if (!activeUpdateAbort) return { cancelled: false };
  activeUpdateAbortMode = 'cancel';
  activeUpdateAbort.abort();
  return { cancelled: true };
}

const REPO_SLUG = 'Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi';
const RELEASES_API_URL = `https://api.github.com/repos/${REPO_SLUG}/releases?per_page=15`;

function normalizeVersion(raw: string): string {
  return String(raw || '').replace(/^v/i, '').trim();
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function detectAssetArch(name: string): ReleaseAssetInfo['arch'] {
  const lower = name.toLowerCase();
  if (lower.includes('arm64')) return 'arm64';
  if (lower.includes('x64')) return 'x64';
  if (lower.includes('x86') || lower.includes('ia32') || lower.includes('32-bit')) return 'x86';
  return 'other';
}

function detectAssetKind(name: string): ReleaseAssetInfo['kind'] {
  const lower = name.toLowerCase();
  if (lower.endsWith('.dmg')) return 'dmg';
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.exe')) {
    if (lower.includes('portable')) return 'portable';
    if (lower.includes('setup')) return 'setup';
    return 'setup';
  }
  return 'other';
}

function isAllowedDownloadUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com') {
      return u.pathname.startsWith(`/${REPO_SLUG}/releases/download/`);
    }
    return host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export async function getReleasesHistory(currentVersion: string): Promise<ReleasesReport> {
  const cleanCurrent = normalizeVersion(currentVersion);
  const currentArch: 'x64' | 'x86' = process.arch === 'x64' || process.arch === 'arm64' ? 'x64' : 'x86';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(RELEASES_API_URL, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'System-Manager-Pro',
        Accept: 'application/vnd.github+json',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        currentVersion: cleanCurrent,
        currentArch,
        latestVersion: cleanCurrent,
        hasUpdate: false,
        releases: [],
        error: `GitHub API yanıt hatası: HTTP ${res.status}`,
      };
    }

    const raw = (await res.json()) as Array<{
      tag_name?: string;
      name?: string;
      body?: string;
      draft?: boolean;
      prerelease?: boolean;
      published_at?: string;
      html_url?: string;
      assets?: Array<{
        name?: string;
        size?: number;
        browser_download_url?: string;
      }>;
    }>;

    const filtered = (Array.isArray(raw) ? raw : []).filter((r) => r && !r.draft && r.tag_name);

    let latestVersion = cleanCurrent;
    if (filtered.length > 0) {
      const sortedVersions = filtered
        .map((r) => normalizeVersion(r.tag_name || ''))
        .sort((a, b) => compareSemver(b, a));
      if (sortedVersions[0]) {
        latestVersion = sortedVersions[0];
      }
    }

    const releases: ReleaseEntry[] = filtered.map((r) => {
      const tagName = String(r.tag_name || '');
      const version = normalizeVersion(tagName);
      const assets: ReleaseAssetInfo[] = (Array.isArray(r.assets) ? r.assets : [])
        .filter((a) => a && a.name && a.browser_download_url)
        .map((a) => ({
          name: String(a.name),
          size: Number(a.size) || 0,
          downloadUrl: String(a.browser_download_url),
          arch: detectAssetArch(String(a.name)),
          kind: detectAssetKind(String(a.name)),
        }));
      return {
        tagName,
        version,
        name: String(r.name || tagName),
        body: String(r.body || ''),
        publishedAt: String(r.published_at || ''),
        htmlUrl: String(r.html_url || `https://github.com/${REPO_SLUG}/releases/tag/${tagName}`),
        isCurrent: compareSemver(version, cleanCurrent) === 0,
        isLatest: compareSemver(version, latestVersion) === 0,
        assets,
      };
    });

    return {
      currentVersion: cleanCurrent,
      currentArch,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, cleanCurrent) > 0,
      releases,
    };
  } catch (err) {
    return {
      currentVersion: cleanCurrent,
      currentArch,
      latestVersion: cleanCurrent,
      hasUpdate: false,
      releases: [],
      error: (err as Error).message || 'GitHub sürümleri alınamadı.',
    };
  }
}

export async function downloadAndInstallRelease(
  downloadUrl: string,
  fileName: string,
  onProgress: (ev: UpdateDownloadProgress) => void
): Promise<{
  success: boolean;
  filePath?: string;
  launched?: boolean;
  isInstaller?: boolean;
  paused?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  if (!isAllowedDownloadUrl(downloadUrl)) {
    return { success: false, error: 'İzin verilmeyen indirme kaynağı.' };
  }

  const safeName = path.basename(String(fileName || 'SystemManagerPro-update.exe')).replace(/[<>:"/\\|?*]+/g, '_');
  const destDir = path.join(os.tmpdir(), 'SystemManagerPro-Updates');
  const destPath = path.join(destDir, safeName);
  const partPath = `${destPath}.part`;

  let existingBytes = 0;
  try {
    if (fs.existsSync(partPath)) {
      const st = fs.statSync(partPath);
      if (st.size > 0) existingBytes = st.size;
    }
  } catch {
    existingBytes = 0;
  }

  const ctrl = new AbortController();
  activeUpdateAbort = ctrl;
  activeUpdateAbortMode = null;

  let downloadedBytes = existingBytes;
  let totalBytes = 0;
  const startedAt = Date.now();
  let blockerId: number | null = null;
  try {
    blockerId = powerSaveBlocker.start('prevent-app-suspension');
  } catch {}
  try {
    os.setPriority(process.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
  } catch {}

  try {
    if (!/^[A-Za-z]:\\?$/.test(destDir) && !fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    onProgress({
      fileName: safeName,
      downloadUrl,
      percent: 0,
      downloadedBytes: existingBytes,
      totalBytes: 0,
      speedBytesPerSec: 0,
      elapsedSec: 0,
      status: 'downloading',
    });

    const reqHeaders: Record<string, string> = {
      'User-Agent': 'System-Manager-Pro',
    };
    if (existingBytes > 0) {
      reqHeaders.Range = `bytes=${existingBytes}-`;
    }

    const res = await fetch(downloadUrl, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: reqHeaders,
    });
    if (!res.ok || !res.body) {
      if (res.status === 416 && existingBytes > 0) {
        try {
          fs.unlinkSync(partPath);
        } catch {}
      }
      throw new Error(`İndirme hatası: HTTP ${res.status}`);
    }

    const isResume = res.status === 206 && existingBytes > 0;
    if (isResume) {
      const cr = res.headers.get('content-range') || '';
      const crMatch = cr.match(/\/(\d+)$/);
      const cl = Number(res.headers.get('content-length')) || 0;
      totalBytes = crMatch ? Number(crMatch[1]) : existingBytes + cl;
      downloadedBytes = existingBytes;
    } else {
      totalBytes = Number(res.headers.get('content-length')) || 0;
      downloadedBytes = 0;
    }

    const reader = res.body.getReader();
    const out = fs.createWriteStream(partPath, { flags: isResume ? 'a' : 'w' });
    let lastEmit = 0;
    let lastSampleTime = Date.now();
    let lastSampleBytes = downloadedBytes;
    let smoothedSpeed = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          downloadedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 200) {
            const dt = (now - lastSampleTime) / 1000;
            if (dt > 0.05) {
              const instant = (downloadedBytes - lastSampleBytes) / dt;
              smoothedSpeed = smoothedSpeed > 0 ? smoothedSpeed * 0.65 + instant * 0.35 : instant;
              lastSampleTime = now;
              lastSampleBytes = downloadedBytes;
            }
            lastEmit = now;
            const elapsedSec = Math.max(0, (now - startedAt) / 1000);
            const remaining = totalBytes > downloadedBytes ? totalBytes - downloadedBytes : 0;
            const etaSec = smoothedSpeed > 0 && remaining > 0 ? remaining / smoothedSpeed : undefined;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
            onProgress({
              fileName: safeName,
              downloadUrl,
              percent,
              downloadedBytes,
              totalBytes,
              speedBytesPerSec: smoothedSpeed,
              elapsedSec,
              etaSec,
              status: 'downloading',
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

    activeUpdateAbort = null;
    activeUpdateAbortMode = null;

    if (fs.existsSync(destPath)) {
      try {
        fs.unlinkSync(destPath);
      } catch {}
    }
    fs.renameSync(partPath, destPath);

    const elapsedFinal = Math.max(0, (Date.now() - startedAt) / 1000);
    const isExe = safeName.toLowerCase().endsWith('.exe');
    const isInstaller = /setup/i.test(safeName);
    if (isExe) {
      onProgress({
        fileName: safeName,
        downloadUrl,
        percent: 100,
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        speedBytesPerSec: 0,
        elapsedSec: elapsedFinal,
        status: 'launching',
      });

      // Silent in-place NSIS overwrite + desktop shortcut position restore + auto-relaunch
      if (isInstaller && process.platform === 'win32' && app.isPackaged) {
        try {
          const escPath = (p: string) => p.replace(/'/g, "''");
          const currentExe = process.execPath;
          const oldAppDataDir = path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'System Manager Pro');
          const programFilesExe = 'C:\\Program Files\\System Manager Pro\\System Manager Pro.exe';
          const psFile = path.join(destDir, 'apply-update.ps1');
          const dialogFile = path.join(destDir, 'update-dialog.ps1');
          const statusFile = path.join(destDir, 'apply-update.status');
          const logFile = path.join(destDir, 'apply-update.log');
          const verMatch = safeName.match(/(\d+\.\d+\.\d+)/);
          const targetVer = verMatch ? verMatch[1] : '';
          const initStatusText = targetVer
            ? `${targetVer} sürümüne güncelleniyor, lütfen bekleyin...`
            : 'Yeni sürüme güncelleniyor, lütfen bekleyin...';
          const installStatusText = targetVer
            ? `${targetVer} sürümü kuruluyor, lütfen bekleyin...`
            : 'Güncelleme kuruluyor, lütfen bekleyin...';

          const dialogContent = `
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$statusPath = '${escPath(statusFile)}'
$dialogPath = '${escPath(dialogFile)}'

$form = New-Object System.Windows.Forms.Form
$form.Text = 'System Manager Pro Güncelleme'
$form.ClientSize = New-Object System.Drawing.Size(430, 152)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.TopMost = $true
$form.BackColor = [System.Drawing.Color]::White
$form.Font = New-Object System.Drawing.Font('Segoe UI', 9)

$pic = New-Object System.Windows.Forms.PictureBox
$pic.Size = New-Object System.Drawing.Size(38, 38)
$pic.Location = New-Object System.Drawing.Point(20, 18)
$pic.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::StretchImage
$pic.Image = [System.Drawing.SystemIcons]::Information.ToBitmap()
$form.Controls.Add($pic)

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = 'Güncelleme Yükleniyor'
$titleLbl.Font = New-Object System.Drawing.Font('Segoe UI', 12.5, [System.Drawing.FontStyle]::Regular)
$titleLbl.ForeColor = [System.Drawing.Color]::FromArgb(0, 51, 153)
$titleLbl.Location = New-Object System.Drawing.Point(72, 18)
$titleLbl.Size = New-Object System.Drawing.Size(338, 26)
$form.Controls.Add($titleLbl)

$statusLbl = New-Object System.Windows.Forms.Label
$statusLbl.Text = '${escPath(initStatusText)}'
$statusLbl.ForeColor = [System.Drawing.Color]::FromArgb(30, 30, 30)
$statusLbl.Location = New-Object System.Drawing.Point(74, 48)
$statusLbl.Size = New-Object System.Drawing.Size(336, 22)
$form.Controls.Add($statusLbl)

$bar = New-Object System.Windows.Forms.ProgressBar
$bar.Location = New-Object System.Drawing.Point(74, 78)
$bar.Size = New-Object System.Drawing.Size(332, 16)
$bar.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
$bar.MarqueeAnimationSpeed = 28
$form.Controls.Add($bar)

$footer = New-Object System.Windows.Forms.Panel
$footer.Location = New-Object System.Drawing.Point(0, 110)
$footer.Size = New-Object System.Drawing.Size(430, 42)
$footer.BackColor = [System.Drawing.Color]::FromArgb(240, 240, 240)
$form.Controls.Add($footer)

$divider = New-Object System.Windows.Forms.Panel
$divider.Location = New-Object System.Drawing.Point(0, 0)
$divider.Size = New-Object System.Drawing.Size(430, 1)
$divider.BackColor = [System.Drawing.Color]::FromArgb(223, 223, 223)
$footer.Controls.Add($divider)

$okBtn = New-Object System.Windows.Forms.Button
$okBtn.Text = 'Tamam'
$okBtn.Size = New-Object System.Drawing.Size(78, 25)
$okBtn.Location = New-Object System.Drawing.Point(338, 9)
$okBtn.Add_Click({ $form.Close() })
$footer.Controls.Add($okBtn)

$started = [DateTime]::UtcNow
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 250
$timer.Add_Tick({
  try {
    if (([DateTime]::UtcNow - $started).TotalSeconds -gt 180) {
      $timer.Stop()
      $form.Close()
      return
    }
    if (Test-Path -LiteralPath $statusPath) {
      $txt = [System.IO.File]::ReadAllText($statusPath, [System.Text.Encoding]::UTF8).Trim()
      if ($txt -like 'CLOSE*') {
        $timer.Stop()
        $form.Close()
        return
      }
      if ($txt -and $statusLbl.Text -ne $txt) {
        $statusLbl.Text = $txt
      }
    }
  } catch {}
})
$timer.Start()

try {
  [void]$form.ShowDialog()
} finally {
  $timer.Stop()
  $timer.Dispose()
  Remove-Item -LiteralPath $dialogPath -Force -ErrorAction SilentlyContinue
}
`;

          const psContent = `
$ErrorActionPreference = 'SilentlyContinue'
function Log($m) {
  Add-Content -LiteralPath '${escPath(logFile)}' -Value ("$(Get-Date -Format 'HH:mm:ss') $m") -ErrorAction SilentlyContinue
}
function Set-Status($m) {
  try {
    [System.IO.File]::WriteAllText('${escPath(statusFile)}', $m, [System.Text.Encoding]::UTF8)
  } catch {}
}
Log 'START apply-update'
Set-Status '${escPath(initStatusText)}'
try {
  Start-Process -FilePath "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','${escPath(dialogFile)}' -WindowStyle Hidden
} catch {
  Log ('DIALOG_ERR ' + $_.Exception.Message)
}

try {
  $saved = @()
  try {
    Add-Type -TypeDefinition @'
${DESKTOP_ICON_CSHARP}
'@ -ErrorAction Stop
    $allIcons = [DesktopIconHelper]::GetPositions()
    if ($allIcons) {
      $saved = @($allIcons | Where-Object { $_.name -like '*System Manager Pro*' })
    }
  } catch {
    Log ('ICON_SAVE_ERR ' + $_.Exception.Message)
  }

  # Wait for running instance to exit (force stop after ~5s so NSIS never silently fails)
  Set-Status 'Uygulama kapatılıyor...'
  for ($w = 0; $w -lt 10; $w++) {
    if (-not (Get-Process -Name 'System Manager Pro' -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 500
  }
  Get-Process -Name 'System Manager Pro' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
  Log 'PROC_STOPPED'

  # Run installer silently (skip redundant Verb RunAs when already elevated)
  Set-Status '${escPath(installStatusText)}'
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  Log ('LAUNCH_INSTALLER admin=' + $isAdmin)
  try {
    if ($isAdmin) {
      $proc = Start-Process -FilePath '${escPath(destPath)}' -ArgumentList '/S','--updated' -WorkingDirectory '${escPath(destDir)}' -Wait -PassThru
    } else {
      $proc = Start-Process -FilePath '${escPath(destPath)}' -ArgumentList '/S','--updated' -WorkingDirectory '${escPath(destDir)}' -Verb RunAs -Wait -PassThru
    }
    Log ('INSTALLER_EXIT code=' + $proc.ExitCode)
  } catch {
    Log ('INSTALLER_ERR ' + $_.Exception.Message)
  }
  Start-Sleep -Milliseconds 800

  # Pick newly installed Program Files executable when available
  $targetExe = '${escPath(currentExe)}'
  if (Test-Path -LiteralPath '${escPath(programFilesExe)}') {
    $targetExe = '${escPath(programFilesExe)}'
    # Clean legacy per-user v5.7.x copy so auto-updater never loops back to it
    $legacyDir = '${escPath(oldAppDataDir)}'
    if ((Test-Path -LiteralPath $legacyDir) -and ($legacyDir -ne (Split-Path -Parent $targetExe))) {
      Remove-Item -LiteralPath $legacyDir -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  if ($saved.Count -gt 0) {
    $names = @($saved | ForEach-Object { [string]$_.name })
    $xs = @($saved | ForEach-Object { [int][Math]::Round($_.x) })
    $ys = @($saved | ForEach-Object { [int][Math]::Round($_.y) })
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
      Start-Sleep -Milliseconds 1000
      try {
        $restored = [DesktopIconHelper]::SetPositions($names, $xs, $ys)
        if ($restored -gt 0) {
          Log ('ICONS_RESTORED count=' + $restored)
          break
        }
      } catch {}
    }
  }

  Set-Status 'Uygulama yeniden başlatılıyor...'
  if (Test-Path -LiteralPath $targetExe) {
    Log ('RELAUNCH ' + $targetExe)
    Start-Process -FilePath $targetExe -WorkingDirectory (Split-Path -Parent $targetExe)
  } else {
    Log ('TARGET_MISSING ' + $targetExe)
  }
} finally {
  Set-Status 'CLOSE'
  Start-Sleep -Milliseconds 600
  Remove-Item -LiteralPath '${escPath(statusFile)}' -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath '${escPath(psFile)}' -Force -ErrorAction SilentlyContinue
}
`;
          fs.writeFileSync(dialogFile, '\uFEFF' + dialogContent, 'utf8');
          fs.writeFileSync(psFile, '\uFEFF' + psContent, 'utf8');
          const sysRoot = process.env.SystemRoot || 'C:\\Windows';
          const psExe = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
          const cmdExe = path.join(sysRoot, 'System32', 'cmd.exe');
          const child = spawn(
            cmdExe,
            ['/d', '/c', 'start', '""', '/b', psExe, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psFile],
            { cwd: destDir, detached: true, windowsHide: true, stdio: 'ignore' }
          );
          child.on('error', () => {});
          child.unref();
          onProgress({
            fileName: safeName,
            downloadUrl,
            percent: 100,
            downloadedBytes,
            totalBytes: totalBytes || downloadedBytes,
            elapsedSec: elapsedFinal,
            status: 'done',
          });
          return {
            success: true,
            filePath: destPath,
            launched: true,
            isInstaller: true,
          };
        } catch {
          // Fallback to normal openPath below
        }
      }

      const openErr = await shell.openPath(destPath);
      if (openErr) {
        shell.showItemInFolder(destPath);
        onProgress({
          fileName: safeName,
          downloadUrl,
          percent: 100,
          downloadedBytes,
          totalBytes: totalBytes || downloadedBytes,
          elapsedSec: elapsedFinal,
          status: 'done',
        });
        return {
          success: true,
          filePath: destPath,
          launched: false,
          isInstaller,
        };
      }
      onProgress({
        fileName: safeName,
        downloadUrl,
        percent: 100,
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        elapsedSec: elapsedFinal,
        status: 'done',
      });
      return {
        success: true,
        filePath: destPath,
        launched: true,
        isInstaller,
      };
    }

    shell.showItemInFolder(destPath);
    onProgress({
      fileName: safeName,
      downloadUrl,
      percent: 100,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      elapsedSec: elapsedFinal,
      status: 'done',
    });
    return {
      success: true,
      filePath: destPath,
      launched: false,
      isInstaller: false,
    };
  } catch (err) {
    activeUpdateAbort = null;
    const mode = getActiveUpdateAbortMode();
    activeUpdateAbortMode = null;
    const elapsedSec = Math.max(0, (Date.now() - startedAt) / 1000);
    const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;

    if (mode === 'pause') {
      onProgress({
        fileName: safeName,
        downloadUrl,
        percent,
        downloadedBytes,
        totalBytes,
        speedBytesPerSec: 0,
        elapsedSec,
        status: 'paused',
      });
      return { success: false, paused: true };
    }
    if (mode === 'cancel') {
      try {
        if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
      } catch {}
      onProgress({
        fileName: safeName,
        downloadUrl,
        percent: 0,
        downloadedBytes: 0,
        totalBytes,
        speedBytesPerSec: 0,
        elapsedSec,
        status: 'cancelled',
      });
      return { success: false, cancelled: true };
    }

    const msg = (err as Error).message || 'İndirme başarısız.';
    onProgress({
      fileName: safeName,
      downloadUrl,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      elapsedSec,
      status: 'error',
      error: msg,
    });
    return { success: false, error: msg };
  } finally {
    try {
      os.setPriority(process.pid, os.constants.priority.PRIORITY_NORMAL);
    } catch {}
    if (blockerId !== null) {
      try {
        powerSaveBlocker.stop(blockerId);
      } catch {}
    }
  }
}
