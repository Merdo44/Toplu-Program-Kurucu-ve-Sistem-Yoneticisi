import { createHash } from 'node:crypto';
import { spawn } from 'child_process';
import { app, powerSaveBlocker, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DESKTOP_ICON_CSHARP } from './wingetService';

export interface ReleaseAssetInfo {
  digest?: string;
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
    return false;
  } catch {
    return false;
  }
}

export async function getReleasesHistory(currentVersion: string): Promise<ReleasesReport> {
  const cleanCurrent = normalizeVersion(currentVersion);
  const currentArch = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'x64' : 'x86';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(RELEASES_API_URL, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'System-Manager-Pro',
        Accept: 'application/vnd.github+json',
      },
    });
    // Keep the timeout active while reading the release list.

    if (!res.ok) {
      return {
        currentVersion: cleanCurrent,
        platform: process.platform,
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
        digest?: string;
      }>;
    }>;

    const filtered = (Array.isArray(raw) ? raw : []).filter((r) => r && !r.draft && !r.prerelease && r.tag_name);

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
          digest: a.digest,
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
      platform: process.platform,
      currentArch,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, cleanCurrent) > 0,
      releases,
    };
  } catch (err) {
    return {
      currentVersion: cleanCurrent,
      platform: process.platform,
      currentArch,
      latestVersion: cleanCurrent,
      hasUpdate: false,
      releases: [],
      error: (err as Error).message || 'GitHub sürümleri alınamadı.',
    };
  } finally {
    clearTimeout(timer);
  }
}

let updating = false;

export async function downloadAndInstallRelease(
  url: string, name: string, progress: (ev: UpdateDownloadProgress) => void
): ReturnType<typeof runUpdate> {
  if (updating) return {success:false, error:'Güncelleme zaten devam ediyor.'};
  updating = true;
  try {
    return await runUpdate(url, name, progress);
  } finally {
    updating = false;
  }
}

async function runUpdate(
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
  if (safeName !== fileName || !/^SystemManagerPro-[a-z0-9._-]+\.(exe|zip|dmg)$/i.test(safeName)) {
    return {success:false, error:'Geçersiz güncelleme dosyası.'};
  }
  const report = await getReleasesHistory(app.getVersion());
  const asset = report.releases.flatMap(r => r.assets).find(a =>
    a.downloadUrl === downloadUrl && a.name === safeName &&
    a.arch === report.currentArch && a.kind !== 'other');
  if (!asset?.size || !asset.digest || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest)) {
    return {success:false, error: report.error || 'Paket bilgileri doğrulanamadı. Sürüm listesini yenileyin.'};
  }
  const destDir = path.join(os.tmpdir(), 'SystemManagerPro-Updates');
  const destPath = path.join(destDir, safeName);
  const partPath = `${destPath}.part`;

  let existingBytes = 0;
  try {
    if (fs.existsSync(partPath)) {
      const st = fs.statSync(partPath);
      if (st.size > 0 && st.size < asset.size) existingBytes = st.size;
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
    if (res.status === 206 && (!isResume || !res.headers.get('content-range')?.startsWith('bytes ' + existingBytes + '-'))) {
      await res.body.cancel();
      fs.rmSync(partPath, {force:true});
      throw new Error('Sunucu indirmeye yanlış konumdan devam etti. Tekrar deneyin.');
    }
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
    const out = await fs.promises.open(partPath, isResume ? 'a' : 'w');
    let lastEmit = 0;
    let lastSampleTime = Date.now();
    let lastSampleBytes = downloadedBytes;
    let smoothedSpeed = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          if (downloadedBytes + value.byteLength > asset.size) {
            await reader.cancel();
            throw new Error('Paket beklenen boyutu aşıyor.');
          }
          await out.writeFile(value);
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
      await out.close();
    }

    ctrl.signal.throwIfAborted();
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(partPath, {signal:ctrl.signal})) hash.update(chunk);
    ctrl.signal.throwIfAborted();
    if (downloadedBytes !== asset.size || 'sha256:' + hash.digest('hex') !== asset.digest.toLowerCase()) {
      fs.rmSync(partPath, {force:true});
      throw new Error('Paket boyutu veya SHA-256 değeri eşleşmedi. Kurulum durduruldu. Tekrar indirin.');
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
          const programFilesExe = 'C:\\Program Files\\System Manager Pro\\System Manager Pro.exe';
          const runDir = fs.mkdtempSync(path.join(destDir, 'apply-'));
          const psFile = path.join(runDir, 'apply-update.ps1');
          const dialogFile = path.join(runDir, 'update-dialog.ps1');
          const statusFile = path.join(runDir, 'apply-update.status');
          const logFile = path.join(destDir, 'apply-update.log');
          const verMatch = safeName.match(/(\d+\.\d+\.\d+)/);
          const targetVer = verMatch ? verMatch[1] : '';
          const dialogContent = `
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$statusPath = '${escPath(statusFile)}'
$dialogPath = '${escPath(dialogFile)}'
[xml]$markup = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        Title="System Manager Pro güncellemesi" WindowStartupLocation="CenterScreen"
        WindowStyle="None" ResizeMode="NoResize" AllowsTransparency="True" Background="Transparent"
        Width="448" Height="252" UseLayoutRounding="True">
  <Border CornerRadius="16" BorderBrush="#45454c" BorderThickness="1" Background="#18181b"
          TextElement.FontFamily="Segoe UI" TextElement.Foreground="#fafafa">
    <Grid>
      <Grid.RowDefinitions><RowDefinition Height="52"/><RowDefinition/><RowDefinition Height="45"/></Grid.RowDefinitions>
      <DockPanel Margin="20,0" VerticalAlignment="Center">
        <Button Name="Minimize" DockPanel.Dock="Right" Width="30" Height="28" Cursor="Hand"
                ToolTip="Simge durumuna küçült" AutomationProperties.Name="Simge durumuna küçült">
          <Button.Template><ControlTemplate TargetType="Button">
            <Border Name="Hit" Background="Transparent" CornerRadius="6">
              <Rectangle Width="12" Height="1" Fill="#d4d4d8"/>
            </Border>
            <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True">
              <Setter TargetName="Hit" Property="Background" Value="#38383e"/>
            </Trigger></ControlTemplate.Triggers>
          </ControlTemplate></Button.Template>
        </Button>
        <Border Background="#29292e" BorderBrush="#414148" BorderThickness="1" Width="28" Height="28" CornerRadius="7">
          <Path Data="M1,5 L9,1 17,5 9,9 Z M1,9 L9,13 17,9 M1,13 L9,17 17,13" Stroke="#fafafa" StrokeThickness="1.4" HorizontalAlignment="Center" VerticalAlignment="Center"/>
        </Border>
        <TextBlock Text="System Manager Pro" VerticalAlignment="Center" Margin="9,0,0,0" FontWeight="SemiBold" FontSize="13"/>
      </DockPanel>
      <StackPanel Grid.Row="1" Margin="22,7,22,0">
        <TextBlock Name="Title" FontSize="21" FontWeight="SemiBold" AutomationProperties.LiveSetting="Polite"/>
        <StackPanel Orientation="Horizontal" Margin="0,7,0,19">
          <TextBlock Name="Old" Foreground="#b4b4bf" FontFamily="Consolas" VerticalAlignment="Center"/>
          <TextBlock Text=" → " Foreground="#90909b" FontSize="16" Margin="4,0"/>
          <Border Background="#20342e" CornerRadius="5" Padding="7,3"><TextBlock Name="New" Foreground="#66e2b8" FontFamily="Consolas"/></Border>
        </StackPanel>
        <UniformGrid Rows="1">
          <StackPanel Margin="0,0,4,0">
            <Border Name="Bar0" Height="4" CornerRadius="2"/>
            <TextBlock Name="Step0" Text="Hazırlık" Margin="0,8,0,0" FontSize="12" FontWeight="SemiBold"/>
          </StackPanel>
          <StackPanel Margin="4,0,4,0">
            <Border Name="Bar1" Height="4" CornerRadius="2"/>
            <TextBlock Name="Step1" Text="Kurulum" Margin="0,8,0,0" FontSize="12" FontWeight="SemiBold"/>
          </StackPanel>
          <StackPanel Margin="4,0,0,0">
            <Border Name="Bar2" Height="4" CornerRadius="2"/>
            <TextBlock Name="Step2" Text="Yeniden açılış" Margin="0,8,0,0" FontSize="12" FontWeight="SemiBold"/>
          </StackPanel>
        </UniformGrid>
      </StackPanel>
      <Border Grid.Row="2" Background="#202024" CornerRadius="0,0,16,16" BorderBrush="#303036" BorderThickness="0,1,0,0">
        <TextBlock Text="Güncelleme bitince uygulama otomatik açılacak." Foreground="#bdbdc7" VerticalAlignment="Center" Margin="22,0" FontSize="12"/>
      </Border>
    </Grid>
  </Border>
</Window>
'@
$form = [Windows.Markup.XamlReader]::Load([Xml.XmlNodeReader]::new($markup))
$form.FindName('Old').Text = 'v${escPath(app.getVersion())}'
$form.FindName('New').Text = 'v${escPath(targetVer)}'
$form.FindName('Minimize').Add_Click({ $form.WindowState='Minimized' })
$form.Add_MouseLeftButtonDown({ if ($_.ButtonState -eq 'Pressed') { $form.DragMove() } })
function Show-UpdateStage([int]$index) {
  $form.FindName('Title').Text = @('Güncelleme hazırlanıyor','Yeni sürüm kuruluyor','Uygulama yeniden açılıyor')[$index]
  foreach ($i in 0..2) {
    $form.FindName("Bar$i").Background = if ($i -lt $index) { '#34D399' } elseif ($i -eq $index) { '#FAFAFA' } else { '#38383F' }
    $form.FindName("Step$i").Foreground = if ($i -eq $index) { '#FAFAFA' } else { '#ADAEB9' }
  }
}
Show-UpdateStage 0
# Begin polling
$started = [DateTime]::UtcNow
$timer = [Windows.Threading.DispatcherTimer]::new()
$timer.Interval = [TimeSpan]::FromMilliseconds(200)
$timer.Add_Tick({
  if (([DateTime]::UtcNow - $started).TotalSeconds -gt 360) { $form.Close(); return }
  try {
    $txt = [IO.File]::ReadAllText($statusPath).Trim()
    if ($txt -eq 'CLOSE' -or $txt -eq 'FAILED') { $form.Close(); return }
    if ($txt -eq 'RESTART') { Show-UpdateStage 2 }
    elseif ($txt -eq 'INSTALL') { Show-UpdateStage 1 }
  } catch {}
})
$timer.Start()
try { [void]$form.ShowDialog() } finally {
  $timer.Stop()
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
function Select-UpdatedExe($exitCode, $targetVersion, $paths) {
  if ($null -eq $exitCode -or $exitCode -ne 0 -or !$targetVersion) { return }
  foreach ($candidate in $paths) {
    if (!$candidate -or !(Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
    $info = (Get-Item -LiteralPath $candidate -ErrorAction Stop).VersionInfo
    if ("$($info.FileMajorPart).$($info.FileMinorPart).$($info.FileBuildPart)" -eq $targetVersion) {
      return $candidate
    }
  }
}
$origin = Get-Process -Id ${process.pid} -ErrorAction Stop
$null = $origin.Handle
Log 'START apply-update'
[IO.File]::WriteAllText(($PSCommandPath + '.ready'), 'UPDATE_READY')
$deadline = [DateTime]::UtcNow.AddSeconds(20)
while (![IO.File]::Exists($PSCommandPath + '.ack')) {
  if ([DateTime]::UtcNow -ge $deadline) { exit 1 }
  Start-Sleep -Milliseconds 75
}
[IO.File]::Delete($PSCommandPath + '.ready')
[IO.File]::Delete($PSCommandPath + '.ack')
Set-Status 'PREPARE'
try {
  Start-Process -FilePath "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -ArgumentList '-NoProfile','-STA','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','"${escPath(dialogFile)}"' -WindowStyle Hidden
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

  if (!$origin.WaitForExit(30000)) { throw 'Uygulama kapanmadı. Kurulum başlatılmadı.' }
  Log 'PROC_STOPPED'

  # Run installer silently (skip redundant Verb RunAs when already elevated)
  Set-Status 'INSTALL'
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  Log ('LAUNCH_INSTALLER admin=' + $isAdmin)
  $params = @{
    FilePath = '${escPath(destPath)}'
    ArgumentList = @('/S','--updated')
    WorkingDirectory = '${escPath(destDir)}'
    PassThru = $true
    ErrorAction = 'Stop'
  }
  if (!$isAdmin) { $params.Verb = 'RunAs' }
  $proc = Start-Process @params
  if (!$proc.WaitForExit(300000)) { throw 'Kurulum zaman aşımına uğradı.' }
  Log ('INSTALLER_EXIT code=' + $proc.ExitCode)
  $installed = @(Get-ItemProperty 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -eq 'System Manager Pro' -and $_.InstallLocation } |
    ForEach-Object { Join-Path $_.InstallLocation 'System Manager Pro.exe' })
  $paths = $installed + @('${escPath(currentExe)}', '${escPath(programFilesExe)}')
  $targetExe = Select-UpdatedExe $proc.ExitCode '${escPath(targetVer)}' $paths
  if (!$targetExe) { throw ('Yeni sürüm doğrulanamadı. Kurulum kodu ' + $proc.ExitCode) }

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

  Set-Status 'RESTART'
  Log ('RELAUNCH ' + $targetExe)
  Start-Process -FilePath $targetExe -WorkingDirectory (Split-Path -Parent $targetExe) -ErrorAction Stop
} catch {
  Log ('UPDATE_FAILED ' + $_.Exception.Message)
  Set-Status 'FAILED'
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show(($_.Exception.Message + [Environment]::NewLine + 'Kurulum dosyası: ${escPath(destPath)}'), 'System Manager Pro · Güncelleme hatası')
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
          // A detached PowerShell may exit without executing -File. Let START
          // give it its own console and wait for a per-attempt handshake.
          const system32 = path.join(sysRoot, 'System32');
          const child = spawn(path.join(system32, 'cmd.exe'),
            ['/d', '/v:off', '/c', 'start', '""', '/min', '/wait', 'WindowsPowerShell\\v1.0\\powershell.exe',
             '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', '"%SMP_UPDATE_SCRIPT%"'],
            { cwd: system32, env: { ...process.env, SMP_UPDATE_SCRIPT: psFile },
              detached: true, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' }
          );
          child.unref();
          await new Promise<void>((resolve, reject) => {
            const fail = (reason: string) => {
              cleanup();
              reject(new Error('Güncelleme yardımcısı başlatılamadı. ' + reason + ' Uygulama açık kalacak.'));
            };
            const earlyExit = (code: number | null) => fail('Hazır sinyali gelmeden kapandı (kod ' + (code ?? '?') + ').');
            const timeout = setTimeout(() => fail('15 saniye içinde yanıt alınamadı.'), 15000);
            const poll = setInterval(() => {
              try {
                if (fs.readFileSync(psFile + '.ready', 'utf8') !== 'UPDATE_READY') return;
                fs.writeFileSync(psFile + '.ack', 'OK', {flag:'wx'});
              } catch (error) {
                if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
                fail(String(error));
                return;
              }
              cleanup();
              resolve();
            }, 100);
            function cleanup() {
              clearInterval(poll);
              clearTimeout(timeout);
              child.removeListener('exit', earlyExit);
            }
            child.once('error', error => fail(error.message));
            child.once('exit', earlyExit);
          });
          // End helper handshake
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
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          onProgress({
            fileName: safeName, downloadUrl, percent: 100, downloadedBytes,
            totalBytes: totalBytes || downloadedBytes, elapsedSec: elapsedFinal,
            status: 'error', error: message,
          });
          return { success: false, error: message, filePath: destPath };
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

    if (blockerId !== null) {
      try {
        powerSaveBlocker.stop(blockerId);
      } catch {}
    }
  }
}
