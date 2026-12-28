import { ChildProcess } from 'child_process';
import { app, shell } from 'electron';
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
  createDesktopShortcut?: boolean;
  downloadUrl?: string;
  registryName?: string;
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
  if (signedCode === -1978335107) {
    return {
      kind: 'error',
      reason: 'Kullanıcı kapsamlı paket yönetici yetkisiyle doğrudan işlenemedi (standart kullanıcı yetkisi gerekir)',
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
let activeBatchDownload: AbortController | null = null;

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

interface DesktopIconPosition {
  name: string;
  x: number;
  y: number;
}

export const DESKTOP_ICON_CSHARP = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class DesktopIconHelper {
  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

  [DllImport("user32.dll")]
  private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr VirtualAllocEx(IntPtr hProcess, IntPtr lpAddress, uint dwSize, uint flAllocationType, uint flProtect);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool VirtualFreeEx(IntPtr hProcess, IntPtr lpAddress, uint dwSize, uint dwFreeType);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool WriteProcessMemory(IntPtr hProcess, IntPtr lpBaseAddress, byte[] lpBuffer, uint nSize, out IntPtr lpNumberOfBytesWritten);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool ReadProcessMemory(IntPtr hProcess, IntPtr lpBaseAddress, byte[] lpBuffer, uint nSize, out IntPtr lpNumberOfBytesRead);

  [StructLayout(LayoutKind.Sequential)]
  private struct POINT {
    public int X;
    public int Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct LVITEM {
    public uint mask;
    public int iItem;
    public int iSubItem;
    public uint state;
    public uint stateMask;
    public IntPtr pszText;
    public int cchTextMax;
    public int iImage;
    public IntPtr lParam;
    public int iIndent;
    public int iGroupId;
    public uint cColumns;
    public IntPtr puColumns;
    public IntPtr piColFmt;
    public int iGroup;
  }

  private const uint LVM_FIRST = 0x1000;
  private const uint LVM_GETITEMCOUNT = LVM_FIRST + 4;
  private const uint LVM_GETITEMPOSITION = LVM_FIRST + 16;
  private const uint LVM_SETITEMPOSITION = LVM_FIRST + 15;
  private const uint LVM_GETITEMTEXTW = LVM_FIRST + 115;
  private const uint PROCESS_VM_OPERATION = 0x0008;
  private const uint PROCESS_VM_READ = 0x0010;
  private const uint PROCESS_VM_WRITE = 0x0020;
  private const uint MEM_COMMIT = 0x1000;
  private const uint MEM_RELEASE = 0x8000;
  private const uint PAGE_READWRITE = 0x04;
  private const uint LVIF_TEXT = 0x0001;

  public class IconEntry {
    public string name { get; set; }
    public int x { get; set; }
    public int y { get; set; }
  }

  private static IntPtr GetDesktopListView() {
    IntPtr progman = FindWindow("Progman", null);
    IntPtr defView = IntPtr.Zero;
    if (progman != IntPtr.Zero) {
      defView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
    }
    if (defView == IntPtr.Zero) {
      EnumWindows((hwnd, lParam) => {
        IntPtr found = FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (found != IntPtr.Zero) {
          defView = found;
          return false;
        }
        return true;
      }, IntPtr.Zero);
    }
    if (defView == IntPtr.Zero) return IntPtr.Zero;
    return FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
  }

  public static IconEntry[] GetPositions() {
    List<IconEntry> result = new List<IconEntry>();
    IntPtr lv = GetDesktopListView();
    if (lv == IntPtr.Zero) return result.ToArray();

    int count = (int)SendMessage(lv, LVM_GETITEMCOUNT, IntPtr.Zero, IntPtr.Zero);
    if (count <= 0) return result.ToArray();

    uint pid;
    GetWindowThreadProcessId(lv, out pid);
    if (pid == 0) return result.ToArray();

    IntPtr hProc = OpenProcess(PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE, false, pid);
    if (hProc == IntPtr.Zero) return result.ToArray();

    uint ptSize = (uint)Marshal.SizeOf(typeof(POINT));
    uint lvItemSize = (uint)Marshal.SizeOf(typeof(LVITEM));
    uint textBufBytes = 520; // 260 UTF-16 chars
    IntPtr remotePt = IntPtr.Zero;
    IntPtr remoteLv = IntPtr.Zero;
    IntPtr remoteText = IntPtr.Zero;

    try {
      remotePt = VirtualAllocEx(hProc, IntPtr.Zero, ptSize, MEM_COMMIT, PAGE_READWRITE);
      remoteLv = VirtualAllocEx(hProc, IntPtr.Zero, lvItemSize, MEM_COMMIT, PAGE_READWRITE);
      remoteText = VirtualAllocEx(hProc, IntPtr.Zero, textBufBytes, MEM_COMMIT, PAGE_READWRITE);
      if (remotePt == IntPtr.Zero || remoteLv == IntPtr.Zero || remoteText == IntPtr.Zero) {
        return result.ToArray();
      }

      byte[] ptBuf = new byte[ptSize];
      byte[] textBuf = new byte[textBufBytes];
      byte[] lvBuf = new byte[lvItemSize];

      for (int i = 0; i < count; i++) {
        IntPtr read;
        IntPtr written;

        SendMessage(lv, LVM_GETITEMPOSITION, (IntPtr)i, remotePt);
        if (!ReadProcessMemory(hProc, remotePt, ptBuf, ptSize, out read)) continue;
        int x = BitConverter.ToInt32(ptBuf, 0);
        int y = BitConverter.ToInt32(ptBuf, 4);

        LVITEM lvi = new LVITEM();
        lvi.mask = LVIF_TEXT;
        lvi.iItem = i;
        lvi.iSubItem = 0;
        lvi.pszText = remoteText;
        lvi.cchTextMax = 260;

        IntPtr localPtr = Marshal.AllocHGlobal((int)lvItemSize);
        try {
          Marshal.StructureToPtr(lvi, localPtr, false);
          Marshal.Copy(localPtr, lvBuf, 0, (int)lvItemSize);
        } finally {
          Marshal.FreeHGlobal(localPtr);
        }

        if (!WriteProcessMemory(hProc, remoteLv, lvBuf, lvItemSize, out written)) continue;
        int len = (int)SendMessage(lv, LVM_GETITEMTEXTW, (IntPtr)i, remoteLv);
        string name = "";
        if (len > 0 && ReadProcessMemory(hProc, remoteText, textBuf, textBufBytes, out read)) {
          int byteLen = Math.Min(len * 2, textBuf.Length);
          name = Encoding.Unicode.GetString(textBuf, 0, byteLen).TrimEnd('\\0');
        }
        if (!string.IsNullOrEmpty(name)) {
          result.Add(new IconEntry { name = name, x = x, y = y });
        }
      }
    } finally {
      if (remotePt != IntPtr.Zero) VirtualFreeEx(hProc, remotePt, 0, MEM_RELEASE);
      if (remoteLv != IntPtr.Zero) VirtualFreeEx(hProc, remoteLv, 0, MEM_RELEASE);
      if (remoteText != IntPtr.Zero) VirtualFreeEx(hProc, remoteText, 0, MEM_RELEASE);
      CloseHandle(hProc);
    }
    return result.ToArray();
  }

  public static int SetPositions(string[] names, int[] xs, int[] ys) {
    if (names == null || names.Length == 0) return 0;
    IconEntry[] current = GetPositions();
    if (current.Length == 0) return 0;

    IntPtr lv = GetDesktopListView();
    if (lv == IntPtr.Zero) return 0;

    int restored = 0;
    Dictionary<string, int> indexMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
    for (int i = 0; i < current.Length; i++) {
      if (!indexMap.ContainsKey(current[i].name)) {
        indexMap[current[i].name] = i;
      }
    }

    for (int j = 0; j < names.Length; j++) {
      int idx;
      if (indexMap.TryGetValue(names[j], out idx)) {
        int lparam = (ys[j] << 16) | (xs[j] & 0xFFFF);
        SendMessage(lv, LVM_SETITEMPOSITION, (IntPtr)idx, (IntPtr)lparam);
        restored++;
      }
    }
    return restored;
  }
}
`;

async function snapshotDesktopIconPositions(): Promise<DesktopIconPosition[]> {
  try {
    const script = `
      try {
        Add-Type -TypeDefinition @'
${DESKTOP_ICON_CSHARP}
'@ -ErrorAction Stop
        $pos = [DesktopIconHelper]::GetPositions()
        if ($pos) { @($pos) | ConvertTo-Json -Compress } else { '[]' }
      } catch {
        '[]'
      }
    `;
    const res = await runPowerShell(script, { timeoutMs: 12000 });
    const parsed = parsePsJson<DesktopIconPosition[] | DesktopIconPosition | null>(res.stdout, []);
    const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    return arr.filter((p) => p && typeof p.name === 'string' && typeof p.x === 'number' && typeof p.y === 'number');
  } catch {
    return [];
  }
}

async function restoreDesktopIconPositions(
  positions: DesktopIconPosition[],
  appName: string
): Promise<boolean> {
  if (positions.length === 0) return false;
  const tokens = getAppMatchTokens(appName);
  const targets =
    tokens.length > 0
      ? positions.filter((p) => {
          const norm = p.name.toLowerCase().replace(/[^a-z0-9çğıöşü]+/g, ' ');
          return tokens.some((t) => norm.includes(t));
        })
      : [];
  if (targets.length === 0) return false;

  try {
    const namesPs = targets.map((t) => `'${escapePsString(t.name)}'`).join(',');
    const xsPs = targets.map((t) => Math.round(t.x)).join(',');
    const ysPs = targets.map((t) => Math.round(t.y)).join(',');
    const script = `
      try {
        Add-Type -TypeDefinition @'
${DESKTOP_ICON_CSHARP}
'@ -ErrorAction Stop
        $count = 0
        for ($i = 0; $i -lt 3; $i++) {
          $count = [DesktopIconHelper]::SetPositions(@(${namesPs}), @(${xsPs}), @(${ysPs}))
          if ($count -gt 0) { break }
          Start-Sleep -Milliseconds 900
        }
        Write-Output "RESTORED:$count"
      } catch {
        Write-Output "RESTORED:0"
      }
    `;
    const res = await runPowerShell(script, { timeoutMs: 15000 });
    const match = res.stdout.match(/RESTORED:(\d+)/);
    return match ? parseInt(match[1], 10) > 0 : false;
  } catch {
    return false;
  }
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

async function ensureDesktopShortcut(appName: string): Promise<boolean> {
  const tokens = getAppMatchTokens(appName);
  if (tokens.length === 0) return false;

  const userDesktop = path.join(os.homedir(), 'Desktop');
  const publicDesktop = 'C:\\Users\\Public\\Desktop';
  if (!fs.existsSync(userDesktop)) return false;

  // 1. Check if a matching desktop shortcut already exists.
  const desktopDirs = [userDesktop, publicDesktop].filter((d) => fs.existsSync(d));
  for (const dir of desktopDirs) {
    try {
      for (const file of fs.readdirSync(dir)) {
        if (!file.toLowerCase().endsWith('.lnk')) continue;
        const base = file.slice(0, -4).toLowerCase().replace(/[^a-z0-9çğıöşü]+/g, ' ');
        if (tokens.some((t) => base.includes(t))) {
          return false;
        }
      }
    } catch {
      // Ignore unreadable directories.
    }
  }

  // 2. Search Start Menu Programs (depth 3) for a matching .lnk and copy to User Desktop.
  const startMenuRoots = [
    path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs',
  ].filter((d) => fs.existsSync(d));

  const excludeRe = /\b(uninstall|kaldır|readme|help|yardım|website|web sitesi|documentation|manual|license)\b/i;

  const findStartMenuLnk = (dir: string, depth: number): string | null => {
    if (depth > 3) return null;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      let bestMatch: string | null = null;
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
          const base = entry.name.slice(0, -4);
          if (excludeRe.test(base)) continue;
          const norm = base.toLowerCase().replace(/[^a-z0-9çğıöşü]+/g, ' ');
          if (tokens.every((t) => norm.includes(t))) {
            return full;
          }
          if (!bestMatch && tokens.some((t) => norm.includes(t))) {
            bestMatch = full;
          }
        }
      }
      if (bestMatch) return bestMatch;
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const nested = findStartMenuLnk(path.join(dir, entry.name), depth + 1);
          if (nested) return nested;
        }
      }
    } catch {
      // Ignore unreadable folders.
    }
    return null;
  };

  for (const root of startMenuRoots) {
    const matchedLnk = findStartMenuLnk(root, 0);
    if (matchedLnk) {
      const destPath = path.join(userDesktop, path.basename(matchedLnk));
      try {
        fs.copyFileSync(matchedLnk, destPath);
        return true;
      } catch {
        // Continue to registry fallback.
      }
    }
  }

  // 3. Fallback: Query Uninstall Registry for DisplayIcon / InstallLocation main .exe and create .lnk via WScript.Shell.
  const cleanName = appName.replace(/[<>:"/\\|?*]+/g, ' ').trim();
  if (!cleanName) return false;
  const destLnk = path.join(userDesktop, `${cleanName}.lnk`);
  const tokensPs = tokens.map((t) => `'${escapePsString(t)}'`).join(',');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $tokens = @(${tokensPs})
    $regPaths = @(
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
    )
    $exePath = $null
    $entries = Get-ItemProperty $regPaths | Where-Object { $_.DisplayName }
    foreach ($e in $entries) {
      $dn = ($e.DisplayName.ToLower() -replace '[^a-z0-9çğıöşü]+', ' ')
      $matchCount = 0
      foreach ($t in $tokens) { if ($dn -like "*$t*") { $matchCount++ } }
      if ($matchCount -eq 0) { continue }
      if ($e.DisplayIcon) {
        $cand = ($e.DisplayIcon -split ',')[0].Trim().Trim('"')
        if ($cand -match '\\.exe$' -and (Test-Path -LiteralPath $cand) -and $cand -notmatch '(unins|setup|update)') {
          $exePath = $cand
          break
        }
      }
      if (-not $exePath -and $e.InstallLocation -and (Test-Path -LiteralPath $e.InstallLocation)) {
        $found = Get-ChildItem -LiteralPath $e.InstallLocation -Filter '*.exe' -File -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -notmatch '(unins|setup|update|crash|helper|vc_redist)' } |
          Sort-Object Length -Descending |
          Select-Object -First 1
        if ($found) {
          $exePath = $found.FullName
          break
        }
      }
    }
    if ($exePath) {
      $ws = New-Object -ComObject WScript.Shell
      $lnk = $ws.CreateShortcut('${escapePsString(destLnk)}')
      $lnk.TargetPath = $exePath
      $lnk.WorkingDirectory = Split-Path -Parent $exePath
      $lnk.IconLocation = "$exePath,0"
      $lnk.Save()
      Write-Output 'CREATED'
    } else {
      Write-Output 'NOT_FOUND'
    }
  `;

  try {
    const res = await runPowerShell(script, { timeoutMs: 12000 });
    return res.stdout.includes('CREATED');
  } catch {
    return false;
  }
}

interface UpgradedCacheEntry {
  availableVersion: string;
  upgradedAt: number;
}

const lastKnownAvailableVersions = new Map<string, string>();
let upgradedCacheLoaded = false;
let upgradedVersionCache: Record<string, UpgradedCacheEntry> = {};

function getUpgradedCachePath(): string | null {
  try {
    if (app && typeof app.getPath === 'function') {
      return path.join(app.getPath('userData'), 'upgraded-cache.json');
    }
  } catch {}
  return null;
}

function loadUpgradedCache(): Record<string, UpgradedCacheEntry> {
  if (upgradedCacheLoaded) return upgradedVersionCache;
  upgradedCacheLoaded = true;
  const cachePath = getUpgradedCachePath();
  if (!cachePath) return upgradedVersionCache;
  try {
    if (fs.existsSync(cachePath)) {
      const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        upgradedVersionCache = parsed as Record<string, UpgradedCacheEntry>;
      }
    }
  } catch {
    upgradedVersionCache = {};
  }
  return upgradedVersionCache;
}

function saveUpgradedCache(): void {
  const cachePath = getUpgradedCachePath();
  if (!cachePath) return;
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, JSON.stringify(upgradedVersionCache, null, 2), 'utf8');
  } catch {}
}

function recordUpgradedId(id: string): void {
  const key = id.toLowerCase();
  const cache = loadUpgradedCache();
  cache[key] = {
    availableVersion: lastKnownAvailableVersions.get(key) || '*',
    upgradedAt: Date.now(),
  };
  saveUpgradedCache();
}

function clearUpgradedId(id: string): void {
  const key = id.toLowerCase();
  const cache = loadUpgradedCache();
  if (key in cache) {
    delete cache[key];
    saveUpgradedCache();
  }
}

function parseWingetTableIds(
  output: string,
  skipUnknownVersion = false
): { ids: string[]; names: string[]; availableVersions: Record<string, string> } {
  const ids = new Set<string>();
  const names = new Set<string>();
  const availableVersions: Record<string, string> = {};
  const lines = output.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let headerIdx = -1;
  let idStart = -1;
  let versionStart = -1;
  let availableStart = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bId\b/.test(line) && (/\bVersion\b/.test(line) || /\bSürüm\b/.test(line) || /\bAvailable\b/.test(line))) {
      headerIdx = i;
      idStart = line.indexOf('Id');
      const vIdx = line.search(/\b(Version|Sürüm)\b/);
      versionStart = vIdx > idStart ? vIdx : -1;
      const aIdx = line.search(/\b(Available|Mevcut|Kullanılabilir)\b/);
      availableStart = aIdx > versionStart && versionStart !== -1 ? aIdx : -1;
      break;
    }
  }

  if (headerIdx === -1) return { ids: [], names: [], availableVersions: {} };

  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < idStart + 2) continue;
    if (/^\d+\s+(upgrades?|package)/i.test(line.trim())) break;
    if (/^-+$/.test(line.trim())) continue;

    const namePart = line.slice(0, idStart).trim();
    const rest = versionStart > idStart ? line.slice(idStart, versionStart).trim() : line.slice(idStart).trim().split(/\s+/)[0];
    const idToken = rest.split(/\s+/)[0]?.trim();

    if (skipUnknownVersion && versionStart !== -1 && line.length > versionStart) {
      const verSlice =
        availableStart > versionStart
          ? line.slice(versionStart, availableStart).trim()
          : line.slice(versionStart).trim().split(/\s+/)[0] || '';
      if (/^unknown$/i.test(verSlice) || /^<\s*/.test(verSlice)) {
        continue;
      }
      // Epic Games Launcher modern client reports 0.x while WinGet manifest is legacy 1.3.x
      if (idToken && idToken.toLowerCase() === 'epicgames.epicgameslauncher' && /^0\./.test(verSlice)) {
        continue;
      }
      // Logitech G HUB stub installer leaves the same major.minor with a stale build number in registry.
      if (idToken && idToken.toLowerCase() === 'logitech.ghub' && availableStart !== -1 && line.length > availableStart) {
        const availToken = line.slice(availableStart).trim().split(/\s+/)[0]?.trim() || '';
        const verMajorMinor = verSlice.match(/^(\d+\.\d+)\./)?.[1];
        const availMajorMinor = availToken.match(/^(\d+\.\d+)\./)?.[1];
        if (verMajorMinor && availMajorMinor && verMajorMinor === availMajorMinor) {
          continue;
        }
      }
    }

    if (idToken && isValidPackageId(idToken) && !idToken.startsWith('---')) {
      ids.add(idToken);
      if (availableStart !== -1 && line.length > availableStart) {
        const availToken = line.slice(availableStart).trim().split(/\s+/)[0]?.trim();
        if (availToken) {
          availableVersions[idToken.toLowerCase()] = availToken;
        }
      }
    }
    if (namePart && namePart.length > 1) {
      names.add(namePart);
    }
  }

  return { ids: Array.from(ids), names: Array.from(names), availableVersions };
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
  const upgradeParsed = parseWingetTableIds(upgradeRes.stdout, true);
  const regNamesRaw = parsePsJson<string[] | string>(regRes.stdout, []);
  const regNames = Array.isArray(regNamesRaw) ? regNamesRaw : regNamesRaw ? [regNamesRaw] : [];

  const allInstalledIds = new Set<string>(listParsed.ids);
  const allInstalledNames = new Set<string>(listParsed.names);
  for (const n of regNames) {
    if (typeof n === 'string' && n.trim()) allInstalledNames.add(n.trim());
  }

  for (const [k, v] of Object.entries(upgradeParsed.availableVersions)) {
    lastKnownAvailableVersions.set(k, v);
  }
  const cache = loadUpgradedCache();
  let cacheDirty = false;
  const filteredUpgradableIds = upgradeParsed.ids.filter((id) => {
    const key = id.toLowerCase();
    const cached = cache[key];
    if (!cached) return true;
    const curAvail = upgradeParsed.availableVersions[key];
    if (cached.availableVersion === '*' || (curAvail && cached.availableVersion === curAvail)) {
      return false;
    }
    // A newer version has been released since the last upgrade — prune stale entry.
    delete cache[key];
    cacheDirty = true;
    return true;
  });
  if (cacheDirty) saveUpgradedCache();

  return {
    installedIds: Array.from(allInstalledIds),
    installedNames: Array.from(allInstalledNames),
    upgradableIds: filteredUpgradableIds,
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
  activeBatchDownload?.abort();
  if (activeBatchProcess) {
    try {
      activeBatchProcess.kill('SIGTERM');
    } catch {}
  }
}

async function runWingetAsStandardUser(
  wingetPath: string,
  args: string[],
  onLine: (line: string) => void
): Promise<{ code: number; stdout: string; stderr: string }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-winget-user-'));
  const wrapperPath = path.join(tmpDir, 'run.ps1');
  const outPath = path.join(tmpDir, 'out.txt');
  const codePath = path.join(tmpDir, 'code.txt');
  const taskName = `SMP_WinGetUser_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const escapedArgs = args.map((a) => `'${escapePsString(a)}'`).join(' ');
  const script = `
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$outFile = '${escapePsString(outPath)}'
& '${escapePsString(wingetPath)}' ${escapedArgs} 2>&1 | ForEach-Object {
  $line = [string]$_
  try { [System.IO.File]::AppendAllText($outFile, $line + [Environment]::NewLine, $utf8NoBom) } catch {}
}
$ec = if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } else { 0 }
[System.IO.File]::WriteAllText('${escapePsString(codePath)}', "$ec", [System.Text.Encoding]::ASCII)
`;

  try {
    fs.writeFileSync(wrapperPath, '\uFEFF' + script, 'utf8');
    const registerAndRun = `
$ErrorActionPreference = 'Stop'
$userId = "$env:USERDOMAIN\\$env:USERNAME"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${escapePsString(wrapperPath)}"'
$principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName '${taskName}' -Action $action -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName '${taskName}'
Write-Output 'STARTED'
`;
    const regRes = await runPowerShell(registerAndRun, { timeoutMs: 15000 });
    if (!regRes.stdout.includes('STARTED')) {
      return { code: 1, stdout: '', stderr: regRes.stderr || 'Standart kullanıcı görevi başlatılamadı.' };
    }

    const startMs = Date.now();
    let seenLen = 0;
    let exitCode: number | null = null;
    while (Date.now() - startMs < 600000 && !batchCancelled) {
      await new Promise((r) => setTimeout(r, 350));
      if (fs.existsSync(outPath)) {
        try {
          const text = fs.readFileSync(outPath, 'utf8').replace(/\u0000/g, '').replace(/\uFEFF/g, '');
          if (text.length > seenLen) {
            const chunk = text.slice(seenLen);
            seenLen = text.length;
            for (const ln of chunk.split(/\r?\n/)) {
              if (ln.trim()) onLine(ln);
            }
          }
        } catch {}
      }
      if (fs.existsSync(codePath)) {
        try {
          const raw = fs.readFileSync(codePath, 'utf8').trim();
          exitCode = parseInt(raw, 10);
          if (!Number.isFinite(exitCode)) exitCode = 0;
          break;
        } catch {}
      }
    }

    let finalOut = '';
    try {
      if (fs.existsSync(outPath)) {
        finalOut = fs.readFileSync(outPath, 'utf8').replace(/\u0000/g, '').replace(/\uFEFF/g, '');
      }
    } catch {}
    return {
      code: exitCode !== null ? exitCode : 1,
      stdout: finalOut,
      stderr: '',
    };
  } catch (err) {
    return { code: 1, stdout: '', stderr: (err as Error).message };
  } finally {
    await runPowerShell(
      `Stop-ScheduledTask -TaskName '${taskName}' -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName '${taskName}' -Confirm:$false -ErrorAction SilentlyContinue`,
      { timeoutMs: 8000 }
    ).catch(() => {});
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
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

  const finishCancelled = (i: number) => {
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
  };

  for (let i = 0; i < total; i++) {
    if (batchCancelled) return finishCancelled(i);

    const item = items[i];
    const targetId = item.source === 'msstore' && item.storeId ? item.storeId : item.normalId || item.wingetId;
    const isStoreId = /^(9[A-Z0-9]{11}|XP[A-Z0-9]{12})$/i.test(targetId);
    const isStore = item.source === 'msstore' || isStoreId;
    const basePercent = Math.round((i / Math.max(total, 1)) * 100);
    const donePercent = Math.round(((i + 1) / Math.max(total, 1)) * 100);

    if (!targetId && item.downloadUrl && /^https:\/\/github\.com\//i.test(item.downloadUrl)) {
      const itemStartLine = `[${i + 1}/${total}] ${item.name} (GitHub) işleniyor...`;
      onProgress({
        operation,
        status: 'item-start',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: item.id,
        itemState: 'pending',
        itemPercent: 5,
        percent: basePercent,
        line: itemStartLine,
        lineTr: itemStartLine,
      });

      let downloadedFile: string | undefined;
      try {
        if (batchCancelled) return finishCancelled(i);
        if (operation === 'uninstall') {
          const matchName = (item.registryName || item.name).replace(/'/g, "''");
          const unRes = await runPowerShell(
            `
            $ErrorActionPreference = 'SilentlyContinue'
            $paths = @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')
            $entry = Get-ItemProperty $paths | Where-Object { $_.DisplayName -like '*${matchName}*' } | Select-Object -First 1
            if ($entry -and $entry.QuietUninstallString) {
              Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $entry.QuietUninstallString -Wait
              Write-Output 'OK'
            } elseif ($entry -and $entry.UninstallString) {
              Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $entry.UninstallString -Wait
              Write-Output 'OK'
            } else {
              Write-Output 'NOT_FOUND'
            }
            `,
            { timeoutMs: 120000 }
          );
          if (batchCancelled) return finishCancelled(i);
          if (unRes.stdout.includes('OK')) {
            succeeded.push(item.name);
            onProgress({
              operation,
              status: 'item-done',
              currentIndex: i + 1,
              total,
              itemName: item.name,
              itemId: item.id,
              itemState: 'done',
              itemPercent: 100,
              percent: donePercent,
              line: `${item.name} kaldırıldı.`,
              lineTr: `${item.name} kaldırıldı.`,
            });
          } else {
            const reason = 'Kaldırma kaydı bulunamadı.';
            failed.push({ name: item.name, reason });
            onProgress({
              operation,
              status: 'item-error',
              currentIndex: i + 1,
              total,
              itemName: item.name,
              itemId: item.id,
              itemState: 'error',
              itemPercent: 100,
              percent: donePercent,
              line: `Hata: ${reason}`,
              lineTr: `Hata: ${reason}`,
            });
          }
          continue;
        }

        const safeFile = path.basename(new URL(item.downloadUrl).pathname) || `${item.id}.exe`;
        const tmpDir = path.join(os.tmpdir(), 'SystemManagerPro');
        fs.mkdirSync(tmpDir, { recursive: true });
        const installerPath = path.join(tmpDir, safeFile);

        onProgress({
          operation,
          status: 'item-log',
          currentIndex: i + 1,
          total,
          itemName: item.name,
          itemId: item.id,
          itemState: 'downloading',
          itemPercent: 15,
          percent: basePercent,
          line: `${safeFile} indiriliyor...`,
          lineTr: `${safeFile} indiriliyor...`,
        });

        if (batchCancelled) return finishCancelled(i);
        activeBatchDownload = new AbortController();
        const res = await fetch(item.downloadUrl, {
          signal: activeBatchDownload.signal,
          redirect: 'follow',
          headers: { 'User-Agent': 'System-Manager-Pro' },
        });
        if (batchCancelled) return finishCancelled(i);
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }
        const totalBytes = Number(res.headers.get('content-length')) || 0;
        const reader = res.body.getReader();
        const out = fs.createWriteStream(installerPath);
        downloadedFile = installerPath;
        let received = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done || batchCancelled) break;
            if (value && value.byteLength > 0) {
              out.write(Buffer.from(value));
              received += value.byteLength;
              if (totalBytes > 0) {
                const pct = Math.min(75, 15 + Math.round((received / totalBytes) * 60));
                onProgress({
                  operation,
                  status: 'item-log',
                  currentIndex: i + 1,
                  total,
                  itemName: item.name,
                  itemId: item.id,
                  itemState: 'downloading',
                  itemPercent: pct,
                  percent: basePercent,
                  line: `${safeFile} · %${Math.round((received / totalBytes) * 100)}`,
                  lineTr: `${safeFile} · %${Math.round((received / totalBytes) * 100)}`,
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

        if (batchCancelled) return finishCancelled(i);
        onProgress({
          operation,
          status: 'item-log',
          currentIndex: i + 1,
          total,
          itemName: item.name,
          itemId: item.id,
          itemState: 'installing',
          itemPercent: 85,
          percent: basePercent,
          line: `${item.name} kuruluyor...`,
          lineTr: `${item.name} kuruluyor...`,
        });

        if (batchCancelled) return finishCancelled(i);
        const escPath = installerPath.replace(/'/g, "''");
        const instRes = await runPowerShell(
          `$p = Start-Process -FilePath '${escPath}' -ArgumentList '/VERYSILENT','/NORESTART','/S' -Wait -PassThru; Write-Output "CODE:$($p.ExitCode)"`,
          { timeoutMs: 180000 }
        );
        if (batchCancelled) return finishCancelled(i);
        if (/CODE:0/.test(instRes.stdout)) {
          succeeded.push(item.name);
          onProgress({
            operation,
            status: 'item-done',
            currentIndex: i + 1,
            total,
            itemName: item.name,
            itemId: item.id,
            itemState: 'done',
            itemPercent: 100,
            percent: donePercent,
            line: `${item.name} başarıyla kuruldu.`,
            lineTr: `${item.name} başarıyla kuruldu.`,
          });
        } else {
          throw new Error(instRes.stdout.trim() || 'Kurulum başlatılamadı.');
        }
      } catch (err) {
        if (batchCancelled) return finishCancelled(i);
        const reason = (err as Error).message || 'GitHub kurulumu başarısız.';
        failed.push({ name: item.name, reason });
        onProgress({
          operation,
          status: 'item-error',
          currentIndex: i + 1,
          total,
          itemName: item.name,
          itemId: item.id,
          itemState: 'error',
          itemPercent: 100,
          percent: donePercent,
          line: `Hata: ${reason}`,
          lineTr: `Hata: ${reason}`,
        });
      } finally {
        activeBatchDownload = null;
        if (downloadedFile) {
          try { fs.unlinkSync(downloadedFile); } catch {}
        }
      }
      continue;
    }

    if (!targetId && item.downloadUrl && /^https:\/\//i.test(item.downloadUrl)) {
      const itemStartLine = `[${i + 1}/${total}] ${item.name} (Resmi Portal / Web) işleniyor...`;
      onProgress({
        operation,
        status: 'item-start',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: item.id,
        itemState: 'pending',
        itemPercent: 10,
        percent: basePercent,
        line: itemStartLine,
        lineTr: itemStartLine,
      });

      if (operation === 'uninstall') {
        const reason =
          'Bu yazılım resmi web portalı üzerinden sunulur; kuruluysa Derin Kaldırıcı ile kaldırabilirsiniz.';
        warnings.push({ name: item.name, reason });
        onProgress({
          operation,
          status: 'item-warning',
          currentIndex: i + 1,
          total,
          itemName: item.name,
          itemId: item.id,
          itemState: 'warning',
          itemPercent: 100,
          percent: donePercent,
          line: reason,
          lineTr: reason,
        });
      } else {
        try {
          await shell.openExternal(item.downloadUrl);
          succeeded.push(item.name);
          const msg = `${item.name} resmi indirme / web sürücü sayfası tarayıcıda açıldı.`;
          onProgress({
            operation,
            status: 'item-done',
            currentIndex: i + 1,
            total,
            itemName: item.name,
            itemId: item.id,
            itemState: 'done',
            itemPercent: 100,
            percent: donePercent,
            line: msg,
            lineTr: msg,
          });
        } catch (err) {
          const reason = (err as Error).message || 'Resmi indirme sayfası açılamadı.';
          failed.push({ name: item.name, reason });
          onProgress({
            operation,
            status: 'item-error',
            currentIndex: i + 1,
            total,
            itemName: item.name,
            itemId: item.id,
            itemState: 'error',
            itemPercent: 100,
            percent: donePercent,
            line: `Hata: ${reason}`,
            lineTr: `Hata: ${reason}`,
          });
        }
      }
      continue;
    }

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
    if (isStore) {
      args.push('--source', 'msstore');
    } else if (operation === 'install' || operation === 'upgrade') {
      args.push('--source', 'winget');
    }
    if (item.version && isValidVersion(item.version) && operation === 'install') {
      args.push('--version', item.version);
    }
    const passedArch =
      !isStore &&
      Boolean(item.arch && ['x64', 'x86', 'arm64'].includes(item.arch) && operation === 'install');
    if (passedArch) {
      args.push('--architecture', item.arch!);
    }

    const shortcutSnapshot =
      operation === 'upgrade' ? await snapshotDesktopShortcuts(item.name) : null;
    const iconPositions =
      operation === 'upgrade' ? await snapshotDesktopIconPositions() : [];

    if (batchCancelled) {
      cleanupShortcutSnapshot(shortcutSnapshot);
      return finishCancelled(i);
    }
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

    let classification = classifyWingetExitCode(res.code, lastMeaningfulLine);

    // Retry de-elevated (standard user) for user-scope packages blocked in admin context (0x8A15007D)
    if (
      (classification.signedCode === -1978335107 ||
        /not permitted from an administrator context/i.test(lastMeaningfulLine)) &&
      !batchCancelled
    ) {
      const retryMsg =
        '↻ Yönetici kapsamı kısıtlaması (0x8A15007D) tespit edildi — standart kullanıcı yetkisiyle yeniden deneniyor...';
      onProgress({
        operation,
        status: 'item-log',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'downloading',
        itemPercent: 18,
        percent: Math.min(99, Math.round(((i + 0.18) / Math.max(total, 1)) * 100)),
        line: retryMsg,
        lineTr: retryMsg,
      });

      lastMeaningfulLine = '';
      itemPercent = 18;
      itemState = 'downloading';
      res = await runWingetAsStandardUser(winget, args, (line) => {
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
      });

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

      classification = classifyWingetExitCode(res.code, lastMeaningfulLine);
    }

    if (
      operation === 'install' &&
      !isStore &&
      passedArch &&
      classification.signedCode === -1978335212 &&
      !batchCancelled
    ) {
      const retryMsg = '↻ Mimari filtresi olmadan yeniden deneniyor...';
      onProgress({
        operation,
        status: 'item-log',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'pending',
        itemPercent: 10,
        percent: Math.min(99, Math.round(((i + 0.1) / Math.max(total, 1)) * 100)),
        line: retryMsg,
        lineTr: retryMsg,
      });

      const retryArgs = args.filter(
        (arg, idx) => arg !== '--architecture' && args[idx - 1] !== '--architecture'
      );

      lastMeaningfulLine = '';
      itemPercent = 10;
      itemState = 'pending';
      try {
        res = await runCommand(winget, retryArgs, {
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

      classification = classifyWingetExitCode(res.code, lastMeaningfulLine);
    }

    if (
      operation === 'upgrade' &&
      (classification.signedCode === -1978335090 || classification.signedCode === -1978335184) &&
      !batchCancelled
    ) {
      const retryMsg = '↻ Farklı kurulum yöntemi tespit edildi, doğrudan kurulum ile yeniden deneniyor...';
      onProgress({
        operation,
        status: 'item-log',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'installing',
        itemPercent: 50,
        percent: Math.min(99, Math.round(((i + 0.5) / Math.max(total, 1)) * 100)),
        line: retryMsg,
        lineTr: retryMsg,
      });

      const retryArgs: string[] = [
        'install',
        '--id',
        targetId,
        '--exact',
        '--silent',
        '--force',
        '--accept-package-agreements',
        '--accept-source-agreements',
        '--disable-interactivity',
      ];
      if (isStore) {
        retryArgs.push('--source', 'msstore');
      } else {
        retryArgs.push('--source', 'winget');
      }

      lastMeaningfulLine = '';
      itemPercent = 50;
      itemState = 'installing';
      try {
        res = await runCommand(winget, retryArgs, {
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

      classification = classifyWingetExitCode(res.code, lastMeaningfulLine);
    }

    if (operation === 'uninstall' && classification.kind === 'error' && !batchCancelled) {
      const retryMsg = '↻ Standart kaldırma başarısız oldu, zorunlu kaldırma ile yeniden deneniyor...';
      onProgress({
        operation,
        status: 'item-log',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'installing',
        itemPercent: 40,
        percent: Math.min(99, Math.round(((i + 0.4) / Math.max(total, 1)) * 100)),
        line: retryMsg,
        lineTr: retryMsg,
      });

      const isMsi1603 =
        classification.signedCode === -1978335184 ||
        classification.signedCode === 1603 ||
        /\b1603\b/.test(lastMeaningfulLine);

      const retryArgs: string[] = [
        'uninstall',
        '--id',
        targetId,
        '--exact',
        '--silent',
        '--force',
        '--accept-source-agreements',
      ];
      if (!isMsi1603) {
        retryArgs.push('--disable-interactivity');
      }
      if (isStore) {
        retryArgs.push('--source', 'msstore');
      }

      lastMeaningfulLine = '';
      itemPercent = 40;
      itemState = 'installing';
      try {
        res = await runCommand(winget, retryArgs, {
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

      classification = classifyWingetExitCode(res.code, lastMeaningfulLine);
    }

    // Retry once automatically on transient network timeouts (0x80072EE2 / 0x80072EFD / 0x80072EE7)
    const combinedOut = `${res.stdout || ''}\n${res.stderr || ''}`;
    const isNetworkTimeout =
      classification.signedCode === -2147012894 ||
      classification.signedCode === -2147012867 ||
      classification.signedCode === -2147012889 ||
      /0x80072ee2|0x80072efd|0x80072ee7|timed out|zamanı aşıldı/i.test(combinedOut);

    if (
      !classification.pushToSucceeded &&
      isNetworkTimeout &&
      !batchCancelled
    ) {
      const retryMsg = '↻ Ağ zaman aşımı (0x80072EE2) algılandı, otomatik tekrar deneniyor...';
      onProgress({
        operation,
        status: 'item-log',
        currentIndex: i + 1,
        total,
        itemName: item.name,
        itemId: targetId,
        itemState: 'downloading',
        itemPercent: 15,
        percent: Math.min(99, Math.round(((i + 0.15) / Math.max(total, 1)) * 100)),
        line: retryMsg,
        lineTr: retryMsg,
      });
      await new Promise((r) => setTimeout(r, 2000));
      if (batchCancelled) {
        cleanupShortcutSnapshot(shortcutSnapshot);
        return finishCancelled(i);
      }
      lastMeaningfulLine = '';
      itemPercent = 15;
      itemState = 'downloading';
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
          },
        });
      } finally {
        activeBatchProcess = null;
      }
      classification = classifyWingetExitCode(res.code, lastMeaningfulLine);
      if (batchCancelled) {
        cleanupShortcutSnapshot(shortcutSnapshot);
        return finishCancelled(i);
      }
      if (!classification.pushToSucceeded && classification.signedCode === -2147012894) {
        classification.reason =
          'İndirme sunucusu zaman aşımına uğradı (0x80072EE2). Bağlantıyı kontrol edip tekrar deneyin.';
      }
    }

    if (shortcutSnapshot || iconPositions.length > 0) {
      if (classification.pushToSucceeded) {
        try {
          let restoredShortcut = false;
          if (shortcutSnapshot) {
            restoredShortcut = await restoreDesktopShortcuts(shortcutSnapshot);
          }
          let restoredPos = false;
          if (iconPositions.length > 0) {
            await new Promise((r) => setTimeout(r, 800));
            restoredPos = await restoreDesktopIconPositions(iconPositions, item.name);
          }
          if (restoredShortcut || restoredPos) {
            const msg = '✓ Masaüstü kısayolu, ikonu ve konumu korundu.';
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
      if (operation === 'install' && item.createDesktopShortcut !== false) {
        try {
          const created = await ensureDesktopShortcut(item.name);
          if (created) {
            const scMsg = '✓ Masaüstü kısayolu oluşturuldu.';
            onProgress({
              operation,
              status: 'item-log',
              currentIndex: i + 1,
              total,
              itemName: item.name,
              itemId: targetId,
              itemState: 'installing',
              itemPercent: 98,
              percent: donePercent,
              line: scMsg,
              lineTr: scMsg,
            });
          }
        } catch {}
      }
      if (operation === 'upgrade') {
        recordUpgradedId(targetId);
      } else if (operation === 'uninstall') {
        clearUpgradedId(targetId);
      }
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
      if (
        operation === 'upgrade' &&
        (classification.signedCode === -1978335189 || classification.pushToSucceeded)
      ) {
        recordUpgradedId(targetId);
      }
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
