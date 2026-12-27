import fs from 'fs';
import path from 'path';
import { getFolderSizeRobocopy, parsePsJson, runPowerShell } from './psRunner';

export interface CleanerCategoryResult {
  id: string;
  name: string;
  description: string;
  bytes: number;
  items: number;
  requiresAdmin: boolean;
  safety: 'safe' | 'conditional';
}

export interface TopFolderEntry {
  drive: string;
  name: string;
  path: string;
  bytes: number;
}

export interface SystemFileEntry {
  name: string;
  path: string;
  bytes: number;
}

export interface CleanerScanReport {
  categories: CleanerCategoryResult[];
  topFolders: TopFolderEntry[];
  systemFiles: SystemFileEntry[];
  wuActiveWarning: boolean;
}

export interface CleanExecutionResult {
  freedBytes: number;
  categories: Array<{ id: string; name: string; freedBytes: number; deletedItems: number }>;
}

interface CategoryPathSpec {
  p: string;
  f: string; // '*' means full folder (robocopy); wildcard means file enum
}

interface CategoryDef {
  id: string;
  name: string;
  description: string;
  requiresAdmin: boolean;
  safety: 'safe' | 'conditional';
  getPaths: () => CategoryPathSpec[];
}

function getFirefoxCachePaths(localAppData: string): CategoryPathSpec[] {
  const profilesDir = path.join(localAppData, 'Mozilla', 'Firefox', 'Profiles');
  if (!fs.existsSync(profilesDir)) return [];
  const specs: CategoryPathSpec[] = [];
  try {
    for (const entry of fs.readdirSync(profilesDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const cache2 = path.join(profilesDir, entry.name, 'cache2');
        if (fs.existsSync(cache2)) {
          specs.push({ p: cache2, f: '*' });
        }
      }
    }
  } catch {}
  return specs;
}

function getEpicWebCachePaths(localAppData: string): CategoryPathSpec[] {
  const savedDir = path.join(localAppData, 'EpicGamesLauncher', 'Saved');
  if (!fs.existsSync(savedDir)) return [];
  const specs: CategoryPathSpec[] = [];
  try {
    for (const entry of fs.readdirSync(savedDir, { withFileTypes: true })) {
      if (entry.isDirectory() && /^webcache/i.test(entry.name)) {
        specs.push({ p: path.join(savedDir, entry.name), f: '*' });
      }
    }
  } catch {}
  return specs;
}

function buildCategoryDefs(): CategoryDef[] {
  const local = process.env.LOCALAPPDATA || '';
  const roaming = process.env.APPDATA || '';
  const temp = process.env.TEMP || '';
  const userProfile = process.env.USERPROFILE || '';

  return [
    {
      id: 'user-temp',
      name: 'Kullanıcı Geçici Dosyaları (%TEMP%)',
      description: 'Uygulamaların bıraktığı geçici kurulum ve önbellek dosyaları',
      requiresAdmin: false,
      safety: 'safe',
      getPaths: () => (temp ? [{ p: temp, f: '*' }] : []),
    },
    {
      id: 'win-temp',
      name: 'Windows Sistem Temp',
      description: 'C:\\Windows\\Temp altındaki sistem geçici dosyaları',
      requiresAdmin: true,
      safety: 'safe',
      getPaths: () => [{ p: 'C:\\Windows\\Temp', f: '*' }],
    },
    {
      id: 'prefetch',
      name: 'Prefetch Önbelleği',
      description: 'Eski uygulama ön yükleme dosyaları',
      requiresAdmin: true,
      safety: 'safe',
      getPaths: () => [{ p: 'C:\\Windows\\Prefetch', f: '*' }],
    },
    {
      id: 'browsers',
      name: 'Tarayıcı Önbellekleri',
      description: 'Yalnızca geçici önbellek (Cache) silinir — şifreler, yer imleri, oturumlar ve arama geçmişi ASLA silinmez.',
      requiresAdmin: false,
      safety: 'safe',
      getPaths: () => [
        { p: path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'), f: '*' },
        { p: path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'), f: '*' },
        { p: path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'), f: '*' },
        { p: path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Code Cache'), f: '*' },
        { p: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Cache'), f: '*' },
        { p: path.join(roaming, 'Opera Software', 'Opera Stable', 'Cache'), f: '*' },
        ...getFirefoxCachePaths(local),
      ],
    },
    {
      id: 'app-caches',
      name: 'Uygulama Önbellekleri',
      description: 'Discord, Spotify, Steam, VS Code ve Epic Games geçici önbellekleri',
      requiresAdmin: false,
      safety: 'safe',
      getPaths: () => [
        { p: path.join(roaming, 'discord', 'Cache'), f: '*' },
        { p: path.join(roaming, 'discord', 'Code Cache'), f: '*' },
        { p: path.join(local, 'Spotify', 'Storage'), f: '*' },
        { p: path.join(local, 'Steam', 'htmlcache'), f: '*' },
        { p: path.join(roaming, 'Code', 'CachedData'), f: '*' },
        ...getEpicWebCachePaths(local),
      ],
    },
    {
      id: 'thumbnails',
      name: 'Küçük Resim Önbelleği',
      description: 'Dosya Gezgini thumbcache_*.db dosyaları',
      requiresAdmin: false,
      safety: 'safe',
      getPaths: () => [
        { p: path.join(local, 'Microsoft', 'Windows', 'Explorer'), f: 'thumbcache_*.db' },
      ],
    },
    {
      id: 'wer-dumps',
      name: 'Hata ve Çökme Dökümleri (WER)',
      description: 'CrashDumps ve Windows Error Reporting geçmiş rapor dosyaları',
      requiresAdmin: true,
      safety: 'safe',
      getPaths: () => [
        { p: path.join(local, 'CrashDumps'), f: '*' },
        { p: 'C:\\ProgramData\\Microsoft\\Windows\\WER', f: '*' },
      ],
    },
    {
      id: 'wu-cache',
      name: 'Windows Update İndirme Kalıntıları',
      description: 'Tamamlanmış güncellemelerden kalan indirme paketleri',
      requiresAdmin: true,
      safety: 'conditional',
      getPaths: () => [{ p: 'C:\\Windows\\SoftwareDistribution\\Download', f: '*' }],
    },
    {
      id: 'recycle-bin',
      name: 'Geri Dönüşüm Kutusu',
      description: 'Silinmiş dosyalar ve klasörler',
      requiresAdmin: false,
      safety: 'conditional',
      getPaths: () => [],
    },
    {
      id: 'dev-caches',
      name: 'Geliştirici Önbellekleri',
      description: 'NuGet, pip ve npm önbellek paketleri',
      requiresAdmin: false,
      safety: 'conditional',
      getPaths: () => [
        { p: path.join(userProfile, '.nuget', 'packages'), f: '*' },
        { p: path.join(local, 'pip', 'cache'), f: '*' },
        { p: path.join(local, 'npm-cache'), f: '*' },
      ],
    },
    {
      id: 'ai-caches',
      name: 'Yapay Zeka Model Önbellekleri',
      description: 'HuggingFace hub ve LM Studio güncelleyici önbellekleri',
      requiresAdmin: false,
      safety: 'conditional',
      getPaths: () => [
        { p: path.join(userProfile, '.cache', 'huggingface', 'hub'), f: '*' },
        { p: path.join(local, 'lm-studio-updater'), f: '*' },
      ],
    },
  ];
}

function getWildcardSizeSync(dirPath: string, filter: string): { bytes: number; items: number } {
  if (!dirPath || !fs.existsSync(dirPath)) return { bytes: 0, items: 0 };
  const regexStr = '^' + filter.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
  const re = new RegExp(regexStr, 'i');
  let bytes = 0;
  let items = 0;
  try {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (entry.isFile() && re.test(entry.name)) {
        try {
          const st = fs.statSync(path.join(dirPath, entry.name));
          bytes += st.size;
          items++;
        } catch {}
      }
    }
  } catch {}
  return { bytes, items };
}

function checkWuActiveWarning(): boolean {
  const wuDir = 'C:\\Windows\\SoftwareDistribution\\Download';
  if (!fs.existsSync(wuDir)) return false;
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  try {
    const entries = fs.readdirSync(wuDir, { withFileTypes: true });
    for (const entry of entries) {
      try {
        const st = fs.statSync(path.join(wuDir, entry.name));
        if (st.mtimeMs >= twoHoursAgo) return true;
      } catch {}
    }
  } catch {}
  return false;
}

async function getRecycleBinStats(): Promise<{ bytes: number; items: number }> {
  const script = `
    $rbBytes = 0.0; $rbItems = 0
    try {
      $shell = New-Object -ComObject Shell.Application
      $rb = $shell.NameSpace(0x0A)
      if ($rb) {
        foreach ($item in $rb.Items()) {
          $rbItems++
          $rbBytes += [double]$item.Size
        }
      }
    } catch {}
    [PSCustomObject]@{ bytes = [math]::Round($rbBytes); items = $rbItems } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 15000 });
  return parsePsJson(res.stdout, { bytes: 0, items: 0 });
}

async function getSystemFilesInfo(): Promise<SystemFileEntry[]> {
  const entries: SystemFileEntry[] = [];
  try {
    if (fs.existsSync('C:\\hiberfil.sys')) {
      const sz = fs.statSync('C:\\hiberfil.sys').size;
      if (sz > 0) entries.push({ name: 'hiberfil.sys', path: 'C:\\hiberfil.sys', bytes: sz });
    }
  } catch {}

  const script = `
    $alloc = 0; $curr = 0; $pfPath = 'C:\\pagefile.sys'
    try {
      $pf = Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue
      if ($pf) {
        foreach ($p in @($pf)) {
          if ($p.Name) { $pfPath = [string]$p.Name }
          $alloc += ([int64]$p.AllocatedBaseSize * 1MB)
          $curr += ([int64]$p.CurrentUsage * 1MB)
        }
      }
    } catch {}
    [PSCustomObject]@{ path = $pfPath; pagefileAllocatedBytes = $alloc; pagefileCurrentBytes = $curr } | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 15000 });
  const pf = parsePsJson(res.stdout, { path: 'C:\\pagefile.sys', pagefileAllocatedBytes: 0, pagefileCurrentBytes: 0 });
  const pfBytes = Number(pf.pagefileAllocatedBytes) || Number(pf.pagefileCurrentBytes) || 0;
  if (pfBytes > 0) {
    entries.push({ name: 'pagefile.sys', path: pf.path || 'C:\\pagefile.sys', bytes: pfBytes });
  }
  return entries;
}

async function getFixedDrives(): Promise<string[]> {
  const script = `
    $drives = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | ForEach-Object { $_.DeviceID })
    @($drives) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 8000 });
  const parsed = parsePsJson<string[] | string | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const valid = arr
    .map((d) => (typeof d === 'string' ? d.trim() : ''))
    .filter((d) => /^[A-Z]:$/i.test(d))
    .map((d) => `${d.toUpperCase()}\\`);
  return valid.length > 0 ? valid : ['C:\\'];
}

async function getTopFoldersAllDrives(): Promise<TopFolderEntry[]> {
  const minBytes = 100 * 1024 * 1024; // 100 MB
  const drives = await getFixedDrives();

  const targets: Array<{ drive: string; fullPath: string }> = [];
  for (const root of drives) {
    const driveLabel = root.slice(0, 2).toUpperCase();
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const e of entries) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      const fullPath = path.join(root, e.name);
      try {
        const lstat = fs.lstatSync(fullPath);
        if (lstat.isSymbolicLink()) continue;
        // Skip known reparse points / inaccessible system pseudo dirs
        if (/^(System Volume Information|\$Recycle\.Bin|Documents and Settings|Recovery|Config\.Msi)$/i.test(e.name)) {
          continue;
        }
        targets.push({ drive: driveLabel, fullPath });
      } catch {}
    }
  }

  const results: TopFolderEntry[] = [];
  const limit = 4;
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, targets.length) }, async () => {
    while (idx < targets.length) {
      const target = targets[idx++];
      const { bytes } = await getFolderSizeRobocopy(target.fullPath, 8000);
      if (bytes >= minBytes) {
        results.push({
          drive: target.drive,
          name: path.basename(target.fullPath),
          path: target.fullPath,
          bytes,
        });
      }
    }
  });
  await Promise.all(workers);

  results.sort((a, b) => b.bytes - a.bytes);
  return results;
}

export async function scanCleanerCategories(): Promise<CleanerScanReport> {
  const defs = buildCategoryDefs();

  const [categories, topFolders, systemFiles, wuActiveWarning] = await Promise.all([
    Promise.all(
      defs.map(async (def): Promise<CleanerCategoryResult> => {
        if (def.id === 'recycle-bin') {
          const rb = await getRecycleBinStats();
          return {
            id: def.id,
            name: def.name,
            description: def.description,
            bytes: Number(rb.bytes) || 0,
            items: Number(rb.items) || 0,
            requiresAdmin: def.requiresAdmin,
            safety: def.safety,
          };
        }

        const paths = def.getPaths();
        let totalBytes = 0;
        let totalItems = 0;
        for (const spec of paths) {
          if (!spec.p || !fs.existsSync(spec.p)) continue;
          if (spec.f === '*') {
            const s = await getFolderSizeRobocopy(spec.p, 6000);
            totalBytes += s.bytes;
            totalItems += s.items;
          } else {
            const s = getWildcardSizeSync(spec.p, spec.f);
            totalBytes += s.bytes;
            totalItems += s.items;
          }
        }
        return {
          id: def.id,
          name: def.name,
          description: def.description,
          bytes: Math.round(totalBytes),
          items: totalItems,
          requiresAdmin: def.requiresAdmin,
          safety: def.safety,
        };
      })
    ),
    getTopFoldersAllDrives(),
    getSystemFilesInfo(),
    Promise.resolve(checkWuActiveWarning()),
  ]);

  return {
    categories,
    topFolders,
    systemFiles,
    wuActiveWarning,
  };
}

const CLEANER_PS_HELPERS = `
function Clear-FolderSafe([string]$p, [string]$filter = '*') {
  if (-not (Test-Path -LiteralPath $p)) { return @{ bytes = 0; items = 0 } }
  $freed = 0.0; $deleted = 0
  try {
    Get-ChildItem -LiteralPath $p -Recurse -Force -File -Filter $filter -ErrorAction SilentlyContinue | ForEach-Object {
      $len = $_.Length
      try {
        Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop
        $freed += $len
        $deleted++
      } catch {}
    }
    if ($filter -eq '*') {
      Get-ChildItem -LiteralPath $p -Recurse -Force -Directory -ErrorAction SilentlyContinue |
        Sort-Object { $_.FullName.Length } -Descending | ForEach-Object {
          try {
            if ((Get-ChildItem -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue | Measure-Object).Count -eq 0) {
              Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
            }
          } catch {}
        }
    }
  } catch {}
  return @{ bytes = $freed; items = $deleted }
}
`;

export async function cleanSelectedCategories(ids: string[]): Promise<CleanExecutionResult> {
  const defs = buildCategoryDefs();
  const defMap = new Map(defs.map((d) => [d.id, d]));
  const safeIds = ids.filter((id) => defMap.has(id));
  if (safeIds.length === 0) return { freedBytes: 0, categories: [] };

  const idEntries = safeIds.map((id) => {
    const def = defMap.get(id)!;
    const paths = def.getPaths().map((sp) => ({ p: sp.p, f: sp.f }));
    return { id: def.id, name: def.name, paths };
  });

  const payload = JSON.stringify(idEntries).replace(/'/g, "''");

  const script = `
    ${CLEANER_PS_HELPERS}
    $targets = @('${payload}' | ConvertFrom-Json)
    $totalFreed = 0.0
    $catResults = @()
    foreach ($t in $targets) {
      if ($t.id -eq 'recycle-bin') {
        $before = 0.0; $cnt = 0
        try {
          $shell = New-Object -ComObject Shell.Application
          $rb = $shell.NameSpace(0x0A)
          if ($rb) {
            foreach ($item in $rb.Items()) { $cnt++; $before += [double]$item.Size }
          }
          Clear-RecycleBin -Force -ErrorAction SilentlyContinue
        } catch {}
        $totalFreed += $before
        $catResults += [PSCustomObject]@{ id=$t.id; name=$t.name; freedBytes=[math]::Round($before); deletedItems=$cnt }
        continue
      }
      $f = 0.0; $d = 0
      foreach ($entry in @($t.paths)) {
        if (-not $entry.p) { continue }
        $r = Clear-FolderSafe $entry.p $entry.f
        $f += $r.bytes; $d += $r.items
      }
      $totalFreed += $f
      $catResults += [PSCustomObject]@{ id=$t.id; name=$t.name; freedBytes=[math]::Round($f); deletedItems=$d }
    }
    [PSCustomObject]@{ freedBytes = [math]::Round($totalFreed); categories = @($catResults) } | ConvertTo-Json -Depth 4 -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 120000 });
  const parsed = parsePsJson<CleanExecutionResult | null>(res.stdout, { freedBytes: 0, categories: [] });
  if (!parsed) return { freedBytes: 0, categories: [] };
  return {
    freedBytes: Number(parsed.freedBytes) || 0,
    categories: Array.isArray(parsed.categories)
      ? parsed.categories
      : parsed.categories
        ? [parsed.categories]
        : [],
  };
}

export type LargeFileCategory = 'junk' | 'installer' | 'media' | 'game' | 'other';

export interface LargeFileEntry {
  name: string;
  path: string;
  sizeBytes: number;
  drive: string;
  modifiedAt: string;
  category: LargeFileCategory;
  gameName?: string;
}

const JUNK_EXTS = new Set(['.tmp', '.log', '.dmp', '.bak', '.old', '.chk', '.etl']);
const GAME_EXTS = new Set(['.rpf', '.pak', '.vpk', '.bik', '.bk2', '.forge', '.ba2', '.ucas', '.utoc']);
const INSTALLER_EXTS = new Set(['.iso', '.msi', '.msix', '.zip', '.rar', '.7z', '.tar', '.gz']);
const MEDIA_EXTS = new Set(['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.wav', '.flac']);

const GAME_ROOT_MARKERS = [
  '\\steamapps\\common\\',
  '\\epic games\\',
  '\\riot games\\',
  '\\ea games\\',
  '\\rockstar games\\',
  '\\xboxgames\\',
  '\\gog games\\',
  '\\ubisoft\\',
];

export function classifyLargeFile(filePath: string): {
  category: LargeFileCategory;
  gameName?: string;
} {
  const lower = (filePath || '').toLowerCase();
  const ext = path.extname(lower);

  if (
    lower.includes('\\temp\\') ||
    lower.includes('\\crashdumps\\') ||
    lower.includes('\\cache\\') ||
    lower.includes('\\logs\\') ||
    JUNK_EXTS.has(ext)
  ) {
    return { category: 'junk' };
  }

  for (const marker of GAME_ROOT_MARKERS) {
    const idx = lower.indexOf(marker);
    if (idx !== -1) {
      const rest = filePath.slice(idx + marker.length);
      const firstSeg = rest.split(/[\\/]/)[0]?.trim();
      return {
        category: 'game',
        gameName: firstSeg || undefined,
      };
    }
  }

  if (GAME_EXTS.has(ext)) {
    const parts = filePath.split(/[\\/]/).filter(Boolean);
    const parent = parts.length >= 2 ? parts[parts.length - 2] : undefined;
    const grandParent = parts.length >= 3 ? parts[parts.length - 3] : undefined;
    const genericFolders = new Set([
      'x64', 'x86', 'win64', 'win32', 'paks', 'content', 'movies', 'data',
      'audio', 'levels', 'update', 'dlcpacks', 'bin', 'binaries', 'pc', 'game',
    ]);
    let inferred: string | undefined;
    if (parent && !genericFolders.has(parent.toLowerCase())) {
      inferred = parent;
    } else if (grandParent && !genericFolders.has(grandParent.toLowerCase())) {
      inferred = grandParent;
    } else if (parts.length >= 4 && !genericFolders.has(parts[parts.length - 4].toLowerCase())) {
      inferred = parts[parts.length - 4];
    }
    return { category: 'game', gameName: inferred };
  }

  if (INSTALLER_EXTS.has(ext) || (ext === '.exe' && lower.includes('\\downloads\\'))) {
    return { category: 'installer' };
  }

  if (MEDIA_EXTS.has(ext)) {
    return { category: 'media' };
  }

  return { category: 'other' };
}

export async function scanLargeFiles(minSizeMb = 100): Promise<LargeFileEntry[]> {
  const minBytes = Math.max(10, Math.round(minSizeMb)) * 1024 * 1024;
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $minBytes = [int64]${minBytes}
    $roots = New-Object System.Collections.Generic.List[string]
    foreach ($p in @(
      [Environment]::GetFolderPath('Desktop'),
      [Environment]::GetFolderPath('MyDocuments'),
      [Environment]::GetFolderPath('MyVideos'),
      [Environment]::GetFolderPath('MyPictures'),
      [Environment]::GetFolderPath('MyMusic'),
      (Join-Path $env:USERPROFILE 'Downloads'),
      $env:TEMP,
      (Join-Path $env:LOCALAPPDATA 'CrashDumps')
    )) {
      if ($p -and (Test-Path -LiteralPath $p) -and -not $roots.Contains($p)) { $roots.Add($p) }
    }

    # Include any custom top-level folders in USERPROFILE
    if (Test-Path -LiteralPath $env:USERPROFILE) {
      Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notin @('AppData','Contacts','Favorites','Links','Saved Games','Searches','3D Objects','OneDrive') } |
        ForEach-Object {
          if (-not $roots.Contains($_.FullName)) { $roots.Add($_.FullName) }
        }
    }

    # Include non-system top-level folders on all fixed drives
    $skipRootDirs = @('Windows','Program Files','Program Files (x86)','ProgramData','$Recycle.Bin','System Volume Information','Recovery','PerfLogs','Config.Msi')
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' -ErrorAction SilentlyContinue | ForEach-Object {
      $d = "$($_.DeviceID)\\"
      if (Test-Path -LiteralPath $d) {
        Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue |
          Where-Object { $_.Length -ge $minBytes } |
          ForEach-Object {
            # handled below
          }
        Get-ChildItem -LiteralPath $d -Directory -ErrorAction SilentlyContinue |
          Where-Object { $skipRootDirs -notcontains $_.Name -and $_.Name -notmatch '^\\.' } |
          ForEach-Object {
            if (-not $roots.Contains($_.FullName)) { $roots.Add($_.FullName) }
          }
      }
    }

    $skipRe = '\\\\Windows(\\\\|$)|\\\\WindowsApps(\\\\|$)|\\\\node_modules(\\\\|$)|\\\\\\.git(\\\\|$)|\\\\\\$Recycle\\.Bin(\\\\|$)|\\\\System Volume Information(\\\\|$)'
    $seen = @{}
    $found = @()

    # Check root-level files directly
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' -ErrorAction SilentlyContinue | ForEach-Object {
      $d = "$($_.DeviceID)\\"
      Get-ChildItem -LiteralPath $d -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -ge $minBytes -and $_.Name -notmatch '^(pagefile|swapfile|hiberfil)\\.sys$' } |
        ForEach-Object {
          $k = $_.FullName.ToLower()
          if (-not $seen.ContainsKey($k)) {
            $seen[$k] = $true
            $found += [PSCustomObject]@{
              name = $_.Name
              path = $_.FullName
              sizeBytes = [int64]$_.Length
              drive = $_.FullName.Substring(0, 2).ToUpper()
              modifiedAt = $_.LastWriteTime.ToString('o')
            }
          }
        }
    }

    foreach ($r in $roots) {
      Get-ChildItem -LiteralPath $r -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -ge $minBytes -and $_.FullName -notmatch $skipRe } |
        ForEach-Object {
          $k = $_.FullName.ToLower()
          if (-not $seen.ContainsKey($k)) {
            $seen[$k] = $true
            $found += [PSCustomObject]@{
              name = $_.Name
              path = $_.FullName
              sizeBytes = [int64]$_.Length
              drive = if ($_.FullName.Length -ge 2) { $_.FullName.Substring(0, 2).ToUpper() } else { 'C:' }
              modifiedAt = $_.LastWriteTime.ToString('o')
            }
          }
        }
    }

    @($found | Sort-Object sizeBytes -Descending | Select-Object -First 100) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 35000 });
  const parsed = parsePsJson<Array<Omit<LargeFileEntry, 'category' | 'gameName'>> | Omit<LargeFileEntry, 'category' | 'gameName'> | null>(res.stdout, []);
  const rawList = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return rawList.map((entry) => {
    const info = classifyLargeFile(entry.path || '');
    return {
      ...entry,
      category: info.category,
      ...(info.gameName ? { gameName: info.gameName } : {}),
    };
  });
}

export interface TreemapNode {
  name: string;
  path: string;
  bytes: number;
  isFileGroup?: boolean;
}

export async function scanTreemapFolder(rootPath: string): Promise<TreemapNode[]> {
  const cleanRoot = (rootPath || '').trim();
  if (!cleanRoot || !fs.existsSync(cleanRoot)) return [];

  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(cleanRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const skipDirs = new Set([
    'system volume information',
    '$recycle.bin',
    'documents and settings',
    'recovery',
    'config.msi',
  ]);

  const dirs: string[] = [];
  let directFileBytes = 0;

  for (const e of entries) {
    if (e.isSymbolicLink()) continue;
    const full = path.join(cleanRoot, e.name);
    if (e.isDirectory()) {
      if (skipDirs.has(e.name.toLowerCase())) continue;
      try {
        if (fs.lstatSync(full).isSymbolicLink()) continue;
        dirs.push(full);
      } catch {}
    } else if (e.isFile()) {
      try {
        directFileBytes += fs.statSync(full).size;
      } catch {}
    }
  }

  const nodes: TreemapNode[] = [];
  let idx = 0;
  const workerCount = Math.min(4, dirs.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (idx < dirs.length) {
      const target = dirs[idx++];
      const { bytes } = await getFolderSizeRobocopy(target, 6000);
      if (bytes > 0) {
        nodes.push({
          name: path.basename(target),
          path: target,
          bytes,
        });
      }
    }
  });
  await Promise.all(workers);

  if (directFileBytes > 1024 * 1024) {
    nodes.push({
      name: 'Doğrudan Dosyalar',
      path: cleanRoot,
      bytes: directFileBytes,
      isFileGroup: true,
    });
  }

  nodes.sort((a, b) => b.bytes - a.bytes);
  return nodes.slice(0, 18);
}
