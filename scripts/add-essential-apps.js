const fs = require('fs');
const path = 'c:/projem/src/data/catalog.json';

const catalog = JSON.parse(fs.readFileSync(path, 'utf8'));
const existingIds = new Set(catalog.map((a) => a.id.toLowerCase()));
const existingNames = new Set(catalog.map((a) => a.name.toLowerCase()));

const additions = [
  // Browsers
  { name: 'Opera GX', id: 'Opera.OperaGX', category: 'Browsers', domain: 'opera.com', slug: 'operagx', publisher: 'Opera Software', officialUrl: 'https://www.opera.com/gx', desc: 'Oyuncular için CPU/RAM sınırlayıcılı özel tarayıcı', details: 'Opera GX, dahili Twitch/Discord entegrasyonu, ağ/CPU/RAM sınırlayıcıları ve ücretsiz VPN ile oyuncular için tasarlanmış modern tarayıcıdır.', features: ['CPU, RAM ve ağ kullanım sınırlayıcı', 'Dahili Discord ve Twitch kenar çubuğu', 'Ücretsiz reklam engelleyici ve VPN', 'GX Temalar ve özel ses efektleri'] },
  { name: 'Vivaldi', id: 'Vivaldi.Vivaldi', category: 'Browsers', domain: 'vivaldi.com', slug: 'vivaldi', publisher: 'Vivaldi Technologies', officialUrl: 'https://vivaldi.com', desc: 'Gelişmiş sekme yönetimi ve özelleştirilebilir tarayıcı', details: 'Vivaldi; sekme grupları, bölünmüş ekran, dahili e-posta/takvim ve üst düzey gizlilik ayarlarıyla ileri düzey kullanıcılar için geliştirilmiş Chromium tarayıcıdır.', features: ['Bölünmüş ekran ve sekme istifleme', 'Dahili reklam/izleyici engelleyici', 'E-posta, RSS ve notlar paneli', 'Tam klavye kısayolu özelleştirme'] },
  { name: 'Slack', id: 'SlackTechnologies.Slack', storeId: '9WZDNCRDK3WP', hasDual: true, category: 'Browsers', domain: 'slack.com', slug: 'slack', publisher: 'Salesforce / Slack', officialUrl: 'https://slack.com', desc: 'Ekipler için kanal tabanlı iş iletişim platformu', details: 'Slack; iş ve yazılım ekiplerinin kanallar, görüntülü görüşmeler ve uygulama entegrasyonlarıyla tek merkezden iletişim kurmasını sağlar.', features: ['Kanal ve konu (thread) tabanlı sohbet', 'Huddles sesli/görüntülü anlık görüşme', 'GitHub, Jira ve Google Drive entegrasyonu', 'Gelişmiş dosya ve mesaj arama'] },
  // Games & Media
  { name: 'qBittorrent', id: 'qBittorrent.qBittorrent', category: 'Games', domain: 'qbittorrent.org', slug: 'qbittorrent', publisher: 'The qBittorrent project', officialUrl: 'https://www.qbittorrent.org', desc: 'Reklamsız, hafif ve açık kaynak torrent istemcisi', details: 'qBittorrent, uTorrent yerine önerilen reklamsız, hızlı ve açık kaynaklı gelişmiş BitTorrent istemcisidir.', features: ['Tamamen reklamsız ve açık kaynak', 'Dahili torrent arama motoru ve RSS', 'IP filtreleme ve şifreli bağlantı', 'Sıralı indirme ve bant genişliği yönetimi'] },
  { name: 'Audacity', id: 'Audacity.Audacity', category: 'Games', domain: 'audacityteam.org', slug: 'audacity', publisher: 'Muse Group', officialUrl: 'https://www.audacityteam.org', desc: 'Ücretsiz ve açık kaynak ses kayıt ve düzenleme aracı', details: 'Audacity; podcast kaydı, gürültü azaltma, çok kanallı düzenleme ve VST eklenti desteği sunan popüler ses editörüdür.', features: ['Çok kanallı ses kayıt ve miksaj', 'Gürültü azaltma ve ekolayzır efektleri', 'WAV, MP3, FLAC, OGG format desteği', 'VST3 eklenti uyumluluğu'] },
  { name: 'Stremio', id: 'Stremio.Stremio', category: 'Games', domain: 'stremio.com', slug: 'stremio', publisher: 'Smart Code Ltd', officialUrl: 'https://www.stremio.com', desc: 'Modern eklenti destekli medya ve yayın merkezi', details: 'Stremio; film, dizi, YouTube ve canlı içerikleri tek bir modern arayüzde toplayan eklenti tabanlı medya merkezidir.', features: ['Tüm içerikler için tek kütüphane', 'Topluluk ve resmi eklenti ekosistemi', 'Cihazlar arası otomatik senkronizasyon', '4K HDR oynatma ve altyazı desteği'] },
  // Dev & AI
  { name: 'Node.js LTS', id: 'OpenJS.NodeJS.LTS', category: 'Dev', domain: 'nodejs.org', slug: 'nodejs', publisher: 'OpenJS Foundation', officialUrl: 'https://nodejs.org', desc: 'JavaScript ve TypeScript çalışma ortamı (LTS)', details: 'Node.js LTS, modern web, API, CLI ve masaüstü (Electron) geliştirme için kararlı uzun süreli destek sürümüdür.', features: ['Kararlı Long-Term Support sürümü', 'npm paket yöneticisi dahil', 'Yüksek performanslı V8 motoru', 'React, Vite ve Next.js için temel gereksinim'] },
  { name: 'Docker Desktop', id: 'Docker.DockerDesktop', category: 'Dev', domain: 'docker.com', slug: 'docker', publisher: 'Docker Inc.', officialUrl: 'https://www.docker.com/products/docker-desktop/', desc: 'Konteyner geliştirme ve WSL 2 orkestrasyon aracı', details: 'Docker Desktop; WSL 2 entegrasyonuyla uygulamalarınızı izole konteynerlerde hızlıca geliştirmenizi, test etmenizi ve çalıştırmanızı sağlar.', features: ['WSL 2 yüksek performanslı arka uç', 'Konteyner, imaj ve volume GUI yönetimi', 'Docker Compose ve Kubernetes desteği', 'Hazır geliştirici eklenti marketi'] },
  { name: 'Postman', id: 'Postman.Postman', category: 'Dev', domain: 'postman.com', slug: 'postman', publisher: 'Postman Inc.', officialUrl: 'https://www.postman.com', desc: 'REST, GraphQL ve WebSocket API test platformu', details: 'Postman; API isteklerini oluşturma, otomatik test yazma, ortam değişkenlerini yönetme ve dokümantasyon paylaşma aracıdır.', features: ['REST, GraphQL, gRPC ve WebSocket desteği', 'Koleksiyon ve ortam değişkeni yönetimi', 'Otomatik JavaScript test senaryoları', 'Takım içi çalışma alanı senkronizasyonu'] },
  { name: 'GitHub Desktop', id: 'GitHub.GitHubDesktop', category: 'Dev', domain: 'desktop.github.com', slug: 'githubdesktop', publisher: 'GitHub Inc.', officialUrl: 'https://desktop.github.com', desc: 'Görsel arayüzlü resmi Git ve GitHub istemcisi', details: 'GitHub Desktop; komut satırına gerek kalmadan branch, commit, merge ve pull request işlemlerini kolayca yönetmenizi sağlar.', features: ['Görsel diff ve satır bazlı commit seçimi', 'Kolay branch ve conflict çözümü', 'Tek tıkla GitHub repo klonlama ve PR açma', 'VS Code ve terminal entegrasyonu'] },
  { name: 'Notepad++', id: 'Notepad++.Notepad++', category: 'Dev', domain: 'notepad-plus-plus.org', slug: 'notepadplusplus', publisher: 'Don Ho', officialUrl: 'https://notepad-plus-plus.org', desc: 'Hafif, hızlı ve eklenti destekli metin/kod editörü', details: 'Notepad++; sözdizimi vurgulama, çoklu sekme, güçlü regex arama ve yüzlerce eklentiyle Windows için vazgeçilmez metin editörüdür.', features: ['Anında açılan ultra hafif yapı', '80+ dil için sözdizimi vurgulama', 'Regex ile toplu bul/değiştir', 'Makro kayıt ve zengin eklenti desteği'] },
  { name: 'Windows Terminal', id: 'Microsoft.WindowsTerminal', storeId: '9N0DX20HK701', hasDual: true, category: 'Dev', domain: 'microsoft.com', slug: 'windowsterminal', publisher: 'Microsoft Corporation', officialUrl: 'https://aka.ms/terminal', desc: 'Modern sekmeli PowerShell, CMD ve WSL terminali', details: "Windows Terminal; GPU hızlandırmalı metin çizimi, sekmeler, bölünmüş paneller ve özel temalarla Microsoft'un modern komut satırı aracıdır.", features: ['PowerShell, CMD, WSL ve Git Bash tek pencerede', 'Bölünmüş panel ve sekme yönetimi', 'GPU hızlandırmalı yüksek FPS metin motoru', 'JSON tabanlı tema ve kısayol özelleştirme'] },
  { name: 'Ollama', id: 'Ollama.Ollama', category: 'Dev', domain: 'ollama.com', slug: 'ollama', publisher: 'Ollama Inc.', officialUrl: 'https://ollama.com', desc: 'Bilgisayarınızda yerel LLM yapay zeka modelleri çalıştırın', details: 'Ollama; Llama, Qwen, Mistral ve DeepSeek gibi açık kaynak yapay zeka modellerini tamamen yerel donanımınızda tek komutla çalıştırmanızı sağlar.', features: ['NVIDIA/AMD GPU otomatik hızlandırma', 'Tamamen çevrimdışı ve gizlilik odaklı', 'Tek komutla model indirme ve sohbet', 'OpenAI uyumlu yerel REST API'] },
  // Hardware
  { name: 'HWiNFO64', id: 'REALiX.HWiNFO', category: 'Hardware', domain: 'hwinfo.com', slug: 'hwinfo', publisher: 'REALiX', officialUrl: 'https://www.hwinfo.com', desc: 'Detaylı donanım izleme, voltaj ve sıcaklık sensörleri', details: "HWiNFO64; işlemci, ekran kartı, anakart, RAM ve SSD'ye ait tüm sensör verilerini anlık ve yüksek doğrulukla raporlayan profesyonel araçtır.", features: ['Gerçek zamanlı tüm sensör ve voltaj takibi', 'Ayrıntılı donanım envanter raporu', 'Oyun içi OSD (RTSS) entegrasyonu', 'CSV loglama ve alarm eşikleri'] },
  { name: 'GPU-Z', id: 'TechPowerUp.GPU-Z', category: 'Hardware', domain: 'techpowerup.com', slug: 'gpuz', publisher: 'TechPowerUp', officialUrl: 'https://www.techpowerup.com/gpuz/', desc: 'Ekran kartı teknik özellikleri ve sensör analiz aracı', details: 'GPU-Z; NVIDIA, AMD ve Intel ekran kartlarının mimari, VRAM, saat hızı, BIOS ve canlı yük/sıcaklık verilerini gösterir.', features: ['Detaylı GPU mimari ve VRAM bilgisi', 'Canlı frekans, güç ve sıcaklık grafiği', 'BIOS yedekleme ve doğrulama', 'Dahili render testi aracı'] },
  { name: 'Fan Control', id: 'Rem0o.FanControl', category: 'Hardware', domain: 'getfancontrol.com', slug: 'fancontrol', publisher: 'Rem0o', officialUrl: 'https://getfancontrol.com', desc: 'Özelleştirilebilir kasa ve GPU fan eğrisi yöneticisi', details: 'Fan Control; işlemci, ekran kartı ve özel sıcaklık sensörlerine göre tüm sistem fanlarını akıllı eğrilerle yöneten hafif ve ücretsiz araçtır.', features: ['Özel fan eğrileri ve sensör karıştırma', 'Otomatik fan kalibrasyonu ve tespit', 'Hafif kaynak tüketimi ve sistem tepsisi modu', 'Farklı profiller arasında anında geçiş'] },
  // Security
  { name: 'Proton VPN', id: 'Proton.ProtonVPN', category: 'Security', domain: 'protonvpn.com', slug: 'protonvpn', publisher: 'Proton AG', officialUrl: 'https://protonvpn.com', desc: 'Kayıt tutmayan, açık kaynaklı ve güvenli VPN', details: 'Proton VPN; İsviçre gizlilik yasaları altında, kayıt tutmayan ve ücretsiz planı sınırsız veri sunan açık kaynaklı VPN hizmetidir.', features: ['Sınırsız ücretsiz sunucu seçeneği', 'Sıfır kayıt (No-Logs) ve açık kaynak', 'Kill Switch ve DNS sızıntı koruması', 'Yüksek hızlı WireGuard protokolü'] },
  { name: 'KeePassXC', id: 'KeePassXCTeam.KeePassXC', category: 'Security', domain: 'keepassxc.org', slug: 'keepassxc', publisher: 'KeePassXC Team', officialUrl: 'https://keepassxc.org', desc: 'Çevrimdışı, AES-256 şifreli açık kaynak parola kasası', details: 'KeePassXC; parolalarınızı buluta yüklemeden bilgisayarınızda güçlü şifreleme ile güvenle saklamanızı sağlar.', features: ['Tamamen çevrimdışı yerel şifreli kasa', 'AES-256 / ChaCha20 şifreleme', 'Tarayıcı otomatik doldurma eklentisi', 'Dahili TOTP (2FA) kod üreteci'] },
  // Tools
  { name: 'Notion', id: 'Notion.Notion', category: 'Tools', domain: 'notion.so', slug: 'notion', publisher: 'Notion Labs', officialUrl: 'https://www.notion.so', desc: 'Hepsi bir arada not, doküman ve proje yönetimi', details: 'Notion; not alma, görev listeleri, veritabanları, wiki ve ekip planlamasını tek bir modern çalışma alanında birleştirir.', features: ['Esnek blok tabanlı not ve doküman editörü', 'Kanban, tablo, takvim ve galeri görünümleri', 'Cihazlar arası bulut senkronizasyonu', 'Binlerce hazır şablon desteği'] },
  { name: 'Obsidian', id: 'Obsidian.Obsidian', category: 'Tools', domain: 'obsidian.md', slug: 'obsidian', publisher: 'Dynalist Inc.', officialUrl: 'https://obsidian.md', desc: 'Yerel Markdown tabanlı bilgi ve not ağı', details: 'Obsidian; notlarınızı tamamen yerel Markdown dosyaları olarak tutan, çift yönlü bağlantılar ve grafik görünümü sunan güçlü not uygulamasıdır.', features: ['%100 yerel ve açık Markdown dosyaları', 'İnteraktif bilgi grafiği (Graph View)', '1500+ topluluk eklentisi ve tema', 'Hızlı arama ve klavye odaklı kullanım'] },
  { name: 'LibreOffice', id: 'TheDocumentFoundation.LibreOffice', category: 'Tools', domain: 'libreoffice.org', slug: 'libreoffice', publisher: 'The Document Foundation', officialUrl: 'https://www.libreoffice.org', desc: 'Ücretsiz ve açık kaynak ofis paketi (Word/Excel/PPT)', details: 'LibreOffice; Writer, Calc, Impress ve Draw uygulamalarıyla Microsoft Office formatlarını destekleyen ücretsiz ofis paketidir.', features: ['DOCX, XLSX ve PPTX format uyumluluğu', 'Ücretsiz, reklamsız ve açık kaynak', 'Dahili PDF oluşturma ve düzenleme', 'Türkçe dil ve yazım denetimi desteği'] },
  { name: 'NanaZip', id: 'M2Team.NanaZip', storeId: '9N8G7TSCL18R', hasDual: true, category: 'Tools', domain: 'github.com', slug: 'nanazip', publisher: 'M2-Team', officialUrl: 'https://github.com/M2Team/NanaZip', desc: 'Modern Windows 11 sağ tık menülü 7-Zip alternatifi', details: 'NanaZip; 7-Zip tabanlı olup Windows 11 yeni bağlam menüsü, karanlık mod ve modern Fluent arayüz desteği eklenmiş arşiv yöneticisidir.', features: ['Windows 11 modern sağ tık menü entegrasyonu', '7Z, ZIP, RAR, TAR, ISO yüksek sıkıştırma', 'Otomatik koyu/açık tema uyumu', 'Açık kaynak ve reklamsız'] },
  { name: 'RustDesk', id: 'RustDesk.RustDesk', category: 'Tools', domain: 'rustdesk.com', slug: 'rustdesk', publisher: 'RustDesk', officialUrl: 'https://rustdesk.com', desc: 'Açık kaynaklı, hızlı AnyDesk/TeamViewer alternatifi', details: 'RustDesk; süre sınırı olmadan uzaktan masaüstü bağlantısı kurmanızı sağlayan ve kendi sunucunuzu kurmanıza izin veren açık kaynaklı araçtır.', features: ['Ücretsiz ve açık kaynak uzak masaüstü', 'Süre ve ticari kullanım sınırı yok', 'Dosya transferi ve panoyu paylaşma', 'Uçtan uca şifreli bağlantı'] },
  { name: 'WizTree', id: 'AntibodySoftware.WizTree', category: 'Tools', domain: 'diskanalyzer.com', slug: 'wiztree', publisher: 'Antibody Software', officialUrl: 'https://diskanalyzer.com', desc: 'Ultra hızlı disk alanı ve büyük dosya analiz aracı', details: 'WizTree; NTFS MFT tablosunu doğrudan okuyarak terabaytlık diskleri saniyeler içinde tarar ve en çok yer kaplayan dosya/klasörleri görselleştirir.', features: ["TreeSize'dan kat kat hızlı MFT taraması", 'Renkli TreeMap görsel boyut haritası', 'Büyük dosya/uzantı bazlı filtreleme', 'Ücretsiz kişisel kullanım'] },
];

let added = 0;
for (const a of additions) {
  if (existingIds.has(a.id.toLowerCase()) || existingNames.has(a.name.toLowerCase())) continue;
  catalog.push({
    id: a.id,
    name: a.name,
    category: a.category,
    wingetId: a.id,
    storeId: a.storeId || '',
    normalId: a.id,
    hasDual: Boolean(a.hasDual),
    storeOnly: false,
    downloadUrl: '',
    exePath: '',
    registryName: '',
    serviceName: '',
    slug: a.slug,
    domain: a.domain,
    iconUrl: '',
    localLogo: null,
    description: a.desc,
    details: a.details,
    publisher: a.publisher,
    officialUrl: a.officialUrl,
    features: a.features,
  });
  existingIds.add(a.id.toLowerCase());
  existingNames.add(a.name.toLowerCase());
  added++;
}

fs.writeFileSync(path, JSON.stringify(catalog, null, 2), 'utf8');
const uniqueIds = new Set(catalog.map((a) => a.id.toLowerCase())).size;
const uniqueNames = new Set(catalog.map((a) => a.name.toLowerCase())).size;
console.log(`Added ${added} apps. Total: ${catalog.length} | Unique IDs: ${uniqueIds} | Unique Names: ${uniqueNames}`);
