import { ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  escapePsString,
  getWingetPath,
  isValidPackageId,
  isValidVersion,
  parsePsJson,
  runCommand,
  runPowerShell,
} from './psRunner';

export interface InstalledStatusResult {
  installedIds: string[];
  installedNames: string[];
  upgradableIds: string[];
  checkedAt: string;
}

export interface BatchItemInput {
  id: string;
  name: string;
  wingetId: string;
  storeId?: string;
  normalId?: string;
  source: 'winget' | 'msstore';
  version?: string;
  arch?: 'x64' | 'x86' | 'arm64' | '';
}

export interface BatchProgressEvent {
  operation: 'install' | 'upgrade' | 'uninstall';
  status: 'running' | 'item-start' | 'item-log' | 'item-done' | 'item-error' | 'done' | 'cancelled';
  currentIndex: number;
  total: number;
  itemName?: string;
  itemId?: string;
  percent: number;
  line?: string;
  succeeded?: string[];
  failed?: Array<{ name: string; reason: string }>;
}

let activeBatchProcess: ChildProcess | null = null;
let batchCancelled = false;

interface DesktopShortcutSnapshotEntry {
  originalPath: string;
  backupPath: string;
  iconLocation: string;
  targetPath: string;
  arguments: string;
  workingDirectory: string;
}

interface DesktopShortcutSnapshot {
  tempDir: string;
  entries: DesktopShortcutSnapshotEntry[];
}

function getAppMatchTokens(appName: string): string[] {
  const normalized = appName
    .toLowerCase()
    .replace(/[^a-z0-9çğıöşü]+/g, ' ')
    .trim();
  const stopWords = new Set(['for', 'the', 'and', 'windows', 'desktop', 'edition', 'x64', 'x86', 'app', 'pro', 'free']);
  return normalized
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !stopWords.has(token));
}

async function snapshotDesktopShortcuts(appName: string): Promise<DesktopShortcutSnapshot | null> {
  const tokens = getAppMatchTokens(appName);
  if (tokens.length === 0) return null;

  const userDesktop = path.join(os.homedir(), 'Desktop');
  const publicDesktop = 'C:\\Users\\Public\\Desktop';
  const desktopDirs = [userDesktop, publicDesktop].filter((dir) => fs.existsSync(dir));
  if (desktopDirs.length === 0) return null;

  const matchingPaths: string[] = [];
  for (const dir of desktopDirs) {
    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (!file.toLowerCase().endsWith('.lnk')) continue;
        const base = file.slice(0, -4).toLowerCase().replace(/[^a-z0-9çğıöşü]+/g, ' ');
        if (tokens.some((token) => base.includes(token))) {
          matchingPaths.push(path.join(dir, file));
        }
      }
    } catch {
      // Ignore unreadable desktop directories.
    }
  }

  if (matchingPaths.length === 0) return null;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-shortcut-backup-'));
  const pathListPs = matchingPaths.map((p) => `'${escapePsString(p)}'`).join(',');
  const script = `
    $ws = New-Object -ComObject WScript.Shell
    $paths = @(${pathListPs})
    $items = @($paths | ForEach-Object {
      try {
        $lnk = $ws.CreateShortcut($_)
        [PSCustomObject]@{
          originalPath = $_
          iconLocation = if ($lnk.IconLocation) { [string]$lnk.IconLocation } else { '' }
          targetPath = if ($lnk.TargetPath) { [string]$lnk.TargetPath } else { '' }
          arguments = if ($lnk.Arguments) { [string]$lnk.Arguments } else { '' }
          workingDirectory = if ($lnk.WorkingDirectory) { [string]$lnk.WorkingDirectory } else { '' }
        }
      } catch {}
    })
    @($items) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 10000 });
  const raw = parsePsJson<Array<Omit<DesktopShortcutSnapshotEntry, 'backupPath'>> | Omit<DesktopShortcutSnapshotEntry, 'backupPath'>>(
    res.stdout,
    []
  );
  const metadata = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const entries: DesktopShortcutSnapshotEntry[] = [];

  for (let idx = 0; idx < metadata.length; idx++) {
    const meta = metadata[idx];
    if (!meta?.originalPath || !fs.existsSync(meta.originalPath)) continue;
    const backupPath = path.join(tempDir, `${idx}_${path.basename(meta.originalPath)}`);
    try {
      fs.copyFileSync(meta.originalPath, backupPath);
      entries.push({
        originalPath: meta.originalPath,
        backupPath,
        iconLocation: meta.iconLocation || '',
        targetPath: meta.targetPath || '',
        arguments: meta.arguments || '',
        workingDirectory: meta.workingDirectory || '',
      });
    } catch {
      // Skip shortcuts that cannot be copied.
    }
  }

  if (entries.length === 0) {
    cleanupShortcutSnapshot({ tempDir, entries: [] });
    return null;
  }

  return { tempDir, entries };
}

async function restoreDesktopShortcuts(snapshot: DesktopShortcutSnapshot): Promise<boolean> {
  let restoredAny = false;

  for (const entry of snapshot.entries) {
    const existedNow = fs.existsSync(entry.originalPath);
    if (!existedNow) {
      try {
        fs.copyFileSync(entry.backupPath, entry.originalPath);
        restoredAny = true;
      } catch {
        continue;
      }
      continue;
    }

    const script = `
      $ws = New-Object -ComObject WScript.Shell
      $lnk = $ws.CreateShortcut('${escapePsString(entry.originalPath)}')
      $origIcon = '${escapePsString(entry.iconLocation)}'
      $origTarget = '${escapePsString(entry.targetPath)}'
      $origArgs = '${escapePsString(entry.arguments)}'
      $origWorkDir = '${escapePsString(entry.workingDirectory)}'
      $curIcon = if ($lnk.IconLocation) { [string]$lnk.IconLocation } else { '' }
      $curTarget = if ($lnk.TargetPath) { [string]$lnk.TargetPath } else { '' }
      $changed = $false
      if ($origIcon -and $curIcon -ne $origIcon) {
        $lnk.IconLocation = $origIcon
        $changed = $true
      }
      if ($origTarget -and $curTarget -and $curTarget -ne $origTarget -and (Test-Path -LiteralPath $origTarget)) {
        $lnk.TargetPath = $origTarget
        $changed = $true
      }
      if ($origArgs -and $lnk.Arguments -ne $origArgs) {
        $lnk.Arguments = $origArgs
        $changed = $true
      }
      if ($origWorkDir -and $lnk.WorkingDirectory -ne $origWorkDir) {
        $lnk.WorkingDirectory = $origWorkDir
        $changed = $true
      }
      if ($changed) { $lnk.Save(); 'RESTORED' } else { 'UNCHANGED' }
    `;

    const res = await runPowerShell(script, { timeoutMs: 10000 });
    if (res.stdout.includes('RESTORED')) {
      restoredAny = true;
    }
  }

  return restoredAny;
}

function cleanupShortcutSnapshot(snapshot: DesktopShortcutSnapshot | null): void {
  if (!snapshot) return;
  try {
    fs.rmSync(snapshot.tempDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors.
  }
}

function parseWingetTableIds(output: string): { ids: string[]; names: string[] } {
  const ids = new Set<string>();
  const names = new Set<string>();
  const lines = output.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let headerIdx = -1;
  let idStart = -1;
  let versionStart = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bId\b/.test(line) && (/\bVersion\b/.test(line) || /\bSürüm\b/.test(line) || /\bAvailable\b/.test(line))) {
      headerIdx = i;
      idStart = line.indexOf('Id');
      const vIdx = line.search(/\b(Version|Sürüm)\b/);
      versionStart = vIdx > idStart ? vIdx : -1;
      break;
    }
  }

  if (headerIdx === -1) return { ids: [], names: [] };

  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < idStart + 2) continue;
    if (/^\d+\s+(upgrades?|package)/i.test(line.trim())) break;
    if (/^-+$/.test(line.trim())) continue;

    const namePart = line.slice(0, idStart).trim();
    const rest = versionStart > idStart ? line.slice(idStart, versionStart).trim() : line.slice(idStart).trim().split(/\s+/)[0];
    const idToken = rest.split(/\s+/)[0]?.trim();

    if (idToken && isValidPackageId(idToken) && !idToken.startsWith('---')) {
      ids.add(idToken);
    }
    if (namePart && namePart.length > 1) {
      names.add(namePart);
    }
  }

  return { ids: Array.from(ids), names: Array.from(names) };
}

export async function getInstalledAndUpgradable(): Promise<InstalledStatusResult> {
  const winget = getWingetPath();

  const [listRes, upgradeRes, regRes] = await Promise.all([
    runCommand(winget, ['list', '--accept-source-agreements', '--disable-interactivity'], { timeoutMs: 45000 }),
    runCommand(winget, ['upgrade', '--accept-source-agreements', '--disable-interactivity'], { timeoutMs: 45000 }),
    runPowerShell(
      `$paths = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*');
       $names = Get-ItemProperty $paths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName } | Select-Object -ExpandProperty DisplayName -Unique;
       @($names) | ConvertTo-Json -Compress`,
      { timeoutMs: 25000 }
    ),
  ]);

  const listParsed = parseWingetTableIds(listRes.stdout);
  const upgradeParsed = parseWingetTableIds(upgradeRes.stdout);
  const regNamesRaw = parsePsJson<string[] | string>(regRes.stdout, []);
  const regNames = Array.isArray(regNamesRaw) ? regNamesRaw : regNamesRaw ? [regNamesRaw] : [];

  const allInstalledIds = new Set<string>(listParsed.ids);
  const allInstalledNames = new Set<string>(listParsed.names);
  for (const n of regNames) {
    if (typeof n === 'string' && n.trim()) allInstalledNames.add(n.trim());
  }

  return {
    installedIds: Array.from(allInstalledIds),
    installedNames: Array.from(allInstalledNames),
    upgradableIds: upgradeParsed.ids,
    checkedAt: new Date().toISOString(),
  };
}

export async function getAppVersions(wingetId: string): Promise<string[]> {
  if (!isValidPackageId(wingetId)) return [];
  const winget = getWingetPath();
  const res = await runCommand(
    winget,
    ['show', '--id', wingetId, '--versions', '--accept-source-agreements', '--disable-interactivity'],
    { timeoutMs: 30000 }
  );
  if (res.code !== 0 && !res.stdout) return [];

  const lines = res.stdout.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const versions: string[] = [];
  let inList = false;

  for (const line of lines) {
    const t = line.trim();
    if (/^-{3,}$/.test(t)) {
      inList = true;
      continue;
    }
    if (inList && t && /^[0-9A-Za-z._+\-]+$/.test(t)) {
      versions.push(t);
    }
  }
  return versions.slice(0, 25);
}

export function cancelBatchOperation(): void {
  batchCancelled = true;
  if (activeBatchProcess) {
    try {
      activeBatchProcess.kill('SIGTERM');
    } catch {}
  }
}

export async function runBatchOperation(
  operation: 'install' | 'upgrade' | 'uninstall',
  items: BatchItemInput[],
  onProgress: (ev: BatchProgressEvent) => void
): Promise<{ succeeded: string[]; failed: Array<{ name: string; reason: string }>; cancelled: boolean }> {
  batchCancelled = false;
  const winget = getWingetPath();
  const succeeded: string[] = [];
  const failed: Array<{ name: string; reason: string }> = [];
  const total = items.length;

  onProgress({ operation, status: 'running', currentIndex: 0, total, percent: 0, line: `${total} uygulama için ${operation} başlatıldı...` });

  for (let i = 0; i < total; i++) {
    if (batchCancelled) {
      onProgress({ operation, status: 'cancelled', currentIndex: i, total, percent: Math.round((i / Math.max(total, 1)) * 100), line: 'İşlem kullanıcı tarafından iptal edildi.', succeeded, failed });
      return { succeeded, failed, cancelled: true };
    }

    const item = items[i];
    const targetId = item.source === 'msstore' && item.storeId ? item.storeId : item.normalId || item.wingetId;
    const basePercent = Math.round((i / Math.max(total, 1)) * 100);

    if (!isValidPackageId(targetId)) {
      failed.push({ name: item.name, reason: `Geçersiz paket kimliği: ${targetId}` });
      onProgress({ operation, status: 'item-error', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: Math.round(((i + 1) / total) * 100), line: `Hata: Geçersiz paket kimliği (${targetId})` });
      continue;
    }

    onProgress({ operation, status: 'item-start', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: basePercent, line: `[${i + 1}/${total}] ${item.name} (${targetId}) işleniyor...` });

    const args: string[] = [
      operation,
      '--id',
      targetId,
      '--exact',
      '--silent',
      '--accept-source-agreements',
      '--disable-interactivity',
    ];

    if (operation !== 'uninstall') {
      args.push('--accept-package-agreements');
    }
    if (item.source === 'msstore') {
      args.push('--source', 'msstore');
    }
    if (item.version && isValidVersion(item.version) && operation === 'install') {
      args.push('--version', item.version);
    }
    if (item.arch && ['x64', 'x86', 'arm64'].includes(item.arch) && operation === 'install') {
      args.push('--architecture', item.arch);
    }

    const shortcutSnapshot =
      operation === 'upgrade' ? await snapshotDesktopShortcuts(item.name) : null;

    let res: { code: number; stdout: string; stderr: string };
    try {
      res = await runCommand(winget, args, {
        timeoutMs: 600000,
        onProcess: (p) => {
          activeBatchProcess = p;
        },
        onStdoutLine: (line) => {
          if (!line.startsWith('-') && line !== '/' && line !== '\\' && line !== '|') {
            onProgress({ operation, status: 'item-log', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: basePercent, line });
          }
        },
        onStderrLine: (line) => {
          onProgress({ operation, status: 'item-log', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: basePercent, line: `[STDERR] ${line}` });
        },
      });
    } finally {
      activeBatchProcess = null;
    }

    if (batchCancelled) {
      cleanupShortcutSnapshot(shortcutSnapshot);
      onProgress({ operation, status: 'cancelled', currentIndex: i + 1, total, percent: Math.round((i / Math.max(total, 1)) * 100), line: 'İşlem iptal edildi.', succeeded, failed });
      return { succeeded, failed, cancelled: true };
    }

    if (res.code === 0) {
      if (shortcutSnapshot) {
        try {
          const restored = await restoreDesktopShortcuts(shortcutSnapshot);
          if (restored) {
            onProgress({
              operation,
              status: 'item-log',
              currentIndex: i + 1,
              total,
              itemName: item.name,
              itemId: targetId,
              percent: Math.round(((i + 1) / total) * 100),
              line: '✓ Masaüstü kısayolu ve ikonu korundu.',
            });
          }
        } finally {
          cleanupShortcutSnapshot(shortcutSnapshot);
        }
      }
      succeeded.push(item.name);
      onProgress({ operation, status: 'item-done', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: Math.round(((i + 1) / total) * 100), line: `✓ ${item.name} tamamlandı.` });
    } else {
      cleanupShortcutSnapshot(shortcutSnapshot);
      const reason = `Çıkış kodu ${res.code}`;
      failed.push({ name: item.name, reason });
      onProgress({ operation, status: 'item-error', currentIndex: i + 1, total, itemName: item.name, itemId: targetId, percent: Math.round(((i + 1) / total) * 100), line: `✗ ${item.name} başarısız (${reason}).` });
    }
  }

  onProgress({ operation, status: 'done', currentIndex: total, total, percent: 100, line: `Tüm işlemler bitti. Başarılı: ${succeeded.length}, Hatalı: ${failed.length}.`, succeeded, failed });
  return { succeeded, failed, cancelled: false };
}
