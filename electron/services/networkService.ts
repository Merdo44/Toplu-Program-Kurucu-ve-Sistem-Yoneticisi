import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export type DnsPreset = 'auto' | 'cloudflare' | 'google' | 'adguard' | 'quad9';
export type RepairTool = 'flushdns' | 'winsock' | 'sfc' | 'dism' | 'restorePoint';

export interface DnsStatus {
  adapterName: string;
  interfaceDescription: string;
  dnsServers: string[];
  activePreset: DnsPreset | 'custom';
}

export interface PingTargetResult {
  id: string;
  label: string;
  host: string;
  avgMs: number | null;
  status: 'good' | 'fair' | 'high' | 'offline';
}

export interface RestorePointInfo {
  sequenceNumber: number;
  description: string;
  creationTime: string;
}

export interface NetworkAndRepairState {
  dns: DnsStatus;
  restorePoints: RestorePointInfo[];
}

export interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number | null;
  publicIp: string;
  isp: string;
  city: string;
  testedAt: string;
}

export interface DiagnosticFinding {
  id: string;
  severity: 'ok' | 'warning' | 'error';
  title: string;
  detail: string;
  recommendedTool?: RepairTool;
  actionLabel?: string;
}

const DNS_PRESET_SERVERS: Record<Exclude<DnsPreset, 'auto'>, string[]> = {
  cloudflare: ['1.1.1.1', '1.0.0.1'],
  google: ['8.8.8.8', '8.8.4.4'],
  adguard: ['94.140.14.14', '94.140.15.15'],
  quad9: ['9.9.9.9', '149.112.112.112'],
};

function detectPreset(servers: string[]): DnsStatus['activePreset'] {
  if (!servers || servers.length === 0) return 'auto';
  const primary = servers[0];
  if (primary === '1.1.1.1' || primary === '1.0.0.1') return 'cloudflare';
  if (primary === '8.8.8.8' || primary === '8.8.4.4') return 'google';
  if (primary === '94.140.14.14' || primary === '94.140.15.15') return 'adguard';
  if (primary === '9.9.9.9' || primary === '149.112.112.112') return 'quad9';
  return 'custom';
}

export async function getNetworkAndRepairState(): Promise<NetworkAndRepairState> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $ad = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and $_.Virtual -eq $false } | Sort-Object LinkSpeed -Descending | Select-Object -First 1
    if (-not $ad) { $ad = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1 }
    $dnsServers = @()
    if ($ad) {
      $d = Get-DnsClientServerAddress -InterfaceIndex $ad.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue
      if ($d -and $d.ServerAddresses) { $dnsServers = @($d.ServerAddresses) }
    }
    $rps = @()
    try {
      $rps = @(Get-ComputerRestorePoint -ErrorAction Stop | Sort-Object SequenceNumber -Descending | Select-Object -First 8 | ForEach-Object {
        [PSCustomObject]@{
          sequenceNumber = [int]$_.SequenceNumber
          description = [string]$_.Description
          creationTime = [string]$_.CreationTime
        }
      })
    } catch {}
    [PSCustomObject]@{
      adapterName = if ($ad) { [string]$ad.Name } else { '' }
      interfaceDescription = if ($ad) { [string]$ad.InterfaceDescription } else { 'Aktif adaptör bulunamadı' }
      dnsServers = $dnsServers
      restorePoints = $rps
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 15000 });
  const raw = parsePsJson<{
    adapterName: string;
    interfaceDescription: string;
    dnsServers: string[] | string;
    restorePoints: RestorePointInfo[] | RestorePointInfo;
  } | null>(res.stdout, null);

  const dnsServers = Array.isArray(raw?.dnsServers)
    ? raw!.dnsServers
    : raw?.dnsServers
    ? [raw.dnsServers]
    : [];
  const restorePoints = Array.isArray(raw?.restorePoints)
    ? raw!.restorePoints
    : raw?.restorePoints
    ? [raw.restorePoints]
    : [];

  return {
    dns: {
      adapterName: raw?.adapterName || '',
      interfaceDescription: raw?.interfaceDescription || 'Aktif adaptör bulunamadı',
      dnsServers,
      activePreset: detectPreset(dnsServers),
    },
    restorePoints,
  };
}

export async function setDnsPreset(
  adapterName: string,
  preset: DnsPreset
): Promise<{ success: boolean; error?: string }> {
  if (!adapterName) {
    return { success: false, error: 'Aktif ağ bağdaştırıcısı bulunamadı.' };
  }
  const escaped = escapePsString(adapterName);
  const script =
    preset === 'auto'
      ? `Set-DnsClientServerAddress -InterfaceAlias '${escaped}' -ResetServerAddresses -ErrorAction Stop; ipconfig /flushdns | Out-Null; Write-Output 'OK'`
      : `Set-DnsClientServerAddress -InterfaceAlias '${escaped}' -ServerAddresses @(${DNS_PRESET_SERVERS[preset]
          .map((s) => `'${s}'`)
          .join(',')}) -ErrorAction Stop; ipconfig /flushdns | Out-Null; Write-Output 'OK'`;

  const res = await runPowerShell(script, { timeoutMs: 15000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true };
  }
  return {
    success: false,
    error: (res.stderr || res.stdout).trim() || 'DNS değiştirilemedi (Yönetici yetkisi gerekir).',
  };
}

export async function runPingSuite(): Promise<PingTargetResult[]> {
  const targets = [
    { id: 'cloudflare', label: 'Cloudflare DNS', host: '1.1.1.1' },
    { id: 'google', label: 'Google DNS', host: '8.8.8.8' },
    { id: 'adguard', label: 'AdGuard DNS', host: '94.140.14.14' },
    { id: 'steam', label: 'Valve / Steam EU', host: '146.66.155.1' },
    { id: 'riot', label: 'Riot Games EU', host: '104.160.143.212' },
  ];

  const hostsPs = targets.map((t) => `'${t.host}'`).join(',');
  const script = `
    $hosts = @(${hostsPs})
    $out = @()
    foreach ($h in $hosts) {
      $avg = $null
      try {
        $p = @(Test-Connection -ComputerName $h -Count 2 -ErrorAction Stop)
        if ($p.Count -gt 0) {
          $avg = [math]::Round(($p | Measure-Object -Property ResponseTime -Average).Average)
        }
      } catch {}
      $out += [PSCustomObject]@{ host = $h; avgMs = $avg }
    }
    @($out) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 25000 });
  const parsed = parsePsJson<Array<{ host: string; avgMs: number | null }> | { host: string; avgMs: number | null } | null>(
    res.stdout,
    []
  );
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const map = new Map<string, number | null>();
  for (const r of arr) map.set(r.host, typeof r.avgMs === 'number' ? r.avgMs : null);

  return targets.map((t) => {
    const avgMs = map.get(t.host) ?? null;
    const status: PingTargetResult['status'] =
      avgMs === null ? 'offline' : avgMs < 40 ? 'good' : avgMs < 80 ? 'fair' : 'high';
    return { ...t, avgMs, status };
  });
}

export async function runRepairTool(
  tool: RepairTool,
  onLog: (line: string) => void
): Promise<{ success: boolean; message: string }> {
  let script = '';
  let label = '';
  switch (tool) {
    case 'flushdns':
      label = 'DNS Önbelleği Temizleme';
      script = `ipconfig /flushdns`;
      break;
    case 'winsock':
      label = 'Winsock & IP Sıfırlama';
      script = `netsh winsock reset; netsh int ip reset`;
      break;
    case 'sfc':
      label = 'SFC Sistem Dosyası Onarımı';
      script = `sfc /scannow`;
      break;
    case 'dism':
      label = 'DISM Sistem Görüntüsü Onarımı';
      script = `DISM /Online /Cleanup-Image /RestoreHealth`;
      break;
    case 'restorePoint':
      label = 'Sistem Geri Yükleme Noktası';
      script = `Enable-ComputerRestore -Drive 'C:\\' -ErrorAction SilentlyContinue; Checkpoint-Computer -Description 'System Manager Pro' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop; Write-Output 'OK: Geri yükleme noktası oluşturuldu.'`;
      break;
  }

  onLog(`▶ ${label} başlatıldı...`);
  const res = await runPowerShell(script, {
    timeoutMs: tool === 'sfc' || tool === 'dism' ? 600000 : 60000,
    onStdoutLine: (l) => onLog(l),
    onStderrLine: (l) => onLog(`[Bilgi] ${l}`),
  });
  const ok = res.code === 0;
  onLog(ok ? `✓ ${label} tamamlandı.` : `✗ ${label} başarısız (Yönetici yetkisi gerekebilir).`);
  return {
    success: ok,
    message: ok ? `${label} başarıyla tamamlandı.` : `${label} tamamlanamadı.`,
  };
}

export async function runSpeedTest(): Promise<SpeedTestResult> {
  let publicIp = 'Bilinmiyor';
  let isp = 'Bilinmiyor';
  let city = '';

  // 1. Public IP & ISP (best effort)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch('https://ipwho.is/', { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        ip?: string;
        city?: string;
        connection?: { isp?: string; org?: string };
      };
      if (data.ip) publicIp = data.ip;
      if (data.connection?.isp || data.connection?.org) {
        isp = data.connection.isp || data.connection.org || 'Bilinmiyor';
      }
      if (data.city) city = data.city;
    }
  } catch {
    try {
      const res = await fetch('https://api.ipify.org?format=json');
      if (res.ok) {
        const data = (await res.json()) as { ip?: string };
        if (data.ip) publicIp = data.ip;
      }
    } catch {}
  }

  // 2. HTTP RTT ping to Cloudflare edge
  let pingMs: number | null = null;
  try {
    const t0 = performance.now();
    await fetch('https://speed.cloudflare.com/cdn-cgi/trace', { cache: 'no-store' });
    pingMs = Math.round(performance.now() - t0);
  } catch {}

  // 3. Download speed (15 MB)
  let downloadMbps = 0;
  try {
    const bytes = 15_000_000;
    const t0 = performance.now();
    const res = await fetch(`https://speed.cloudflare.com/__down?bytes=${bytes}`, {
      cache: 'no-store',
    });
    const buf = await res.arrayBuffer();
    const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
    downloadMbps = Number(((buf.byteLength * 8) / (elapsedSec * 1_000_000)).toFixed(1));
  } catch {}

  // 4. Upload speed (4 MB)
  let uploadMbps = 0;
  try {
    const payload = new Uint8Array(4_000_000);
    const t0 = performance.now();
    await fetch('https://speed.cloudflare.com/__up', {
      method: 'POST',
      body: payload,
    });
    const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
    uploadMbps = Number(((payload.byteLength * 8) / (elapsedSec * 1_000_000)).toFixed(1));
  } catch {}

  return {
    downloadMbps,
    uploadMbps,
    pingMs,
    publicIp,
    isp,
    city,
    testedAt: new Date().toISOString(),
  };
}

export async function runSystemDiagnostics(): Promise<DiagnosticFinding[]> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $dnsOk = $false
    try {
      $r = Resolve-DnsName -Name 'cloudflare.com' -QuickTimeout -ErrorAction Stop
      if ($r) { $dnsOk = $true }
    } catch {}

    $critCount = 0
    try {
      $since = (Get-Date).AddDays(-7)
      $ev = @(Get-WinEvent -FilterHashtable @{ LogName='System'; Level=1,2; StartTime=$since } -MaxEvents 40 -ErrorAction Stop)
      $critCount = $ev.Count
    } catch {}

    $rpCount = 0
    try {
      $rps = @(Get-ComputerRestorePoint -ErrorAction Stop)
      $rpCount = $rps.Count
    } catch {}

    [PSCustomObject]@{
      dnsOk = [bool]$dnsOk
      critCount = [int]$critCount
      rpCount = [int]$rpCount
    } | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 20000 });
  const raw = parsePsJson<{ dnsOk: boolean; critCount: number; rpCount: number }>(res.stdout, {
    dnsOk: true,
    critCount: 0,
    rpCount: 0,
  });

  const findings: DiagnosticFinding[] = [];

  if (!raw.dnsOk) {
    findings.push({
      id: 'dns-fail',
      severity: 'error',
      title: 'DNS Çözümleme Sorunu Tespit Edildi',
      detail: 'Alan adları çözümlenemiyor. DNS önbelleğini temizlemek veya Winsock sıfırlamak sorunu giderebilir.',
      recommendedTool: 'flushdns',
      actionLabel: 'DNS Temizle',
    });
  }

  if (raw.critCount >= 10) {
    findings.push({
      id: 'sys-errors',
      severity: 'warning',
      title: `Son 7 Günde ${raw.critCount} Kritik Sistem Hatası`,
      detail: 'Sistem dosyalarında bozulma olabilir. Önce SFC /scannow, ardından gerekirse DISM /RestoreHealth çalıştırın.',
      recommendedTool: 'sfc',
      actionLabel: 'SFC /scannow Çalıştır',
    });
  }

  if (raw.rpCount === 0) {
    findings.push({
      id: 'no-rp',
      severity: 'warning',
      title: 'Geri Yükleme Noktası Bulunamadı',
      detail: 'Önemli sistem değişikliklerinden önce güvenlik için bir geri yükleme noktası oluşturmanız önerilir.',
      recommendedTool: 'restorePoint',
      actionLabel: 'Şimdi Oluştur',
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'all-ok',
      severity: 'ok',
      title: 'Sistem Sağlıklı Görünüyor',
      detail: 'DNS çözümleme, son 7 günlük sistem olayları ve geri yükleme noktası kontrolleri sorunsuz geçti.',
    });
  }

  return findings;
}
