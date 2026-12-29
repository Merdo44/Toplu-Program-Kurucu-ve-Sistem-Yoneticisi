# System Manager Pro

<p align="center">
  <img src="assets/icon.png" width="84" alt="System Manager Pro" />
</p>

<p align="center">
  <a href="https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest"><img src="https://img.shields.io/github/v/release/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi?label=Son%20s%C3%BCr%C3%BCm&style=for-the-badge&color=2563eb" alt="Son sürüm" /></a>
  <img src="https://img.shields.io/badge/Windows-x64%20%7C%20x86-0f766e?style=for-the-badge" alt="Windows x64 ve x86" />
</p>

System Manager Pro ile Windows kurulumundan sonra ihtiyaç duyduğunuz programları topluca kurabilir, güncellemeleri takip edebilir ve bilgisayarınızın bakımını tek panelden yönetebilirsiniz.

**[Son sürümü indir](https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest)** · [Sürüm notları](https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases) · [Ekran görüntüleri](#ekran-görüntüleri)

## İlk kurulum

1. Windows sürümünüze uygun **x64** veya **x86** paketini seçin. **Setup.exe** uygulamayı kurar. **Portable.exe** kurulum gerektirmez. **ZIP** arşivini kullanmak için önce klasöre çıkarın.
2. **Program Kurucu → Yüklü Olmayan** sekmesinde ihtiyacınız olan uygulamaları seçin. İşlem kuyruğunu inceleyip **Seçilenleri Kur** düğmesine basın.
3. Aynı listeyi başka bir bilgisayarda kullanmak için **Dışa Aktar** ile JSON profili kaydedin. Diğer bilgisayarda **İçe Aktar** ile listeyi açın.

## Neler yapabilirsiniz?

| Bölüm | Özellikler |
| --- | --- |
| Program Kurucu | 172 uygulama, WinGet ve Microsoft Store desteği, hazır paketler ve toplu güncelleme |
| Derin Kaldırıcı ve Disk Temizleyici | Program kaldırma, kalan dosyaları inceleme ve büyük klasörleri bulma |
| Sistem İzleyici ve Disk Sağlığı | CPU, GPU, RAM, disk ve S.M.A.R.T. verileri, BatteryHub ile desteklenen kablosuz cihazların pil takibi |
| Optimizasyon ve Gizlilik | Güç planları, ekran kartı ayarları, oyun, iş ve günlük kullanım için gizlilik önerileri |
| Ağ ve Güvenlik | Hız testi, DNS seçimi, ağ onarımı ve Microsoft Defender taramaları |
| Sürücüler ve Başlangıç | Sürücü envanteri, yedekleme, geri yükleme ve başlangıç uygulamalarını yönetme |
| USB ve Ventoy | Önyüklenebilir USB hazırlama, ISO indirme ve indirme hızını sınırlandırma |

> **USB hazırlamadan önce** hedef belleği kontrol edin ve önemli dosyalarınızı yedekleyin. Temiz kurulum seçili bellekteki verileri siler.

## Ekran görüntüleri


### 1. Canlı Sistem Özeti (Dashboard) — Donanım, RAM & USB Bellekler
Anlık CPU, RAM ve disk kullanımı, anakart modeli, işlemci/ekran kartı bilgileri, RAM modülleri (GB, DDR, MHz, Dual/Single Channel) ve takılı USB bellekler tek ekranda.

<p align="center">
  <img src="assets/preview_dashboard.png" alt="System Manager Pro Genel Bakış" width="96%" />
</p>

### 2. Program Kurucu ve işlem kuyruğu
Kataloğu **Tümü**, **Yüklü**, **Yüklü Olmayan**, **Güncelleme** veya **Seçili** sekmelerinden filtreleyin. Sağdaki kuyrukta işlem sırasını sürükleyerek değiştirebilirsiniz.

<p align="center">
  <img src="assets/preview_catalog.png" alt="System Manager Pro Program Kurucu" width="96%" />
</p>

### 3. Derin Kaldırıcı ve Disk Temizleyici
Kaldırma işleminden sonra kalan klasörleri ve kayıt defteri girdilerini inceleyin. Disk Temizleyici ile alan kaplayan dosyaları bulun.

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

<details>
<summary>Eski sürüm notları (v2.x)</summary>

### v2.7.0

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

</details>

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
│   ├── data/          # Uygulama kataloğu catalog.json ve preset'ler
│   └── pages/         # 8 ana modül sayfası
├── logolar/           # Yerel yüksek çözünürlüklü uygulama ikonları
├── scripts/           # İkon üretici ve katalog scriptleri
└── legacy/            # Önceki v1 PowerShell/WPF sürümü
```
