import fs from 'fs';
import path from 'path';
import {
  escapePsString,
  expandEnvVars,
  extractExePath,
  getFolderSizeRobocopy,
  parsePsJson,
  runPowerShell,
  sanitizeIconFilePath,
} from './psRunner';

export interface InstalledProgram {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  installLocation: string;
  uninstallString: string;
  quietUninstallString: string;
  displayIcon: string;
  exePath: string;
  estimatedSizeKb: number;
  registryKey: string;
  installedAtMs?: number;
  installDate?: string;
}

export interface LeftoverItem {
  type: 'file' | 'folder' | 'registry';
  path: string;
  sizeBytes: number;
}

const GENERIC_ROOT_DIRS = new Set([
  'c:\\',
  'c:\\windows',
  'c:\\windows\\system32',
  'c:\\windows\\syswow64',
  'c:\\program files',
  'c:\\program files (x86)',
  'c:\\program files\\common files',
  'c:\\program files (x86)\\common files',
  'c:\\programdata',
  'c:\\programdata\\package cache',
  'c:\\users',
]);

function isSafeSizeDir(dirPath: string): boolean {
  if (!dirPath) return false;
  const normalized = path.resolve(dirPath).replace(/[\\/]+$/, '').toLowerCase();
  if (normalized.length < 12) return false;
  if (GENERIC_ROOT_DIRS.has(normalized) || GENERIC_ROOT_DIRS.has(normalized + '\\')) return false;
  if (/\\package cache(\\|$)|\\appdata\\local\\temp(\\|$)|\\windows\\system32(\\|$)|\\windows\\syswow64(\\|$)/i.test(normalized)) {
    return false;
  }
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function inferInstallDir(
  installLocation: string,
  uninstallString: string,
  displayIcon: string
): string {
  const fromLoc = expandEnvVars(installLocation || '');
  if (isSafeSizeDir(fromLoc)) return fromLoc;

  const fromUninstall = extractExePath(uninstallString || '');
  if (fromUninstall) {
    const dir = path.dirname(fromUninstall);
    if (isSafeSizeDir(dir)) return dir;
  }

  const fromIcon = sanitizeIconFilePath(displayIcon || '');
  if (fromIcon) {
    const dir = path.dirname(fromIcon);
    if (isSafeSizeDir(dir)) return dir;
  }

  return '';
}

const EXCLUDED_MAIN_EXE_RE = /^(unins|uninstall|setup|crash|vc_redist|dxsetup|cleanup|updater|helper)/i;

function isUninstallerExe(filePath: string): boolean {
  const base = path.basename(filePath || '');
  return /^unins/i.test(base);
}

function findBestExeInDir(dirPath: string): string {
  if (!dirPath || !isSafeSizeDir(dirPath)) return '';
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const exes: Array<{ fullPath: string; name: string; size: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !/\.exe$/i.test(entry.name)) continue;
      const fullPath = path.join(dirPath, entry.name);
      let size = 0;
      try {
        size = fs.statSync(fullPath).size;
      } catch {}
      exes.push({ fullPath, name: entry.name, size });
    }
    if (exes.length === 0) return '';

    const preferred = exes
      .filter((e) => !EXCLUDED_MAIN_EXE_RE.test(e.name))
      .sort((a, b) => b.size - a.size);
    if (preferred.length > 0) return preferred[0].fullPath;

    const nonUnins = exes
      .filter((e) => !/^unins|^uninstall/i.test(e.name))
      .sort((a, b) => b.size - a.size);
    return (nonUnins[0] || exes.sort((a, b) => b.size - a.size)[0]).fullPath;
  } catch {
    return '';
  }
}

function resolveProgramExePath(
  displayIcon: string,
  installLocation: string,
  uninstallString: string
): string {
  const fromIcon = sanitizeIconFilePath(displayIcon);
  if (fromIcon && !isUninstallerExe(fromIcon)) {
    try {
      if (fs.existsSync(fromIcon) && !fs.statSync(fromIcon).isDirectory()) {
        return fromIcon;
      }
    } catch {}
  }

  const inferredDir = inferInstallDir(installLocation, uninstallString, displayIcon);
  if (inferredDir) {
    const fromDir = findBestExeInDir(inferredDir);
    if (fromDir) return fromDir;
    // CapCut stores uninst.exe in ...\CapCut\Apps while main exe may live in a version subfolder or parent
    if (/\\apps$/i.test(inferredDir)) {
      const parentDir = path.dirname(inferredDir);
      const fromParent = findBestExeInDir(parentDir);
      if (fromParent) return fromParent;
      try {
        const subdirs = fs
          .readdirSync(inferredDir, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => path.join(inferredDir, e.name));
        for (const sub of subdirs.slice(0, 4)) {
          const fromSub = findBestExeInDir(sub);
          if (fromSub) return fromSub;
        }
      } catch {}
    }
  }

  if (fromIcon) {
    try {
      if (fs.existsSync(fromIcon) && !fs.statSync(fromIcon).isDirectory()) {
        return fromIcon;
      }
    } catch {}
  }

  const fromUninstall = extractExePath(uninstallString);
  if (fromUninstall) {
    try {
      if (fs.existsSync(fromUninstall) && !fs.statSync(fromUninstall).isDirectory()) {
        return fromUninstall;
      }
    } catch {}
  }

  return fromIcon || fromUninstall || '';
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      await worker(items[current]);
    }
  });
  await Promise.all(workers);
}

function parseInstallDateMs(raw?: string): number {
  const s = (raw || '').trim();
  if (!s) return 0;
  const maxYear = new Date().getFullYear() + 1;
  const build = (y: number, m: number, d: number) => {
    if (y < 1995 || y > maxYear || m < 1 || m > 12 || d < 1 || d > 31) return 0;
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return 0;
    return dt.getTime();
  };

  let m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));

  m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    return b > 12 ? build(y, a, b) : build(y, b, a);
  }

  return 0;
}

function formatInstallDate(ms: number): string {
  if (!ms || ms <= 0) return '';
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${dt.getFullYear()}`;
}

function isSameCalendarDay(aMs: number, bMs: number): boolean {
  const a = new Date(aMs);
  const b = new Date(bMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export async function getInstalledPrograms(): Promise<InstalledProgram[]> {
  const script = `
    $paths = @(
      'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
    )
    $list = Get-ItemProperty $paths -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -and -not $_.SystemComponent -and $_.DisplayName.Trim().Length -gt 1 } |
      ForEach-Object {
        [PSCustomObject]@{
          id = [string]$_.PSChildName
          displayName = [string]$_.DisplayName.Trim()
          publisher = [string]$_.Publisher
          version = [string]$_.DisplayVersion
          installLocation = [string]$_.InstallLocation
          uninstallString = [string]$_.UninstallString
          quietUninstallString = [string]$_.QuietUninstallString
          displayIcon = [string]$_.DisplayIcon
          exePath = ''
          estimatedSizeKb = if ($_.EstimatedSize) { [int64]$_.EstimatedSize } else { 0 }
          registryKey = [string]$_.PSPath
          installDateRaw = [string]$_.InstallDate
        }
      } | Sort-Object displayName -Unique

    # Build Desktop + Start Menu shortcut icon map for apps missing Registry DisplayIcon
    $shortcutIcons = @{}
    try {
      $sh = New-Object -ComObject WScript.Shell
      $dirs = @(
        [Environment]::GetFolderPath('Desktop'),
        [Environment]::GetFolderPath('CommonDesktopDirectory'),
        [Environment]::GetFolderPath('Programs'),
        [Environment]::GetFolderPath('CommonPrograms')
      ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
      foreach ($d in $dirs) {
        Get-ChildItem -LiteralPath $d -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
          try {
            $sc = $sh.CreateShortcut($_.FullName)
            $key = ($_.BaseName -replace '[^a-zA-Z0-9]', '').ToLower()
            if ($key.Length -ge 2 -and -not $shortcutIcons.ContainsKey($key)) {
              $iconRaw = if ($sc.IconLocation -and ($sc.IconLocation -notmatch '^,')) { ($sc.IconLocation -split ',')[0].Trim() } else { '' }
              $target = if ($iconRaw -and (Test-Path -LiteralPath $iconRaw)) { $iconRaw } elseif ($sc.TargetPath -and (Test-Path -LiteralPath $sc.TargetPath)) { $sc.TargetPath } else { '' }
              if ($target) { $shortcutIcons[$key] = $target }
            }
          } catch {}
        }
      }
    } catch {}

    [PSCustomObject]@{ programs = @($list); shortcuts = $shortcutIcons } | ConvertTo-Json -Depth 4 -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 25000 });
  const parsed = parsePsJson<{ programs?: InstalledProgram[]; shortcuts?: Record<string, string> } | InstalledProgram[] | null>(res.stdout, null);
  const programs = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.programs)
      ? parsed.programs
      : [];
  const shortcutMap =
    parsed && !Array.isArray(parsed) && parsed.shortcuts && typeof parsed.shortcuts === 'object'
      ? parsed.shortcuts
      : {};

  const normKey = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');

  for (const prog of programs) {
    prog.displayIcon = prog.displayIcon || '';
    prog.exePath = resolveProgramExePath(
      prog.displayIcon,
      prog.installLocation || '',
      prog.uninstallString || ''
    );
    // Fallback to Desktop / Start Menu shortcut icon when Registry DisplayIcon/exePath is missing or points to uninstaller
    if (!prog.exePath || isUninstallerExe(prog.exePath)) {
      const pk = normKey(prog.displayName || '');
      let hit = shortcutMap[pk];
      if (!hit && pk.length >= 4) {
        for (const [sk, target] of Object.entries(shortcutMap)) {
          if (sk.length >= 4 && (pk.includes(sk) || sk.includes(pk))) {
            hit = target;
            break;
          }
        }
      }
      if (hit) {
        prog.exePath = hit;
        if (!prog.displayIcon) prog.displayIcon = hit;
      }
    }

    const withRaw = prog as InstalledProgram & { installDateRaw?: string };
    const regMs = parseInstallDateMs(withRaw.installDateRaw);
    delete withRaw.installDateRaw;

    let fsMs = 0;
    const maxAllowedMs = Date.now() + 86400000;
    const tsCandidates = [
      prog.exePath || '',
      inferInstallDir(prog.installLocation || '', prog.uninstallString || '', prog.displayIcon || ''),
    ].filter(Boolean);
    for (const target of tsCandidates) {
      try {
        if (!fs.existsSync(target)) continue;
        const st = fs.statSync(target);
        const candidate = Math.max(st.birthtimeMs || 0, st.mtimeMs || 0);
        if (candidate > 0 && candidate <= maxAllowedMs && new Date(candidate).getFullYear() >= 1995) {
          fsMs = candidate;
          break;
        }
      } catch {}
    }

    let installedAtMs = 0;
    if (regMs > 0 && fsMs > 0 && isSameCalendarDay(regMs, fsMs)) {
      installedAtMs = fsMs;
    } else if (regMs > 0) {
      installedAtMs = regMs;
    } else if (fsMs > 0) {
      installedAtMs = fsMs;
    }
    prog.installedAtMs = installedAtMs;
    prog.installDate = formatInstallDate(installedAtMs);
  }

  // Compute missing folder sizes using fast junction-safe robocopy (including inferred dirs)
  const missingSizeTargets = programs
    .filter((p) => !p.estimatedSizeKb || p.estimatedSizeKb <= 0)
    .map((p) => ({
      prog: p,
      dir: inferInstallDir(p.installLocation || '', p.uninstallString || '', p.displayIcon || ''),
    }))
    .filter((x) => Boolean(x.dir));

  await runWithConcurrency(missingSizeTargets, 6, async ({ prog, dir }) => {
    const targetDir = /\\apps$/i.test(dir) && isSafeSizeDir(path.dirname(dir)) ? path.dirname(dir) : dir;
    const { bytes } = await getFolderSizeRobocopy(targetDir, 2500);
    if (bytes > 0) {
      prog.estimatedSizeKb = Math.round(bytes / 1024);
    }
  });

  programs.sort((a, b) => {
    const diff = (b.installedAtMs || 0) - (a.installedAtMs || 0);
    if (diff !== 0) return diff;
    return (a.displayName || '').localeCompare(b.displayName || '', 'tr');
  });

  return programs;
}

export async function scanProgramLeftovers(
  appName: string,
  publisher: string,
  installLocation: string
): Promise<LeftoverItem[]> {
  const genericWords = new Set([
    'microsoft', 'windows', 'system', 'program', 'files', 'update', 'installer', 'runtime',
    'version', 'client', 'desktop', 'application', 'software', 'corporation', 'viewer', 'setup',
    'service', 'common', 'browser', 'player', 'editor', 'app', 'pro', 'free', 'plus', 'home',
    'media', 'tools', 'tool', 'launcher', 'inc', 'llc', 'ltd', 'gmbh', 'corp', 'the',
  ]);
  // Standalone-only exclusions so paired names like "OBS Studio" remain intact
  const standaloneExcluded = new Set([...genericWords, 'studio']);

  const cleanedApp = `${appName || ''}`
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(?:\.\d+)+\b/g, ' ')
    .replace(/[^a-zA-Z0-9\s\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const words = cleanedApp
    .split(/[\s\-]+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const tokenSet = new Set<string>();

  // 1. Full normalized name & paired variants (e.g. "obs studio", "obs-studio", "obsstudio")
  if (cleanedApp.length >= 3 && !standaloneExcluded.has(cleanedApp)) {
    const hasNonGeneric = words.some((w) => w.length >= 3 && !genericWords.has(w));
    if (hasNonGeneric) {
      tokenSet.add(cleanedApp);
      if (words.length >= 2) {
        const joined = words.join('');
        const hyphenated = words.join('-');
        if (joined.length >= 4) tokenSet.add(joined);
        if (hyphenated.length >= 4) tokenSet.add(hyphenated);
      }
    }
  }

  // 2. Individual app tokens (length >= 3, excluding generic words & standalone 'studio')
  for (const w of words) {
    if (w.length >= 3 && !standaloneExcluded.has(w)) {
      tokenSet.add(w);
    }
  }

  // 3. Optional publisher token (length >= 4, non-generic)
  if (publisher) {
    const pubWords = `${publisher}`
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-zA-Z0-9\s\-]/g, ' ')
      .toLowerCase()
      .split(/[\s\-]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && !standaloneExcluded.has(w));
    for (const pw of pubWords.slice(0, 1)) {
      tokenSet.add(pw);
    }
  }

  const tokens = Array.from(tokenSet).slice(0, 8);
  if (tokens.length === 0 && !installLocation) return [];

  const tokensLiteral = tokens.map((t) => `'${escapePsString(t)}'`).join(',');
  const locLiteral = escapePsString(installLocation || '');

  const script = `
    $tokens = @(${tokensLiteral})
    $instLoc = '${locLiteral}'
    $found = @()
    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

    function Test-LeftoverMatch {
      param([string]$Name)
      if (-not $Name) { return $false }
      foreach ($tok in $tokens) {
        if ($tok.Length -le 3) {
          $escaped = [regex]::Escape($tok)
          if ($Name -match "(?i)(^|[^a-zA-Z0-9])$escaped([^a-zA-Z0-9]|$)") { return $true }
        } else {
          if ($Name -like "*$tok*") { return $true }
        }
      }
      return $false
    }

    $roots = @(
      $env:APPDATA,
      $env:LOCALAPPDATA,
      (Join-Path $env:USERPROFILE 'AppData\\LocalLow'),
      $env:PROGRAMDATA,
      'C:\\Program Files',
      'C:\\Program Files (x86)'
    )

    if ($instLoc -and (Test-Path -LiteralPath $instLoc) -and $instLoc.Length -gt 12) {
      $lowInst = $instLoc.ToLower()
      if (-not ($lowInst -match '\\\\microsoft(\\\\windows)?$' -or $lowInst -match '\\\\system32' -or $lowInst -in @('c:\\windows','c:\\program files','c:\\program files (x86)'))) {
        if ($seen.Add($instLoc)) {
          $sz = 0.0
          try { Get-ChildItem -LiteralPath $instLoc -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $sz += $_.Length } } catch {}
          $found += [PSCustomObject]@{ type='folder'; path=$instLoc; sizeBytes=[math]::Round($sz) }
        }
      }
    }

    $skipDirs = @('Microsoft','Windows','WindowsApps','Common Files','Package Cache','Packages','System32','SysWOW64')
    foreach ($r in $roots) {
      if (-not $r -or -not (Test-Path -LiteralPath $r)) { continue }
      Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $dn = $_.Name
        if ($dn -in $skipDirs) { return }
        if (Test-LeftoverMatch $dn) {
          if ($seen.Add($_.FullName)) {
            $sz = 0.0
            try { Get-ChildItem -LiteralPath $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $sz += $_.Length } } catch {}
            $found += [PSCustomObject]@{ type='folder'; path=$_.FullName; sizeBytes=[math]::Round($sz) }
          }
        }
      }
    }

    $skipReg = @('Microsoft','Windows','Classes','Clients','Policies','RegisteredApplications','WOW6432Node','CLSID','TypeLib','Interface','DirectShow','Media Type','ODBC')
    $regRoots = @('HKCU:\\SOFTWARE', 'HKLM:\\SOFTWARE', 'HKLM:\\SOFTWARE\\WOW6432Node', 'HKCU:\\SOFTWARE\\Classes')
    foreach ($rr in $regRoots) {
      if (-not (Test-Path -LiteralPath $rr)) { continue }
      $isClasses = $rr -like '*\\Classes'
      Get-ChildItem -LiteralPath $rr -ErrorAction SilentlyContinue | ForEach-Object {
        $kn = $_.PSChildName
        if ($kn -in $skipReg) { return }
        $rp = "$rr\\$kn"
        if (Test-LeftoverMatch $kn) {
          if ($seen.Add($rp)) {
            $found += [PSCustomObject]@{ type='registry'; path=$rp; sizeBytes=0 }
          }
        } elseif (-not $isClasses) {
          # Check 2nd level for vendor-nested keys (e.g. HKCU:\\SOFTWARE\\Mozilla\\Zen)
          Get-ChildItem -LiteralPath $rp -ErrorAction SilentlyContinue | ForEach-Object {
            $subName = $_.PSChildName
            if ($subName -in $skipReg) { return }
            if (Test-LeftoverMatch $subName) {
              $srp = "$rp\\$subName"
              if ($seen.Add($srp)) {
                $found += [PSCustomObject]@{ type='registry'; path=$srp; sizeBytes=0 }
              }
            }
          }
        }
      }
    }

    @($found | Select-Object -First 40) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 30000 });
  const parsed = parsePsJson<LeftoverItem[] | LeftoverItem | null>(res.stdout, []);
  return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
}

export async function runProgramUninstall(program: InstalledProgram): Promise<{ success: boolean; message: string }> {
  const cmd = program.quietUninstallString || program.uninstallString;
  if (!cmd) {
    return { success: false, message: 'Bu uygulama için kaldırma komutu bulunamadı.' };
  }

  const script = `
    $cmd = '${escapePsString(cmd)}'
    try {
      $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/s', '/c', ('"' + $cmd + '"') -Wait -PassThru -ErrorAction Stop
      Write-Output "EXIT:$($proc.ExitCode)"
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    }
  `;

  const res = await runPowerShell(script, { timeoutMs: 300000 });
  const m = res.stdout.match(/EXIT:(-?\d+)/);
  if (m && (m[1] === '0' || m[1] === '3010')) {
    return { success: true, message: `${program.displayName} kaldırıldı.` };
  }
  if (res.stdout.includes('ERR:')) {
    return { success: false, message: res.stdout.split('ERR:')[1].trim() };
  }
  return { success: false, message: `Kaldırma çıkış kodu: ${m ? m[1] : res.code}` };
}

export async function deleteLeftoverItems(items: LeftoverItem[]): Promise<{ deletedCount: number; freedBytes: number }> {
  if (items.length === 0) return { deletedCount: 0, freedBytes: 0 };

  const safeItems = items.filter((it) => {
    const low = it.path.toLowerCase().replace(/[\\/]+$/, '');
    if (low.length < 14) return false;
    if (
      low === 'c:\\windows' ||
      low === 'c:\\program files' ||
      low === 'c:\\program files (x86)' ||
      low === 'c:\\programdata' ||
      low === 'hkcu:\\software' ||
      low === 'hklm:\\software' ||
      low === 'hklm:\\software\\wow6432node' ||
      low === 'hkcu:\\software\\classes'
    ) {
      return false;
    }
    if (
      low.includes('\\microsoft\\windows') ||
      low.includes('\\system32') ||
      low.includes('\\syswow64') ||
      low.endsWith('\\appdata\\roaming') ||
      low.endsWith('\\appdata\\local') ||
      low.endsWith('\\appdata\\locallow')
    ) {
      return false;
    }
    return true;
  });

  if (safeItems.length === 0) return { deletedCount: 0, freedBytes: 0 };

  const payload = JSON.stringify(safeItems).replace(/'/g, "''");
  const script = `
    $raw = '${payload}' | ConvertFrom-Json
    $items = if ($raw -is [array]) { $raw } else { @($raw) }
    $deleted = 0; $freed = 0.0
    foreach ($it in $items) {
      try {
        if ($it.type -eq 'registry') {
          if (Test-Path -LiteralPath $it.path) {
            Remove-Item -LiteralPath $it.path -Recurse -Force -ErrorAction Stop
            $deleted++
          }
        } else {
          if (Test-Path -LiteralPath $it.path) {
            Remove-Item -LiteralPath $it.path -Recurse -Force -ErrorAction Stop
            $deleted++
            $freed += [double]$it.sizeBytes
          }
        }
      } catch {}
    }
    [PSCustomObject]@{ deletedCount = $deleted; freedBytes = [math]::Round($freed) } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 60000 });
  return parsePsJson(res.stdout, { deletedCount: 0, freedBytes: 0 });
}
