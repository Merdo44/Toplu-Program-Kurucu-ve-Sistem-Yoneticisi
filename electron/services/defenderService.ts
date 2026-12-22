import { ChildProcess } from 'child_process';
import { shell } from 'electron';
import fs from 'fs';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface DefenderStatus {
  available: boolean;
  realTimeProtectionEnabled: boolean;
  antivirusEnabled: boolean;
  signatureVersion: string;
  signatureLastUpdated: string;
  quickScanAgeDays: number;
  fullScanAgeDays: number;
  engineVersion: string;
}

let activeScanProc: ChildProcess | null = null;
let scanCancelled = false;

export async function getDefenderStatus(): Promise<DefenderStatus> {
  const script = `
    try {
      $s = Get-MpComputerStatus -ErrorAction Stop
      [PSCustomObject]@{
        available = $true
        realTimeProtectionEnabled = [bool]$s.RealTimeProtectionEnabled
        antivirusEnabled = [bool]$s.AntivirusEnabled
        signatureVersion = [string]$s.AntivirusSignatureVersion
        signatureLastUpdated = if ($s.AntivirusSignatureLastUpdated) { $s.AntivirusSignatureLastUpdated.ToString('o') } else { '' }
        quickScanAgeDays = if ($null -ne $s.QuickScanAge -and [double]$s.QuickScanAge -lt 100000) { [int]$s.QuickScanAge } else { -1 }
        fullScanAgeDays = if ($null -ne $s.FullScanAge -and [double]$s.FullScanAge -lt 100000) { [int]$s.FullScanAge } else { -1 }
        engineVersion = [string]$s.AMEngineVersion
      } | ConvertTo-Json -Compress
    } catch {
      [PSCustomObject]@{
        available = $false; realTimeProtectionEnabled = $false; antivirusEnabled = $false;
        signatureVersion = ''; signatureLastUpdated = ''; quickScanAgeDays = -1; fullScanAgeDays = -1; engineVersion = ''
      } | ConvertTo-Json -Compress
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 15000 });
  return parsePsJson<DefenderStatus>(res.stdout, {
    available: false,
    realTimeProtectionEnabled: false,
    antivirusEnabled: false,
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

export async function setRealTimeProtection(
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  const disableVal = enabled ? '$false' : '$true';
  const script = `
    try {
      Set-MpPreference -DisableRealtimeMonitoring ${disableVal} -ErrorAction Stop
      Write-Output 'OK'
    } catch {
      Write-Error ($_.Exception.Message)
      exit 1
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 20000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true };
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
      error:
        'Kurcalamaya Karşı Koruma (Tamper Protection) etkin olduğu için Gerçek Zamanlı Koruma uygulama içinden değiştirilemez. Windows Güvenliği ayarlarından yönetin.',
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
      error:
        'Erişim engellendi. Gerçek Zamanlı Korumayı değiştirmek için uygulamayı Yönetici olarak çalıştırın (Tamper Protection açıksa önce Windows Güvenliği içinden kapatın).',
    };
  }
  const detail = (res.stderr || res.stdout).trim().split(/\r?\n/)[0];
  return {
    success: false,
    error: detail
      ? `Gerçek Zamanlı Koruma güncellenemedi: ${detail}`
      : 'Gerçek Zamanlı Koruma güncellenemedi. Yönetici yetkisi veya Tamper Protection ayarını kontrol edin.',
  };
}

export async function openWindowsSecurity(): Promise<boolean> {
  try {
    await shell.openExternal('windowsdefender:');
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
