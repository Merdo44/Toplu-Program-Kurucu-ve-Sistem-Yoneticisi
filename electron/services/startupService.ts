import fs from 'fs';
import path from 'path';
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

function normalizeStartupName(rawName: string, exePath = ''): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  if (/^MicrosoftEdgeAutoLaunch_/i.test(trimmed)) {
    return 'Microsoft Edge';
  }
  if (/^Autorun for /i.test(trimmed) && /powertoys/i.test(exePath)) {
    return 'Microsoft PowerToys';
  }
  if (/^OneDrive Startup Task/i.test(trimmed)) {
    return 'Microsoft OneDrive';
  }
  const sessionAgentMatch = trimmed.match(/^Session agent for (.+)$/i);
  if (sessionAgentMatch && sessionAgentMatch[1]) {
    return sessionAgentMatch[1].trim();
  }
  if (/^Intelligent StandbyList Cleaner/i.test(trimmed)) {
    return 'ISLC (Standby List Cleaner)';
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

const UPDATER_MAINTENANCE_RE =
  /bravesoftware update|braveupdate|googleupdate|edgeupdate|java update scheduler|jusched\.exe|office automatic updates|office feature updates|office background push|office startup maintenance|office actions server|officec2rclient|sdxhelper|opushutil|autoupdater|rocketleaguewatcher|\bwscript\.exe\b/i;

function isUpdaterItem(name: string, command: string): boolean {
  return UPDATER_MAINTENANCE_RE.test(`${name} ${command}`);
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  exePath: string;
  location: 'HKCU' | 'HKLM' | 'HKLM32' | 'FolderUser' | 'FolderCommon' | 'UWP' | 'Task';
  locationLabel: string;
  enabled: boolean;
  registryName?: string;
  registryPath?: string;
  taskPath?: string;
  isUpdaterOrMaintenance?: boolean;
}

const FRIENDLY_UWP_NAMES: Record<string, string> = {
  'Microsoft.YourPhone': 'Telefon Bağlantısı (Phone Link)',
  'SpotifyAB.SpotifyMusic': 'Spotify',
  MSTeams: 'Microsoft Teams',
  '5319275A.WhatsAppDesktop': 'WhatsApp',
  WhatsApp: 'WhatsApp',
  Copilot: 'Copilot',
  'Microsoft.Copilot': 'Copilot',
  'Microsoft.WindowsTerminal': 'Windows Terminal',
  'Microsoft.GamingApp': 'Xbox',
  'Microsoft.CommandPalette': 'Command Palette',
  'Microsoft.6365217CE6EB4': 'Microsoft Defender',
  'MicrosoftWindows.CrossDevice': 'Cihazlar Arası Deneyim (Cross Device)',
  'LocalSend.App': 'LocalSend',
  'AppUp.IntelArcSoftware': 'Intel Arc Software',
  'SAMSUNGELECTRONICSCoLtd.SamsungNotes': 'Samsung Notes',
};

function normalizeUwpName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';
  if (FRIENDLY_UWP_NAMES[trimmed]) return FRIENDLY_UWP_NAMES[trimmed];
  const lower = trimmed.toLowerCase();
  for (const [key, friendly] of Object.entries(FRIENDLY_UWP_NAMES)) {
    if (key.toLowerCase() === lower || lower.startsWith(`${key.toLowerCase()}_`)) {
      return friendly;
    }
  }
  const stripped = trimmed
    .replace(/_[0-9a-z]{13}$/i, '')
    .replace(/^MicrosoftWindows\./i, '')
    .replace(/^Microsoft\./i, '')
    .replace(/^[0-9A-Fa-f]{6,}\./, '')
    .replace(/^[A-Za-z0-9]+(AB|CoLtd|Corp|Inc|LLC)\./i, '')
    .replace(/^AppUp\./i, '')
    .trim();
  return stripped || trimmed;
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

    # Layer 4: UWP / Microsoft Store StartupTasks
    $uwpBase = 'HKCU:\\SOFTWARE\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData'
    if (Test-Path -LiteralPath $uwpBase) {
      $appxMap = @{}
      Get-AppxPackage -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.PackageFamilyName) {
          $appxMap[$_.PackageFamilyName] = @{
            Name = [string]$_.Name
            InstallLocation = [string]$_.InstallLocation
          }
        }
      }

      Get-ChildItem -LiteralPath $uwpBase -ErrorAction SilentlyContinue | ForEach-Object {
        $pkgFamily = $_.PSChildName
        $pkgDir = $_.PSPath
        Get-ChildItem -LiteralPath $pkgDir -ErrorAction SilentlyContinue | ForEach-Object {
          $subKey = $_.PSChildName
          $props = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue
          if ($null -eq $props -or $null -eq $props.State) { return }
          $stateVal = 0
          try { $stateVal = [int]$props.State } catch { return }
          $appInfo = $appxMap[$pkgFamily]
          $displayName = if ($appInfo -and $appInfo.Name) { $appInfo.Name } else { $pkgFamily }
          $installLoc = if ($appInfo -and $appInfo.InstallLocation) { $appInfo.InstallLocation } else { '' }
          $exeGuess = ''
          if ($installLoc -and (Test-Path -LiteralPath $installLoc)) {
            try {
              $manifestPath = Join-Path $installLoc 'AppxManifest.xml'
              if (Test-Path -LiteralPath $manifestPath) {
                [xml]$xml = Get-Content -LiteralPath $manifestPath -Raw -ErrorAction Stop
                $logoRel = ''
                if ($xml.Package.Applications.Application) {
                  $appNode = @($xml.Package.Applications.Application)[0]
                  if ($appNode.VisualElements -and $appNode.VisualElements.Square44x44Logo) {
                    $logoRel = [string]$appNode.VisualElements.Square44x44Logo
                  } elseif ($appNode.VisualElements -and $appNode.VisualElements.Square150x150Logo) {
                    $logoRel = [string]$appNode.VisualElements.Square150x150Logo
                  }
                }
                if (-not $logoRel -and $xml.Package.Properties.Logo) {
                  $logoRel = [string]$xml.Package.Properties.Logo
                }
                if ($logoRel) {
                  $fullBase = Join-Path $installLoc ($logoRel -replace '/', '\\')
                  $dirPart = Split-Path -Path $fullBase -Parent
                  $stemPart = [System.IO.Path]::GetFileNameWithoutExtension($fullBase)
                  $candidates = @(
                    $fullBase,
                    (Join-Path $dirPart "$stemPart.targetsize-48.png"),
                    (Join-Path $dirPart "$stemPart.targetsize-32.png"),
                    (Join-Path $dirPart "$stemPart.scale-200.png"),
                    (Join-Path $dirPart "$stemPart.scale-100.png"),
                    (Join-Path $dirPart "$stemPart.scale-125.png"),
                    (Join-Path $dirPart "$stemPart.scale-150.png")
                  )
                  foreach ($c in $candidates) {
                    if ($c -and (Test-Path -LiteralPath $c)) {
                      $exeGuess = $c
                      break
                    }
                  }
                  if (-not $exeGuess -and (Test-Path -LiteralPath $dirPart)) {
                    $anyPng = Get-ChildItem -LiteralPath $dirPart -Filter "$stemPart*.png" -File -ErrorAction SilentlyContinue | Select-Object -First 1
                    if ($anyPng) { $exeGuess = $anyPng.FullName }
                  }
                }
              }
            } catch {}

            if (-not $exeGuess) {
              $exeFile = Get-ChildItem -LiteralPath $installLoc -Filter '*.exe' -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -notmatch '^(createdump|crashpad_handler|elevate-shim|unins|update)' } |
                Sort-Object Length -Descending |
                Select-Object -First 1
              if ($exeFile) { $exeGuess = $exeFile.FullName }
            }
          }
          $regPath = "$uwpBase\\$pkgFamily\\$subKey"
          $items += [PSCustomObject]@{
            id = "UWP::$pkgFamily::$subKey"
            name = $displayName
            command = if ($exeGuess) { $exeGuess } elseif ($installLoc) { $installLoc } else { $pkgFamily }
            location = 'UWP'
            locationLabel = 'Microsoft Store (UWP)'
            enabled = [bool]($stateVal -eq 2)
            registryName = $subKey
            registryPath = $regPath
          }
        }
      }
    }

    # Layer 5: Logon Scheduled Tasks
    Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object {
      $_.TaskPath -notlike '\\Microsoft\\Windows\\*' -and ($_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' })
    } | ForEach-Object {
      $firstAction = $_.Actions | Select-Object -First 1
      $execCmd = if ($firstAction -and $firstAction.Execute) { [string]$firstAction.Execute } else { '' }
      $items += [PSCustomObject]@{
        id = "Task::$($_.TaskPath)$($_.TaskName)"
        name = [string]$_.TaskName
        command = $execCmd
        location = 'Task'
        locationLabel = 'Zamanlanmış Görev (Oturum)'
        enabled = [bool]($_.State -ne 'Disabled')
        registryName = [string]$_.TaskName
        taskPath = [string]$_.TaskPath
      }
    }

    @($items) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 25000 });
  const parsed = parsePsJson<Array<Omit<StartupItem, 'exePath'>> | Omit<StartupItem, 'exePath'> | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const seen = new Set<string>();
  const out: StartupItem[] = [];

  for (const it of arr) {
    const rawName = it.registryName || it.name || '';
    const rawCmd = it.command || '';
    let safeExe =
      it.location === 'UWP'
        ? /\.(png|ico|exe)$/i.test(rawCmd)
          ? rawCmd
          : ''
        : extractExePath(rawCmd);
    // Prefer main ProcessLasso.exe icon when bitsumsessionagent.exe is registered as logon task
    if (safeExe && /bitsumsessionagent\.exe$/i.test(safeExe)) {
      const siblingMain = path.join(path.dirname(safeExe), 'ProcessLasso.exe');
      if (fs.existsSync(siblingMain)) {
        safeExe = siblingMain;
      }
    }
    const displayName =
      it.location === 'UWP'
        ? normalizeUwpName(it.name || rawName)
        : normalizeStartupName(it.name || rawName, safeExe);
    const dedupKey = `${displayName.toLowerCase()}::${it.location}`;
    if (!displayName || seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push({
      ...it,
      name: displayName,
      registryName: rawName,
      exePath: safeExe,
      isUpdaterOrMaintenance: isUpdaterItem(displayName, rawCmd),
    });
  }

  return out;
}

export async function toggleStartupItem(item: StartupItem, enabled: boolean): Promise<{ success: boolean; error?: string }> {
  if (item.location === 'UWP') {
    if (!item.registryPath) {
      return { success: false, error: 'UWP kayıt defteri yolu bulunamadı.' };
    }
    const uwpState = enabled ? 2 : 1;
    const script = `
      Set-ItemProperty -LiteralPath '${escapePsString(item.registryPath)}' -Name 'State' -Value ${uwpState} -Type DWord -ErrorAction Stop
      Write-Output 'OK'
    `;
    const res = await runPowerShell(script, { timeoutMs: 10000 });
    if (res.code === 0 && res.stdout.includes('OK')) {
      return { success: true };
    }
    return { success: false, error: res.stderr.trim() || 'UWP başlangıç durumu güncellenemedi.' };
  }

  if (item.location === 'Task') {
    const taskName = item.registryName || item.name;
    const taskPath = item.taskPath || '\\';
    const cmdlet = enabled ? 'Enable-ScheduledTask' : 'Disable-ScheduledTask';
    const script = `
      ${cmdlet} -TaskName '${escapePsString(taskName)}' -TaskPath '${escapePsString(taskPath)}' -ErrorAction Stop | Out-Null
      Write-Output 'OK'
    `;
    const res = await runPowerShell(script, { timeoutMs: 12000 });
    if (res.code === 0 && res.stdout.includes('OK')) {
      return { success: true };
    }
    return { success: false, error: res.stderr.trim() || 'Zamanlanmış görev güncellenemedi (Yönetici yetkisi gerekebilir).' };
  }

  const approvedMap: Record<Exclude<StartupItem['location'], 'UWP' | 'Task'>, string> = {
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
