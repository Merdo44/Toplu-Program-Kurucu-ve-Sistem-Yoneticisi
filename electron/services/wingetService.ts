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

export type BatchItemState = 'pending' | 'downloading' | 'installing' | 'done' | 'warning' | 'error';

export interface BatchOutcomeItem {
  name: string;
  reason: string;
  code?: number;
}

export interface BatchProgressEvent {
  operation: 'install' | 'upgrade' | 'uninstall';
  status: 'running' | 'item-start' | 'item-log' | 'item-done' | 'item-warning' | 'item-error' | 'done' | 'cancelled';
  currentIndex: number;
  total: number;
  itemName?: string;
  itemId?: string;
  itemState?: BatchItemState;
  itemPercent?: number;
  percent: number;
  line?: string;
  lineTr?: string;
  succeeded?: string[];
  warnings?: BatchOutcomeItem[];
  failed?: BatchOutcomeItem[];
}

function toSizeBytes(value: number, unit: string): number {
  switch (unit.toUpperCase()) {
    case 'GB':
      return value * 1024 * 1024 * 1024;
    case 'MB':
      return value * 1024 * 1024;
    case 'KB':
      return value * 1024;
    default:
      return value;
  }
}

export function translateWingetLine(line: string): string {
  const t = line.trim();
  if (!t) return '';

  const foundMatch = t.match(/^Found\s+(.+)$/i);
  if (foundMatch) return `Bulundu: ${foundMatch[1]}`;

  const dlMatch = t.match(/^Downloading\s+(.+)$/i);
  if (dlMatch) return `İndiriliyor: ${dlMatch[1]}`;

  const installerFailMatch = t.match(/Installer failed with exit code:\s*(\S+)/i);
  if (installerFailMatch) return `Kurulum hata koduyla sonlandı: ${installerFailMatch[1]}`;

  if (/Successfully verified installer hash/i.test(t)) return 'Kurulum dosyası doğrulandı';
  if (/Starting package install\.{0,3}/i.test(t)) return 'Kurulum başlatılıyor...';
  if (/Starting package uninstall\.{0,3}/i.test(t)) return 'Kaldırma başlatılıyor...';
  if (/Successfully installed/i.test(t)) return 'Başarıyla kuruldu';
  if (/Successfully uninstalled/i.test(t)) return 'Başarıyla kaldırıldı';
  if (/No available upgrade found/i.test(t)) return 'Uygun yeni güncelleme bulunamadı (zaten güncel)';
  if (/No installed package found matching input criteria/i.test(t)) return 'Bu paket sistemde kurulu bulunamadı';
  if (/A newer version was found, but the install technology is different/i.test(t)) {
    return 'Yeni sürüm var ancak farklı kurulum teknolojisi gerektiriyor (manuel güncelleme önerilir)';
  }
  if (/An existing package already installed|already installed/i.test(t)) return 'Uygulama zaten yüklü';
  if (/This application is licensed to you by its owner/i.test(t)) {
    return 'Bu uygulama sahibi tarafından lisanslanmıştır';
  }
  if (/Microsoft is not responsible for/i.test(t)) {
    return 'Microsoft üçüncü taraf paketlerden sorumlu değildir';
  }

  return t;
}

function isSpinnerLine(line: string): boolean {
  const t = line.trim();
  return !t || /^[-\\/|]+$/.test(t);
}

function parseWingetLineProgress(
  line: string,
  currentPercent: number,
  currentState: BatchItemState
): { itemPercent: number; itemState: BatchItemState } {
  let itemPercent = currentPercent;
  let itemState = currentState;

  const sizeMatch = line.match(/(\d+(?:\.\d+)?)\s*(KB|MB|GB)\s*\/\s*(\d+(?:\.\d+)?)\s*(KB|MB|GB)/i);
  if (sizeMatch) {
    const done = toSizeBytes(parseFloat(sizeMatch[1]), sizeMatch[2]);
    const total = toSizeBytes(parseFloat(sizeMatch[3]), sizeMatch[4]);
    if (total > 0) {
      const ratio = Math.min(1, Math.max(0, done / total));
      const mapped = Math.min(70, Math.max(10, Math.round(10 + ratio * 60)));
      itemPercent = Math.max(itemPercent, mapped);
      if (itemState === 'pending') itemState = 'downloading';
    }
  } else {
    const pctMatch = line.match(/(\d{1,3})\s*%/);
    if (pctMatch) {
      const pct = Math.min(99, Math.max(1, parseInt(pctMatch[1], 10)));
      itemPercent = Math.max(itemPercent, pct);
      if (itemState === 'pending') itemState = 'downloading';
    }
  }

  if (/\bFound\b/i.test(line)) {
    itemPercent = Math.max(itemPercent, 8);
    if (itemState === 'pending') itemState = 'downloading';
  }
  if (/\bDownloading\b/i.test(line)) {
    itemPercent = Math.max(itemPercent, 15);
    if (itemState === 'pending') itemState = 'downloading';
  }
  if (/Successfully verified installer hash/i.test(line)) {
    itemPercent = Math.max(itemPercent, 76);
    itemState = 'installing';
  }
  if (/Starting package (?:install|uninstall)/i.test(line)) {
    itemPercent = Math.max(itemPercent, 84);
    itemState = 'installing';
  }

  return { itemPercent, itemState };
}

function classifyWingetExitCode(
  code: number,
  lastMeaningfulLine: string
): { kind: 'done' | 'warning' | 'error'; reason: string; signedCode: number; pushToSucceeded: boolean } {
  const signedCode = code > 0x7fffffff ? code - 0x100000000 : code;

  if (signedCode === 0) {
    return { kind: 'done', reason: 'Başarıyla tamamlandı', signedCode, pushToSucceeded: true };
  }
  if (signedCode === 3010) {
    return {
      kind: 'warning',
      reason: 'Kuruldu · Yeniden başlatma önerilir',
      signedCode,
      pushToSucceeded: true,
    };
  }
  if (signedCode === -1978335189) {
    return {
      kind: 'warning',
      reason: 'Zaten en güncel sürümde (güncelleme gerekmiyor)',
      signedCode,
      pushToSucceeded: false,
    };
  }
  if (signedCode === -1978335135) {
    return {
      kind: 'warning',
      reason: 'Uygulama zaten yüklü',
      signedCode,
      pushToSucceeded: false,
    };
  }
  if (signedCode === -1978335212 || signedCode === -1978335216) {
    return {
      kind: 'error',
      reason: 'Paket bulunamadı veya WinGet kaynağında eşleşmedi',
      signedCode,
      pushToSucceeded: false,
    };
  }
  if (signedCode === -1978335186) {
    return {
      kind: 'error',
      reason: 'Yüklü sürüm farklı kurulum yöntemi kullanıyor (manuel güncelleme gerekir)',
      signedCode,
      pushToSucceeded: false,
    };
  }
  if (signedCode === 1603 || signedCode === 5 || signedCode === -1978335162) {
    return {
      kind: 'error',
      reason: 'Yönetici yetkisi gerekli veya uygulama şu an açık (kapatıp tekrar deneyin)',
      signedCode,
      pushToSucceeded: false,
    };
  }

  const hex = `0x${(signedCode >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
  const detail = lastMeaningfulLine ? ` · ${translateWingetLine(lastMeaningfulLine)}` : '';
  return {
    kind: 'error',
    reason: `Çıkış kodu ${signedCode} (${hex})${detail}`,
    signedCode,
    pushToSucceeded: false,
  };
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
): Promise<{
  succeeded: string[];
  warnings: BatchOutcomeItem[];
  failed: BatchOutcomeItem[];
  cancelled: boolean;
}> {
  batchCancelled = false;
  const winget = getWingetPath();
  const succeeded: string[] = [];
  const warnings: BatchOutcomeItem[] = [];
  const failed: BatchOutcomeItem[] = [];
  const total = items.length;

  const startLine = `${total} uygulama için ${operation} başlatıldı...`;
  onProgress({
    operation,
    status: 'running',
    currentIndex: 0,
    total,
    percent: 0,
    line: startLine,
    lineTr: startLine,
  });

  for (let i = 0; i < total; i++) {
    if (batchCancelled) {
      const cancelLine = 'İşlem kullanıcı tarafından iptal edildi.';
      onProgress({
        operation,
        status: 'cancelled',
        currentIndex: i,
        total,
        percent: Math.round((i / Math.max(total, 1)) * 100),
        line: cancelLine,
        lineTr: cancelLine,
        succeeded,
        warnings,
        failed,
      });
      return { succeeded, warnings, failed, cancelled: true };
    }

    const item = items[i];
    const targetId = item.source === 'msstore' && item.storeId ? item.storeId : item.normalId || item.wingetId;
    const basePercent = Math.round((i / Math.max(total, 1)) * 100);
    const donePercent = Math.round(((i + 1) / Math.max(total, 1)) * 100);

    if (!isValidPackageId(targetId)) {
      const reason = `Geçersiz paket kimliği: ${targetId}`;
      failed.push({ name: item.name, reason });
      onProgress({
        operation,
        status: 'item-error',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'error',
        itemPercent: 100,
        percent: donePercent,
        line: `Hata: ${reason}`,
        lineTr: `Hata: ${reason}`,
      });
      continue;
    }

    const itemStartLine = `[${i + 1}/${total}] ${item.name} (${targetId}) işleniyor...`;
    onProgress({
      operation,
      status: 'item-start',
      currentIndex: i + 1,
      total,
      itemName: item.name,
      itemId: targetId,
      itemState: 'pending',
      itemPercent: 2,
      percent: basePercent,
      line: itemStartLine,
      lineTr: itemStartLine,
    });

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

    let itemPercent = 2;
    let itemState: BatchItemState = 'pending';
    let lastMeaningfulLine = '';

    let res: { code: number; stdout: string; stderr: string };
    try {
      res = await runCommand(winget, args, {
        timeoutMs: 600000,
        onProcess: (p) => {
          activeBatchProcess = p;
        },
        onStdoutLine: (line) => {
          if (isSpinnerLine(line)) return;
          lastMeaningfulLine = line.trim();
          const next = parseWingetLineProgress(line, itemPercent, itemState);
          itemPercent = next.itemPercent;
          itemState = next.itemState;
          const overallPercent = Math.min(
            99,
            Math.round(((i + itemPercent / 100) / Math.max(total, 1)) * 100)
          );
          onProgress({
            operation,
            status: 'item-log',
            currentIndex: i + 1,
            total,
            itemName: item.name,
            itemId: targetId,
            itemState,
            itemPercent,
            percent: overallPercent,
            line,
            lineTr: translateWingetLine(line),
          });
        },
        onStderrLine: (line) => {
          if (isSpinnerLine(line)) return;
          lastMeaningfulLine = line.trim();
          onProgress({
            operation,
            status: 'item-log',
            currentIndex: i + 1,
            total,
            itemName: item.name,
            itemId: targetId,
            itemState,
            itemPercent,
            percent: Math.min(
              99,
              Math.round(((i + itemPercent / 100) / Math.max(total, 1)) * 100)
            ),
            line: `[STDERR] ${line}`,
            lineTr: `[HATA] ${translateWingetLine(line)}`,
          });
        },
      });
    } finally {
      activeBatchProcess = null;
    }

    if (batchCancelled) {
      cleanupShortcutSnapshot(shortcutSnapshot);
      const cancelLine = 'İşlem iptal edildi.';
      onProgress({
        operation,
        status: 'cancelled',
        currentIndex: i + 1,
        total,
        itemState: 'error',
        percent: Math.round((i / Math.max(total, 1)) * 100),
        line: cancelLine,
        lineTr: cancelLine,
        succeeded,
        warnings,
        failed,
      });
      return { succeeded, warnings, failed, cancelled: true };
    }

    const classification = classifyWingetExitCode(res.code, lastMeaningfulLine);

    if (shortcutSnapshot) {
      if (classification.pushToSucceeded) {
        try {
          const restored = await restoreDesktopShortcuts(shortcutSnapshot);
          if (restored) {
            const msg = '✓ Masaüstü kısayolu ve ikonu korundu.';
            onProgress({
              operation,
              status: 'item-log',
              currentIndex: i + 1,
              total,
              itemName: item.name,
              itemId: targetId,
              itemState: classification.kind === 'warning' ? 'warning' : 'installing',
              itemPercent: 95,
              percent: donePercent,
              line: msg,
              lineTr: msg,
            });
          }
        } finally {
          cleanupShortcutSnapshot(shortcutSnapshot);
        }
      } else {
        cleanupShortcutSnapshot(shortcutSnapshot);
      }
    }

    if (classification.kind === 'done') {
      succeeded.push(item.name);
      const msg = `✓ ${item.name} tamamlandı.`;
      onProgress({
        operation,
        status: 'item-done',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'done',
        itemPercent: 100,
        percent: donePercent,
        line: msg,
        lineTr: msg,
      });
    } else if (classification.kind === 'warning') {
      if (classification.pushToSucceeded) {
        succeeded.push(item.name);
      }
      warnings.push({
        name: item.name,
        reason: classification.reason,
        code: classification.signedCode,
      });
      const msg = `⚠ ${item.name}: ${classification.reason}`;
      onProgress({
        operation,
        status: 'item-warning',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'warning',
        itemPercent: 100,
        percent: donePercent,
        line: msg,
        lineTr: msg,
      });
    } else {
      failed.push({
        name: item.name,
        reason: classification.reason,
        code: classification.signedCode,
      });
      const msg = `✗ ${item.name} başarısız (${classification.reason}).`;
      onProgress({
        operation,
        status: 'item-error',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'error',
        itemPercent: 100,
        percent: donePercent,
        line: msg,
        lineTr: msg,
      });
    }
  }

  const doneMsg = `Tüm işlemler bitti. Başarılı: ${succeeded.length}, Uyarı: ${warnings.length}, Hatalı: ${failed.length}.`;
  onProgress({
    operation,
    status: 'done',
    currentIndex: total,
    total,
    percent: 100,
    line: doneMsg,
    lineTr: doneMsg,
    succeeded,
    warnings,
    failed,
  });
  return { succeeded, warnings, failed, cancelled: false };
}
