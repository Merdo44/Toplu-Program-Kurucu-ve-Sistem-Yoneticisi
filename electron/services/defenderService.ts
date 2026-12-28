import { ChildProcess } from 'child_process';
import { shell } from 'electron';
import fs from 'fs';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export type DefenderSettingKey = 'realTime' | 'ransomware' | 'cloud' | 'samples' | 'pua';

export interface DefenderStatus {
  available: boolean;
  realTimeProtectionEnabled: boolean;
  antivirusEnabled: boolean;
  isTamperProtected: boolean;
  controlledFolderAccess: boolean;
  cloudProtection: boolean;
  sampleSubmission: boolean;
  puaProtection: boolean;
  signatureVersion: string;
  signatureLastUpdated: string;
  quickScanAgeDays: number;
  fullScanAgeDays: number;
  engineVersion: string;
}

const SETTING_LABELS: Record<DefenderSettingKey, string> = {
  realTime: 'Gerçek Zamanlı Koruma',
  ransomware: 'Fidye Yazılımı Koruması',
  cloud: 'Bulut Tabanlı Koruma',
  samples: 'Otomatik Örnek Gönderimi',
  pua: 'İstenmeyen Uygulama (PUA) Koruması',
};

const TAMPER_PROTECTED_KEYS = new Set<DefenderSettingKey>(['realTime', 'ransomware', 'pua']);

let activeScanProc: ChildProcess | null = null;
let scanCancelled = false;

export async function getDefenderStatus(): Promise<DefenderStatus> {
  const script = `
    try {
      $s = Get-MpComputerStatus -ErrorAction Stop
      $p = Get-MpPreference -ErrorAction SilentlyContinue
      [PSCustomObject]@{
        available = $true
        realTimeProtectionEnabled = [bool]$s.RealTimeProtectionEnabled
        antivirusEnabled = [bool]$s.AntivirusEnabled
        isTamperProtected = [bool]$s.IsTamperProtected
        controlledFolderAccess = if ($p) { [bool]([int]$p.EnableControlledFolderAccess -eq 1) } else { $false }
        cloudProtection = if ($p) { [bool]([int]$p.MAPSReporting -gt 0) } else { $false }
        sampleSubmission = if ($p) { [bool](@([int]1, [int]3) -contains [int]$p.SubmitSamplesConsent) } else { $false }
        puaProtection = if ($p) { [bool]([int]$p.PUAProtection -eq 1) } else { $false }
        signatureVersion = [string]$s.AntivirusSignatureVersion
        signatureLastUpdated = if ($s.AntivirusSignatureLastUpdated) { $s.AntivirusSignatureLastUpdated.ToString('o') } else { '' }
        quickScanAgeDays = if ($null -ne $s.QuickScanAge -and [double]$s.QuickScanAge -lt 100000) { [int]$s.QuickScanAge } else { -1 }
        fullScanAgeDays = if ($null -ne $s.FullScanAge -and [double]$s.FullScanAge -lt 100000) { [int]$s.FullScanAge } else { -1 }
        engineVersion = [string]$s.AMEngineVersion
      } | ConvertTo-Json -Compress
    } catch {
      [PSCustomObject]@{
        available = $false; realTimeProtectionEnabled = $false; antivirusEnabled = $false; isTamperProtected = $false;
        controlledFolderAccess = $false; cloudProtection = $false; sampleSubmission = $false; puaProtection = $false;
        signatureVersion = ''; signatureLastUpdated = ''; quickScanAgeDays = -1; fullScanAgeDays = -1; engineVersion = ''
      } | ConvertTo-Json -Compress
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 15000 });
  return parsePsJson<DefenderStatus>(res.stdout, {
    available: false,
    realTimeProtectionEnabled: false,
    antivirusEnabled: false,
    isTamperProtected: false,
    controlledFolderAccess: false,
    cloudProtection: false,
    sampleSubmission: false,
    puaProtection: false,
    signatureVersion: '',
    signatureLastUpdated: '',
    quickScanAgeDays: -1,
    fullScanAgeDays: -1,
    engineVersion: '',
  });
}

export async function updateDefenderSignatures(onLog: (line: string) => void): Promise<boolean> {
  onLog('Microsoft Defender güvenlik imzaları güncelleniyor...');
  const res = await runPowerShell('Update-MpSignature -ErrorAction Stop; Write-Output "OK"', {
    timeoutMs: 120000,
    onStdoutLine: onLog,
    onStderrLine: (l) => onLog(`[Uyarı] ${l}`),
  });
  const ok = res.code === 0 && res.stdout.includes('OK');
  onLog(ok ? 'İmza veritabanı başarıyla güncellendi.' : 'İmza güncelleme tamamlanamadı (Yönetici yetkisi veya internet gerekebilir).');
  return ok;
}

export async function startDefenderScan(
  scanType: 'QuickScan' | 'FullScan' | 'CustomScan',
  customPath: string | undefined,
  onLog: (line: string) => void
): Promise<{ success: boolean; cancelled: boolean; threatsFound: number }> {
  scanCancelled = false;
  if (scanType === 'CustomScan') {
    if (!customPath || !fs.existsSync(customPath)) {
      onLog('Geçersiz tarama yolu seçildi.');
      return { success: false, cancelled: false, threatsFound: 0 };
    }
  }

  const label = scanType === 'QuickScan' ? 'Hızlı Tarama' : scanType === 'FullScan' ? 'Tam Tarama' : `Özel Tarama (${customPath})`;
  onLog(`${label} başlatıldı...`);

  const scanCmd =
    scanType === 'CustomScan'
      ? `Start-MpScan -ScanType CustomScan -ScanPath '${escapePsString(customPath!)}' -ErrorAction Stop`
      : `Start-MpScan -ScanType ${scanType} -ErrorAction Stop`;

  const script = `
    ${scanCmd}
    $threats = @(Get-MpThreatDetection -ErrorAction SilentlyContinue | Where-Object { $_.InitialDetectionTime -gt (Get-Date).AddMinutes(-30) })
    Write-Output "THREATS:$($threats.Count)"
  `;

  const res = await runPowerShell(script, {
    timeoutMs: 3600000,
    onProcess: (p) => {
      activeScanProc = p;
    },
    onStdoutLine: (l) => {
      if (!l.startsWith('THREATS:')) onLog(l);
    },
    onStderrLine: (l) => onLog(`[Bilgi] ${l}`),
  });
  activeScanProc = null;

  if (scanCancelled) {
    onLog('Tarama kullanıcı tarafından durduruldu.');
    return { success: false, cancelled: true, threatsFound: 0 };
  }

  const match = res.stdout.match(/THREATS:(\d+)/);
  const threatsFound = match ? parseInt(match[1], 10) : 0;
  const ok = res.code === 0;
  onLog(
    ok
      ? threatsFound > 0
        ? `Tarama tamamlandı. ${threatsFound} olası tehdit tespit edildi!`
        : 'Tarama tamamlandı. Sisteminiz temiz görünüyor.'
      : 'Tarama başlatılamadı veya erişim engellendi.'
  );
  return { success: ok, cancelled: false, threatsFound };
}

function readDefenderSettingValue(status: DefenderStatus, setting: DefenderSettingKey): boolean {
  switch (setting) {
    case 'realTime':
      return Boolean(status.realTimeProtectionEnabled);
    case 'ransomware':
      return Boolean(status.controlledFolderAccess);
    case 'cloud':
      return Boolean(status.cloudProtection);
    case 'samples':
      return Boolean(status.sampleSubmission);
    case 'pua':
      return Boolean(status.puaProtection);
  }
}

export async function setDefenderSetting(
  setting: DefenderSettingKey,
  enabled: boolean
): Promise<{
  success: boolean;
  actualValue?: boolean;
  blockedByTamperProtection?: boolean;
  error?: string;
}> {
  const label = SETTING_LABELS[setting] || 'Windows Defender ayarı';

  const before = await getDefenderStatus();
  if (before.available && before.isTamperProtected && TAMPER_PROTECTED_KEYS.has(setting)) {
    return {
      success: false,
      actualValue: readDefenderSettingValue(before, setting),
      blockedByTamperProtection: true,
      error: `Kurcalamaya Karşı Koruma (Tamper Protection) etkin olduğu için ${label} dış uygulamalardan değiştirilemez. Windows Güvenliği içinden değiştirin.`,
    };
  }

  let command: string;
  switch (setting) {
    case 'realTime':
      command = `Set-MpPreference -DisableRealtimeMonitoring ${enabled ? '$false' : '$true'} -ErrorAction Stop`;
      break;
    case 'ransomware':
      command = `Set-MpPreference -EnableControlledFolderAccess ${enabled ? 1 : 0} -ErrorAction Stop`;
      break;
    case 'cloud':
      command = `Set-MpPreference -MAPSReporting '${enabled ? 'Advanced' : 'Disabled'}' -ErrorAction Stop`;
      break;
    case 'samples':
      command = `Set-MpPreference -SubmitSamplesConsent '${enabled ? 'SendSafeSamples' : 'NeverSend'}' -ErrorAction Stop`;
      break;
    case 'pua':
      command = `Set-MpPreference -PUAProtection ${enabled ? 1 : 0} -ErrorAction Stop`;
      break;
    default:
      return { success: false, error: 'Geçersiz Defender ayarı belirtildi.' };
  }

  const script = `
    try {
      ${command}
      Write-Output 'OK'
    } catch {
      Write-Error ($_.Exception.Message)
      exit 1
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 20000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    // Allow Defender service a moment to apply policy, then read back the actual state.
    await new Promise((resolve) => setTimeout(resolve, 800));
    const after = await getDefenderStatus();
    const actualValue = readDefenderSettingValue(after, setting);
    if (actualValue === enabled) {
      return { success: true, actualValue };
    }
    if (after.isTamperProtected) {
      return {
        success: false,
        actualValue,
        blockedByTamperProtection: true,
        error: `Kurcalamaya Karşı Koruma (Tamper Protection) etkin olduğu için Windows bu değişikliği yoksaydı (${label}). Windows Güvenliği ayarlarından değiştirin.`,
      };
    }
    return {
      success: false,
      actualValue,
      blockedByTamperProtection: false,
      error: `${label} değiştirilemedi (Windows mevcut değeri korudu). Yönetici yetkisi veya Windows Güvenliği ayarlarını kontrol edin.`,
    };
  }
  const raw = `${res.stderr}\n${res.stdout}`.toLowerCase();
  if (
    raw.includes('tamper') ||
    raw.includes('0x800106ba') ||
    raw.includes('kurcalama') ||
    raw.includes('managed by your administrator')
  ) {
    return {
      success: false,
      blockedByTamperProtection: true,
      error: `Kurcalamaya Karşı Koruma (Tamper Protection) etkin olduğu için ${label} uygulama içinden değiştirilemez. Windows Güvenliği ayarlarından yönetin.`,
    };
  }
  if (
    raw.includes('access is denied') ||
    raw.includes('permission') ||
    raw.includes('unauthorized') ||
    raw.includes('yetki') ||
    raw.includes('erişim engellendi') ||
    raw.includes('0x80070005')
  ) {
    return {
      success: false,
      error: `Erişim engellendi. ${label} ayarını değiştirmek için uygulamayı Yönetici olarak çalıştırın (Tamper Protection açıksa önce Windows Güvenliği içinden kapatın).`,
    };
  }
  const detail = (res.stderr || res.stdout).trim().split(/\r?\n/)[0];
  return {
    success: false,
    error: detail
      ? `${label} güncellenemedi: ${detail}`
      : `${label} güncellenemedi. Yönetici yetkisi veya Tamper Protection ayarını kontrol edin.`,
  };
}

export async function setRealTimeProtection(
  enabled: boolean
): Promise<{
  success: boolean;
  actualValue?: boolean;
  blockedByTamperProtection?: boolean;
  error?: string;
}> {
  return setDefenderSetting('realTime', enabled);
}

export type WindowsSecuritySection = 'home' | 'history' | 'virus' | 'ransomware' | 'appbrowser';

export async function openWindowsSecurity(
  section: WindowsSecuritySection = 'home'
): Promise<boolean> {
  const uriMap: Record<WindowsSecuritySection, string> = {
    home: 'windowsdefender:',
    history: 'windowsdefender://history',
    virus: 'windowsdefender://threatsettings',
    ransomware: 'windowsdefender://ransomwareprotection',
    appbrowser: 'windowsdefender://appbrowser',
  };
  try {
    await shell.openExternal(uriMap[section] || uriMap.home);
    return true;
  } catch {
    return false;
  }
}

export function cancelDefenderScan(): void {
  scanCancelled = true;
  if (activeScanProc) {
    try {
      activeScanProc.kill('SIGTERM');
    } catch {}
  }
}
