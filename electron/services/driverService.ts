import { shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface DriverEntry {
  deviceName: string;
  deviceClass: string;
  manufacturer: string;
  driverProvider: string;
  driverVersion: string;
  driverDate: string;
  infName: string;
  isSigned: boolean;
}

export interface BiosHealthInfo {
  vendor: string;
  version: string;
  releaseDate: string;
  ageYears: number;
  isOutdated: boolean;
}

export interface ErrorDeviceEntry {
  deviceName: string;
  deviceClass: string;
  status: string;
  errorCode: number;
  instanceId: string;
}

export interface PendingDriverUpdate {
  id: string;
  title: string;
  description: string;
  sizeBytes: number;
}

export interface DriverHealthAndUpdates {
  checkedAt: string;
  bios: BiosHealthInfo;
  problemDevices: ErrorDeviceEntry[];
  pendingUpdates: PendingDriverUpdate[];
}

export interface DriverInstallResult {
  success: boolean;
  installedCount: number;
  rebootRequired: boolean;
  message: string;
}

export async function getSystemDrivers(): Promise<DriverEntry[]> {
  const script = `
    $drivers = Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue |
      Where-Object { $_.DeviceName -and $_.DriverVersion } |
      Select-Object @{n='deviceName';e={[string]$_.DeviceName}},
                    @{n='deviceClass';e={if ($_.DeviceClass) {[string]$_.DeviceClass} else {'OTHER'}}},
                    @{n='manufacturer';e={[string]$_.Manufacturer}},
                    @{n='driverProvider';e={[string]$_.DriverProviderName}},
                    @{n='driverVersion';e={[string]$_.DriverVersion}},
                    @{n='driverDate';e={if ($_.DriverDate) {$_.DriverDate.ToString('yyyy-MM-dd')} else {''}}},
                    @{n='infName';e={[string]$_.InfName}},
                    @{n='isSigned';e={[bool]$_.IsSigned}} |
      Sort-Object deviceClass, deviceName
    @($drivers) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 30000 });
  const parsed = parsePsJson<DriverEntry[] | DriverEntry | null>(res.stdout, []);
  return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
}

export async function getDriverHealthAndUpdates(): Promise<DriverHealthAndUpdates> {
  const script = `
    # BIOS info
    $biosObj = [PSCustomObject]@{ vendor = ''; version = ''; releaseDate = ''; ageYears = 0; isOutdated = $false }
    try {
      $b = Get-CimInstance Win32_BIOS -ErrorAction Stop | Select-Object -First 1
      if ($b) {
        $vendor = if ($b.Manufacturer) { [string]$b.Manufacturer } else { '' }
        $ver = [string]$b.SMBIOSBIOSVersion
        if (-not $ver) { $ver = [string]$b.Version }
        $rd = ''
        $ageYears = 0
        $outdated = $false
        if ($b.ReleaseDate) {
          $dt = [datetime]$b.ReleaseDate
          $rd = $dt.ToString('yyyy-MM-dd')
          $ageDays = [math]::Max(0, ((Get-Date) - $dt).TotalDays)
          $ageYears = [math]::Round($ageDays / 365.25, 1)
          $outdated = ($ageDays -gt 730)
        }
        $biosObj = [PSCustomObject]@{ vendor = $vendor; version = $ver; releaseDate = $rd; ageYears = $ageYears; isOutdated = [bool]$outdated }
      }
    } catch {}

    # Error PnP devices
    $errDevs = @()
    try {
      $rawErr = Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue |
        Where-Object { $_.ConfigManagerErrorCode -and $_.ConfigManagerErrorCode -ne 0 } |
        Select-Object @{n='deviceName';e={[string]$_.Name}},
                      @{n='deviceClass';e={if ($_.PNPClass) {[string]$_.PNPClass} else {'OTHER'}}},
                      @{n='status';e={if ($_.Status) {[string]$_.Status} else {'Error'}}},
                      @{n='errorCode';e={[int]$_.ConfigManagerErrorCode}},
                      @{n='instanceId';e={[string]$_.PNPDeviceID}}
      $errDevs = @($rawErr)
    } catch {}

    # Pending Windows Update driver updates
    $pending = @()
    try {
      $session = New-Object -ComObject Microsoft.Update.Session
      $searcher = $session.CreateUpdateSearcher()
      $result = $searcher.Search("IsInstalled=0 and Type='Driver'")
      foreach ($u in $result.Updates) {
        $pending += [PSCustomObject]@{
          id = [string]$u.Identity.UpdateID
          title = [string]$u.Title
          description = [string]$u.Description
          sizeBytes = [int64]$u.MaxDownloadSize
        }
      }
    } catch {}

    [PSCustomObject]@{
      bios = $biosObj
      problemDevices = @($errDevs)
      pendingUpdates = @($pending)
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  const fallback: DriverHealthAndUpdates = {
    checkedAt: new Date().toISOString(),
    bios: { vendor: '', version: '', releaseDate: '', ageYears: 0, isOutdated: false },
    problemDevices: [],
    pendingUpdates: [],
  };

  const res = await runPowerShell(script, { timeoutMs: 60000 });
  const parsed = parsePsJson<Partial<DriverHealthAndUpdates> | null>(res.stdout, fallback);
  if (!parsed) return fallback;

  return {
    checkedAt: new Date().toISOString(),
    bios: parsed.bios ?? fallback.bios,
    problemDevices: Array.isArray(parsed.problemDevices)
      ? parsed.problemDevices
      : parsed.problemDevices
        ? [parsed.problemDevices]
        : [],
    pendingUpdates: Array.isArray(parsed.pendingUpdates)
      ? parsed.pendingUpdates
      : parsed.pendingUpdates
        ? [parsed.pendingUpdates]
        : [],
  };
}

export async function installDriverUpdates(
  updateIds: string[],
  onLog: (line: string) => void
): Promise<DriverInstallResult> {
  if (!Array.isArray(updateIds) || updateIds.length === 0) {
    return {
      success: false,
      installedCount: 0,
      rebootRequired: false,
      message: 'Kurulacak sürücü güncellemesi seçilmedi.',
    };
  }

  const safeIds = updateIds
    .filter((id) => typeof id === 'string' && id.trim().length > 0 && id.length <= 128)
    .map((id) => `'${escapePsString(id.trim())}'`);

  if (safeIds.length === 0) {
    return {
      success: false,
      installedCount: 0,
      rebootRequired: false,
      message: 'Geçerli güncelleme kimliği bulunamadı.',
    };
  }

  onLog(`Sürücü güncelleme oturumu başlatılıyor (${safeIds.length} seçili)...`);

  const script = `
    $targetIds = @(${safeIds.join(',')})
    try {
      $session = New-Object -ComObject Microsoft.Update.Session
      $searcher = $session.CreateUpdateSearcher()
      Write-Output "LOG:Windows Update sürücü kataloğu taranıyor..."
      $searchResult = $searcher.Search("IsInstalled=0 and Type='Driver'")

      $toInstall = New-Object -ComObject Microsoft.Update.UpdateColl
      foreach ($u in $searchResult.Updates) {
        if ($targetIds -contains [string]$u.Identity.UpdateID) {
          if (-not $u.EulaAccepted) { $u.AcceptEula() }
          $toInstall.Add($u) | Out-Null
          Write-Output "LOG:Eşleşti: $($u.Title)"
        }
      }

      if ($toInstall.Count -eq 0) {
        [PSCustomObject]@{
          success = $false
          installedCount = 0
          rebootRequired = $false
          message = 'Seçili sürücü güncellemeleri artık mevcut değil.'
        } | ConvertTo-Json -Compress
        exit 0
      }

      Write-Output "LOG:İndirme başlıyor ($($toInstall.Count) sürücü)..."
      $downloader = $session.CreateUpdateDownloader()
      $downloader.Updates = $toInstall
      $dlResult = $downloader.Download()
      Write-Output "LOG:İndirme tamamlandı (ResultCode: $($dlResult.ResultCode))"

      $ready = New-Object -ComObject Microsoft.Update.UpdateColl
      foreach ($u in $toInstall) {
        if ($u.IsDownloaded) { $ready.Add($u) | Out-Null }
      }

      if ($ready.Count -eq 0) {
        [PSCustomObject]@{
          success = $false
          installedCount = 0
          rebootRequired = $false
          message = 'Sürücü paketleri indirilemedi. Yönetici yetkisi gerekebilir.'
        } | ConvertTo-Json -Compress
        exit 0
      }

      Write-Output "LOG:Kurulum başlıyor ($($ready.Count) sürücü)..."
      $installer = $session.CreateUpdateInstaller()
      $installer.Updates = $ready
      $instResult = $installer.Install()

      $okCount = 0
      for ($i = 0; $i -lt $ready.Count; $i++) {
        $ur = $instResult.GetUpdateResult($i)
        $title = $ready.Item($i).Title
        if ($ur.ResultCode -eq 2) {
          $okCount++
          Write-Output "LOG:Kuruldu: $title"
        } else {
          Write-Output "LOG:Hata ($($ur.ResultCode)): $title"
        }
      }

      [PSCustomObject]@{
        success = ($okCount -gt 0)
        installedCount = $okCount
        rebootRequired = [bool]$instResult.RebootRequired
        message = if ($okCount -gt 0) { "$okCount sürücü güncellemesi kuruldu." } else { "Sürücü kurulumu başarısız oldu (Kod: $($instResult.ResultCode))." }
      } | ConvertTo-Json -Compress
    } catch {
      Write-Output "LOG:HATA: $($_.Exception.Message)"
      [PSCustomObject]@{
        success = $false
        installedCount = 0
        rebootRequired = $false
        message = [string]$_.Exception.Message
      } | ConvertTo-Json -Compress
    }
  `;

  let jsonLine = '';
  const res = await runPowerShell(script, {
    timeoutMs: 300000,
    onStdoutLine: (line) => {
      if (line.startsWith('LOG:')) {
        onLog(line.slice(4));
      } else if (line.trim().startsWith('{')) {
        jsonLine = line.trim();
      }
    },
    onStderrLine: (line) => {
      onLog(`STDERR: ${line}`);
    },
  });

  const fallback: DriverInstallResult = {
    success: false,
    installedCount: 0,
    rebootRequired: false,
    message: res.stderr.trim() || 'Sürücü kurulumu tamamlanamadı.',
  };

  return parsePsJson<DriverInstallResult>(jsonLine || res.stdout, fallback);
}

export async function openWindowsOptionalUpdates(): Promise<boolean> {
  try {
    await shell.openExternal('ms-settings:windowsupdate-optionalupdates');
    return true;
  } catch {
    return false;
  }
}

export interface DriverBackupResult {
  success: boolean;
  count: number;
  totalBytes: number;
  destDir: string;
  error?: string;
}

export interface DriverRestoreResult {
  success: boolean;
  message: string;
  error?: string;
}

export async function backupDrivers(
  destDir: string,
  onLog: (line: string) => void
): Promise<DriverBackupResult> {
  const base = (destDir || '').trim();
  if (!base || !fs.existsSync(base)) {
    return {
      success: false,
      count: 0,
      totalBytes: 0,
      destDir: base,
      error: 'Geçerli bir hedef klasör seçin.',
    };
  }
  const dateStamp = new Date().toISOString().slice(0, 10);
  const targetDir = path.join(base, `SMP-DriverBackup-${dateStamp}`);
  try {
    if (!/^[A-Za-z]:\\?$/.test(targetDir) && !fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
  } catch (err) {
    return {
      success: false,
      count: 0,
      totalBytes: 0,
      destDir: targetDir,
      error: (err as Error).message,
    };
  }

  onLog(`Sürücüler yedekleniyor: ${targetDir}`);
  const escapedTarget = targetDir.replace(/'/g, "''");
  const script = `
    $ErrorActionPreference = 'Stop'
    try {
      $exported = Export-WindowsDriver -Online -Destination '${escapedTarget}' -ErrorAction Stop
      $count = @($exported).Count
      $bytes = (Get-ChildItem -LiteralPath '${escapedTarget}' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
      if (-not $bytes) { $bytes = 0 }
      [PSCustomObject]@{
        success = $true
        count = [int]$count
        totalBytes = [int64]$bytes
        destDir = '${escapedTarget}'
      } | ConvertTo-Json -Compress
    } catch {
      [PSCustomObject]@{
        success = $false
        count = 0
        totalBytes = 0
        destDir = '${escapedTarget}'
        error = [string]$_.Exception.Message
      } | ConvertTo-Json -Compress
    }
  `;

  let jsonLine = '';
  const res = await runPowerShell(script, {
    timeoutMs: 300000,
    onStdoutLine: (line) => {
      if (line.trim().startsWith('{')) jsonLine = line.trim();
      else if (line.trim()) onLog(line.trim());
    },
    onStderrLine: (line) => onLog(`STDERR: ${line}`),
  });

  const parsed = parsePsJson<DriverBackupResult>(jsonLine || res.stdout, {
    success: false,
    count: 0,
    totalBytes: 0,
    destDir: targetDir,
    error: res.stderr.trim() || 'Sürücü yedekleme başarısız (Yönetici yetkisi gerekli).',
  });
  if (parsed.success && !(parsed.count > 0 && parsed.totalBytes > 0)) {
    parsed.success = false;
    parsed.error = 'Yedeklenebilir sürücü paketi bulunamadı. Yedek oluşturulmadı.';
  }
  if (parsed.success) {
    onLog(`✓ ${parsed.count} sürücü paketi başarıyla yedeklendi.`);
  } else {
    onLog(`✗ Hata: ${parsed.error || 'Bilinmeyen hata'}`);
  }
  return parsed;
}

export async function restoreDrivers(
  sourceDir: string,
  onLog: (line: string) => void
): Promise<DriverRestoreResult> {
  const src = (sourceDir || '').trim();
  if (!src || !fs.existsSync(src)) {
    return { success: false, message: '', error: 'Geçerli bir yedek klasörü seçin.' };
  }

  onLog(`Sürücü yedeği taranıyor: ${src}`);
  const cleanSrc = src.replace(/[\\/]+$/, '');
  const escapedSrc = escapePsString(cleanSrc);
  const script = `
    $ErrorActionPreference = 'Continue'
    $infs = @(Get-ChildItem -LiteralPath '${escapedSrc}' -Filter '*.inf' -Recurse -File -ErrorAction SilentlyContinue)
    if ($infs.Count -eq 0) {
      Write-Output 'NO_INF'
      exit 1
    }
    Write-Output "FOUND_INF:$($infs.Count)"
    & pnputil.exe /add-driver '${escapedSrc}\\*.inf' /subdirs /install
  `;

  const res = await runPowerShell(script, {
    timeoutMs: 300000,
    onStdoutLine: (line) => {
      const t = line.trim();
      if (!t) return;
      if (t === 'NO_INF') onLog('✗ Seçilen klasörde .inf sürücü dosyası bulunamadı.');
      else if (t.startsWith('FOUND_INF:')) onLog(`${t.slice(10)} adet sürücü (.inf) bulundu, yükleniyor...`);
      else onLog(t);
    },
    onStderrLine: (line) => onLog(`STDERR: ${line}`),
  });

  if (res.stdout.includes('NO_INF')) {
    return { success: false, message: '', error: 'Seçilen klasörde .inf sürücü dosyası bulunamadı.' };
  }
  if (res.code === 0) {
    onLog('✓ Sürücü geri yükleme işlemi tamamlandı.');
    return { success: true, message: 'Sürücüler başarıyla yüklendi.' };
  }
  return {
    success: false,
    message: '',
    error: res.stderr.trim() || 'Bazı sürücüler yüklenemedi (Yönetici yetkisi gerekli).',
  };
}
