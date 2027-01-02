import type { AppLang } from './translations';

/**
 * Lossless Turkish -> English DOM translator.
 * Stores original Turkish text/attributes in WeakMaps so toggling back to 'tr'
 * restores the exact original strings without ever losing characters or breaking paths.
 */

const EXACT_EN: Record<string, string> = {
  // Navigation & Common
  'Genel Bakış': 'Dashboard',
  'Program Kurucu': 'App Installer',
  'Derin Kaldırıcı': 'Deep Uninstaller',
  'Disk Temizleyici': 'Disk Cleaner',
  'Disk Sağlığı': 'Disk Health',
  'Sistem İzleyici': 'System Monitor',
  'Optimizasyon': 'Optimizer',
  'Ağ & İnternet': 'Network & Internet',
  'Sistem Onarımı': 'System Repair',
  'Sistem Bileşeni': 'System Component',
  'Rapor ve Yedekleme': 'Reports and Backup',
  'Uygulama Listesini ve Ayarları Yedekle': 'Back Up App List and Settings',
  'Güvenlik': 'Security',
  'Gizlilik & Servisler': 'Privacy & Services',
  'Sürücüler': 'Drivers',
  'Başlangıç': 'Startup',
  'USB & Ventoy': 'USB & Ventoy',
  'Araç Kutusu': 'Toolkit',
  'Ayarlar': 'Settings',
  'Menüyü Daralt': 'Collapse Menu',
  'Hızlı Ara': 'Quick Search',
  'Yönetici': 'Admin',
  'Standart · Yükselt': 'Standard · Elevate',
  'Kuyruk': 'Queue',
  'Güncel': 'Up to Date',
  'Mevcut': 'Available',
  'Yenile': 'Refresh',
  'Temizle': 'Clear',
  'Ara...': 'Search...',
  'Kapat': 'Close',
  'İptal': 'Cancel',
  'Duraklat': 'Pause',
  'Devam Et': 'Resume',
  'Durdur': 'Stop',
  'Kaydet': 'Save',
  'Uygula': 'Apply',
  'Sil': 'Delete',
  'Kaldır': 'Remove',
  'Kur': 'Install',
  'Güncelle': 'Update',
  'Başlat': 'Start',
  'Onar': 'Repair',
  'Yedekle': 'Back Up',
  'Geri Yükle': 'Restore',
  'Tümü': 'All',
  'Evet': 'Yes',
  'Hayır': 'No',
  'Açık': 'On',
  'Kapalı': 'Off',
  'Aktif': 'Active',
  'Pasif': 'Inactive',
  'Önerilen': 'Recommended',
  'Bilinmiyor': 'Unknown',
  'Yükleniyor...': 'Loading...',
  'Taranıyor...': 'Scanning...',
  'İşleniyor...': 'Processing...',
  'Hazır': 'Ready',
  'Tamamlandı': 'Completed',
  'Hata': 'Error',
  'Uyarı': 'Warning',
  'Başarılı': 'Success',
  'Detaylar': 'Details',
  'Tümünü Seç': 'Select All',
  'Seçimi Temizle': 'Clear Selection',
  'Seçili': 'Selected',
  'Nasıl Çalışır?': 'How Does It Work?',
  'Yönetici Olarak Başlat': 'Restart as Admin',
  'İşlem Kuyruğu': 'Action Queue',
  'Kurulum Kuyruğu': 'Install Queue',
  'Canlı Günlük': 'Live Log',
  'İşlemi Durdur': 'Stop Action',
  'Seçilenleri Kur': 'Install Selected',
  'Yeniden Kur': 'Reinstall',
  'Bilgisayardan Kaldır': 'Uninstall',
  'Paneli daralt': 'Collapse panel',
  'Yalnızca seçimi temizle': 'Clear selection only',
  'Kuyrukta uygulama yok.': 'No apps in queue.',
  'Soldan uygulama seçin.': 'Select apps from the left.',
  'Katalogdan seçim yapın veya preset kullanın.': 'Pick apps from the catalog or use a preset.',
  'Klasör Seç': 'Choose Folder',
  'Dosya Seç': 'Choose File',
  'Dosya Konumunu Aç': 'Open File Location',
  'Konumu Aç': 'Open Location',
  'Panoya Kopyala': 'Copy to Clipboard',
  'Dışa Aktar': 'Export',
  'Rapor Oluştur': 'Generate Report',
  'Sınırsız': 'Unlimited',
  'Otomatik': 'Auto',
  'Otomatik (Önerilen)': 'Auto (Recommended)',
  'İndir': 'Download',
  'İndiriliyor...': 'Downloading...',
  'Şimdi Çalıştır': 'Run Now',
  'Şimdi Tara': 'Scan Now',
  'Tekrar Dene': 'Try Again',
  'Sonuç bulunamadı.': 'No results found.',
  'Henüz çalışmadı': 'Never run',

  // Settings page
  'Görünüm & Tercihler': 'Appearance & Preferences',
  'Tema, varsayılan indirme kaynağı, dil ve zamanlanmış bakım ayarları.': 'Theme, default install source, language, and scheduled maintenance settings.',
  'Tema': 'Theme',
  'Koyu': 'Dark',
  'Arayüz Stili': 'UI Style',
  'Sade · Mat (BatteryHub Tarzı)': 'Minimal · Matte (BatteryHub Style)',
  'Klasik · Neon Cam (Eski)': 'Classic · Neon Glass (Legacy)',
  'Değişiklikler anında uygulanır.': 'Changes apply immediately.',
  'Sade': 'Minimal',
  'Klasik': 'Classic',
  'Varsayılan Kurulum Kaynağı': 'Default Install Source',
  'Varsayılan Mimari': 'Default Architecture',
  'x64 (Önerilen)': 'x64 (Recommended)',
  'Masaüstü Kısayolu Oluştur': 'Create Desktop Shortcut',
  'Kurulum sonrası uygulamalar için masaüstü kısayolu ekler.': 'Creates desktop shortcuts for installed apps.',
  'Her Zaman Yönetici Olarak Başlat': 'Always Run as Administrator',
  'Uygulama açılışında otomatik olarak Yönetici yetkisi (UAC) talep eder.': 'Automatically requests Administrator privileges (UAC) on startup.',
  'Menü ve Komut Dili (TR / EN)': 'Menu and Command Language (TR / EN)',
  'Menü ve hızlı komut paleti dilini seçin.': 'Choose the interface and command palette language.',
  'ISO İndirme Hızı Limiti': 'ISO Download Speed Limit',
  'Araç Kutusu doğrudan ISO indirmeleri için maksimum hız sınırı (0 = sınırsız).': 'Maximum speed cap for direct ISO downloads (0 = unlimited).',
  'Kapatırken Sistem Tepsisine Küçült': 'Minimize to System Tray on Close',
  'Çarpıya basıldığında tepsi simgesi üzerinden arka planda çalışmaya devam eder.': 'Continues running in the background via the tray icon when closed.',
  'Zamanlanmış Otomatik Bakım': 'Scheduled Auto-Maintenance',
  'Belirlenen aralıkta güvenli Temp ve küçük resim önbelleklerini otomatik temizler.': 'Automatically cleans safe temp and thumbnail caches at the selected interval.',
  '7 günde bir': 'Every 7 days',
  '14 günde bir': 'Every 14 days',
  '30 günde bir': 'Every 30 days',
  'Sürüm & Güncelleme Merkezi': 'Release & Update Center',
  'Güncellemeleri Denetle': 'Check for Updates',
  'Denetleniyor...': 'Checking...',
  'Sürüm Notları': 'Release Notes',
  'Bu Sürümü İndir ve Kur': 'Download & Install This Release',
  'Mevcut Sürüm': 'Current Version',
  'En Güncel Sürüm': 'Latest Version',
  'Tümünü İndir': 'Download All',

  // Dashboard
  'Sistem Sağlığı': 'System Health',
  'Donanım Özeti': 'Hardware Summary',
  'Hızlı İşlemler': 'Quick Actions',
  'Kablosuz Cihaz Pilleri': 'Wireless Device Batteries',
  'Tümünü Gör': 'View All',
  'Anakart': 'Motherboard',
  'İşlemci': 'Processor',
  'Bellek': 'Memory',
  'Ekran Kartı': 'Graphics Card',
  'Depolama': 'Storage',
  'Ağ': 'Network',
  'İşletim Sistemi': 'Operating System',
  'Çalışma Süresi': 'Uptime',
  'Ekran': 'Display',
  'Soğutma': 'Cooling',
  'Kurulum Paketleri': 'Installation bundles',
  'Hariç tutulanlar': 'Excluded',
  'Sistem sağlık puanı': 'System health score',
  'Depolama haritası': 'Storage map',
  'Yüklü sürüm': 'Installed version',
  'Yeni sürüm': 'New version',
  'Güncellemelerden hariç tut': 'Exclude from updates',
  'Güncellemelere dahil et': 'Include in updates',
  'İşlem Geçmişi': 'Activity history',
  'Favoriler': 'Favorites',
  'Favorilere ekle': 'Add to favorites',
  'Favorilerden çıkar': 'Remove from favorites',
  'Seçimi geri al': 'Restore selection',
  'Kurulumu geri al': 'Undo installation',
  'Geçmişi temizle': 'Clear history',
  'Kaldırmayı onayla': 'Confirm uninstall',
  'Kayıtları sil': 'Delete records',
  'Yüklü Olmayan': 'Not installed',
  'Yüklü · Taşınabilir': 'Installed · Portable',
  'Node.js yüklü': 'Node.js installed',
  'Yüklü Uygulamalar': 'Installed Apps',
  'Güncelleme Bekleyen': 'Updates Available',
  'Programları Tara': 'Scan Programs',
  'Hızlı Temizlik': 'Quick Clean',
  'Hız Testi': 'Speed Test',
  'RAM Temizle': 'Clean RAM',
  'Bellek Kullanımı': 'Memory Usage',
  'CPU Kullanımı': 'CPU Usage',
  'GPU Sıcaklığı': 'GPU Temp',
  'Disk Alanı': 'Disk Space',

  // Catalog
  'Tarayıcılar': 'Browsers',
  'Oyunlar': 'Games',
  'Geliştirici': 'Developer',
  'Donanım': 'Hardware',
  'Araçlar': 'Tools',
  'Çalışma Zamanları': 'Runtimes',
  'Kurulu': 'Installed',
  'Güncelleme Var': 'Update Available',
  'Kuyruğa Ekle': 'Add to Queue',
  'Kuyruktan Çıkar': 'Remove from Queue',
  'Kuyrukta': 'In Queue',
  'Uygulama ara...': 'Search apps...',
  'Hazır Paketler': 'Presets',
  'Tümünü Kuyruğa Ekle': 'Add All to Queue',
  'Durumu Yenile': 'Refresh Status',
  'Yalnızca Kurulu': 'Installed Only',
  'Yalnızca Güncellenebilir': 'Upgradable Only',

  // Monitor & BatteryHub
  'Sensörler': 'Sensors',
  'Süreçler': 'Processes',
  'Kablosuz Piller': 'Wireless Batteries',
  'Canlı (1.5 sn)': 'Live (1.5 s)',
  'Duraklatıldı': 'Paused',
  'Standart RAM Temizleyici': 'Standard RAM Cleaner',
  'Bellek temizleniyor...': 'Cleaning memory...',
  'Sensörler okunuyor...': 'Reading sensors...',
  'Süreç veya PID ara...': 'Search process or PID...',
  'CPU Süresi': 'CPU Time',
  'Uygulama / Süreç': 'App / Process',
  'Durum / İmza': 'Status / Signature',
  'İşlem': 'Action',
  'Süreci Sonlandır': 'End Process',
  'Şüpheli Konum': 'Suspicious Path',
  'Bilinmeyen': 'Unknown',
  'İmzalı': 'Signed',
  'Sistem': 'System',
  'Canlı GPU telemetrisi için NVIDIA sürücüsü gerekir.': 'Live GPU telemetry requires an NVIDIA driver.',
  'Kablosuz Cihaz Pil Monitörü (BatteryHub)': 'Wireless Device Battery Monitor (BatteryHub)',
  'Görev Çubuğunda Aktif': 'Active in Taskbar',
  'Görev Çubuğundan Kaldır': 'Remove from Taskbar',
  'Görev Çubuğunda Göster': 'Show in Taskbar',
  'Motoru Güncelle': 'Update Engine',
  'Sürümü Güncelle': 'Update Version',
  'Son Sürüm Kurulu': 'Latest Version Installed',
  'Kopyalama iptal edildi': 'Copy cancelled',
  'Motoru Kur (~2.4 MB)': 'Install Engine (~2.4 MB)',
  'Desteklenmeyen Cihaz Bildir': 'Report Unsupported Device',
  'Windows başlangıcında başlat': 'Start with Windows',
  'Algılanan kablosuz pil verisi yok': 'No wireless battery data detected',
  'Şarj oluyor': 'Charging',
  'Uyku modunda': 'Sleeping',
  'Bağlı': 'Connected',
  'Üretici yazılımına (G HUB, Synapse, GG vb.) gerek kalmadan kablosuz kulaklık, fare, klavye ve kontrolcü pil yüzdelerini görev çubuğunda gösterir (~2 MB RAM).':
    'Shows wireless headset, mouse, keyboard, and controller battery percentages on the taskbar without vendor software (~2 MB RAM).',

  // Network & Speedtest
  'Hız Testini Başlat': 'Start Speed Test',
  'Test Ediliyor...': 'Testing...',
  'İndirme': 'Download',
  'Yükleme': 'Upload',
  'Gecikme': 'Ping',
  'Titreşim': 'Jitter',
  'Aktif Bağdaştırıcı & DNS': 'Active Adapter & DNS',
  'DNS Sunucuları': 'DNS Servers',
  'Ağ Onarım Araçları': 'Network Repair Tools',
  'DNS Önbelleğini Temizle': 'Flush DNS Cache',
  'Ağ Ayarlarını Sıfırla': 'Reset Network Stack',
  'Ping Testi': 'Ping Test',
  'Sistem Dosya Onarımı (SFC / DISM)': 'System File Repair (SFC / DISM)',
  'Geçmiş': 'History',
  'Geri Yükleme Noktaları': 'Restore Points',

  // Cleaner & Disk Health
  'Sistemi Tara': 'Scan System',
  'Seçilenleri Temizle': 'Clean Selected',
  'Temizleniyor...': 'Cleaning...',
  'Büyük Klasörler': 'Large Folders',
  'Sistem Dosyaları': 'System Files',
  'Sanal bellek disk alanı': 'Virtual memory paging file',
  'Hazırda bekletme dosyası': 'Hibernation image file',
  'Sıcaklık': 'Temperature',
  'Sağlık Durumu': 'Health Status',
  'İyi': 'Good',
  'Dikkat': 'Caution',
  'Kritik': 'Critical',
  'Seri Numarası': 'Serial Number',
  'Arabirim': 'Interface',
  'Aktarım Kipi': 'Transfer Mode',
  'Sürücü Harfi': 'Drive Letter',
  'Aygıt Yazılımı': 'Firmware',
  'Okunan Toplamı': 'Total Host Reads',
  'Yazılan Toplamı': 'Total Host Writes',
  'Çalışma Saati': 'Power-On Hours',
  'Çalıştırılma Sayısı': 'Power-On Count',
  'Çevirme Oranı': 'Rotation Rate',
  'Raporu Kopyala': 'Copy Report',

  // Optimizer / Security / Privacy / Drivers / Startup / Uninstaller
  'Güç Planı': 'Power Plan',
  'Yüksek Performans': 'High Performance',
  'Dengeli': 'Balanced',
  'Güç Tasarrufu': 'Power Saver',
  'Nihai Performans': 'Ultimate Performance',
  'Oyun Modu': 'Game Mode',
  'Windows Defender': 'Windows Defender',
  'Gerçek Zamanlı Koruma': 'Real-Time Protection',
  'Hızlı Tarama': 'Quick Scan',
  'Tam Tarama': 'Full Scan',
  'Güvenlik Duvarı': 'Firewall',
  'Gizlilik Ayarları': 'Privacy Settings',
  'Windows Servisleri': 'Windows Services',
  'Sürücü Yedekle': 'Back Up Drivers',
  'Sürücü Geri Yükle': 'Restore Drivers',
  'Sürücü Güncellemelerini Tara': 'Scan Driver Updates',
  'BIOS Bilgisi': 'BIOS Info',
  '· Güncelleme Önerilir': '· Update Recommended',
  'Windows Update Sürücüsü': 'Windows Update Driver',
  'Başlangıç Programları': 'Startup Programs',
  'Etkin': 'Enabled',
  'Devre Dışı': 'Disabled',
  'Derin Kaldır': 'Deep Uninstall',
  'Kalıntıları Tara': 'Scan Leftovers',
  'Klasörleri Atla': 'Skip Folders',
  'Seçili Klasörleri Sil ve Kayıt Defterine Geç': 'Delete Selected Folders & Next',
  'Dosya veya klasör kalıntısı bulunamadı.': 'No file or folder leftovers found.',
  'Kayıt defteri kalıntısı bulunamadı.': 'No registry leftovers found.',
  'Kalıntılar Siliniyor...': 'Deleting Leftovers...',

  // USB & Ventoy / Toolkit
  '1. Adım: USB Bellekleri Seç': 'Step 1: Select USB Drives',
  '2. Adım: Ventoy Kurulumu': 'Step 2: Ventoy Setup',
  "3. Adım: İşletim Sistemi Seç & .ISO İndir / USB'ye Kopyala": 'Step 3: Choose OS & Download / Copy .ISO',
  '4. Adım: Ventoy Menü ve Kurulum Ayarları': 'Step 4: Ventoy Menu & Setup Options',
  'USB Onar': 'Repair USB',
  'Ventoy Kurulu': 'Ventoy Installed',
  'Ventoy Kur': 'Install Ventoy',
  'Yedekle & Ventoy Kur': 'Backup & Install Ventoy',
  'Verileri Silmeden Ventoy\'u Güncelle': 'Update Ventoy (Keep Data)',
  'Ventoy\'u Kaldır': 'Uninstall Ventoy',
  'Gelişmiş Ventoy penceresini aç ↗': 'Open advanced Ventoy window ↗',
  'Gelişmiş Seçenekler (GPT/MBR, Win 11, Sıfırdan Kur)': 'Advanced Options (GPT/MBR, Win 11, Clean Install)',
  'Doğrudan .ISO İndir': 'Download .ISO Directly',
  'Hazır .ISO Seç ve USB\'ye Kopyala': 'Pick Local .ISO & Copy to USB',
  'ISO\'ları Yenile': 'Refresh ISOs',
  'Dosya Kilidi Bulucu': 'File Lock Finder',
  'Sağ Tık Menüsü': 'Context Menu',
  'Sistem Raporu (HTML)': 'System Report (HTML)',
  'Tam Yedekleme Paketi': 'Full Backup Bundle',
  'Hızlı Başlangıç': 'Quick Setup',
  '· Duraklatıldı': '· Paused',
  '· İptal Edildi': '· Cancelled',
  '· Tamamlandı': '· Completed',
  'İptal Edildi': 'Cancelled',
  'USB adı': 'USB name',
  'Denetimli klasör erişimi açık.': 'Controlled folder access is on.',
  'Menü Dili:': 'Menu Lang:',
  'Dil:': 'Lang:',
  'Dosya': 'File',
  'Klasör': 'Folder',
};

const PATTERN_RULES: Array<[RegExp, string]> = [
  [/^1\. Adım:\s*(.+)$/, 'Step 1: $1'],
  [/^2\. Adım:\s*(.+)$/, 'Step 2: $1'],
  [/^3\. Adım:\s*(.+)$/, 'Step 3: $1'],
  [/^4\. Adım:\s*(.+)$/, 'Step 4: $1'],
  [/^Adım (\d+) — (.+)$/, 'Step $1 — $2'],
  [/^(\d+) uygulama\s*·\s*Sürükleyip sıralayın$/, '$1 apps · Drag to reorder'],
  [/^Seçilenleri Kur \((\d+)\)$/, 'Install Selected ($1)'],
  [/^Yeniden Kur \((\d+)\)$/, 'Reinstall ($1)'],
  [/^Güncelle \((\d+)\)$/, 'Update ($1)'],
  [/^Bilgisayardan Kaldır \((\d+)\)$/, 'Uninstall ($1)'],
  [/^Seçili Sürücüleri Güncelle \((\d+)\)$/, 'Update Selected Drivers ($1)'],
  [/^Sorunlu PnP Aygıtları \((\d+)\)$/, 'Problem PnP Devices ($1)'],
  [/^Seçili:\s*(\d+) öğe(.*)$/, 'Selected: $1 items$2'],
  [/^Seçili:\s*(\d+) anahtar$/, 'Selected: $1 keys'],
  [/^Kalan:\s*~(.+)$/, 'ETA: ~$1'],
  [/^Mevcut:\s*(.+)$/, 'Current: $1'],
  [/^Tarih:\s*(.+)$/, 'Date: $1'],
  [/^(.+) yıllık\)$/, '$1 yr)'],
  [/^v([0-9.]+)\s*·\s*Güncel$/, 'v$1 · Up to Date'],
  [/^v([0-9.]+)\s+Mevcut(\s*↗)?$/, 'v$1 Available$2'],
  [/^Yeni sürüm mevcut:\s*(.+)$/, 'New version available: $1'],
  [/^([0-9]+) uygulama$/, '$1 apps'],
  [/^([0-9]+) dosya$/, '$1 files'],
  [/^([0-9]+) öğe$/, '$1 items'],
  [/^([0-9]+) kayıt$/, '$1 entries'],
  [/^Boş:\s*(.+)$/, 'Free: $1'],
  [/^Harf:\s*(.+)$/, 'Drive: $1'],
  [/^Çekirdek:\s*(.+)$/, 'Core: $1'],
  [/^Bellek:\s*(.+)$/, 'Memory: $1'],
  [/^Maks W:\s*(.+)$/, 'Max W: $1'],
  [/^Kayıt Defteri \(Regedit\) Kalıntıları \((\d+)\)$/, 'Registry Leftovers ($1)'],
  [/^Son Sürüm Kurulu \(v(.+)\)$/, 'Latest Version Installed (v$1)'],
  [/^Sürümü Güncelle \(v(.+)\)$/, 'Update Version (v$1)'],
  [/^Ventoy Zaten En Güncel Sürümde \(v(.+)\)$/, 'Ventoy Is Already Up to Date (v$1)'],
  [/^Ventoy v(.+)$/, 'Ventoy v$1'],
  [/^Ventoy Zaten Kurulu \((.+)\)$/, 'Ventoy Already Installed ($1)'],
  [/^USB'ye Kopyalanıyor\s*(.*)$/, 'Copying to USB $1'],
  [/^İndiriliyor\s*(.*)$/, 'Downloading $1'],
  [/^Son çalışma:\s*Henüz çalışmadı$/, 'Last run: Never'],
  [/^Son çalışma:\s*(.+)$/, 'Last run: $1'],
];

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'KBD', 'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'TEXTAREA']);
const ATTRS = ['placeholder', 'title', 'aria-label'] as const;

const origTextMap = new WeakMap<Text, string>();
const origAttrMap = new WeakMap<Element, Partial<Record<(typeof ATTRS)[number], string>>>();

let currentLang: AppLang = 'tr';
let observer: MutationObserver | null = null;
let isApplying = false;

function shouldSkipText(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (/^[A-Za-z]:\\/.test(s)) return true;
  if (/^(HKCU|HKLM|HKCR|HKEY_)/i.test(s)) return true;
  if (/^https?:\/\//i.test(s)) return true;
  return false;
}

function translateString(raw: string): string {
  if (shouldSkipText(raw)) return raw;
  const leading = raw.match(/^\s*/)?.[0] || '';
  const trailing = raw.match(/\s*$/)?.[0] || '';
  const core = raw.trim();

  const exact = EXACT_EN[core];
  if (exact) return `${leading}${exact}${trailing}`;

  for (const [re, rep] of PATTERN_RULES) {
    if (re.test(core)) {
      return `${leading}${core.replace(re, rep)}${trailing}`;
    }
  }
  return raw;
}

function isSkippedElement(el: Element | null): boolean {
  let cur = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute && cur.hasAttribute('data-no-translate')) return true;
    cur = cur.parentElement;
  }
  return false;
}

function applyToTextNode(node: Text): void {
  const parent = node.parentElement;
  if (!parent || isSkippedElement(parent)) return;

  if (currentLang === 'tr') {
    const orig = origTextMap.get(node);
    if (orig !== undefined && node.nodeValue !== orig) {
      node.nodeValue = orig;
    }
    return;
  }

  let orig = origTextMap.get(node);
  if (orig === undefined) {
    orig = node.nodeValue || '';
    const next = translateString(orig);
    if (next !== orig) {
      origTextMap.set(node, orig);
      node.nodeValue = next;
    }
  } else {
    const next = translateString(orig);
    if (node.nodeValue !== next) {
      node.nodeValue = next;
    }
  }
}

function applyToElementAttrs(el: Element): void {
  if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-translate')) return;
  let saved = origAttrMap.get(el);

  for (const attr of ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const val = el.getAttribute(attr) || '';
    if (currentLang === 'tr') {
      if (saved && saved[attr] !== undefined && val !== saved[attr]) {
        el.setAttribute(attr, saved[attr]!);
      }
      continue;
    }

    const orig = saved?.[attr] ?? val;
    const next = translateString(orig);
    if (next !== orig) {
      if (!saved) {
        saved = {};
        origAttrMap.set(el, saved);
      }
      if (saved[attr] === undefined) saved[attr] = orig;
      if (val !== next) el.setAttribute(attr, next);
    }
  }
}

function walkAndApply(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    applyToTextNode(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-translate')) return;
  applyToElementAttrs(el);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.nodeType === Node.TEXT_NODE) {
      applyToTextNode(node as Text);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      applyToElementAttrs(node as Element);
    }
  }
}

function flushRoot(): void {
  const root = document.getElementById('root');
  if (!root || isApplying) return;
  isApplying = true;
  try {
    walkAndApply(root);
  } finally {
    isApplying = false;
  }
}

export function installDomTranslator(lang: AppLang): () => void {
  currentLang = lang === 'en' ? 'en' : 'tr';
  document.documentElement.lang = currentLang;

  flushRoot();

  if (observer) {
    observer.disconnect();
    observer = null;
  }

  if (currentLang === 'en') {
    const root = document.getElementById('root');
    if (root) {
      let scheduled = false;
      const pendingNodes = new Set<Node>();
      observer = new MutationObserver((mutations) => {
        if (isApplying || currentLang !== 'en') return;
        for (const m of mutations) {
          if (m.type === 'childList') {
            m.addedNodes.forEach((n) => pendingNodes.add(n));
          } else if (m.type === 'characterData') {
            // Update stored original when React legitimately changes text
            if (m.target.nodeType === Node.TEXT_NODE) {
              const t = m.target as Text;
              const val = t.nodeValue || '';
              if (translateString(val) !== val) {
                origTextMap.set(t, val);
              }
              pendingNodes.add(t);
            }
          } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
            pendingNodes.add(m.target);
          }
        }
        if (!scheduled && pendingNodes.size > 0) {
          scheduled = true;
          queueMicrotask(() => {
            scheduled = false;
            if (isApplying || currentLang !== 'en') return;
            isApplying = true;
            try {
              pendingNodes.forEach((n) => walkAndApply(n));
              pendingNodes.clear();
            } finally {
              isApplying = false;
            }
          });
        }
      });
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['placeholder', 'title', 'aria-label'],
      });
    }
  }

  return () => {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  };
}
