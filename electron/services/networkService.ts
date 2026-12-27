import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

interface RepairHistory {
  lastSfcPassedAt?: string;
  lastDismPassedAt?: string;
}

function getRepairHistoryPath(): string | null {
  try {
    if (app && typeof app.getPath === 'function') {
      return path.join(app.getPath('userData'), 'repair-history.json');
    }
  } catch {}
  return null;
}

function loadRepairHistory(): RepairHistory {
  const p = getRepairHistoryPath();
  if (!p || !fs.existsSync(p)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as RepairHistory) : {};
  } catch {
    return {};
  }
}

function saveRepairHistory(patch: Partial<RepairHistory>): void {
  const p = getRepairHistoryPath();
  if (!p) return;
  try {
    const next = { ...loadRepairHistory(), ...patch };
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(next, null, 2), 'utf8');
  } catch {}
}

export async function openSystemRestoreUi(): Promise<boolean> {
  const res = await runPowerShell(`Start-Process -FilePath 'rstrui.exe' -ErrorAction Stop; Write-Output 'OK'`, {
    timeoutMs: 8000,
  });
  return res.code === 0 && res.stdout.includes('OK');
}

export type DnsPreset =
  | 'auto'
  | 'cloudflare'
  | 'cloudflareFamily'
  | 'google'
  | 'adguard'
  | 'opendns'
  | 'quad9'
  | 'yandex';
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
  group: 'dns' | 'game';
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
  jitterMs: number | null;
  publicIp: string;
  isp: string;
  city: string;
  testedAt: string;
}

export interface SpeedTestProgressEvent {
  phase: 'ip' | 'ping' | 'download' | 'upload' | 'done';
  progressPercent?: number;
  currentMbps: number;
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number | null;
  jitterMs: number | null;
  publicIp: string;
  isp: string;
  city: string;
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
  cloudflareFamily: ['1.1.1.3', '1.0.0.3'],
  google: ['8.8.8.8', '8.8.4.4'],
  adguard: ['94.140.14.14', '94.140.15.15'],
  opendns: ['208.67.222.222', '208.67.220.220'],
  quad9: ['9.9.9.9', '149.112.112.112'],
  yandex: ['77.88.8.8', '77.88.8.1'],
};

function detectPreset(servers: string[]): DnsStatus['activePreset'] {
  if (!servers || servers.length === 0) return 'auto';
  const primary = servers[0];
  if (primary === '1.1.1.1' || primary === '1.0.0.1') return 'cloudflare';
  if (primary === '1.1.1.3' || primary === '1.0.0.3') return 'cloudflareFamily';
  if (primary === '8.8.8.8' || primary === '8.8.4.4') return 'google';
  if (primary === '94.140.14.14' || primary === '94.140.15.15') return 'adguard';
  if (primary === '208.67.222.222' || primary === '208.67.220.220') return 'opendns';
  if (primary === '9.9.9.9' || primary === '149.112.112.112') return 'quad9';
  if (primary === '77.88.8.8' || primary === '77.88.8.1') return 'yandex';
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
  if (preset !== 'auto' && !(preset in DNS_PRESET_SERVERS)) {
    return { success: false, error: 'Geçersiz DNS ön ayarı.' };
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
  const targets: Array<{ id: string; label: string; host: string; group: 'dns' | 'game' }> = [
    // DNS (7)
    { id: 'cloudflare', label: 'Cloudflare DNS', host: '1.1.1.1', group: 'dns' },
    { id: 'cloudflareFamily', label: 'Cloudflare Aile', host: '1.1.1.3', group: 'dns' },
    { id: 'google', label: 'Google DNS', host: '8.8.8.8', group: 'dns' },
    { id: 'adguard', label: 'AdGuard DNS', host: '94.140.14.14', group: 'dns' },
    { id: 'opendns', label: 'OpenDNS (Cisco)', host: '208.67.222.222', group: 'dns' },
    { id: 'quad9', label: 'Quad9 DNS', host: '9.9.9.9', group: 'dns' },
    { id: 'yandex', label: 'Yandex DNS (Moskova)', host: '77.88.8.8', group: 'dns' },
    // Games - real TR & EU datacenters (6)
    { id: 'valorant', label: 'Valorant / LoL (Riot İstanbul TR)', host: '104.160.143.212', group: 'game' },
    { id: 'discord', label: 'Discord Ses (İstanbul TR)', host: '162.159.135.232', group: 'game' },
    { id: 'cs2-vie', label: 'CS2 / Steam (Viyana EU)', host: '146.66.155.1', group: 'game' },
    { id: 'eafc', label: 'EA FC / FIFA (Zürih EU)', host: 'ec2.eu-central-2.amazonaws.com', group: 'game' },
    { id: 'fortnite', label: 'Fortnite / PUBG / Apex (Frankfurt EU)', host: 'ec2.eu-central-1.amazonaws.com', group: 'game' },
    { id: 'bnet', label: 'Battle.net / Overwatch (Avrupa EU)', host: '185.60.112.157', group: 'game' },
  ];

  const hostsPs = targets.map((t) => `'${t.host}'`).join(',');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $hosts = @(${hostsPs})
    $out = @()
    $ping = New-Object System.Net.NetworkInformation.Ping
    foreach ($h in $hosts) {
      $avg = $null
      try {
        $times = @()
        for ($k = 0; $k -lt 3; $k++) {
          $r = $ping.Send($h, 900)
          if ($r -and $r.Status -eq 'Success' -and $r.RoundtripTime -gt 0) { $times += [int]$r.RoundtripTime }
        }
        if ($times.Count -gt 0) {
          $sorted = @($times | Sort-Object)
          $mid = [int][math]::Floor($sorted.Count / 2)
          $avg = [int]$sorted[$mid]
        }
      } catch {}
      if ($null -eq $avg) {
        try {
          $sw = [System.Diagnostics.Stopwatch]::StartNew()
          $tcp = New-Object System.Net.Sockets.TcpClient
          $ar = $tcp.BeginConnect($h, 443, $null, $null)
          if ($ar.AsyncWaitHandle.WaitOne(1100, $false) -and $tcp.Connected) {
            $sw.Stop()
            $avg = [math]::Max(1, [int]$sw.ElapsedMilliseconds)
          }
          $tcp.Close()
        } catch {}
      }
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

export function cleanAndTranslateRepairLine(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const verMatch = cleaned.match(/^Verification\s+(\d+)%\s+complete\.?$/i);
  if (verMatch) return `Doğrulama %${verMatch[1]} tamamlandı`;

  if (/^Beginning system scan\./i.test(cleaned)) {
    return 'Sistem taraması başlatılıyor. Bu işlem birkaç dakika sürebilir...';
  }
  if (/^Beginning verification phase of system scan\./i.test(cleaned)) {
    return 'Sistem dosyalarının doğrulama aşaması başlatılıyor...';
  }
  if (/^Windows Resource Protection did not find any integrity violations\.?$/i.test(cleaned)) {
    return '✓ Windows Kaynak Koruması herhangi bir bütünlük ihlali bulmadı (Sistem dosyaları sağlam).';
  }
  if (/^Windows Resource Protection found corrupt files and successfully repaired them/i.test(cleaned)) {
    return '✓ Bozuk sistem dosyaları bulundu ve başarıyla onarıldı.';
  }
  if (/^Windows Resource Protection found corrupt files but was unable to fix some/i.test(cleaned)) {
    return '⚠ Bazı bozuk dosyalar onarılamadı. DISM /RestoreHealth çalıştırmanız önerilir.';
  }
  if (/^Windows Resource Protection could not perform the requested operation/i.test(cleaned)) {
    return '✗ İstenen işlem gerçekleştirilemedi (Yönetici yetkisi gerekebilir).';
  }
  if (/^You must be an administrator running a console session/i.test(cleaned)) {
    return '✗ Bu işlem için Yönetici yetkisi gerekiyor.';
  }
  if (/^Successfully flushed the DNS Resolver Cache/i.test(cleaned)) {
    return '✓ DNS önbelleği başarıyla temizlendi.';
  }
  if (/^Sucessfully reset the Winsock Catalog|^Successfully reset the Winsock Catalog/i.test(cleaned)) {
    return '✓ Winsock ağ kataloğu başarıyla sıfırlandı (yeniden başlatma önerilir).';
  }
  if (/^The restore operation completed successfully/i.test(cleaned)) {
    return '✓ DISM sistem görüntüsü onarımı başarıyla tamamlandı.';
  }
  return cleaned;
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

  let lastEmitted = '';
  const emitClean = (line: string, prefix = '') => {
    const clean = cleanAndTranslateRepairLine(line);
    if (!clean) return;
    const out = prefix ? `${prefix}${clean}` : clean;
    if (out === lastEmitted) return;
    lastEmitted = out;
    onLog(out);
  };

  onLog(`▶ ${label} başlatıldı...`);
  const res = await runPowerShell(script, {
    timeoutMs: tool === 'sfc' || tool === 'dism' ? 600000 : 60000,
    onStdoutLine: (l) => emitClean(l),
    onStderrLine: (l) => emitClean(l, '[Bilgi] '),
  });
  const ok = res.code === 0;
  if (ok && tool === 'sfc') {
    saveRepairHistory({ lastSfcPassedAt: new Date().toISOString() });
  } else if (ok && tool === 'dism') {
    saveRepairHistory({ lastDismPassedAt: new Date().toISOString() });
  }
  onLog(ok ? `✓ ${label} tamamlandı.` : `✗ ${label} başarısız (Yönetici yetkisi gerekebilir).`);
  return {
    success: ok,
    message: ok ? `${label} başarıyla tamamlandı.` : `${label} tamamlanamadı.`,
  };
}

export async function runSpeedTest(
  onProgress?: (ev: SpeedTestProgressEvent) => void
): Promise<SpeedTestResult> {
  const uaHeaders = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };
  let publicIp = 'Bilinmiyor';
  let isp = 'Bilinmiyor';
  let city = '';
  let pingMs: number | null = null;
  let jitterMs: number | null = null;
  let downloadMbps = 0;
  let uploadMbps = 0;

  const emit = (phase: SpeedTestProgressEvent['phase'], currentMbps: number, progressPercent?: number) => {
    onProgress?.({
      phase,
      progressPercent,
      currentMbps,
      downloadMbps,
      uploadMbps,
      pingMs,
      jitterMs,
      publicIp,
      isp,
      city,
    });
  };

  // 1. Public IP & ISP (best effort)
  emit('ip', 0, 4);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch('https://ipwho.is/', { signal: ctrl.signal, headers: uaHeaders });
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
      const res = await fetch('https://api.ipify.org?format=json', { headers: uaHeaders });
      if (res.ok) {
        const data = (await res.json()) as { ip?: string };
        if (data.ip) publicIp = data.ip;
      }
    } catch {}
  }

  // 2. Real ICMP Ping & Jitter to 1.1.1.1 (4 samples, matching Ookla latency)
  emit('ping', 0, 10);
  try {
    const pingRes = await runPowerShell(
      `$samples = @(Test-Connection -ComputerName '1.1.1.1' -Count 4 -ErrorAction SilentlyContinue | ForEach-Object { [int]$_.ResponseTime }); @($samples) | ConvertTo-Json -Compress`,
      { timeoutMs: 8000 }
    );
    const raw = parsePsJson<number[] | number | null>(pingRes.stdout, []);
    const samples = (Array.isArray(raw) ? raw : typeof raw === 'number' ? [raw] : []).filter(
      (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0
    );
    if (samples.length > 0) {
      pingMs = Math.min(...samples);
      if (samples.length >= 2) {
        let diffSum = 0;
        for (let i = 1; i < samples.length; i++) {
          diffSum += Math.abs(samples[i] - samples[i - 1]);
        }
        jitterMs = Math.round(diffSum / (samples.length - 1));
      } else {
        jitterMs = 0;
      }
    }
  } catch {}

  if (pingMs === null) {
    try {
      const t0 = performance.now();
      await fetch('https://speed.cloudflare.com/cdn-cgi/trace', {
        cache: 'no-store',
        headers: uaHeaders,
      });
      pingMs = Math.round(performance.now() - t0);
    } catch {}
  }

  // 3. Multi-stream steady-state download (6 parallel 50 MB streams to saturate 500–1000 Mbps fiber, 14s)
  const dlDurationMs = 14000;
  const DL_STREAMS = 6;
  const DL_WARMUP_MS = 2000;
  const dlUrls = [
    () => `https://speed.cloudflare.com/__down?bytes=50000000&r=${Date.now()}-${Math.random().toString(36).slice(2)}`,
    () => `https://proof.ovh.net/files/100Mb.dat?r=${Date.now()}-${Math.random().toString(36).slice(2)}`,
    () => `https://cachefly.cachefly.net/100mb.test?r=${Date.now()}-${Math.random().toString(36).slice(2)}`,
  ];
  emit('download', 0, 10);
  try {
    const dlCtrl = new AbortController();
    const dlCapTimer = setTimeout(() => dlCtrl.abort(), dlDurationMs);
    const samples: Array<{ t: number; bytes: number }> = [];
    let totalBytes = 0;
    let steadyBytes = 0;
    let emaMbps = 0;
    const dlStart = performance.now();

    const dlTicker = setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - dlStart;
      const pct = Math.min(55, 10 + (elapsedMs / dlDurationMs) * 45);
      const cutoff = now - 2500;
      while (samples.length > 0 && samples[0].t < cutoff) samples.shift();
      const windowBytes = samples.reduce((acc, s) => acc + s.bytes, 0);
      const windowSpanSec =
        samples.length >= 2
          ? Math.max(0.3, (now - samples[0].t) / 1000)
          : Math.max(0.3, elapsedMs / 1000);
      if (windowBytes > 0) {
        const winMbps = (windowBytes * 8) / (windowSpanSec * 1_000_000);
        emaMbps = emaMbps === 0 ? winMbps : emaMbps * 0.72 + winMbps * 0.28;
        downloadMbps = Number(emaMbps.toFixed(2));
      }
      emit('download', downloadMbps, pct);
    }, 60);

    const runDlWorker = async (workerId: number) => {
      let urlIdx = workerId % dlUrls.length;
      let consecutiveFails = 0;
      while (!dlCtrl.signal.aborted && performance.now() - dlStart < dlDurationMs) {
        try {
          const res = await fetch(dlUrls[urlIdx % dlUrls.length](), {
            cache: 'no-store',
            headers: uaHeaders,
            signal: dlCtrl.signal,
          });
          if (!res.ok || !res.body) {
            urlIdx++;
            consecutiveFails++;
            if (consecutiveFails >= dlUrls.length * 2) break;
            await new Promise((r) => setTimeout(r, 200));
            continue;
          }
          consecutiveFails = 0;
          const reader = res.body.getReader();
          while (!dlCtrl.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              const now = performance.now();
              totalBytes += value.byteLength;
              if (now - dlStart >= DL_WARMUP_MS) {
                steadyBytes += value.byteLength;
              }
              samples.push({ t: now, bytes: value.byteLength });
            }
          }
        } catch {
          if (dlCtrl.signal.aborted) break;
          urlIdx++;
          consecutiveFails++;
          if (consecutiveFails >= dlUrls.length * 2) break;
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: DL_STREAMS }, (_, i) => runDlWorker(i)));
    } finally {
      clearTimeout(dlCapTimer);
      clearInterval(dlTicker);
    }
    const dlTotalMs = performance.now() - dlStart;
    const steadySec = (dlTotalMs - DL_WARMUP_MS) / 1000;
    if (steadyBytes > 0 && steadySec >= 2) {
      downloadMbps = Number(((steadyBytes * 8) / (steadySec * 1_000_000)).toFixed(2));
    } else if (emaMbps > 0) {
      downloadMbps = Number(emaMbps.toFixed(2));
    } else if (totalBytes > 0) {
      const dlElapsed = Math.max(0.3, dlTotalMs / 1000);
      downloadMbps = Number(((totalBytes * 8) / (dlElapsed * 1_000_000)).toFixed(2));
    }
    emit('download', downloadMbps, 55);
  } catch {}

  // 4. Multi-stream steady-state upload (3 parallel 1 MB continuous POST streams, no sleep, 10s)
  const upDurationMs = 10000;
  const UL_STREAMS = 3;
  const UL_WARMUP_MS = 1500;
  emit('upload', 0, 55);
  try {
    const upCtrl = new AbortController();
    const upCapTimer = setTimeout(() => upCtrl.abort(), upDurationMs);
    const chunkBytes = 1_000_000;
    const payload = new Uint8Array(chunkBytes);
    const upSamples: Array<{ t: number; bytes: number }> = [];
    let uploadedBytes = 0;
    let steadyUpBytes = 0;
    let emaUpMbps = 0;
    const upStart = performance.now();

    const upTicker = setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - upStart;
      const pct = Math.min(98, 55 + (elapsedMs / upDurationMs) * 43);
      const cutoff = now - 3000;
      while (upSamples.length > 0 && upSamples[0].t < cutoff) upSamples.shift();
      const windowBytes = upSamples.reduce((acc, s) => acc + s.bytes, 0);
      const windowSpanSec =
        upSamples.length >= 2
          ? Math.max(0.3, (now - upSamples[0].t) / 1000)
          : Math.max(0.3, elapsedMs / 1000);
      if (windowBytes > 0) {
        const winMbps = (windowBytes * 8) / (windowSpanSec * 1_000_000);
        emaUpMbps = emaUpMbps === 0 ? winMbps : emaUpMbps * 0.72 + winMbps * 0.28;
        uploadMbps = Number(emaUpMbps.toFixed(2));
      }
      emit('upload', uploadMbps, pct);
    }, 60);

    const runUlWorker = async () => {
      while (!upCtrl.signal.aborted && performance.now() - upStart < upDurationMs) {
        try {
          const res = await fetch(`https://speed.cloudflare.com/__up?r=${Date.now()}-${Math.random().toString(36).slice(2)}`, {
            method: 'POST',
            body: payload,
            headers: uaHeaders,
            signal: upCtrl.signal,
          });
          if (!res.ok) {
            await new Promise((r) => setTimeout(r, 200));
            continue;
          }
          const now = performance.now();
          uploadedBytes += chunkBytes;
          if (now - upStart >= UL_WARMUP_MS) {
            steadyUpBytes += chunkBytes;
          }
          upSamples.push({ t: now, bytes: chunkBytes });
        } catch {
          if (upCtrl.signal.aborted) break;
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: UL_STREAMS }, () => runUlWorker()));
    } finally {
      clearTimeout(upCapTimer);
      clearInterval(upTicker);
    }
    const upTotalMs = performance.now() - upStart;
    const steadyUpSec = (upTotalMs - UL_WARMUP_MS) / 1000;
    if (steadyUpBytes > 0 && steadyUpSec >= 2) {
      uploadMbps = Number(((steadyUpBytes * 8) / (steadyUpSec * 1_000_000)).toFixed(2));
    } else if (emaUpMbps > 0) {
      uploadMbps = Number(emaUpMbps.toFixed(2));
    } else if (uploadedBytes > 0) {
      const upElapsed = Math.max(0.3, upTotalMs / 1000);
      uploadMbps = Number(((uploadedBytes * 8) / (upElapsed * 1_000_000)).toFixed(2));
    }
    emit('upload', uploadMbps, 98);
  } catch {}

  emit('done', downloadMbps, 100);

  return {
    downloadMbps,
    uploadMbps,
    pingMs,
    jitterMs,
    publicIp,
    isp,
    city,
    testedAt: new Date().toISOString(),
  };
}

export async function runSystemDiagnostics(): Promise<DiagnosticFinding[]> {
  const history = loadRepairHistory();
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const sfcMs = history.lastSfcPassedAt ? Date.parse(history.lastSfcPassedAt) : 0;
  const dismMs = history.lastDismPassedAt ? Date.parse(history.lastDismPassedAt) : 0;
  const sinceMs = Math.max(
    sevenDaysAgoMs,
    Number.isFinite(sfcMs) ? sfcMs : 0,
    Number.isFinite(dismMs) ? dismMs : 0
  );
  const sinceIso = new Date(sinceMs).toISOString();

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $dnsOk = $false
    try {
      $r = Resolve-DnsName -Name 'cloudflare.com' -QuickTimeout -ErrorAction Stop
      if ($r) { $dnsOk = $true }
    } catch {}

    $critCount = 0
    try {
      $since = [DateTime]::Parse('${sinceIso}').ToLocalTime()
      $ev = @(Get-WinEvent -FilterHashtable @{
        LogName = 'System'
        Level = 1, 2
        StartTime = $since
        ProviderName = @('Microsoft-Windows-Kernel-Power','BugCheck','NTFS','disk','volmgr','WHEA-Logger','Microsoft-Windows-Kernel-General')
      } -MaxEvents 40 -ErrorAction Stop)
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

export interface TcpConnectionEntry {
  pid: number;
  processName: string;
  exePath: string;
  localAddress: string;
  localPort: number;
  remoteAddress: string;
  remotePort: number;
  state: 'Established' | 'Listen' | 'TimeWait' | 'CloseWait' | string;
}

export async function getActiveConnections(): Promise<TcpConnectionEntry[]> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $procMap = @{}
    Get-Process | ForEach-Object {
      $p = ''
      try { $p = $_.Path } catch {}
      $procMap[[int]$_.Id] = @{ name = [string]$_.ProcessName; path = if ($p) { [string]$p } else { '' } }
    }
    $conns = Get-NetTCPConnection -State Established,Listen,TimeWait,CloseWait -ErrorAction SilentlyContinue |
      Sort-Object @{ Expression = {
        switch ($_.State) {
          'Established' { 0 }
          'Listen' { 1 }
          default { 2 }
        }
      }}, LocalPort |
      Select-Object -First 150 |
      ForEach-Object {
        $info = $procMap[[int]$_.OwningProcess]
        [PSCustomObject]@{
          pid = [int]$_.OwningProcess
          processName = if ($info) { $info.name } else { "PID $($_.OwningProcess)" }
          exePath = if ($info) { $info.path } else { '' }
          localAddress = [string]$_.LocalAddress
          localPort = [int]$_.LocalPort
          remoteAddress = [string]$_.RemoteAddress
          remotePort = [int]$_.RemotePort
          state = [string]$_.State
        }
      }
    @($conns) | ConvertTo-Json -Compress
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  const parsed = parsePsJson<TcpConnectionEntry[] | TcpConnectionEntry | null>(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  return arr.filter((c) => c && typeof c.localPort === 'number');
}
