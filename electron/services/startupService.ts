import { escapePsString, extractExePath, parsePsJson, runPowerShell } from './psRunner';

const FRIENDLY_STARTUP_NAMES: Record<string, string> = {
  LGHUB: 'Logitech G HUB',
  SecurityHealth: 'Windows Güvenliği',
  RtkAudUService: 'Realtek Audio Service',
  SunJavaUpdateSched: 'Java Update Scheduler',
  CloudflareWARP: 'Cloudflare WARP',
  SteelSeriesGG: 'SteelSeries GG',
  WirelessBattery: 'Wireless Battery',
  Discord: 'Discord',
  Steam: 'Steam',
  'Battle.net': 'Battle.net',
};

function normalizeStartupName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  if (/^MicrosoftEdgeAutoLaunch_/i.test(trimmed)) {
    return 'Microsoft Edge';
  }
  const electronMatch = trimmed.match(/^electron\.app\.(.+)$/i);
  if (electronMatch && electronMatch[1]) {
    return electronMatch[1].trim();
  }
  if (FRIENDLY_STARTUP_NAMES[trimmed]) {
    return FRIENDLY_STARTUP_NAMES[trimmed];
  }
  const lower = trimmed.toLowerCase();
  for (const [key, friendly] of Object.entries(FRIENDLY_STARTUP_NAMES)) {
    if (key.toLowerCase() === lower) {
      return friendly;
    }
  }
  return trimmed.replace(/_[0-9A-Fa-f]{10,}$/, '').trim() || trimmed;
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  exePath: string;
  location: 'HKCU' | 'HKLM' | 'HKLM32' | 'FolderUser' | 'FolderCommon';
  locationLabel: string;
  enabled: boolean;
  registryName?: string;
}

export async function getStartupItems(): Promise<StartupItem[]> {
  const script = `
    function Is-StartupEnabled([string]$approvedPath, [string]$name) {
      try {
        $val = (Get-ItemProperty -LiteralPath $approvedPath -Name $name -ErrorAction Stop).$name
        if ($val -is [byte[]] -and $val.Length -ge 1) {
          return ($val[0] -eq 2 -or $val[0] -eq 6)
        }
      } catch {}
      return $true
    }

    $items = @()
    $regSources = @(
      @{ loc='HKCU'; label='Kullanıcı Kayıt Defteri'; path='HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run'; approved='HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' },
      @{ loc='HKLM'; label='Sistem Kayıt Defteri (x64)'; path='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run'; approved='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' },
      @{ loc='HKLM32'; label='Sistem Kayıt Defteri (x86)'; path='HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; approved='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32' }
    )

    foreach ($src in $regSources) {
      if (-not (Test-Path -LiteralPath $src.path)) { continue }
      $props = Get-ItemProperty -LiteralPath $src.path -ErrorAction SilentlyContinue
      if (-not $props) { continue }
      foreach ($p in $props.PSObject.Properties) {
        if ($p.Name -in @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')) { continue }
        $en = Is-StartupEnabled $src.approved $p.Name
        $items += [PSCustomObject]@{
          id = "$($src.loc)::$($p.Name)"
          name = $p.Name
          command = [string]$p.Value
          location = $src.loc
          locationLabel = $src.label
          enabled = [bool]$en
          registryName = $p.Name
        }
      }
    }

    $folders = @(
      @{ loc='FolderUser'; label='Başlangıç Klasörü (Kullanıcı)'; path=[Environment]::GetFolderPath('Startup'); approved='HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder' },
      @{ loc='FolderCommon'; label='Başlangıç Klasörü (Tüm Kullanıcılar)'; path=[Environment]::GetFolderPath('CommonStartup'); approved='HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder' }
    )

    foreach ($f in $folders) {
      if (-not $f.path -or -not (Test-Path -LiteralPath $f.path)) { continue }
      Get-ChildItem -LiteralPath $f.path -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
        $en = Is-StartupEnabled $f.approved $_.Name
        $items += [PSCustomObject]@{
          id = "$($f.loc)::$($_.Name)"
          name = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
          command = $_.FullName
          location = $f.loc
          locationLabel = $f.label
          enabled = [bool]$en
          registryName = $_.Name
        }
      }
    }

    @($items) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 15000 });
  const parsed = parsePsJson<Array<Omit<StartupItem, 'exePath'>> | Omit<StartupItem, 'exePath'> | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return arr.map((it) => {
    const rawName = it.registryName || it.name || '';
    return {
      ...it,
      name: normalizeStartupName(it.name || rawName),
      registryName: rawName,
      exePath: extractExePath(it.command || ''),
    };
  });
}

export async function toggleStartupItem(item: StartupItem, enabled: boolean): Promise<{ success: boolean; error?: string }> {
  const approvedMap: Record<StartupItem['location'], string> = {
    HKCU: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
    HKLM: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
    HKLM32: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32',
    FolderUser: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
    FolderCommon: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder',
  };

  const approvedPath = approvedMap[item.location];
  const regName = item.registryName || item.name;
  const firstByte = enabled ? 2 : 3;

  const script = `
    $p = '${escapePsString(approvedPath)}'
    if (-not (Test-Path -LiteralPath $p)) { New-Item -Path $p -Force | Out-Null }
    $bytes = [byte[]](${firstByte},0,0,0,0,0,0,0,0,0,0,0)
    Set-ItemProperty -LiteralPath $p -Name '${escapePsString(regName)}' -Value $bytes -Type Binary -ErrorAction Stop
    Write-Output 'OK'
  `;

  const res = await runPowerShell(script, { timeoutMs: 10000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true };
  }
  return { success: false, error: res.stderr.trim() || 'Yetki hatası (HKLM öğeleri için Yönetici olarak çalıştırın).' };
}
