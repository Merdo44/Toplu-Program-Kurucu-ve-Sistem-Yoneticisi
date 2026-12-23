import { escapePsString, parsePsJson, runPowerShell } from './psRunner';

export interface PrivacyToggleItem {
  id: string;
  title: string;
  description: string;
  enabled: boolean; // true = privacy protected (tracking/bloat disabled)
  requiresAdmin: boolean;
}

export interface ManagedServiceItem {
  name: string;
  displayName: string;
  description: string;
  status: 'Running' | 'Stopped' | 'Unknown';
  startType: 'Automatic' | 'Manual' | 'Disabled' | 'Unknown';
  safety: 'safe' | 'caution';
}

export interface PrivacyAndServicesState {
  toggles: PrivacyToggleItem[];
  services: ManagedServiceItem[];
  scorePercent: number;
}

interface ToggleDef {
  id: string;
  title: string;
  description: string;
  regPath: string;
  valueName: string;
  protectedVal: number;
  defaultVal: number;
  requiresAdmin: boolean;
}

const TOGGLE_DEFS: ToggleDef[] = [
  {
    id: 'telemetry',
    title: 'Windows Telemetri & Tanılama',
    description: 'Microsoft sunucularına gönderilen kullanım ve tanılama verilerini en aza indirir.',
    regPath: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection',
    valueName: 'AllowTelemetry',
    protectedVal: 0,
    defaultVal: 1,
    requiresAdmin: true,
  },
  {
    id: 'advertisingId',
    title: 'Reklam Kimliği (Advertising ID)',
    description: 'Uygulamaların hedefli reklam için benzersiz cihaz kimliği kullanmasını engeller.',
    regPath: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo',
    valueName: 'Enabled',
    protectedVal: 0,
    defaultVal: 1,
    requiresAdmin: false,
  },
  {
    id: 'copilot',
    title: 'Windows Copilot',
    description: 'Görev çubuğu ve sistem genelindeki Windows Copilot yapay zeka entegrasyonunu kapatır.',
    regPath: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot',
    valueName: 'TurnOffWindowsCopilot',
    protectedVal: 1,
    defaultVal: 0,
    requiresAdmin: false,
  },
  {
    id: 'recall',
    title: 'Windows Recall / AI Ekran Analizi',
    description: 'Ekran görüntüsü tabanlı AI veri analizini ve Recall kayıtlarını devre dışı bırakır.',
    regPath: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsAI',
    valueName: 'DisableAIDataAnalysis',
    protectedVal: 1,
    defaultVal: 0,
    requiresAdmin: false,
  },
  {
    id: 'bingSearch',
    title: 'Başlat Menüsü Web / Bing Araması',
    description: 'Başlat menüsünde yerel arama yaparken web önerilerini ve Bing sorgularını kapatır.',
    regPath: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer',
    valueName: 'DisableSearchBoxSuggestions',
    protectedVal: 1,
    defaultVal: 0,
    requiresAdmin: false,
  },
  {
    id: 'suggestions',
    title: 'Başlat & Sistem Reklam Önerileri',
    description: 'Başlat menüsü ve sistem ayarlarındaki önerilen uygulama/reklam bildirimlerini kapatır.',
    regPath: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager',
    valueName: 'SubscribedContent-338389Enabled',
    protectedVal: 0,
    defaultVal: 1,
    requiresAdmin: false,
  },
  {
    id: 'activityHistory',
    title: 'Etkinlik Geçmişi (Activity Feed)',
    description: 'Windows zaman çizelgesi ve bulut etkinlik geçmişi toplamayı durdurur.',
    regPath: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System',
    valueName: 'EnableActivityFeed',
    protectedVal: 0,
    defaultVal: 1,
    requiresAdmin: true,
  },
  {
    id: 'wer',
    title: 'Windows Hata Raporlama (WER)',
    description: 'Uygulama çökmelerinde Microsoft’a otomatik hata raporu gönderilmesini kapatır.',
    regPath: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting',
    valueName: 'Disabled',
    protectedVal: 1,
    defaultVal: 0,
    requiresAdmin: true,
  },
  {
    id: 'backgroundApps',
    title: 'Arka Plan Uygulama İzinleri',
    description: 'Mağaza uygulamalarının siz kullanmadığınızda arka planda çalışmasını engeller.',
    regPath: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications',
    valueName: 'GlobalUserDisabled',
    protectedVal: 1,
    defaultVal: 0,
    requiresAdmin: false,
  },
  {
    id: 'clipboardSync',
    title: 'Pano Bulut Senkronizasyonu',
    description: 'Kopyalanan metin ve verilerin cihazlar arası Microsoft bulutuna gitmesini kapatır.',
    regPath: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System',
    valueName: 'AllowCrossDeviceClipboard',
    protectedVal: 0,
    defaultVal: 1,
    requiresAdmin: true,
  },
];

interface ServiceDef {
  name: string;
  displayName: string;
  description: string;
  safety: 'safe' | 'caution';
}

const SERVICE_DEFS: ServiceDef[] = [
  { name: 'DiagTrack', displayName: 'Bağlı Kullanıcı Deneyimleri ve Telemetri', description: 'Microsoft telemetri ve tanılama veri toplama servisi.', safety: 'safe' },
  { name: 'dmwappushservice', displayName: 'WAP Anında İletme Mesajlaşma', description: 'Telemetri verilerini yönlendiren cihaz yönetim servisi.', safety: 'safe' },
  { name: 'SysMain', displayName: 'SysMain (Superfetch)', description: 'Sık kullanılan uygulamaları RAM’de ön yükler (SSD’de kapatılabilir).', safety: 'caution' },
  { name: 'WSearch', displayName: 'Windows Search (Dizin Oluşturma)', description: 'Dosya arama dizinini arka planda günceller.', safety: 'caution' },
  { name: 'Spooler', displayName: 'Yazdırma Biriktiricisi (Print Spooler)', description: 'Yazıcı kullanmıyorsanız güvenle durdurulabilir.', safety: 'caution' },
  { name: 'Fax', displayName: 'Faks Hizmeti', description: 'Eski faks gönderim/alım servisi.', safety: 'safe' },
  { name: 'MapsBroker', displayName: 'İndirilen Haritalar Yöneticisi', description: 'Çevrimdışı Windows Haritalar güncelleme servisi.', safety: 'safe' },
  { name: 'XblAuthManager', displayName: 'Xbox Live Kimlik Doğrulama', description: 'Xbox ve Microsoft Store oyunları kullanmıyorsanız kapatılabilir.', safety: 'caution' },
  { name: 'XblGameSave', displayName: 'Xbox Live Oyun Kaydetme', description: 'Xbox bulut kayıt eşitleme servisi.', safety: 'caution' },
  { name: 'XboxGipSvc', displayName: 'Xbox Aksesuar Yönetimi', description: 'Xbox kontrolcü aksesuar yönetimi.', safety: 'caution' },
  { name: 'XboxNetApiSvc', displayName: 'Xbox Live Ağ Hizmeti', description: 'Xbox çevrimiçi çok oyunculu ağ servisi.', safety: 'caution' },
  { name: 'WerSvc', displayName: 'Windows Hata Raporlama Hizmeti', description: 'Çökme raporlarını toplar ve gönderir.', safety: 'safe' },
  { name: 'RemoteRegistry', displayName: 'Uzak Kayıt Defteri', description: 'Kayıt defterine uzaktan erişime izin verir (güvenlik için kapalı önerilir).', safety: 'safe' },
  { name: 'WMPNetworkSvc', displayName: 'Windows Media Player Ağ Paylaşımı', description: 'Ağda eski WMP medya paylaşım servisi.', safety: 'safe' },
];

const SERVICE_ALLOWLIST = new Set(SERVICE_DEFS.map((s) => s.name.toLowerCase()));

async function readToggleStates(): Promise<PrivacyToggleItem[]> {
  const payload = JSON.stringify(
    TOGGLE_DEFS.map((d) => ({
      id: d.id,
      regPath: d.regPath,
      valueName: d.valueName,
      protectedVal: d.protectedVal,
    }))
  ).replace(/'/g, "''");

  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $defs = ('${payload}' | ConvertFrom-Json)
    $out = @()
    foreach ($d in $defs) {
      $val = $null
      if (Test-Path -LiteralPath $d.regPath) {
        $prop = Get-ItemProperty -LiteralPath $d.regPath -Name $d.valueName -ErrorAction SilentlyContinue
        if ($null -ne $prop) {
          $val = $prop.$($d.valueName)
        }
      }
      $isProt = ($null -ne $val) -and ([int]$val -eq [int]$d.protectedVal)
      $out += [PSCustomObject]@{ id = $d.id; enabled = $isProt }
    }
    @($out) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 10000 });
  const parsed = parsePsJson<Array<{ id: string; enabled: boolean }> | { id: string; enabled: boolean } | null>(
    res.stdout,
    []
  );
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const stateMap = new Map(arr.map((x) => [x.id, Boolean(x.enabled)]));

  return TOGGLE_DEFS.map((d) => ({
    id: d.id,
    title: d.title,
    description: d.description,
    enabled: stateMap.get(d.id) ?? false,
    requiresAdmin: d.requiresAdmin,
  }));
}

export async function getManagedServices(): Promise<ManagedServiceItem[]> {
  const namesPs = SERVICE_DEFS.map((s) => `'${escapePsString(s.name)}'`).join(',');
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $names = @(${namesPs})
    $out = @()
    foreach ($n in $names) {
      $svc = Get-Service -Name $n -ErrorAction SilentlyContinue
      if ($svc) {
        $out += [PSCustomObject]@{
          name = [string]$svc.Name
          status = [string]$svc.Status
          startType = [string]$svc.StartType
        }
      }
    }
    @($out) | ConvertTo-Json -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 10000 });
  const parsed = parsePsJson<
    Array<{ name: string; status: string; startType: string }> | { name: string; status: string; startType: string } | null
  >(res.stdout, []);
  const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const liveMap = new Map(arr.map((x) => [x.name.toLowerCase(), x]));

  return SERVICE_DEFS.map((def) => {
    const live = liveMap.get(def.name.toLowerCase());
    const st = live?.status === 'Running' ? 'Running' : live?.status === 'Stopped' ? 'Stopped' : 'Unknown';
    const tp =
      live?.startType === 'Automatic'
        ? 'Automatic'
        : live?.startType === 'Manual'
          ? 'Manual'
          : live?.startType === 'Disabled'
            ? 'Disabled'
            : 'Unknown';
    return {
      name: def.name,
      displayName: def.displayName,
      description: def.description,
      status: st,
      startType: tp,
      safety: def.safety,
    };
  });
}

export async function getPrivacyState(): Promise<PrivacyAndServicesState> {
  const [toggles, services] = await Promise.all([readToggleStates(), getManagedServices()]);
  const protectedCount = toggles.filter((t) => t.enabled).length;
  const scorePercent = toggles.length > 0 ? Math.round((protectedCount / toggles.length) * 100) : 0;
  return { toggles, services, scorePercent };
}

export async function setPrivacyToggle(
  id: string,
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  const def = TOGGLE_DEFS.find((d) => d.id === id);
  if (!def) return { success: false, error: 'Bilinmeyen gizlilik ayarı.' };

  const targetVal = enabled ? def.protectedVal : def.defaultVal;
  const script = `
    try {
      if (-not (Test-Path -LiteralPath '${escapePsString(def.regPath)}')) {
        New-Item -Path '${escapePsString(def.regPath)}' -Force -ErrorAction Stop | Out-Null
      }
      New-ItemProperty -Path '${escapePsString(def.regPath)}' -Name '${escapePsString(def.valueName)}' -Value ${targetVal} -PropertyType DWord -Force -ErrorAction Stop | Out-Null
      Write-Output 'OK'
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    }
  `;

  const res = await runPowerShell(script, { timeoutMs: 8000 });
  if (res.stdout.includes('OK')) return { success: true };
  const errMatch = res.stdout.match(/ERR:(.+)/);
  return {
    success: false,
    error: errMatch ? errMatch[1].trim() : 'Yönetici izni gerekli olabilir.',
  };
}

export async function applyPrivacyProfile(
  profile: 'recommended' | 'default'
): Promise<{ success: boolean; applied: number; failed: number; state: PrivacyAndServicesState }> {
  let applied = 0;
  let failed = 0;
  const wantProtected = profile === 'recommended';
  for (const def of TOGGLE_DEFS) {
    const r = await setPrivacyToggle(def.id, wantProtected);
    if (r.success) applied++;
    else failed++;
  }
  const state = await getPrivacyState();
  return { success: applied > 0 || failed === 0, applied, failed, state };
}

export async function setServiceState(
  name: string,
  action: 'start' | 'stop' | 'disable' | 'manual' | 'auto'
): Promise<{ success: boolean; error?: string }> {
  if (!SERVICE_ALLOWLIST.has((name || '').toLowerCase())) {
    return { success: false, error: 'Bu servis güvenlik nedeniyle düzenlenemez.' };
  }
  const safeName = escapePsString(name);
  let cmd = '';
  switch (action) {
    case 'start':
      cmd = `Start-Service -Name '${safeName}' -ErrorAction Stop`;
      break;
    case 'stop':
      cmd = `Stop-Service -Name '${safeName}' -Force -ErrorAction Stop`;
      break;
    case 'disable':
      cmd = `Set-Service -Name '${safeName}' -StartupType Disabled -ErrorAction Stop; Stop-Service -Name '${safeName}' -Force -ErrorAction SilentlyContinue`;
      break;
    case 'manual':
      cmd = `Set-Service -Name '${safeName}' -StartupType Manual -ErrorAction Stop`;
      break;
    case 'auto':
      cmd = `Set-Service -Name '${safeName}' -StartupType Automatic -ErrorAction Stop`;
      break;
  }

  const script = `
    try {
      ${cmd}
      Write-Output 'OK'
    } catch {
      Write-Output "ERR:$($_.Exception.Message)"
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  if (res.stdout.includes('OK')) return { success: true };
  const errMatch = res.stdout.match(/ERR:(.+)/);
  return {
    success: false,
    error: errMatch ? errMatch[1].trim() : 'Servis değiştirilemedi (Yönetici izni gerekir).',
  };
}
