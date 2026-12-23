# 🚀 System Manager Pro v3.2.0

<p align="center">
  <img src="assets/icon.png" width="84" alt="System Manager Pro Logo" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/sürüm-v3.2.0-3b82f6?style=for-the-badge" alt="Version" />
  <img src="https://img.shields.io/badge/Electron-33-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Platform-Windows%20x64%2Fx86%20%7C%20macOS-10b981?style=for-the-badge" alt="Platforms" />
</p>

<p align="center">
  Modern <strong>Fluent 2 / Glassmorphism</strong> arayüzlü toplu yazılım kurucu (147 doğrulanmış uygulama), <strong>Revo tarzı 4 adımlı derin kaldırıcı</strong>, <strong>win-forge tarzı disk temizleyici + büyük dosya bulucu (100 MB+)</strong>, <strong>CrystalDiskInfo tarzı Disk Sağlığı &amp; S.M.A.R.T. monitörü</strong>, <strong>donanım-duyarlı Optimizasyon &amp; Oyun GPU Merkezi</strong>, <strong>Ağ, DNS &amp; Sistem Onarım Merkezi</strong>, sürücü güncelleyici, başlangıç yöneticisi, canlı donanım &amp; USB izleme ve Windows Defender yönetim paneli.
</p>

> Eski PowerShell + WPF sürümü (`v1`) referans amaçlı `legacy/` klasöründe korunmaktadır.

---

## 📸 Ekran Görüntüleri & Arayüz Tanıtımı

### 1. Canlı Sistem Özeti (Dashboard) — Donanım, RAM & USB Bellekler
Anlık CPU, RAM ve disk kullanımı, anakart modeli, işlemci/ekran kartı bilgileri, RAM modülleri (GB, DDR, MHz, Dual/Single Channel) ve takılı USB bellekler tek ekranda.

<p align="center">
  <img src="assets/preview_dashboard.png" alt="System Manager Pro Genel Bakış" width="96%" />
</p>

### 2. Program Kurucu (161 Uygulama) — Sağa Sabitlenmiş İşlem Kuyruğu
WinGet & Microsoft Store çift kaynak desteği, **Tümünü Seç / Seçimi Temizle / Tümünü Güncelle**, hazır paket ön ayarları (*Temel Kurulum*, *Oyuncu Paketi*, *Geliştirici & AI*, *İçerik Üreticisi*), JSON profil içe/dışa aktarma ve sağda otomatik açılan **İşlem Kuyruğu** paneli (*Seçilenleri Kur*, *Güncelle*, *Bilgisayardan Kaldır*).

<p align="center">
  <img src="assets/preview_catalog.png" alt="System Manager Pro Program Kurucu" width="96%" />
</p>

### 3. Revo Tarzı 4 Adımlı Derin Kaldırıcı · win-forge Disk Temizleyici
Gerçek Windows `.exe` ikonları ve `robocopy` destekli gerçek boyut (MB/GB) hesaplaması; **1. Kaldır → 2. Klasörler → 3. Kayıt Defteri (Regedit) → 4. Özet** onaylı temizlik sihirbazı. Disk Temizleyici ise 10 kategoride *Güvenli / Koşullu* ayrımı, aktif Windows Update uyarısı ve `C:\` büyük klasör analizi sunar.

<p align="center">
  <img src="assets/preview_uninstaller.png" alt="Derin Kaldırıcı" width="48%" />
  &nbsp;
  <img src="assets/preview_cleaner.png" alt="Disk Temizleyici" width="48%" />
</p>

### 4. Windows Defender & Tehdit Koruması
Canlı koruma durumu, imza ve motor sürümü, **Gerçek Zamanlı Koruma** açma/kapama anahtarı, Windows Güvenliği kısayolu, imza güncelleme ve Hızlı / Tam / Özel klasör tarama motoru.

<p align="center">
  <img src="assets/preview_security.png" alt="Windows Defender & Güvenlik" width="96%" />
</p>

---

## 📦 İndirme (GitHub Releases)

En güncel sürüm paketlerini [GitHub Releases](https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest) sayfasından indirebilirsiniz:

| Platform | Mimari | Kurulumlu | Taşınabilir (Kurulumsuz) | Arşiv |
| :--- | :--- | :--- | :--- | :--- |
| **Windows** | 64-bit (`x64`) | `SystemManagerPro-2.7.1-x64-Setup.exe` | `SystemManagerPro-2.7.1-x64-Portable.exe` | `SystemManagerPro-2.7.1-x64.zip` |
| **Windows** | 32-bit (`x86`) | `SystemManagerPro-2.7.1-x86-Setup.exe` | `SystemManagerPro-2.7.1-x86-Portable.exe` | `SystemManagerPro-2.7.1-x86.zip` |
| **macOS** | Apple Silicon (`arm64`) | `SystemManagerPro-2.7.1-mac-arm64.dmg` | — | `SystemManagerPro-2.7.1-mac-arm64.zip` |
| **macOS** | Intel (`x64`) | `SystemManagerPro-2.7.1-mac-x64.dmg` | — | `SystemManagerPro-2.7.1-mac-x64.zip` |

> **Not:** WinGet, PowerShell, Kayıt Defteri, Sürücü ve Windows Defender modülleri Windows'a özeldir. macOS paketleri arayüz ve genel görünüm için derlenir. GitHub Actions (`.github/workflows/release.yml`) yeni bir `v*` etiketi push edildiğinde tüm paketleri otomatik derleyip yayınlar.

---

## ✨ Neler Yeni? (v2.7.0)

- **🛍️ Microsoft Store `--architecture` Hatası Düzeltildi:** `Instagram` ve diğer Store uygulamalarının *"Paket bulunamadı"* hatası giderildi; `%100` doğrulanmış **147 uygulamalık** katalog.
- **🧹 OBS Studio / Zen Browser / VLC Derin Temizlik Düzeltmesi:** 3+ harfli tokenlar, birleşik/tireli varyantlar, `LocalLow` ve `HKCU\SOFTWARE\Classes` taraması eklendi (`OBS` 3, `Zen` 3, `VLC` 2 kalıntı bulundu).
- **🧠 Akıllı Kuyruk Butonları & Toggle `Kuyruk`:** Kurulu olmayan uygulamada yalnızca *Seçilenleri Kur* görünür; üstteki *Kuyruk* butonu tekrar basınca kapanır; *Özet* penceresinde uygulama logoları ve kaldırma sonrası **derin temizlik** seçeneği.
- **✅ Gerçek Uçtan Uca (E2E) Doğrulama:** `PeaZip 11.4.0` kuruldu → `11.5.0`'a güncellendi → kaldırıldı → 2 kalıntı klasör bulundu ve temizlendi.

### v2.6.1 Öne Çıkanlar

- **⚡ Tam Görev Yöneticisi Başlangıç Desteği (`16 → 38`):** Kayıt Defteri ve Başlangıç Klasörüne ek olarak **UWP / Microsoft Store `StartupTask`** uygulamaları ve **Logon Zamanlanmış Görevler** eklendi; gereksiz *Kayıt Defteri* etiketleri temizlendi.
- **🔢 Doğru Güncelleme Sayısı:** `Genel Bakış` üzerindeki *Bekleyen Güncelleme* sayısı artık `Program Kurucu`'daki *Tümünü Güncelle* sayısıyla birebir eşleşiyor.
- **⌨️ / 🖱️ Ayrı Klavye & Fare Kartları:** Her cihaz kendi simgesiyle ayrı kartta; DualSense / gamepad tak-çıkar algılama gecikmesi `10s → 2.5s`.

### v2.6.0 Öne Çıkanlar

- **📌 Masaüstü İkon `(X, Y)` Konumu Koruma:** Win32 `SysListView32` ile güncelleme öncesi ikon koordinatları yedeklenir ve güncelleme sonrası tam eski yerine geri konur.
- **🖥️ Doğru Monitör & Gerçek Fare/Klavye Markaları:** `d.label` eşleştirmesiyle monitör/Hz tersliği düzeltildi (`ASUS VG27AQL3A · 180 Hz`, `MSI MAG272CQR · 165 Hz`); `DEVPKEY_Device_BusReportedDeviceDesc` ile gerçek fare/klavye adı (`SteelSeries Apex Pro`, `SCYROX 8K Dongle`).
- **⚡ Akıllı Güncelleme Retry & Sahte Güncelleme Temizliği:** `Unknown` sürümler filtrelenir; `0x8A15008E` / `0x8A150030` hatalarında otomatik `--force` kurulum denenir.
- **☀️ Açık Tema Kontrastı & Kuyruk `×` Düzeltmesi:** Tüm rozet/sekme/sayaç renkleri beyaz temada tam okunaklı hale getirildi; `Reorder.Item` içindeki `×` kaldırma butonu düzeltildi.
- **⭐ Önerilen Rozeti & Disk Temizleyici:** 12 temel uygulamaya *Önerilen* rozeti/sekmesi, `qBittorrent` (`Araçlar`) + `uTorrent Web`, özel Fluent checkbox'lar, tüm disklerde (`C:`, `D:`...) tarama, *Uygulama Önbellekleri* kategorisi ve *şifre/geçmiş silinmez* güvence notu.

### v2.5.0 Öne Çıkanlar

- **🛠️ Kuyruk & "Temizle" Donma Hatası Düzeltildi:** `QueueDrawer` içindeki çıkış kilitlenmesi kaldırıldı, `TitleBar` (`z-[80]`) artık her zaman en üstte ve tıklanabilir.
- **📊 Satır İçi Canlı İlerleme Çubuğu:** Kuyruktaki her uygulama için **yeşil 0→100%** dolgu, **sarı uyarı** (zaten güncel / yeniden başlatma) ve **kırmızı hata** (hata verdiği yüzdede durur).
- **🌐 Türkçe / İngilizce Canlı Günlük (`TR | EN`):** WinGet çıktıları anlık Türkçeye çevrilir; tek tıkla `TR`/`EN` geçişi yapılır ve iç log kutusu otomatik aşağı kayar.
- **✅ Toplu İşlem Özet Penceresi (`BatchSummaryModal`):** Başarılı, Uyarı ve Başarısız listesi Türkçe neden/kodlarla gösterilir; *Başarısızları Tekrar Dene* ve *Başarılıları Kuyruktan Temizle* butonları.

### v2.4.0 Öne Çıkanlar

- **🖥️ Monitör Hz/Çözünürlük & Gerçek Çevre Birimi Markaları:** Monitör başına çözünürlük, yenileme hızı (`Hz`) ve *Ana* ekran rozeti; gerçek marka/model klavye/fare/gamepad algılama (`SteelSeries Apex Pro` vb.).
- **🌐 Detaylı Ağ & Modem Kartı:** `Kablolu (Ethernet)` / `Wi-Fi · SSID`, IPv4, Alt Ağ Maskesi, Ağ Geçidi / Modem, DNS sunucuları ve DHCP bilgisi.
- **💾 Kalan Boş Depolama Rozeti:** Disk kartlarında kullanılan/toplam bilgisinin yanında belirgin **`XX GB boş`** rozeti.
- **🛡️ Başlangıçta Yönetici Modu Sorusu:** İlk açılışta *Yönetici Aç & Her Zaman Hatırla*, *Sadece Şimdi Yönetici Aç* veya *Standart Devam Et* seçenekleri + Ayarlar anahtarı.
- **🔀 Sürücü Sıralama & İmza Filtresi:** 6 sütunda tıklanabilir A→Z / Z→A sıralama + `Tümü / İmzalı / İmzasız` filtresi.
- **🏷️ Temiz Başlangıç Adları & Gelişmiş İkonlar:** `MicrosoftEdgeAutoLaunch_...` → `Microsoft Edge`, `electron.app.Bitwarden` → `Bitwarden`, `LGHUB` → `Logitech G HUB`; araç ve oyunlar için akıllı ikon çözümleme.

### v2.3.0 Öne Çıkanlar

- **⚡ Hızlı Ayrık GitHub Release Hattı:** Windows (`x64`/`ia32` Setup.exe, Portable.exe, .zip) artık macOS kuyruğunu beklemeden ~4 dakikada doğrudan GitHub Releases'e yayınlanır; macOS (`.dmg`, `.zip`) hazır olunca aynı sürüme eklenir.
- **🖱️ Bağlı Cihazlar & Çevre Birimleri (`Dashboard`):** Canlı monitörler (`WmiMonitorID`), klavye, fare, gamepad/kontrolcü, ses & mikrofon cihazları ve ağ/modem (adapter, gateway IP, Wi-Fi SSID).
- **🔗 Güncellemede Kısayol & Özel İkon Koruma:** `winget upgrade` öncesi masaüstü `.lnk` kısayolları ve özel ikonları yedeklenir, güncelleme sonrası sıfırlanmış veya silinmişse otomatik geri yüklenir.
- **📜 Log Kaydırma Düzeltmesi:** Canlı işlem günlüğü artık tüm sayfayı veya kuyruğu aşağı çekmez; sadece iç log kutusu kayar.

### v2.2.0 Öne Çıkanlar

- **🚀 Güvenilir Çoklu Platform Release:** GitHub Actions macOS imzasız derleme ve `publish-release` akışı düzeltildi; Windows `x64`/`ia32` (`Setup.exe`, `Portable.exe`, `.zip`) ve macOS paketleri otomatik olarak Releases sayfasına yayınlanır.
- **🛡️ 5'li Windows Defender Kontrolleri:** *Gerçek Zamanlı Koruma*, *Fidye Yazılımı Koruması (Denetimli Klasör Erişimi)*, *Bulut Tabanlı Koruma*, *Otomatik Örnek Gönderimi* ve *İstenmeyen Uygulama (PUA) Koruması* anahtarları.
- **📋 Sticky İşlem Kuyruğu & Onay Modalları:** Kaydırırken ekranda sabit kalan kuyruk paneli, `9NBL...` yerine dostu `Microsoft Store` etiketleri, *Evet, Kur / Güncelle / Kaldır* onay penceresi ve akıcı tek tek gelen kart animasyonları (`smpCardIn`).
- **💻 Temiz Donanım & Ekran/Ağ/Soğutma Paneli:** Normalize anakart markaları (`MSI`, `ASUS`, `Gigabyte`), BIOS sürüm/tarih, çözünürlük/Hz, aktif ağ bağdaştırıcısı, sıvı soğutma tespiti ve 16/16 gerçek başlangıç ikonu.
- **🧹 Disk Temizleyici:** Ortada büyük hero **Analiz Et** butonu ve tarama sonrası üstte **Yeniden Analiz Et**.

### v2.1.0 Öne Çıkanlar

- **🖼️ Uygulama & Görev Çubuğu İkonu:** Uygulama logosu ile Windows görev çubuğu ikonu artık birebir aynı (`assets/icon.ico` / `assets/icon.png`).
- **🎯 Gerçek Uygulama Logoları & Monogram Fallback:** `.ico`/`.png` doğrudan yüksek çözünürlüklü okuma, katalog/favicon eşleştirmesi ve görseli olmayan uygulamalar için renkli gradyan monogram rozet.
- **🤖 +5 Yeni Uygulama (`156 → 161`):** *Claude Desktop*, *ChatGPT Desktop*, *LM Studio*, *Zed Editor* ve *Microsoft OneDrive* eklendi.
- **📋 Sağa Sabitlenmiş İşlem Kuyruğu:** Program Kurucu içinde seçim yapıldığında sağda otomatik açılan kuyruk paneli, **Seçimi Temizle** netliği ve doğrudan **Bilgisayardan Kaldır** seçeneği.
- **🛡️ Windows Defender Düzeltmesi:** `QuickScanAge`/`FullScanAge` taşma hatası giderildi; gerçek koruma durumu, imza sürümü ve **Gerçek Zamanlı Koruma** aç/kapa anahtarı eklendi.
- **💻 Donanım & Canlı USB Bellek Paneli:** Anakart, CPU, GPU, RAM (GB, DDR3/4/5, MHz, Dual/Single Channel, modül slotları), fiziksel diskler ve takılı çıkarılabilir USB bellekler (`USB Bellek` rozetiyle).

---

## 🛠️ Geliştirme & Derleme

Gereksinimler: **Node.js 20+** ve **Windows 10/11 (WinGet yüklü)**.

```bash
# Bağımlılıkları yükle
npm install

# Geliştirme modunda çalıştır
npm run dev

# Tip kontrolü & üretim derlemesi
npm run typecheck
npm run build

# Paketleme
npm run dist:win     # Windows x64 + ia32 (Setup, Portable, ZIP)
npm run dist:mac     # macOS arm64 + x64 (DMG, ZIP)
```

---

## 📁 Proje Yapısı

```text
├── .github/workflows/ # Otomatik çoklu platform GitHub Release derleme (Win x64/x86 + macOS)
├── assets/            # Uygulama ikonu (icon.ico/png) ve gerçek arayüz ekran görüntüleri
├── electron/          # Electron main process, preload ve PowerShell/WinGet/Defender servisleri
├── src/
│   ├── components/    # TitleBar, Sidebar, AppCard, AppIcon, DockedQueuePanel, ErrorBoundary
│   ├── context/       # Global durum yönetimi (AppContext)
│   ├── data/          # 161 uygulamalık catalog.json ve preset'ler
│   └── pages/         # 8 ana modül sayfası
├── logolar/           # Yerel yüksek çözünürlüklü uygulama ikonları
├── scripts/           # İkon üretici ve katalog scriptleri
└── legacy/            # Önceki v1 PowerShell/WPF sürümü
```
