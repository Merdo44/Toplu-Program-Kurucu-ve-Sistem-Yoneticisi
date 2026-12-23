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
}

export interface LeftoverItem {
  type: 'file' | 'folder' | 'registry';
  path: string;
  sizeBytes: number;
}

const GENERIC_ROOT_DIRS = new Set([
  'c:\\',
  'c:\\windows',
  'c:\\program files',
  'c:\\program files (x86)',
  'c:\\users',
]);

function isSafeSizeDir(dirPath: string): boolean {
  if (!dirPath) return false;
  const normalized = path.resolve(dirPath).replace(/[\\/]+$/, '').toLowerCase();
  if (normalized.length < 12) return false;
  if (GENERIC_ROOT_DIRS.has(normalized) || GENERIC_ROOT_DIRS.has(normalized + '\\')) return false;
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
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

  const fromDir = findBestExeInDir(expandEnvVars(installLocation));
  if (fromDir) return fromDir;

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
        }
      } | Sort-Object displayName -Unique
    @($list) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 25000 });
  const parsed = parsePsJson<InstalledProgram[] | InstalledProgram | null>(res.stdout, []);
  const programs = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

  for (const prog of programs) {
    prog.displayIcon = prog.displayIcon || '';
    prog.exePath = resolveProgramExePath(
      prog.displayIcon,
      prog.installLocation || '',
      prog.uninstallString || ''
    );
  }

  // Compute missing folder sizes using fast junction-safe robocopy
  const missingSizeTargets = programs.filter((p) => {
    if (p.estimatedSizeKb && p.estimatedSizeKb > 0) return false;
    const loc = expandEnvVars(p.installLocation || '');
    return isSafeSizeDir(loc);
  });

  await runWithConcurrency(missingSizeTargets, 6, async (prog) => {
    const loc = expandEnvVars(prog.installLocation);
    const { bytes } = await getFolderSizeRobocopy(loc, 2500);
    if (bytes > 0) {
      prog.estimatedSizeKb = Math.round(bytes / 1024);
    }
  });

  return programs;
}

export async function scanProgramLeftovers(
  appName: string,
  publisher: string,
  installLocation: string
): Promise<LeftoverItem[]> {
  const rawTokens = `${appName}`
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[0-9._\-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4);

  const blocked = new Set([
    'microsoft', 'windows', 'system', 'program', 'files', 'update', 'installer', 'runtime',
    'version', 'client', 'desktop', 'application', 'software', 'corporation', 'studio', 'viewer', 'setup', 'service', 'common',
  ]);
  const tokens = Array.from(new Set(rawTokens.filter((t) => !blocked.has(t.toLowerCase())))).slice(0, 3);
  if (tokens.length === 0 && !installLocation) return [];

  const tokensLiteral = tokens.map((t) => `'${escapePsString(t)}'`).join(',');
  const locLiteral = escapePsString(installLocation || '');

  const script = `
    $tokens = @(${tokensLiteral})
    $instLoc = '${locLiteral}'
    $found = @()
    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

    $roots = @(
      $env:APPDATA,
      $env:LOCALAPPDATA,
      $env:PROGRAMDATA,
      'C:\\Program Files',
      'C:\\Program Files (x86)'
    )

    if ($instLoc -and (Test-Path -LiteralPath $instLoc) -and $instLoc.Length -gt 12) {
      if ($seen.Add($instLoc)) {
        $sz = 0.0
        try { Get-ChildItem -LiteralPath $instLoc -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $sz += $_.Length } } catch {}
        $found += [PSCustomObject]@{ type='folder'; path=$instLoc; sizeBytes=[math]::Round($sz) }
      }
    }

    foreach ($r in $roots) {
      if (-not $r -or -not (Test-Path -LiteralPath $r)) { continue }
      Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $dn = $_.Name
        if ($dn -in @('Microsoft','Windows','WindowsApps','Common Files','Package Cache','Packages')) { return }
        foreach ($tok in $tokens) {
          if ($dn -like "*$tok*") {
            if ($seen.Add($_.FullName)) {
              $sz = 0.0
              try { Get-ChildItem -LiteralPath $_.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $sz += $_.Length } } catch {}
              $found += [PSCustomObject]@{ type='folder'; path=$_.FullName; sizeBytes=[math]::Round($sz) }
            }
            break
          }
        }
      }
    }

    $regRoots = @('HKCU:\\SOFTWARE', 'HKLM:\\SOFTWARE', 'HKLM:\\SOFTWARE\\WOW6432Node')
    foreach ($rr in $regRoots) {
      if (-not (Test-Path -LiteralPath $rr)) { continue }
      Get-ChildItem -LiteralPath $rr -ErrorAction SilentlyContinue | ForEach-Object {
        $kn = $_.PSChildName
        if ($kn -in @('Microsoft','Windows','Classes','Clients','Policies','RegisteredApplications')) { return }
        foreach ($tok in $tokens) {
          if ($kn -like "*$tok*") {
            $rp = "$rr\\$kn"
            if ($seen.Add($rp)) {
              $found += [PSCustomObject]@{ type='registry'; path=$rp; sizeBytes=0 }
            }
            break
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
      $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $cmd -Wait -PassThru -ErrorAction Stop
      Write-Output "EXIT:$($proc.ExitCode)"
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    }
  `;

  const res = await runPowerShell(script, { timeoutMs: 300000 });
  const m = res.stdout.match(/EXIT:(\d+)/);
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
    const low = it.path.toLowerCase();
    if (low.length < 14) return false;
    if (low === 'c:\\windows' || low === 'c:\\program files' || low === 'c:\\program files (x86)') return false;
    if (low.includes('\\microsoft\\windows') || low.includes('\\system32')) return false;
    return true;
  });

  if (safeItems.length === 0) return { deletedCount: 0, freedBytes: 0 };

  const payload = JSON.stringify(safeItems).replace(/'/g, "''");
  const script = `
    $items = @('${payload}' | ConvertFrom-Json)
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
