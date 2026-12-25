import { spawn } from 'child_process';
import { app, shell } from 'electron';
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
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  status: 'downloading' | 'launching' | 'done' | 'error';
  error?: string;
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
  if (lower.includes('32-bit') || lower.includes('x86') || lower.includes('ia32')) return 'x86';
  if (lower.includes('x64') || lower.endsWith('.exe') || lower.endsWith('.zip')) return 'x64';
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
  error?: string;
}> {
  if (!isAllowedDownloadUrl(downloadUrl)) {
    return { success: false, error: 'İzin verilmeyen indirme kaynağı.' };
  }

  const safeName = path.basename(String(fileName || 'SystemManagerPro-update.exe')).replace(/[<>:"/\\|?*]+/g, '_');
  const destDir = path.join(os.tmpdir(), 'SystemManagerPro-Updates');
  const destPath = path.join(destDir, safeName);

  try {
    fs.mkdirSync(destDir, { recursive: true });
    onProgress({
      fileName: safeName,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      status: 'downloading',
    });

    const res = await fetch(downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'System-Manager-Pro' },
    });
    if (!res.ok || !res.body) {
      throw new Error(`İndirme hatası: HTTP ${res.status}`);
    }

    const totalBytes = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const out = fs.createWriteStream(destPath);
    let downloadedBytes = 0;
    let lastEmit = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          out.write(Buffer.from(value));
          downloadedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmit >= 120) {
            lastEmit = now;
            const percent = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
            onProgress({
              fileName: safeName,
              percent,
              downloadedBytes,
              totalBytes,
              status: 'downloading',
            });
          }
        }
      }
    } finally {
      await new Promise<void>((resolve, reject) => {
        out.end(() => resolve());
        out.on('error', reject);
      });
    }

    const isExe = safeName.toLowerCase().endsWith('.exe');
    const isInstaller = /setup/i.test(safeName);
    if (isExe) {
      onProgress({
        fileName: safeName,
        percent: 100,
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        status: 'launching',
      });

      // Silent in-place NSIS overwrite + desktop shortcut position restore + auto-relaunch
      if (isInstaller && process.platform === 'win32' && app.isPackaged) {
        try {
          const escPath = (p: string) => p.replace(/'/g, "''");
          const currentExe = process.execPath;
          const psFile = path.join(destDir, 'apply-update.ps1');
          const psContent = `
$ErrorActionPreference = 'SilentlyContinue'
$saved = @()
try {
  Add-Type -TypeDefinition @'
${DESKTOP_ICON_CSHARP}
'@ -ErrorAction Stop
  $allIcons = [DesktopIconHelper]::GetPositions()
  if ($allIcons) {
    $saved = @($allIcons | Where-Object { $_.name -like '*System Manager Pro*' })
  }
} catch {}

Start-Sleep -Milliseconds 700
Start-Process -FilePath '${escPath(destPath)}' -ArgumentList '/S' -Wait -PassThru | Out-Null

if ($saved.Count -gt 0) {
  $names = @($saved | ForEach-Object { [string]$_.name })
  $xs = @($saved | ForEach-Object { [int][Math]::Round($_.x) })
  $ys = @($saved | ForEach-Object { [int][Math]::Round($_.y) })
  for ($attempt = 0; $attempt -lt 5; $attempt++) {
    Start-Sleep -Milliseconds 1000
    try {
      $restored = [DesktopIconHelper]::SetPositions($names, $xs, $ys)
      if ($restored -gt 0) { break }
    } catch {}
  }
}

if (Test-Path -LiteralPath '${escPath(currentExe)}') {
  Start-Process -FilePath '${escPath(currentExe)}' -Verb RunAs
}
Remove-Item -LiteralPath '${escPath(psFile)}' -Force -ErrorAction SilentlyContinue
`;
          fs.writeFileSync(psFile, psContent, 'utf8');
          const child = spawn(
            'powershell.exe',
            ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psFile],
            { detached: true, stdio: 'ignore' }
          );
          child.unref();
          onProgress({
            fileName: safeName,
            percent: 100,
            downloadedBytes,
            totalBytes: totalBytes || downloadedBytes,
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
          percent: 100,
          downloadedBytes,
          totalBytes: totalBytes || downloadedBytes,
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
        percent: 100,
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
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
      percent: 100,
      downloadedBytes,
      totalBytes: totalBytes || downloadedBytes,
      status: 'done',
    });
    return {
      success: true,
      filePath: destPath,
      launched: false,
      isInstaller: false,
    };
  } catch (err) {
    const msg = (err as Error).message || 'İndirme başarısız.';
    onProgress({
      fileName: safeName,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      status: 'error',
      error: msg,
    });
    return { success: false, error: msg };
  }
}
